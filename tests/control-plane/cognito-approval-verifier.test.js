'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const contracts = require('../../scripts/control-plane/trust-provider-contracts');
const { createCognitoApprovalVerifier } = require('../../scripts/control-plane/cognito-approval-verifier');

const NOW = Date.parse('2030-01-01T00:02:00.000Z');
const ISSUER = 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_fixture';
const CLIENT_ID = 'fixture-client-id';
const JTI = 'assertion-cognito-fixture-0001';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'cognito-fixture-key', use: 'sig', alg: 'RS256' };

function base64url(value) { return Buffer.from(value).toString('base64url'); }

function signedToken(overrides = {}, headerOverrides = {}) {
  const header = { alg: 'RS256', typ: 'JWT', kid: 'cognito-fixture-key', ...headerOverrides };
  const payload = {
    iss: ISSUER,
    aud: CLIENT_ID,
    token_use: 'id',
    sub: 'approver-001',
    jti: JTI,
    iat: Math.floor((NOW - 30_000) / 1000),
    auth_time: Math.floor((NOW - 45_000) / 1000),
    exp: Math.floor((NOW + 120_000) / 1000),
    'cognito:groups': ['aiw-approvers'],
    amr: ['webauthn'],
    ...overrides,
  };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
  return `${signingInput}.${signature}`;
}

function evidence(overrides = {}) {
  return {
    contract_type: 'verified-approval',
    contract_version: '1.0.0',
    approval_id: 'APR-0123456789abcdef',
    provider_id: 'amazon-cognito-user-pool',
    issuer: ISSUER,
    subject: 'approver-001',
    groups: ['aiw-approvers'],
    authentication_context: ['webauthn'],
    assertion_id: JTI,
    gate_id: 'release',
    gate_class: 'release',
    execution_id: 'exec-cognito-001',
    subject_kind: 'artifact',
    subject_hash_algorithm: 'sha256',
    subject_hash: 'a'.repeat(64),
    scope_hash: 'b'.repeat(64),
    decision: 'approve',
    issued_at: '2030-01-01T00:01:30.000Z',
    expires_at: '2030-01-01T00:03:00.000Z',
    signature: 'c2lnbmF0dXJl',
    ...overrides,
  };
}

function verifier({ token = signedToken(), payloadOverrides, headerOverrides, config = {}, signatureResult = {} } = {}) {
  return createCognitoApprovalVerifier({
    issuer: ISSUER,
    clientId: CLIENT_ID,
    allowedGroups: ['aiw-approvers'],
    requiredAuthenticationContext: ['webauthn'],
    now: () => NOW,
    getJwks: async () => ({ keys: [publicJwk] }),
    resolveToken: async () => token || signedToken(payloadOverrides, headerOverrides),
    verifyApprovalSignature: async () => ({ verified: true, verification_id: 'kms-envelope-check-001', provider_id: 'fixture-kms' }),
    ...config,
  });
}

const EXPECTED = {
  gate_id: 'release', gate_class: 'release', execution_id: 'exec-cognito-001',
  subject_kind: 'artifact', subject_hash_algorithm: 'sha256', subject_hash: 'a'.repeat(64),
  scope_hash: 'b'.repeat(64), decision: 'approve',
};

test('Cognito ID token and exact signed approval envelope verify through the R1 provider contract', async () => {
  const approvalVerifier = createCognitoApprovalVerifier({
    issuer: ISSUER,
    clientId: CLIENT_ID,
    allowedGroups: ['aiw-approvers'],
    requiredAuthenticationContext: ['webauthn'],
    now: () => NOW,
    getJwks: async () => ({ keys: [publicJwk] }),
    resolveToken: async ({ assertion_id }) => assertion_id === JTI ? signedToken() : null,
    verifyApprovalSignature: async ({ evidence: approval, expected }) => {
      assert.equal(approval.approval_id, 'APR-0123456789abcdef');
      assert.deepEqual(expected, EXPECTED);
      return { verified: true, verification_id: 'kms-envelope-check-001', provider_id: 'fixture-kms' };
    },
  });
  const result = await contracts.verifyEvidence({ verifier: approvalVerifier, kind: 'approval', evidence: evidence(), expected: EXPECTED });
  assert.equal(result.verification.verified, true);
  assert.equal(result.verification.provider_id, 'amazon-cognito-user-pool');
  assert.equal(result.verification.subject, 'approver-001');
  assert.deepEqual(result.verification.authentication_context, ['webauthn']);
});

test('Cognito verifier fails closed when token, JWKS, or signed approval verifier is unavailable', async () => {
  assert.throws(() => createCognitoApprovalVerifier({ issuer: ISSUER, clientId: CLIENT_ID,
    allowedGroups: ['aiw-approvers'], requiredAuthenticationContext: ['webauthn'] }), { code: 'TRUST_PROVIDER_UNAVAILABLE' });
  const noJwks = createCognitoApprovalVerifier({ issuer: ISSUER, clientId: CLIENT_ID,
    allowedGroups: ['aiw-approvers'], requiredAuthenticationContext: ['webauthn'],
    now: () => NOW, getJwks: async () => { throw new Error('offline'); }, resolveToken: async () => signedToken(),
    verifyApprovalSignature: async () => ({ verified: true, verification_id: 'sig-1' }) });
  await assert.rejects(contracts.verifyEvidence({ verifier: noJwks, kind: 'approval', evidence: evidence(), expected: EXPECTED }), { code: 'COGNITO_JWKS_UNAVAILABLE' });
  const noEnvelopeSignature = createCognitoApprovalVerifier({ issuer: ISSUER, clientId: CLIENT_ID,
    allowedGroups: ['aiw-approvers'], requiredAuthenticationContext: ['webauthn'], now: () => NOW,
    getJwks: async () => ({ keys: [publicJwk] }), resolveToken: async () => signedToken(),
    verifyApprovalSignature: async () => ({ verified: false, verification_id: 'sig-denied' }) });
  await assert.rejects(contracts.verifyEvidence({ verifier: noEnvelopeSignature, kind: 'approval', evidence: evidence(), expected: EXPECTED }), { code: 'APPROVAL_SIGNATURE_UNVERIFIED' });
});

test('Cognito verifier rejects malformed, forged, wrong-algorithm, and unknown-key tokens', async (t) => {
  const cases = [
    ['malformed token', 'not.a.jwt', {}, {}, 'COGNITO_TOKEN_INVALID'],
    ['forged signature', (() => { const valid = signedToken().split('.'); const signature = valid[2]; valid[2] = `${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`; return valid.join('.'); })(), {}, {}, 'COGNITO_SIGNATURE_INVALID'],
    ['wrong algorithm', signedToken({}, { alg: 'none' }), {}, {}, 'COGNITO_ALGORITHM_INVALID'],
    ['unknown key', signedToken({}, { kid: 'unknown-key' }), {}, {}, 'COGNITO_KEY_UNKNOWN'],
  ];
  for (const [name, token, , , code] of cases) {
    await t.test(name, async () => {
      const adapter = verifier({ token });
      await assert.rejects(contracts.verifyEvidence({ verifier: adapter, kind: 'approval', evidence: evidence(), expected: EXPECTED }), { code });
    });
  }
});

test('Cognito verifier enforces issuer, audience, token use, token age, authentication age, groups, and auth context', async (t) => {
  const cases = [
    ['issuer', { iss: 'https://evil.example' }, {}, 'COGNITO_ISSUER_INVALID'],
    ['audience', { aud: 'other-client' }, {}, 'COGNITO_AUDIENCE_INVALID'],
    ['token use', { token_use: 'access' }, {}, 'COGNITO_AUDIENCE_INVALID'],
    ['expiry', { exp: Math.floor((NOW - 61_000) / 1000) }, {}, 'COGNITO_TOKEN_EXPIRED'],
    ['future issuance', { iat: Math.floor((NOW + 61_000) / 1000) }, {}, 'COGNITO_TIME_INVALID'],
    ['stale token', { iat: Math.floor((NOW - 2_000_000) / 1000) }, {}, 'COGNITO_TOKEN_TOO_OLD'],
    ['stale authentication', { auth_time: Math.floor((NOW - 600_000) / 1000) }, {}, 'COGNITO_AUTH_TOO_OLD'],
    ['ineligible group', { 'cognito:groups': ['observers'] }, {}, 'COGNITO_GROUP_DENIED'],
    ['missing required auth context', { amr: ['pwd'] }, {}, 'COGNITO_AUTH_CONTEXT_DENIED'],
  ];
  for (const [name, payload, evidenceOverrides, code] of cases) {
    await t.test(name, async () => {
      const adapter = verifier({ token: signedToken(payload) });
      await assert.rejects(contracts.verifyEvidence({ verifier: adapter, kind: 'approval', evidence: evidence(evidenceOverrides), expected: EXPECTED }), { code });
    });
  }
});

test('Cognito verifier binds token subject, jti, groups, authentication context, and evidence lifetime', async (t) => {
  const cases = [
    ['subject', signedToken({ sub: 'other-user' }), {}, 'COGNITO_SUBJECT_MISMATCH'],
    ['assertion id', signedToken({ jti: 'different-assertion-id' }), {}, 'COGNITO_ASSERTION_ID_MISMATCH'],
    ['groups', signedToken(), { groups: ['other-group'] }, 'COGNITO_EVIDENCE_MISMATCH'],
    ['authentication context', signedToken(), { authentication_context: ['pwd'] }, 'COGNITO_EVIDENCE_MISMATCH'],
    ['approval expiry beyond token', signedToken(), { expires_at: '2030-01-01T00:05:00.000Z' }, 'COGNITO_EVIDENCE_TIME_INVALID'],
  ];
  for (const [name, token, evidenceOverrides, code] of cases) {
    await t.test(name, async () => {
      const adapter = verifier({ token });
      await assert.rejects(contracts.verifyEvidence({ verifier: adapter, kind: 'approval', evidence: evidence(evidenceOverrides), expected: EXPECTED }), { code });
    });
  }
});

test('Cognito verifier rejects mismatched evidence bindings before external signature verification', async () => {
  let signatureChecks = 0;
  const adapter = createCognitoApprovalVerifier({
    issuer: ISSUER, clientId: CLIENT_ID, allowedGroups: ['aiw-approvers'], requiredAuthenticationContext: ['webauthn'],
    now: () => NOW, getJwks: async () => ({ keys: [publicJwk] }), resolveToken: async () => signedToken(),
    verifyApprovalSignature: async () => { signatureChecks += 1; return { verified: true, verification_id: 'sig-1' }; },
  });
  await assert.rejects(contracts.verifyEvidence({ verifier: adapter, kind: 'approval', evidence: evidence(), expected: { ...EXPECTED, gate_id: 'deploy' } }), { code: 'TRUST_BINDING_MISMATCH' });
  assert.equal(signatureChecks, 0);
});
