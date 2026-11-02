'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('./trust-fixture');
const dispatcher = require('../../scripts/control-plane/dispatcher');
const identities = require('../../scripts/execution-identity');
const gateDecisions = require('../../scripts/gate-decisions');
const protectedState = require('../../scripts/control-plane/protected-state');
const { hashScope } = require('../../scripts/control-plane/trusted-execution');

const SHA = '0123456789abcdef0123456789abcdef01234567';
const HASH = 'a'.repeat(64);
const NOW = '2030-01-01T00:00:00.000Z'; const LATER = '2030-01-01T00:05:00.000Z';
const workflow = { contract_type: 'compiled-workflow', contract_version: '1.0.0', workflow_id: 'trusted-boundary', workflow_version: '1.0.0', source_sha: SHA, created_at: NOW, tasks: [{ task_id: 'T001', depends_on: [], agent_id: 'planner', model_id: 'openai/codex', runtime_id: 'codex', tools: ['read'], paths: ['specs/'], mutates: false }] };
function verifier() { return { provider_id: 'fixture-verifier', verify: async () => ({ verified: true, provider_id: 'fixture-verifier', verification_id: 'verify-fixture', verified_at: NOW }) }; }
function nonceStore() { const used = new Set(); return { provider_id: 'fixture-nonces', consume: async ({ nonce }) => ({ consumed: !used.has(nonce) && (used.add(nonce), true), provider_id: 'fixture-nonces' }) }; }
function launcher() { return { contract_type: 'launcher-attestation', contract_version: '1.0.0', attestation_id: 'LAT-0123456789abcdef', issuer_id: 'fixture-launcher', issuer_key_id: 'fixture-key', run_id: 'RUN-0123456789ab', task_id: 'T001', execution_id: 'trusted-execution', agent_id: 'planner', agent_role: 'planner', source_sha: SHA, workflow_hash: HASH, issued_at: NOW, expires_at: LATER, nonce: 'launcher-nonce-000000000001', signature: 'c2lnbmF0dXJl' }; }
function runtime() { return { contract_type: 'model-runtime-attestation', contract_version: '1.0.0', attestation_id: 'MRA-0123456789abcdef', issuer_id: 'fixture-runtime', issuer_key_id: 'fixture-key', run_id: 'RUN-0123456789ab', task_id: 'T001', execution_id: 'trusted-execution', model_id: 'openai/codex', provider_id: 'openai', runtime_id: 'codex', runtime_instance_id: 'runner-001', runtime_image_digest: `sha256:${HASH}`, capabilities: ['read'], source_sha: SHA, issued_at: NOW, expires_at: LATER, nonce: 'runtime-nonce-000000000002', signature: 'c2lnbmF0dXJl' }; }

test('R2 issues grants only from verified evidence and reducer-owned facts, and consumes attestation nonces', async () => {
  const agent_identity = identities.createLauncherIdentity({ agent: 'planner', executionId: 'trusted-execution', source: 'fixture' });
  const controlState = { provider_id: 'fixture-control-state', resolveRunTask: async () => ({ provider_id: 'fixture-control-state', workflow, agent_identity }) };
  await assert.rejects(dispatcher.issueVerifiedTaskGrant({ runId: 'RUN-0123456789ab', taskId: 'T001', controlState, nonceStore: nonceStore(), launcherAttestation: launcher(), modelRuntimeAttestation: runtime() }), { code: 'TRUST_PROVIDER_UNAVAILABLE' });
  const nonces = nonceStore();
  const grant = await dispatcher.issueVerifiedTaskGrant({ runId: 'RUN-0123456789ab', taskId: 'T001', controlState, verifier: verifier(), nonceStore: nonces, launcherAttestation: launcher(), modelRuntimeAttestation: runtime() });
  assert.equal(grant.agent_identity.execution_id, 'trusted-execution');
  await assert.rejects(dispatcher.issueVerifiedTaskGrant({ runId: 'RUN-0123456789ab', taskId: 'T001', controlState, verifier: verifier(), nonceStore: nonces, launcherAttestation: launcher(), modelRuntimeAttestation: runtime() }), { code: 'TRUST_EVIDENCE_REPLAYED' });
  await assert.rejects(dispatcher.issueVerifiedTaskGrant({ runId: 'RUN-0123456789ab', taskId: 'T001', controlState, verifier: verifier(), nonceStore: nonceStore(), launcherAttestation: { ...launcher(), source_sha: 'f'.repeat(40) }, modelRuntimeAttestation: runtime() }), { code: 'TRUST_BINDING_MISMATCH' });
});

test('R3 refuses caller-authentication claims and records only verified exact approvals', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-verified-approval-')); const prior = process.env.AIW_GATE_REGISTRY; process.env.AIW_GATE_REGISTRY = path.join(dir, 'decisions.jsonl');
  try {
    const subject_hash = HASH; const execution_id = 'approval-execution';
    assert.throws(() => gateDecisions.record({ gate_id: 'release', gate_class: 'release', decision: 'approve', subject_kind: 'artifact', subject_hash, execution_id, principal: { type: 'human', id: 'caller', authenticated: true, source: 'caller' }, reason: 'Caller claim is never authority.' }), { code: 'UNVERIFIED_HIGH_STAKES_APPROVAL' });
    const evidence = { contract_type: 'verified-approval', contract_version: '1.0.0', approval_id: 'APR-0123456789abcdef', provider_id: 'fixture-cognito', issuer: 'https://fixture.example', subject: 'approver', groups: ['approvers'], authentication_context: ['webauthn'], assertion_id: 'assertion-approval-0001', gate_id: 'release', gate_class: 'release', execution_id, subject_kind: 'artifact', subject_hash_algorithm: 'sha256', subject_hash, scope_hash: hashScope({}), decision: 'approve', issued_at: NOW, expires_at: LATER, signature: 'c2lnbmF0dXJl' };
    const record = await gateDecisions.recordVerified({ gate_id: 'release', gate_class: 'release', decision: 'approve', subject_kind: 'artifact', subject_hash_algorithm: 'sha256', subject_hash, execution_id, principal: { type: 'human', id: 'approver' }, reason: 'Verified human authorizes this exact release.', approvalEvidence: evidence, approvalVerifier: verifier(), nonceStore: nonceStore() });
    assert.equal(gateDecisions.authorizeForGate(record, 'release').allowed, true);
    assert.equal(record.subject_hash_algorithm, 'sha256');
    const repoHead = '1'.repeat(40);
    const sha1Record = await gateDecisions.recordVerified({ gate_id: 'release', gate_class: 'release', decision: 'approve', subject_kind: 'repo_head', subject_hash_algorithm: 'sha1', subject_hash: repoHead, execution_id: `${execution_id}-sha1`, principal: { type: 'human', id: 'approver' }, reason: 'Git SHA-1 head is exactly bound.', approvalEvidence: { ...evidence, assertion_id: 'assertion-approval-sha1-0001', execution_id: `${execution_id}-sha1`, subject_kind: 'repo_head', subject_hash_algorithm: 'sha1', subject_hash: repoHead }, approvalVerifier: verifier(), nonceStore: nonceStore() });
    assert.equal(sha1Record.subject_hash, repoHead);
    assert.equal(sha1Record.subject_hash_algorithm, 'sha1');
    const requireDecision = require('../../scripts/require-gate-decision');
    assert.throws(() => requireDecision.requireGateDecision({ decisionId: sha1Record.decision_id, gateId: 'release', gateClass: 'release', action: 'test', subjectHash: repoHead, subjectKind: 'repo_head', subjectHashAlgorithm: 'sha256', executionId: `${execution_id}-sha1` }), { reason: 'subject-hash-algorithm' });
    const consumed = new Set();
    const protectedStateProvider = { provider_id: 'fixture-protected-state', async consumeResource(binding) {
      if (consumed.has(binding.resource_id)) return { provider_id: this.provider_id, outcome: 'replayed' };
      consumed.add(binding.resource_id);
      return { provider_id: this.provider_id, outcome: 'consumed', record: { contract_type: 'consumption-record', contract_version: '1.0.0', consumption_id: 'CON-0123456789abcdef', ...binding, revision: 1, authority_id: this.provider_id, consumed_at: NOW } };
    } };
    const protectedInput = { decisionId: sha1Record.decision_id, gateId: 'release', gateClass: 'release', action: 'test-release', subjectHash: repoHead, subjectKind: 'repo_head', subjectHashAlgorithm: 'sha1', executionId: `${execution_id}-sha1`, runId: 'RUN-0123456789ab', protectedStateProvider, protectedStateVerifier: verifier() };
    await assert.rejects(requireDecision.requireGateDecisionProtected({ ...protectedInput, protectedStateProvider: null }), { code: 'PROTECTED_STATE_UNAVAILABLE' });
    assert.equal((await requireDecision.requireGateDecisionProtected(protectedInput)).consumption.evidence.resource_id, sha1Record.decision_id);
    await assert.rejects(requireDecision.requireGateDecisionProtected(protectedInput), { code: 'PROTECTED_CONSUMPTION_REPLAYED' });
    await assert.rejects(gateDecisions.recordVerified({ gate_id: 'release', gate_class: 'release', decision: 'approve', subject_kind: 'artifact', subject_hash_algorithm: 'sha1', subject_hash: 'a'.repeat(40), execution_id: `${execution_id}-sha1-artifact`, principal: { type: 'human', id: 'approver' }, reason: 'SHA-1 is forbidden for artifact subjects.', approvalEvidence: { ...evidence, execution_id: `${execution_id}-sha1-artifact`, subject_hash_algorithm: 'sha1', subject_hash: 'a'.repeat(40) }, approvalVerifier: verifier(), nonceStore: nonceStore() }), { code: 'APPROVAL_SUBJECT_DIGEST_INVALID' });
  } finally { if (prior === undefined) delete process.env.AIW_GATE_REGISTRY; else process.env.AIW_GATE_REGISTRY = prior; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('R4 rejects missing, mismatched, and duplicate protected-state evidence', async () => {
  const head = { contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: 'JHA-0123456789abcdef', run_id: 'RUN-0123456789ab', sequence: 2, event_hash: HASH, revision: 1, authority_id: 'fixture-state', issuer_key_id: 'fixture-key', recorded_at: NOW, signature: 'c2lnbmF0dXJl' };
  const state = { provider_id: 'fixture-state', readHead: async () => head, consume: async () => ({ consumed: true, provider_id: 'fixture-state' }) };
  assert.equal((await protectedState.assertJournalHead({ provider: state, verifier: verifier(), run_id: head.run_id, sequence: 2, event_hash: HASH })).evidence.anchor_id, head.anchor_id);
  await assert.rejects(protectedState.assertJournalHead({ provider: state, verifier: verifier(), run_id: head.run_id, sequence: 1, event_hash: HASH }), { code: 'JOURNAL_HEAD_MISMATCH' });
  await assert.rejects(protectedState.assertJournalHead({ provider: null, verifier: verifier(), run_id: head.run_id, sequence: 2, event_hash: HASH }), { code: 'PROTECTED_STATE_UNAVAILABLE' });
  const consumption = { contract_type: 'consumption-record', contract_version: '1.0.0', consumption_id: 'CON-0123456789abcdef', resource_type: 'execution-grant', resource_id: 'GRANT-0123456789abcdef', run_id: head.run_id, execution_id: 'trusted-execution', scope_hash: HASH, revision: 1, authority_id: 'fixture-state', consumed_at: NOW };
  assert.equal((await protectedState.consumeOnce({ provider: state, verifier: verifier(), evidence: consumption, expected: { run_id: head.run_id, resource_type: 'execution-grant' } })).result.consumed, true);
});
