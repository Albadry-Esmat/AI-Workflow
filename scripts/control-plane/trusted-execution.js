'use strict';

// R2/R3 provider-neutral integration seam. Production callers must supply
// external verifier and replay-state adapters; fixture adapters are test-only.
const crypto = require('node:crypto');
const contracts = require('./trust-provider-contracts');

function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function provider(adapter, method, code) {
  if (!adapter || typeof adapter !== 'object' || typeof adapter.provider_id !== 'string' || !adapter.provider_id || typeof adapter[method] !== 'function') {
    fail(code, `required ${method} provider is unavailable`);
  }
  return adapter;
}

async function consumeUnique(adapter, { kind, issuer_id, nonce, execution_id }) {
  const store = provider(adapter, 'consume', 'TRUST_REPLAY_STATE_UNAVAILABLE');
  let result;
  try { result = await store.consume({ kind, issuer_id, nonce, execution_id }); }
  catch (error) { if (error?.code) throw error; fail('TRUST_REPLAY_STATE_UNAVAILABLE', 'replay-state provider did not respond'); }
  if (!result || result.consumed !== true || result.provider_id !== store.provider_id) fail('TRUST_EVIDENCE_REPLAYED', `${kind} nonce was already used or was not durably consumed`);
  return result;
}

function modelProvider(modelId) { return typeof modelId === 'string' ? modelId.split('/')[0] : ''; }
function hashScope(scope) {
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
    return value;
  }
  return crypto.createHash('sha256').update(JSON.stringify(stable(scope || {}))).digest('hex');
}

async function verifyGrantProvenance({ verifier, nonceStore, launcher, modelRuntime, run_id, task_id, task, workflow, agentIdentity }) {
  if (!task || !workflow || !agentIdentity) fail('GRANT_PROVENANCE_REQUIRED', 'reducer-owned task, workflow, and identity are required');
  const launcherResult = await contracts.verifyEvidence({ verifier, kind: 'launcher', evidence: launcher, expected: {
    run_id, task_id, agent_id: task.agent_id, agent_role: agentIdentity.role, source_sha: workflow.source_sha,
  } });
  if (launcherResult.evidence.execution_id !== agentIdentity.execution_id || launcherResult.evidence.agent_id !== agentIdentity.agent) {
    fail('GRANT_PROVENANCE_MISMATCH', 'launcher attestation does not bind the canonical execution identity');
  }
  const runtimeResult = await contracts.verifyEvidence({ verifier, kind: 'modelRuntime', evidence: modelRuntime, expected: {
    run_id, task_id, execution_id: launcherResult.evidence.execution_id, model_id: task.model_id,
    provider_id: modelProvider(task.model_id), runtime_id: task.runtime_id, source_sha: workflow.source_sha,
  } });
  await consumeUnique(nonceStore, { kind: 'launcher', issuer_id: launcherResult.evidence.issuer_id, nonce: launcherResult.evidence.nonce, execution_id: launcherResult.evidence.execution_id });
  await consumeUnique(nonceStore, { kind: 'modelRuntime', issuer_id: runtimeResult.evidence.issuer_id, nonce: runtimeResult.evidence.nonce, execution_id: runtimeResult.evidence.execution_id });
  return { launcher: launcherResult, model_runtime: runtimeResult };
}

async function verifyApproval({ verifier, nonceStore, evidence, expected }) {
  const result = await contracts.verifyEvidence({ verifier, kind: 'approval', evidence, expected });
  await consumeUnique(nonceStore, { kind: 'approval', issuer_id: result.evidence.provider_id, nonce: result.evidence.assertion_id, execution_id: result.evidence.execution_id });
  return { result, evidence_digest: crypto.createHash('sha256').update(JSON.stringify(result.evidence)).digest('hex') };
}

module.exports = { verifyGrantProvenance, verifyApproval, hashScope };
