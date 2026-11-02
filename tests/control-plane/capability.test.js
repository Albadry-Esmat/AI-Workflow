'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('./trust-fixture');

const dispatcher = require('../../scripts/control-plane/dispatcher');
const broker = require('../../scripts/control-plane/capability-broker');
const identity = require('../../scripts/execution-identity');
const { verifiedGrantInput } = require('./verified-grant-fixture');

const SOURCE_SHA = '0123456789abcdef0123456789abcdef01234567';
const RUN_ID = 'RUN-0123456789ab';
const baseWorkflow = {
  contract_type: 'compiled-workflow', contract_version: '1.0.0',
  workflow_id: 'broker-fixture', workflow_version: '1.0.0', source_sha: SOURCE_SHA,
  created_at: '2026-10-09T00:00:00.000Z',
  tasks: [{ task_id: 'T001', depends_on: [], agent_id: 'planner', model_id: 'provider/model', runtime_id: 'codex', tools: ['read', 'plan'], paths: ['specs/'], mutates: false }],
};
const plannerIdentity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'fixture-execution', source: 'control-plane-test' });

function readGrant(overrides = {}) {
  return dispatcher.issueVerifiedTaskGrant({ ...verifiedGrantInput({ workflow: baseWorkflow, runId: RUN_ID, taskId: 'T001', agentIdentity: plannerIdentity }), ...overrides });
}

test('read-only grants derive authority only from verified reducer state and bind exact model, runtime, identity, SHA, tool and path', async () => {
  assert.equal(dispatcher.issueTaskGrant, undefined);
  assert.equal(broker.issueGrant, undefined);
  const callerIdentity = identity.createLauncherIdentity({ agent: 'builder', executionId: 'caller-selected', source: 'caller' });
  const callerWorkflow = { ...baseWorkflow, tasks: [{ ...baseWorkflow.tasks[0], agent_id: 'builder', model_id: 'attacker/model', runtime_id: 'attacker-runtime' }] };
  const grant = await readGrant({ workflow: callerWorkflow, agentIdentity: callerIdentity, modelResolution: { selected_model_id: 'attacker/model', availability_verified: true, resolution_result: 'resolved' }, runtimeStatus: { id: 'attacker-runtime', installed: true, authenticated: true } });
  assert.equal(grant.agent_identity.agent, 'planner');
  assert.equal(grant.model_id, 'provider/model');
  assert.equal(grant.runtime_id, 'codex');
  const request = { run_id: RUN_ID, task_id: 'T001', source_sha: SOURCE_SHA, model_id: 'provider/model', runtime_id: 'codex', agentIdentity: plannerIdentity, tool: 'read', path: 'specs/001/spec.md' };
  assert.equal(broker.verifyGrant(grant, request).allowed, true);
  assert.throws(() => broker.verifyGrant(grant, { ...request, source_sha: 'f'.repeat(40) }), { code: 'GRANT_BINDING_MISMATCH' });
  assert.throws(() => broker.verifyGrant(grant, request, { now: new Date(grant.expires_at).getTime() + 1 }), { code: 'GRANT_CLOCK_OVERRIDE_DENIED' });
  const expired = await readGrant();
  expired.expires_at = new Date(Date.now() - 1000).toISOString();
  expired.lease.expires_at = expired.expires_at;
  require('./trust-fixture').signedGrant(expired);
  assert.throws(() => broker.verifyGrant(expired, request), { code: 'GRANT_EXPIRED' });
  const expiredLease = await readGrant();
  expiredLease.lease.expires_at = new Date(Date.now() - 1000).toISOString();
  require('./trust-fixture').signedGrant(expiredLease);
  assert.throws(() => broker.verifyGrant(expiredLease, request), { code: 'GRANT_LEASE_EXPIRED' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, model_id: 'provider/other' }), { code: 'GRANT_BINDING_MISMATCH' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, runtime_id: 'other-runtime' }), { code: 'GRANT_BINDING_MISMATCH' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, tool: 'shell' }), { code: 'GRANT_TOOL_DENIED' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, tool: 'network' }), { code: 'GRANT_TOOL_DENIED' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, path: '.env' }), { code: 'GRANT_PATH_DENIED' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, path: 'specs/../../.env' }), { code: 'GRANT_PATH_DENIED' });
  assert.throws(() => broker.verifyGrant(grant, { ...request, path: 'specs/%2e%2e/.env' }), { code: 'GRANT_PATH_DENIED' });
  await assert.rejects(dispatcher.issueVerifiedTaskGrant({ runId: RUN_ID, taskId: 'T001', workflow: baseWorkflow, agentIdentity: plannerIdentity, modelResolution: { selected_model_id: 'provider/model', availability_verified: true }, runtimeStatus: { id: 'codex', installed: true, authenticated: true } }), { code: 'CONTROL_STATE_UNAVAILABLE' });
});

test('grant signatures reject forged claims, identity substitution, and missing trust configuration', async () => {
  const grant = await readGrant();
  const request = { run_id: RUN_ID, task_id: 'T001', source_sha: SOURCE_SHA, model_id: 'provider/model', runtime_id: 'codex', agentIdentity: plannerIdentity, tool: 'read', path: 'specs/001/spec.md' };
  assert.throws(() => broker.verifyGrant({ ...grant, tools: [...grant.tools, 'shell'] }, request), { code: 'SIGNATURE_INVALID' });
  assert.throws(() => broker.verifyGrant({ ...grant, issuer_signature: 'Zm9yZ2Vk' }, request), { code: 'SIGNATURE_INVALID' });
  const substituted = { ...plannerIdentity, execution_id: 'different-execution' };
  assert.throws(() => broker.verifyGrant(grant, { ...request, agentIdentity: substituted }), { code: 'GRANT_IDENTITY_MISMATCH' });
  const trustPath = process.env.AIW_CONTROL_PLANE_TRUST_STORE;
  delete process.env.AIW_CONTROL_PLANE_TRUST_STORE;
  try { assert.throws(() => broker.verifyGrant(grant, request), { code: 'TRUST_STORE_UNAVAILABLE' }); }
  finally { process.env.AIW_CONTROL_PLANE_TRUST_STORE = trustPath; }
});

test('grants are single-use under a persistent consumption ledger', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-grant-ledger-'));
  const previousRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  try {
    const grant = await readGrant();
    const request = { run_id: RUN_ID, task_id: 'T001', source_sha: SOURCE_SHA, model_id: 'provider/model', runtime_id: 'codex', agentIdentity: plannerIdentity, tool: 'read', path: 'specs/001/spec.md' };
    broker.consumeGrant(grant, request);
    assert.throws(() => broker.consumeGrant(grant, request), { code: 'GRANT_ALREADY_CONSUMED' });
  } finally {
    if (previousRoot === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousRoot;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('mutating grants remain denied even when callers supply approval, workflow, identity, model, and runtime claims', async () => {
  const workflow = {
    ...baseWorkflow,
    tasks: [{ task_id: 'T002', depends_on: [], agent_id: 'builder', model_id: 'provider/model', runtime_id: 'codex', tools: ['write'], paths: ['src/control-plane.js'], mutates: true, gate_ids: ['implementation'] }],
  };
  const builderIdentity = identity.createLauncherIdentity({ agent: 'builder', executionId: 'fixture-write', source: 'control-plane-test' });
  const input = verifiedGrantInput({ workflow, runId: RUN_ID, taskId: 'T002', agentIdentity: builderIdentity });
  const unsafeWorkflow = structuredClone(workflow);
  unsafeWorkflow.tasks[0].paths = ['src/../.env'];
  await assert.rejects(dispatcher.issueVerifiedTaskGrant({ ...input, workflow: unsafeWorkflow, agentIdentity: plannerIdentity, modelResolution: { selected_model_id: 'attacker/model', availability_verified: true }, runtimeStatus: { id: 'attacker-runtime', installed: true, authenticated: true }, approvalToken: 'caller-approval', approvalThreadId: 'caller-thread' }), { code: 'GRANT_APPROVAL_REQUIRED' });
});
