'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./trust-fixture');
const dispatcher = require('../../scripts/control-plane/dispatcher');
const runtime = require('../../scripts/control-plane/agent-runtime');
const identity = require('../../scripts/execution-identity');
const { evaluate } = require('../../scripts/separation-of-duties');
const { verifiedGrantInput } = require('./verified-grant-fixture');

const SOURCE_SHA = '0123456789abcdef0123456789abcdef01234567';
const RUN_ID = 'RUN-0123456789ab';

function denialAuditFailedWith(code) {
  return (error) => error.code === 'RUNTIME_DENIAL_AUDIT_FAILED' && error.cause?.code === code;
}

function workflowFor(tool, targetPath) {
  return {
    contract_type: 'compiled-workflow', contract_version: '1.0.0', workflow_id: 'runtime-fixture', workflow_version: '1.0.0',
    source_sha: SOURCE_SHA, created_at: '2026-10-09T00:00:00.000Z',
    tasks: [{ task_id: 'T001', depends_on: [], agent_id: 'planner', model_id: 'provider/model', runtime_id: 'codex', tools: [tool], paths: [targetPath], mutates: false }],
  };
}

function issueReadGrant(workflow, agentIdentity) {
  return dispatcher.issueVerifiedTaskGrant(verifiedGrantInput({ workflow, runId: RUN_ID, taskId: 'T001', agentIdentity }));
}

test('runtime rejects caller-supplied adapters before they can execute', async () => {
  const agentIdentity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'runtime-read', source: 'control-plane-test' });
  const grant = await issueReadGrant(workflowFor('read', 'docs/'), agentIdentity);
  let calls = 0;
  await assert.rejects(runtime.invoke({
    grant,
    request: { run_id: RUN_ID, task_id: 'T001', source_sha: SOURCE_SHA, model_id: 'provider/model', runtime_id: 'codex', agentIdentity, tool: 'read', path: 'docs/overview.md' },
    adapter: { id: 'codex-adapter', tools: ['read'], execute: async () => { calls += 1; return { evidence_refs: [] }; } },
  }), denialAuditFailedWith('RUNTIME_ADAPTER_UNTRUSTED'));
  assert.equal(calls, 0);
});

test('runtime never treats a caller-supplied policy-denied request as authority', async () => {
  const agentIdentity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'runtime-deny', source: 'control-plane-test' });
  const grant = await issueReadGrant(workflowFor('read', '.env'), agentIdentity);
  let calls = 0;
  await assert.rejects(runtime.invoke({
    grant,
    request: { run_id: RUN_ID, task_id: 'T001', source_sha: SOURCE_SHA, model_id: 'provider/model', runtime_id: 'codex', agentIdentity, tool: 'read', path: '.env' },
    adapter: { id: 'codex-adapter', tools: ['read'], execute: async () => { calls += 1; } },
  }), denialAuditFailedWith('RUNTIME_ADAPTER_UNTRUSTED'));
  assert.equal(calls, 0);
});

test('runtime rejects a caller-selected authorization clock before adapter execution', async () => {
  const agentIdentity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'runtime-clock', source: 'control-plane-test' });
  const grant = await issueReadGrant(workflowFor('read', 'docs/'), agentIdentity);
  let calls = 0;
  await assert.rejects(runtime.invoke({
    grant,
    request: { run_id: RUN_ID, task_id: 'T001', source_sha: SOURCE_SHA, model_id: 'provider/model', runtime_id: 'codex', agentIdentity, tool: 'read', path: 'docs/overview.md' },
    adapter: { id: 'codex-adapter', tools: ['read'], execute: async () => { calls += 1; } },
    now: Date.now() + 60_000,
  }), denialAuditFailedWith('GRANT_CLOCK_OVERRIDE_DENIED'));
  assert.equal(calls, 0);
});

test('SoD fixtures reject producer self-review and allow independent reviewer and gatekeeper', () => {
  const producer = { type: 'agent', id: 'builder' };
  const review = { reviewer_identity: identity.createLauncherIdentity({ agent: 'builder', executionId: 'review-1', source: 'control-plane-test' }), subject_hash: 'sha256:subject', execution_id: 'review-1', outcome: 'approve' };
  const sameActor = evaluate({ subjectHash: 'sha256:subject', producers: [{ principal: producer }], reviewer: review, gatePrincipal: { type: 'agent', id: 'gatekeeper' }, gateRole: 'gatekeeper' });
  assert.equal(sameActor.allowed, false);
  assert.ok(sameActor.codes.includes('SOD_PRODUCER_EQUALS_REVIEWER'));
  const independent = evaluate({
    subjectHash: 'sha256:subject', producers: [{ principal: producer }],
    reviewer: { ...review, reviewer_identity: identity.createLauncherIdentity({ agent: 'reviewer', executionId: 'review-2', source: 'control-plane-test' }) },
    gatePrincipal: { type: 'agent', id: 'gatekeeper' }, gateRole: 'gatekeeper',
  });
  assert.equal(independent.allowed, true);
});
