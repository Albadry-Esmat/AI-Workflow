'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { signedGrant } = require('./trust-fixture');
const reducer = require('../../scripts/control-plane/run-reducer');
const runtime = require('../../scripts/control-plane/agent-runtime');
const producer = require('../../scripts/producer-evidence');
const { withLock } = require('../../scripts/file-lock');
const { launcher } = require('../../scripts/test-launcher-fixture');

test('producer attribution requires an exact journal receipt, identity and current revision', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-producer-receipt-'));
  const previous = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  const execution = `test-producer-receipt-${process.pid}`;
  const agentIdentity = launcher({ agent: 'builder', executionId: execution, source: 'launcher:aiw-run' });
  const sourceSha = producer.repoHeadSha();
  const producerFile = producer.producersPath(sourceSha);
  const runId = 'RUN-5566778899aa';
  const append = (eventType, grantId, payload, actor = 'control-plane-dispatcher') => {
    const journal = runtime.runJournalPath(runId);
    const state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({ run_id: runId, sequence: state.events.length,
      event_type: eventType, actor_id: actor, task_id: eventType === 'RUN_CREATED' ? null : 'T001',
      grant_id: grantId, payload, previous_hash: state.events.at(-1)?.event_hash || null }));
  };
  try {
    for (const result of [null, {}, { ok: true }, { failed: true }, { planned: true }]) {
      assert.throws(() => producer.recordDispatch({ agentIdentity, result, sourceRef: execution }), { code: 'PRODUCER_COMPLETION_UNVERIFIED' });
    }
    assert.equal(producer.recordDispatch({ agentIdentity, result: { denied: true }, sourceRef: execution }).skipped, true);
    const workflow = {
      contract_type: 'compiled-workflow', contract_version: '1.0.0', workflow_id: 'producer-receipt-fixture',
      workflow_version: '1.0.0', source_sha: sourceSha, created_at: new Date().toISOString(),
      tasks: [{ task_id: 'T001', depends_on: [], agent_id: 'builder', model_id: 'fixture/model', runtime_id: 'opencode', tools: ['read'], paths: ['docs/'], mutates: false }],
    };
    append('RUN_CREATED', null, { workflow });
    const grant = structuredClone(require('./fixtures/execution-grant.valid.json'));
    Object.assign(grant, { run_id: runId, task_id: 'T001', agent_identity: agentIdentity, source_sha: sourceSha,
      model_id: 'fixture/model', runtime_id: 'opencode', tools: ['read'], paths: ['docs/'], approval_ref: null,
      issued_at: new Date(Date.now() - 1000).toISOString(), expires_at: new Date(Date.now() + 60000).toISOString() });
    grant.lease.expires_at = grant.expires_at;
    signedGrant(grant);
    append('GRANT_ISSUED', grant.grant_id, { grant });
    append('TASK_STARTED', grant.grant_id, {}, 'agent:builder');
    const decision = {
      contract_type: 'capability-decision', contract_version: '1.0.0', decision_id: 'DECISION-1234567812345678',
      grant_id: grant.grant_id, allowed: false, reason_code: 'ROUTE_BLOCKED', evaluated_at: new Date().toISOString(),
      policy_version: '1.0.0', route_id: 'aiw-run-opencode', tool: 'read', path: 'docs/example.md',
    };
    runtime.recordCapabilityDecision({ runId, taskId: 'T001', decision });
    const receipt = runtime.makeReceipt({ grant, decision, request: { route_id: decision.route_id, tool: decision.tool, path: decision.path },
      adapterId: 'fixture-runtime', outcome: 'failed', failureCode: 'ROUTE_BLOCKED', startedAt: new Date().toISOString() });
    const record = (value, who = agentIdentity) => producer.recordDispatch({ agentIdentity: who, result: { runtime_receipt: value }, sourceRef: execution });
    assert.throws(() => record(receipt), { code: 'PRODUCER_COMPLETION_UNVERIFIED' }, 'caller receipt without a journal event');
    runtime.recordRuntimeReceipt(receipt);
    assert.throws(() => record({ ...receipt, input_sha256: 'f'.repeat(64) }), { code: 'PRODUCER_COMPLETION_UNVERIFIED' });
    const other = launcher({ agent: 'builder', executionId: `${execution}-other`, source: 'launcher:aiw-run' });
    assert.throws(() => record(receipt, other), { code: 'PRODUCER_COMPLETION_UNVERIFIED' });
    assert.deepEqual(record(receipt), { recorded: false, skipped: true, reason: 'capability-denied' });
    assert.equal(fs.existsSync(producerFile) && fs.readFileSync(producerFile, 'utf8').includes(execution), false);
    const changedRevision = '0'.repeat(40);
    // A second journal remains internally valid, but cannot claim this HEAD.
    const stateRoot = path.join(dir, 'old-revision');
    process.env.AIW_CONTROL_PLANE_STATE_ROOT = stateRoot;
    workflow.source_sha = changedRevision;
    append('RUN_CREATED', null, { workflow });
    grant.source_sha = changedRevision;
    signedGrant(grant);
    append('GRANT_ISSUED', grant.grant_id, { grant });
    append('TASK_STARTED', grant.grant_id, {}, 'agent:builder');
    runtime.recordCapabilityDecision({ runId, taskId: 'T001', decision });
    runtime.recordRuntimeReceipt(receipt);
    assert.throws(() => record(receipt), { code: 'PRODUCER_SUBJECT_MISMATCH' });
  } finally {
    withLock(producerFile, () => {
      if (!fs.existsSync(producerFile)) return;
      const rows = fs.readFileSync(producerFile, 'utf8').split('\n').filter(Boolean).filter((line) => JSON.parse(line).execution_id !== execution);
      if (rows.length) fs.writeFileSync(producerFile, `${rows.join('\n')}\n`);
      else fs.rmSync(producerFile);
    });
    if (previous === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
