'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const trustFixture = require('./trust-fixture');
const checkpointer = require('../../scripts/checkpointer');
const recovery = require('../../scripts/control-plane/recovery');
const projections = require('../../scripts/control-plane/projections');
const compiler = require('../../scripts/control-plane/compiler');
const reducer = require('../../scripts/control-plane/run-reducer');
const workflowFixture = require('./fixtures/compiled-workflow.valid.json');

test('recovery is bounded, fails closed, preserves budget, and resumes only from a checkpoint reference', () => {
  const base = { runId: 'RUN-0123456789ab', taskId: 'T001', failureCode: 'ADAPTER_TIMEOUT', category: 'timeout', attempt: 1, maxAttempts: 3, retryable: true, now: '2026-10-09T00:00:00.000Z' };
  assert.equal(recovery.classifyFailure(base).action, 'retry');
  assert.equal(recovery.classifyFailure({ ...base, failureCode: 'ADAPTER_FAILURE', category: 'tool' }).action, 'retry');
  const forgedCheckpoint = { compatible: true, checkpoint_ref: 'sha256:' + 'a'.repeat(64) };
  assert.equal(recovery.classifyFailure({ ...base, checkpoint: forgedCheckpoint }).action, 'retry');
  assert.equal(recovery.classifyFailure({ ...base, attempt: 3 }).action, 'escalate');
  assert.equal(recovery.classifyFailure({ ...base, category: 'authorization', failureCode: 'POLICY_DENIED' }).action, 'block');
  assert.equal(recovery.classifyFailure({ ...base, category: 'stale_evidence', failureCode: 'EVIDENCE_STALE' }).action, 'block');
  assert.throws(() => recovery.classifyFailure({ ...base, budgetPreserved: false }), { code: 'RECOVERY_BUDGET_RESET' });
});

test('a matching local checkpoint is only a compatibility candidate and cannot authorize resume', () => {
  const thread = `cp-checkpoint-${process.pid}-${Date.now()}`;
  const dir = checkpointer.threadDir(thread);
  try {
    const binding = { runId: 'RUN-0123456789ab', taskId: 'T001', sourceSha: 'a'.repeat(40) };
    const absent = recovery.inspectCheckpoint(thread, binding);
    assert.equal(absent.compatible, false);
    checkpointer.appendCheckpoint(thread, { kind: 'run', phase: 'started', run_id: binding.runId, task_id: binding.taskId, source_sha: binding.sourceSha });
    const found = recovery.inspectCheckpoint(thread, binding);
    assert.equal(found.compatible, true);
    assert.equal(found.verified, false);
    assert.match(found.checkpoint_ref, /^sha256:[a-f0-9]{64}$/);
    const resumed = recovery.classifyFailure({ runId: binding.runId, taskId: binding.taskId, failureCode: 'ADAPTER_TIMEOUT', category: 'timeout', attempt: 1, maxAttempts: 3, retryable: true, checkpoint: found, now: '2026-10-09T00:00:00.000Z' });
    assert.equal(resumed.action, 'retry');
    assert.equal(resumed.checkpoint_ref, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkpoint resume requires a fresh protected proof bound to the verified journal head and remaining budget', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-protected-checkpoint-'));
  const journal = path.join(dir, 'events.jsonl');
  const thread = `cp-protected-${process.pid}-${Date.now()}`;
  const checkpointDir = checkpointer.threadDir(thread);
  const runId = 'RUN-0123456789ab';
  const workflow = compiler.compileWorkflow({ ...workflowFixture, tasks: [workflowFixture.tasks[0]] }).workflow;
  try {
    const created = reducer.createEvent({
      run_id: runId, sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher',
      payload: { workflow },
    });
    reducer.appendEvent(journal, created);
    const journalHead = recovery.inspectJournal(journal, { runId, taskId: 'T001', sourceSha: workflow.source_sha });
    assert.equal(journalHead.compatible, true);

    const baseRecord = { kind: 'run', phase: 'started', run_id: runId, task_id: 'T001', source_sha: workflow.source_sha };
    const now = Date.now();
    const proof = trustFixture.signedCheckpointProof({
      contract_type: 'checkpoint-proof', contract_version: '1.0.0', checkpoint_id: 'CKP-0123456789abcdef',
      issuer_id: 'fixture-checkpoint-authority', issuer_key_id: trustFixture.keyId, run_id: runId, task_id: 'T001',
      source_sha: workflow.source_sha, journal_sequence: journalHead.sequence, journal_head_hash: journalHead.head_hash,
      remaining_budget: { attempts_remaining: journalHead.attempts_remaining, token_limit_remaining: 0 },
      evidence_sha256: recovery.checkpointEvidenceHash(baseRecord),
      issued_at: new Date(now - 1000).toISOString(), expires_at: new Date(now + 60_000).toISOString(),
      nonce: 'fixture-checkpoint-nonce-001', signature: '',
    });
    checkpointer.appendCheckpoint(thread, { ...baseRecord, checkpoint_proof: proof });
    const candidate = recovery.inspectCheckpoint(thread, { runId, taskId: 'T001', sourceSha: workflow.source_sha });
    const tampered = structuredClone(candidate);
    tampered.proof.remaining_budget.attempts_remaining -= 1;
    await assert.rejects(recovery.verifyCheckpoint(tampered, { journalPath: journal }), { code: 'SIGNATURE_INVALID' });
    await assert.rejects(recovery.verifyCheckpoint(candidate, { journalPath: journal, verifier: { verify: async () => ({ verified: true }) } }), { code: 'CHECKPOINT_VERIFIER_OVERRIDE_DENIED' });
    await assert.rejects(recovery.verifyCheckpoint(candidate, { journalPath: journal, now: now - 10_000_000 }), { code: 'CHECKPOINT_TIME_OVERRIDE_DENIED' });
    const restrictedTrustPath = path.join(dir, 'trust-without-checkpoint-purpose.json');
    const restrictedTrust = JSON.parse(fs.readFileSync(trustFixture.trustPath, 'utf8'));
    restrictedTrust.keys[trustFixture.keyId].purposes = ['grant', 'event'];
    fs.writeFileSync(restrictedTrustPath, JSON.stringify(restrictedTrust));
    const configuredTrustStore = process.env.AIW_CONTROL_PLANE_TRUST_STORE;
    process.env.AIW_CONTROL_PLANE_TRUST_STORE = restrictedTrustPath;
    try {
      await assert.rejects(recovery.verifyCheckpoint(candidate, { journalPath: journal }), { code: 'SIGNATURE_UNTRUSTED' });
    } finally {
      process.env.AIW_CONTROL_PLANE_TRUST_STORE = configuredTrustStore;
    }
    delete process.env.AIW_CONTROL_PLANE_TRUST_STORE;
    try {
      await assert.rejects(recovery.verifyCheckpoint(candidate, { journalPath: journal }), { code: 'RECOVERY_JOURNAL_INVALID' });
    } finally {
      process.env.AIW_CONTROL_PLANE_TRUST_STORE = configuredTrustStore;
    }

    const verified = await recovery.verifyCheckpoint(candidate, { journalPath: journal });
    assert.equal(verified.verified, true);
    const resumed = recovery.classifyFailure({
      runId, taskId: 'T001', failureCode: 'ADAPTER_TIMEOUT', category: 'timeout',
      attempt: 1, maxAttempts: 3, retryable: true, checkpoint: verified,
    });
    assert.equal(resumed.action, 'resume');
    assert.equal(resumed.checkpoint_ref, candidate.checkpoint_ref);

  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(checkpointDir, { recursive: true, force: true });
  }
});

test('read projections expose state summaries and validated evidence refs without mutating replay state', () => {
  const state = {
    run_id: 'RUN-0123456789ab', status: 'running',
    workflow: { workflow_id: 'projection-fixture', workflow_version: '1.0.0', source_sha: 'a'.repeat(40), tasks: [{ task_id: 'T001', depends_on: [], agent_id: 'planner', model_id: 'provider/model', runtime_id: 'codex', tools: ['read'], paths: ['docs/'], mutates: false }] },
    tasks: { T001: { status: 'succeeded', attempts: 1, failure_code: null, retryable: false, recovery_action: null } },
    events: [{ event_id: 'EVT-0123456789abcdef', sequence: 0, event_type: 'TASK_SUCCEEDED', occurred_at: '2026-10-09T00:00:00.000Z', actor_id: 'agent:planner', task_id: 'T001', grant_id: null, event_hash: 'b'.repeat(64), payload: { secret: 'must-not-project', evidence_refs: [{ uri: 'evidence://fixture', sha256: 'c'.repeat(64) }, { uri: 'bad', sha256: 'not-a-hash' }] } }],
  };
  const before = structuredClone(state);
  const run = projections.projectRun(state);
  const evidence = projections.projectEvidence(state);
  assert.equal(JSON.stringify(run).includes('must-not-project'), false);
  assert.deepEqual(evidence, [{ uri: 'evidence://fixture', sha256: 'c'.repeat(64), event_id: 'EVT-0123456789abcdef', task_id: 'T001' }]);
  assert.deepEqual(state, before);
});
