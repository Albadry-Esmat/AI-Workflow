'use strict';

// Test-only verifier and evidence factory. It exercises the same contract and
// replay interfaces production adapters must satisfy; it is never imported by
// runtime code.
const crypto = require('node:crypto');

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function verifiedApproval({ gateId, gateClass, subjectKind, subjectHashAlgorithm, subjectHash, executionId, subject = 'alice' }) {
  const expectedLength = subjectHashAlgorithm === 'sha1' ? 40 : subjectHashAlgorithm === 'sha256' ? 64 : 0;
  if (!expectedLength || !new RegExp(`^[0-9a-f]{${expectedLength}}$`, 'i').test(subjectHash || '')) {
    throw new Error('fixture requires an explicit SHA-1 or SHA-256 algorithm with an exact-length digest');
  }
  const seed = digest([gateId, gateClass, subjectHash, executionId, subject].join(':'));
  return {
    contract_type: 'verified-approval', contract_version: '1.0.0',
    approval_id: `APR-${seed.slice(0, 16)}`,
    provider_id: 'test-cognito', issuer: 'https://test.auth.example.invalid',
    subject, groups: ['aiw-approvers'], authentication_context: ['test-webauthn'],
    assertion_id: `test-assertion-${seed}`,
    gate_id: gateId, gate_class: gateClass, execution_id: executionId,
    subject_kind: subjectKind, subject_hash_algorithm: subjectHashAlgorithm, subject_hash: subjectHash, scope_hash: digest('{}'),
    decision: 'approve', issued_at: '2030-01-01T00:00:00.000Z',
    expires_at: '2030-01-01T00:05:00.000Z', signature: 'dGVzdC1zaWduYXR1cmU=',
  };
}

function approvalVerifier() {
  return {
    provider_id: 'test-cognito-verifier',
    async verify() {
      return { verified: true, provider_id: 'test-cognito-verifier', verification_id: 'test-verification-001', verified_at: '2030-01-01T00:00:01.000Z' };
    },
  };
}

function nonceStore() {
  const used = new Set();
  return {
    provider_id: 'test-nonce-store',
    async consume({ kind, issuer_id, nonce, execution_id }) {
      const key = `${kind}:${issuer_id}:${nonce}:${execution_id}`;
      if (used.has(key)) return { consumed: false, provider_id: 'test-nonce-store' };
      used.add(key);
      return { consumed: true, provider_id: 'test-nonce-store' };
    },
  };
}

async function recordVerified(gateDecisions, input) {
  return gateDecisions.recordVerified({
    ...input,
    approvalEvidence: verifiedApproval({ gateId: input.gate_id, gateClass: input.gate_class, subjectKind: input.subject_kind, subjectHashAlgorithm: input.subject_hash_algorithm, subjectHash: input.subject_hash, executionId: input.execution_id, subject: input.principal.id }),
    approvalVerifier: approvalVerifier(),
    nonceStore: nonceStore(),
  });
}

module.exports = { approvalVerifier, nonceStore, recordVerified, verifiedApproval };
