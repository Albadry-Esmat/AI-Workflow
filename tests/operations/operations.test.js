'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Ajv = require('ajv');
const { buildCatalog } = require('../../scripts/operations/catalog-generator');
const { transitionSkill, skillSubjectHash } = require('../../scripts/operations/skill-lifecycle');
const { projectRun } = require('../../scripts/operations/run-projections');
const { createProposal, createProposalFromProjection, validateProposal } = require('../../scripts/operations/improvement-proposals');
const { BudgetManager } = require('../../scripts/efficiency/budget-manager');

test('catalog generator is deterministic, sourced from local metadata, and detects registry divergence', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-catalog-fixture-'));
  try {
    fs.mkdirSync(path.join(root, 'skills'), { recursive: true });
    fs.mkdirSync(path.join(root, '.agents/skills/example'), { recursive: true });
    fs.writeFileSync(path.join(root, '.agents/skills/example/SKILL.md'), '---\nversion: 1.0.0\n---\n');
    fs.writeFileSync(path.join(root, 'skills/index.yaml'), [
      'meta:', '  version: 1.0.0', 'skills:', '  - id: SKL-001', '    name: example', '    version: 1.0.0', '    executable_skill: .agents/skills/example/SKILL.md', '    tags: [test]', '',
    ].join('\n'));
    fs.writeFileSync(path.join(root, 'skills/registry.json'), JSON.stringify({ skills: [{ name: 'example', version: '2.0.0', path: '.agents/skills/example/SKILL.md' }] }));
    fs.writeFileSync(path.join(root, 'skills/capability-index.json'), JSON.stringify({ skills: [{ id: 'SKL-001', name: 'example', version: '1.0.0' }] }));
    const first = buildCatalog({ root });
    const second = buildCatalog({ root });
    assert.deepEqual(first, second);
    assert.equal(first.entries[0].name, 'example');
    assert.ok(first.divergences.some((item) => item.code === 'REGISTRY_VERSION_DIVERGENCE'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('catalog marks symlink escapes missing and never preserves an unsafe active status', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-catalog-escape-'));
  const root = path.join(temp, 'project');
  const external = path.join(temp, 'external-skill');
  try {
    fs.mkdirSync(path.join(root, 'skills'), { recursive: true });
    fs.mkdirSync(path.join(root, 'config/operations-contracts'), { recursive: true });
    fs.mkdirSync(path.join(root, '.agents/skills'), { recursive: true });
    fs.mkdirSync(external, { recursive: true });
    fs.writeFileSync(path.join(external, 'SKILL.md'), 'external content');
    fs.symlinkSync(external, path.join(root, '.agents/skills/escaped'), 'dir');
    fs.writeFileSync(path.join(root, 'config/operations-contracts/skill-catalog.schema.json'), fs.readFileSync(path.join(__dirname, '../../config/operations-contracts/skill-catalog.schema.json')));
    fs.writeFileSync(path.join(root, 'skills/index.yaml'), [
      'meta:', '  version: 1.0.0', 'skills:', '  - id: SKL-ESCAPE', '    name: escaped', '    version: 1.0.0', '    executable_skill: .agents/skills/escaped/SKILL.md', '    tags: []', '    status: active',
    ].join('\n'));
    fs.writeFileSync(path.join(root, 'skills/registry.json'), JSON.stringify({ skills: [{ name: 'escaped', version: '1.0.0', path: '.agents/skills/escaped/SKILL.md' }] }));
    fs.writeFileSync(path.join(root, 'skills/capability-index.json'), JSON.stringify({ skills: [{ id: 'SKL-ESCAPE', name: 'escaped', version: '1.0.0', path: '.agents/skills/escaped/SKILL.md' }] }));
    const catalog = buildCatalog({ root });
    assert.equal(catalog.entries[0].status, 'missing');
    assert.equal(catalog.ready, false);
    assert.ok(catalog.divergences.some((item) => item.code === 'SKILL_PATH_ESCAPE'));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('skill lifecycle quarantines by default and requires a consumed authenticated gate decision before immutable activation', async () => {
  const hash = 'a'.repeat(64);
  const discovered = transitionSkill(null, { type: 'DISCOVER', skill_id: 'external-example', content_sha256: hash, submitter_id: 'human:submitter', source: 'external://candidate' });
  const quarantined = transitionSkill(discovered, { type: 'QUARANTINE', reason: 'untrusted external intake' });
  assert.throws(() => transitionSkill(quarantined, { type: 'ACTIVATE', content_sha256: hash }), { code: 'SKILL_ACTIVATION_DENIED' });
  const inspected = transitionSkill(quarantined, { type: 'SCAN', verdict: 'pass', scan_evidence_sha256: 'b'.repeat(64) });
  assert.throws(() => transitionSkill(inspected, { type: 'APPROVE', approval: { authenticated: true, reviewer_id: 'human:reviewer', subject_sha256: hash } }), { code: 'SKILL_APPROVAL_DENIED' });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-skill-approval-'));
  const previousRegistry = process.env.AIW_GATE_REGISTRY;
  process.env.AIW_GATE_REGISTRY = path.join(root, 'decisions.jsonl');
  try {
    const gateDecisions = require('../../scripts/gate-decisions');
    const { hashScope } = require('../../scripts/control-plane/trusted-execution');
    const gateId = `skill-activation:${inspected.skill_id}`;
    const executionId = 'skill-review-execution-001';
    const subjectHash = skillSubjectHash(inspected.skill_id, inspected.content_sha256);
    const scope = {};
    const issuedAt = new Date(Date.now() - 1000).toISOString();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const evidence = {
      contract_type: 'verified-approval', contract_version: '1.0.0', approval_id: 'APR-0123456789abcdef',
      provider_id: 'fixture-cognito', issuer: 'https://fixture.example', subject: 'human:reviewer', groups: ['aiw-approvers'],
      authentication_context: ['webauthn'], assertion_id: executionId, gate_id: gateId, gate_class: 'security',
      execution_id: executionId, subject_kind: 'artifact', subject_hash_algorithm: 'sha256', subject_hash: subjectHash,
      scope_hash: hashScope(scope), decision: 'approve', issued_at: issuedAt, expires_at: expiresAt, signature: 'c2lnbmF0dXJl',
    };
    const seenNonces = new Set();
    const decision = await gateDecisions.recordVerified({
      gate_id: gateId, gate_class: 'security', decision: 'approve', subject_kind: 'artifact',
      subject_hash_algorithm: 'sha256', subject_hash: subjectHash, execution_id: executionId, scope,
      principal: { type: 'human', id: 'human:reviewer' }, reason: 'Independent review approves this exact digest.',
      approvalEvidence: evidence,
      approvalVerifier: { provider_id: 'fixture-cognito', verify: async () => ({ verified: true, provider_id: 'fixture-cognito', verification_id: 'fixture-verification-001', verified_at: new Date().toISOString() }) },
      nonceStore: { provider_id: 'fixture-nonce-store', consume: async ({ nonce }) => ({ consumed: !seenNonces.has(nonce) && (seenNonces.add(nonce), true), provider_id: 'fixture-nonce-store' }) },
    });
    const approvalEvent = { type: 'APPROVE', decision_id: decision.decision_id, execution_id: executionId };
    const approved = transitionSkill(inspected, approvalEvent);
    assert.equal(approved.status, 'approved');
    assert.throws(() => transitionSkill(inspected, approvalEvent), { code: 'SKILL_APPROVAL_DENIED' });
    const active = transitionSkill(approved, { type: 'ACTIVATE', content_sha256: hash });
    assert.equal(active.status, 'active');
    assert.throws(() => transitionSkill(active, { type: 'ACTIVATE', content_sha256: hash }), { code: 'SKILL_ACTIVATION_DENIED' });
    assert.equal(transitionSkill(active, { type: 'REVOKE', reason: 'review finding' }).status, 'revoked');
  } finally {
    if (previousRegistry === undefined) delete process.env.AIW_GATE_REGISTRY;
    else process.env.AIW_GATE_REGISTRY = previousRegistry;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('operations projections expose read-only summaries and cannot mutate reducer state', () => {
  const state = {
    run_id: 'RUN-0123456789ab', status: 'running', workflow: { workflow_id: 'flow', source_sha: 'a'.repeat(40), tasks: [] },
    tasks: { T001: { status: 'queued', attempts: 2, recovery_action: 'retry', tokens_used: 0, usage_complete: true, spec: { task_id: 'T001', agent_id: 'planner', model_id: 'provider/model', runtime_id: 'codex', tools: ['read'], depends_on: [] } } },
    grants: {}, decisions: {}, receipts: {}, route_dispositions: {}, events: [{ payload: { prompt: 'must not project' } }],
  };
  const before = structuredClone(state);
  const budgetManager = new BudgetManager({ max_input_tokens: 100, max_output_tokens: 80, max_tool_calls: 2, max_estimated_cost_usd: 1 });
  budgetManager.reserve({ run_id: state.run_id, reservation_id: 'RES-OPS', input_tokens: 20 });
  const projection = projectRun(state, { budgets: budgetManager.snapshot(state.run_id) });
  assert.equal(projection.contract_version, '2.0.0');
  assert.equal(projection.models[0].model_id, 'provider/model');
  assert.equal(projection.budget.consumed.input_tokens, 0);
  assert.deepEqual(projection.recovery_outcomes, [{ task_id: 'T001', action: 'retry', resulting_status: 'queued', attempts: 2 }]);
  const projectionSchema = JSON.parse(fs.readFileSync(path.join(__dirname, '../../config/operations-contracts/operations-projection.schema.json'), 'utf8'));
  assert.equal(new Ajv({ strict: false }).compile(projectionSchema)(projection), true);
  assert.equal(JSON.stringify(projection).includes('must not project'), false);
  assert.deepEqual(state, before);
  assert.throws(() => projectRun(state, { budgets: { ...budgetManager.snapshot(state.run_id), run_id: 'RUN-aaaaaaaaaaaa' } }), { code: 'OPERATIONS_BUDGET_RUN_MISMATCH' });
  assert.throws(() => projectRun(state, { budgets: { ...budgetManager.snapshot(state.run_id), raw_prompt: 'must not project' } }), { code: 'OPERATIONS_BUDGET_INVALID' });
});

test('improvement proposals are bounded recommendations that expire and always require approval', () => {
  const now = new Date('2026-10-17T12:00:00.000Z');
  const proposal = createProposal({
    title: 'Improve retrieval freshness checks', rationale: 'Three stale-source findings were observed.',
    proposed_change: 'Add a deterministic stale-source fallback.', expected_benefit: 'Reduce repeated stale-context selection.',
    risk: 'Fallback evidence may be less specific.', stop_condition: 'Stop if fallback increases stale selections.', owner: 'team-platform',
    metrics: { stale_evidence_count: 3 }, evidence_refs: [{ uri: 'evidence://fixture', sha256: 'c'.repeat(64) }],
    constraints: ['no activation', 'no policy mutation'], rollback: 'discard the proposed patch', expires_at: '2026-10-24T12:00:00.000Z', now,
  });
  assert.equal(proposal.contract_version, '2.0.0');
  assert.deepEqual({
    proposed_change: proposal.proposed_change, expected_benefit: proposal.expected_benefit,
    risk: proposal.risk, stop_condition: proposal.stop_condition,
  }, {
    proposed_change: 'Add a deterministic stale-source fallback.',
    expected_benefit: 'Reduce repeated stale-context selection.',
    risk: 'Fallback evidence may be less specific.',
    stop_condition: 'Stop if fallback increases stale selections.',
  });
  assert.equal(proposal.status, 'recommendation');
  assert.equal(proposal.approval_required, true);
  assert.equal(validateProposal(proposal, now).valid, true);
  assert.equal(validateProposal(proposal, new Date('2026-10-25T00:00:00.000Z')).reason, 'proposal-expired');
  assert.throws(() => createProposal({
    title: 'Incomplete recommendation', rationale: 'Observed metrics without an actionable proposal.', owner: 'team-platform',
    metrics: { stale_evidence_count: 3 }, evidence_refs: [{ uri: 'evidence://fixture', sha256: 'c'.repeat(64) }],
    constraints: ['no activation'], rollback: 'discard', expires_at: '2026-10-24T12:00:00.000Z', now,
  }), { code: 'PROPOSAL_SCHEMA_INVALID' });
  assert.throws(() => createProposal({ title: 'x', rationale: 'y', owner: 'team', metrics: {}, evidence_refs: [], constraints: [], rollback: 'discard', expires_at: '2026-10-18T00:00:00.000Z', now: new Date('2026-10-18T00:00:00.000Z') }), { code: 'PROPOSAL_EXPIRY_INVALID' });
});

test('projection integration creates deterministic, run-bound aggregate proposals with evidence only', () => {
  const runId = 'RUN-0123456789ab';
  const evidenceRef = { uri: 'urn:aiw:test-evidence:1', sha256: 'd'.repeat(64) };
  const budgets = new BudgetManager({ max_input_tokens: 100, max_output_tokens: 80, max_tool_calls: 2, max_estimated_cost_usd: 1 });
  budgets.reserve({ run_id: runId, reservation_id: 'RES-PROPOSAL', input_tokens: 9, output_tokens: 4, tool_calls: 1, estimated_cost_usd: 0.05 });
  budgets.reconcile({ reservation_id: 'RES-PROPOSAL', input_tokens: 8, output_tokens: 2, tool_calls: 1, estimated_cost_usd: 0.04 });
  const projection = projectRun({
    run_id: runId, status: 'failed', workflow: { source_sha: 'a'.repeat(40) },
    tasks: {
      T001: { status: 'failed', attempts: 2, recovery_action: 'retry', tokens_used: 10, spec: { task_id: 'T001', depends_on: [] } },
      T002: { status: 'blocked', attempts: 0, recovery_action: 'block', tokens_used: 0, spec: { task_id: 'T002', depends_on: ['T001'] } },
    },
    grants: {},
    decisions: { deny: { task_id: 'T001', decision: { decision_id: 'DECISION-0123456789abcdef', allowed: false, reason_code: 'ROUTE_BLOCKED', route_id: 'aiw-run-opencode', tool: 'read' } } },
    receipts: { deny: { receipt: { receipt_id: 'RCPT-0123456789abcdef', task_id: 'T001', outcome: 'denied', failure_code: 'ROUTE_BLOCKED', evidence_refs: [evidenceRef] } } },
    route_dispositions: {},
    events: [{ event_id: 'EVT-0123456789abcdef', task_id: 'T001', payload: { receipt: { evidence_refs: [evidenceRef] } } }],
  }, { budgets: budgets.snapshot(runId) });
  assert.deepEqual(projection.evidence, [{ ...evidenceRef, event_id: 'EVT-0123456789abcdef', task_id: 'T001' }]);
  const options = {
    title: 'Review retry and dependency handling', rationale: 'A failed dependency blocked a downstream task.',
    proposed_change: 'Add a retryability check before queueing dependent work.',
    expected_benefit: 'Avoid retries that cannot satisfy dependencies.',
    risk: 'Some transient dependency errors may not be retried.',
    stop_condition: 'Stop if successful run rate decreases in the local fixture set.',
    owner: 'team-platform',
    constraints: ['recommendation only', 'no policy mutation'], rollback: 'discard the proposal', expires_at: '2026-10-24T12:00:00.000Z',
    now: new Date('2026-10-17T12:00:00.000Z'),
  };
  const first = createProposalFromProjection(projection, options);
  const second = createProposalFromProjection(projection, options);
  assert.deepEqual(first, second);
  assert.equal(first.contract_version, '2.0.0');
  assert.equal(first.source_run_id, runId);
  assert.match(first.source_projection_sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(first.metrics, {
    task_total: 2, task_succeeded: 0, task_failed: 1, task_blocked: 1, grant_consumed: 0,
    decision_allowed: 0, decision_denied: 1, receipt_succeeded: 0, receipt_failed: 0, receipt_denied: 1,
    recovery_actions: 2,
    budget_consumed_input_tokens: 8, budget_consumed_output_tokens: 2,
    budget_consumed_tool_calls: 1, budget_consumed_estimated_cost_usd: 0.04,
  });
  assert.deepEqual(first.evidence_refs, [evidenceRef]);
  assert.equal(validateProposal(first, options.now).valid, true);
  assert.throws(() => createProposalFromProjection({ ...projection, evidence: [] }, options), { code: 'PROPOSAL_EVIDENCE_REQUIRED' });
});

test('operations contract schemas and quarantine fixture are available', () => {
  const contracts = path.join(__dirname, '../../config/operations-contracts');
  const index = JSON.parse(fs.readFileSync(path.join(contracts, 'index.json'), 'utf8'));
  assert.deepEqual(index.contracts.map((item) => item.contract_type).sort(), ['improvement-proposal', 'operations-projection', 'skill-catalog', 'skill-lifecycle']);
  assert.equal(index.family_version, '2.0.0');
  assert.equal(index.contracts.find((item) => item.contract_type === 'operations-projection').contract_version, '2.0.0');
  assert.equal(index.contracts.find((item) => item.contract_type === 'improvement-proposal').contract_version, '2.0.0');
  for (const item of index.contracts) assert.equal(fs.existsSync(path.join(contracts, item.schema)), true);
  assert.equal(fs.existsSync(path.join(__dirname, 'fixtures/quarantined-skill.json')), true);
});
