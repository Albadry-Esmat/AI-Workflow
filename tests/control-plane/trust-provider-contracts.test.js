'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const contracts = require('../../scripts/control-plane/trust-provider-contracts');

const SHA = '0123456789abcdef0123456789abcdef01234567';
const HASH = 'a'.repeat(64);
const NOW = '2030-01-01T00:00:00.000Z';
const LATER = '2030-01-01T00:05:00.000Z';
const NONCE = 'nonce-for-contract-fixture-1234';

function evidence(kind) {
  const common = { contract_version: '1.0.0', issued_at: NOW, expires_at: LATER, signature: 'c2lnbmF0dXJl' };
  switch (kind) {
    case 'launcher': return { ...common, contract_type: 'launcher-attestation', attestation_id: 'LAT-0123456789abcdef', issuer_id: 'github-actions', issuer_key_id: 'kms-launcher', run_id: 'RUN-0123456789ab', task_id: 'T001', execution_id: 'exec-001', agent_id: 'planner', agent_role: 'planner', source_sha: SHA, workflow_hash: HASH, nonce: NONCE };
    case 'modelRuntime': return { ...common, contract_type: 'model-runtime-attestation', attestation_id: 'MRA-0123456789abcdef', issuer_id: 'runtime-attestor', issuer_key_id: 'kms-runtime', run_id: 'RUN-0123456789ab', task_id: 'T001', execution_id: 'exec-001', model_id: 'openai/codex', provider_id: 'openai', runtime_id: 'codex', runtime_instance_id: 'runner-001', runtime_image_digest: `sha256:${HASH}`, capabilities: ['read', 'plan'], source_sha: SHA, nonce: NONCE };
    case 'approval': return { ...common, contract_type: 'verified-approval', approval_id: 'APR-0123456789abcdef', provider_id: 'cognito', issuer: 'https://example.auth.us-east-1.amazoncognito.com', subject: 'user-001', groups: ['aiw-approvers'], authentication_context: ['webauthn'], assertion_id: 'assertion-fixture-0001', gate_id: 'release', gate_class: 'release', execution_id: 'exec-001', subject_kind: 'repo_head', subject_hash_algorithm: 'sha256', subject_hash: HASH, scope_hash: HASH, decision: 'approve' };
    case 'journalHead': return { contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: 'JHA-0123456789abcdef', run_id: 'RUN-0123456789ab', sequence: 2, event_hash: HASH, revision: 3, authority_id: 'dynamodb-control-state', issuer_key_id: 'kms-journal', recorded_at: NOW, signature: 'c2lnbmF0dXJl' };
    case 'consumption': return { contract_type: 'consumption-record', contract_version: '1.0.0', consumption_id: 'CON-0123456789abcdef', resource_type: 'execution-grant', resource_id: 'GRANT-0123456789abcdef', run_id: 'RUN-0123456789ab', execution_id: 'exec-001', scope_hash: HASH, revision: 1, authority_id: 'dynamodb-control-state', consumed_at: NOW };
    case 'adapter': return { ...common, contract_type: 'adapter-registration', registration_id: 'ADR-0123456789abcdef', adapter_id: 'codex-container', adapter_version: '1.0.0', publisher_id: 'aiw-runtime', image_digest: `sha256:${HASH}`, tools: ['read', 'plan'], sandbox_profile: 'docker-locked-down-v1', workspace_policy: 'canonical-no-follow-v1', issuer_key_id: 'kms-adapter' };
    case 'checkpoint': return { ...common, contract_type: 'checkpoint-proof', checkpoint_id: 'CKP-0123456789abcdef', issuer_id: 'checkpoint-authority', issuer_key_id: 'kms-checkpoint', run_id: 'RUN-0123456789ab', task_id: 'T001', source_sha: SHA, journal_sequence: 2, journal_head_hash: HASH, remaining_budget: { attempts_remaining: 2, token_limit_remaining: 1000 }, evidence_sha256: HASH, nonce: NONCE };
    default: throw new Error(`unexpected ${kind}`);
  }
}

test('every R1 trust contract accepts its complete provider-neutral fixture', () => {
  for (const kind of Object.keys(contracts.DEFINITIONS)) {
    assert.equal(contracts.parseEvidence(kind, evidence(kind)).contract_type, contracts.DEFINITIONS[kind].type);
  }
});

test('approval evidence binds either exact Git SHA-1 or SHA-256 subject digests', () => {
  const sha1Approval = evidence('approval');
  sha1Approval.subject_hash_algorithm = 'sha1';
  sha1Approval.subject_hash = SHA;
  assert.equal(contracts.parseEvidence('approval', sha1Approval).subject_hash, SHA);
  const algorithmMismatch = { ...sha1Approval, subject_hash_algorithm: 'sha256' };
  assert.throws(() => contracts.parseEvidence('approval', algorithmMismatch), { code: 'TRUST_CONTRACT_INVALID' });
  const malformed = evidence('approval');
  malformed.subject_hash = 'a'.repeat(41);
  assert.throws(() => contracts.parseEvidence('approval', malformed), { code: 'TRUST_CONTRACT_INVALID' });
  const wrongKind = { ...sha1Approval, subject_kind: 'artifact' };
  assert.throws(() => contracts.parseEvidence('approval', wrongKind), { code: 'TRUST_CONTRACT_INVALID' });
});

test('schema and time failures fail closed before a verifier is called', async () => {
  const malformed = evidence('launcher');
  delete malformed.nonce;
  assert.throws(() => contracts.parseEvidence('launcher', malformed), { code: 'TRUST_CONTRACT_INVALID' });
  const expired = evidence('approval');
  expired.expires_at = NOW;
  assert.throws(() => contracts.parseEvidence('approval', expired), { code: 'TRUST_CONTRACT_TIME_INVALID' });
  await assert.rejects(contracts.verifyEvidence({ kind: 'launcher', evidence: evidence('launcher') }), { code: 'TRUST_PROVIDER_UNAVAILABLE' });
});

test('verification requires an adapter decision and exact expected bindings', async () => {
  const verifier = { provider_id: 'fixture-verifier', verify: async () => ({ verified: true, provider_id: 'fixture-verifier', verification_id: 'verify-001', verified_at: NOW }) };
  const result = await contracts.verifyEvidence({ verifier, kind: 'launcher', evidence: evidence('launcher'), expected: { run_id: 'RUN-0123456789ab', agent_role: 'planner' } });
  assert.equal(result.verification.provider_id, 'fixture-verifier');
  await assert.rejects(contracts.verifyEvidence({ verifier, kind: 'launcher', evidence: evidence('launcher'), expected: { agent_role: 'reviewer' } }), { code: 'TRUST_BINDING_MISMATCH' });
  const unverified = { provider_id: 'fixture-verifier', verify: async () => ({ verified: false, provider_id: 'fixture-verifier', verification_id: 'verify-002', verified_at: NOW }) };
  await assert.rejects(contracts.verifyEvidence({ verifier: unverified, kind: 'launcher', evidence: evidence('launcher') }), { code: 'TRUST_EVIDENCE_UNVERIFIED' });
});
