'use strict';

// Test-only adapters for the R2 boundary. They deliberately implement the
// external verifier, replay store, and reducer-owned state contracts instead
// of recreating a caller-claim issuance path.
const crypto = require('node:crypto');

const HASH = 'a'.repeat(64);
const ISSUED_AT = '2030-01-01T00:00:00.000Z';
const EXPIRES_AT = '2030-01-01T00:05:00.000Z';

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function verifier() {
  return {
    provider_id: 'fixture-verifier',
    async verify() {
      return { verified: true, provider_id: 'fixture-verifier', verification_id: 'verify-fixture', verified_at: ISSUED_AT };
    },
  };
}

function nonceStore() {
  const used = new Set();
  return {
    provider_id: 'fixture-nonces',
    async consume({ kind, issuer_id, nonce, execution_id }) {
      const key = `${kind}:${issuer_id}:${nonce}:${execution_id}`;
      if (used.has(key)) return { consumed: false, provider_id: 'fixture-nonces' };
      used.add(key);
      return { consumed: true, provider_id: 'fixture-nonces' };
    },
  };
}

function verifiedGrantInput({ workflow, runId, taskId, agentIdentity, controlState = null }) {
  const task = workflow.tasks.find((entry) => entry.task_id === taskId);
  if (!task) throw new Error(`missing fixture task ${taskId}`);
  const seed = digest(`${runId}:${taskId}:${agentIdentity.execution_id}`);
  return {
    runId,
    taskId,
    controlState: controlState || {
      provider_id: 'fixture-control-state',
      async resolveRunTask() {
        return { provider_id: 'fixture-control-state', workflow, agent_identity: agentIdentity };
      },
    },
    verifier: verifier(),
    nonceStore: nonceStore(),
    launcherAttestation: {
      contract_type: 'launcher-attestation', contract_version: '1.0.0',
      attestation_id: `LAT-${seed.slice(0, 16)}`, issuer_id: 'fixture-launcher', issuer_key_id: 'fixture-key',
      run_id: runId, task_id: taskId, execution_id: agentIdentity.execution_id,
      agent_id: task.agent_id, agent_role: agentIdentity.role, source_sha: workflow.source_sha,
      workflow_hash: HASH, issued_at: ISSUED_AT, expires_at: EXPIRES_AT,
      nonce: `launcher-${seed.slice(0, 24)}`, signature: 'c2lnbmF0dXJl',
    },
    modelRuntimeAttestation: {
      contract_type: 'model-runtime-attestation', contract_version: '1.0.0',
      attestation_id: `MRA-${seed.slice(0, 16)}`, issuer_id: 'fixture-runtime', issuer_key_id: 'fixture-key',
      run_id: runId, task_id: taskId, execution_id: agentIdentity.execution_id,
      model_id: task.model_id, provider_id: task.model_id.split('/')[0], runtime_id: task.runtime_id,
      runtime_instance_id: 'fixture-runner-001', runtime_image_digest: `sha256:${HASH}`,
      capabilities: [...task.tools], source_sha: workflow.source_sha,
      issued_at: ISSUED_AT, expires_at: EXPIRES_AT,
      nonce: `runtime-${seed.slice(0, 24)}`, signature: 'c2lnbmF0dXJl',
    },
  };
}

module.exports = { HASH, verifier, nonceStore, verifiedGrantInput };
