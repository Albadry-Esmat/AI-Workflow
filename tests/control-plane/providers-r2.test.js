'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { canonical } = require('../../scripts/control-plane/compiler');
const { createGitHubOidcVerifier, ISSUER, JWKS_URL } = require('../../scripts/control-plane/providers/github-oidc');
const { createAwsKmsEd25519Provider, createKmsJournalAnchorSigner, SIGNING_ALGORITHM } = require('../../scripts/control-plane/providers/aws-kms-ed25519');

const NOW = 1_800_000_000_000;
const RSA = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ED = crypto.generateKeyPairSync('ed25519');
const ROOT = crypto.generateKeyPairSync('ed25519');
const rsaJwk = RSA.publicKey.export({ format: 'jwk' });
const jwks = { keys: [{ ...rsaJwk, kid: 'gh-key-1', alg: 'RS256', use: 'sig' }] };

const oidcConfig = Object.freeze({
  enabled: true,
  issuer: ISSUER,
  audience: 'sts.amazonaws.com',
  subject: 'repo:example/ai-workflow:environment:phase2-nonprod',
  repository: 'example/ai-workflow',
  repositoryId: '123456789',
  workflowRef: 'example/ai-workflow/.github/workflows/trusted-launcher.yml@refs/heads/main',
  workflowSha: 'a'.repeat(40),
  environment: 'phase2-nonprod',
  issuerId: 'github-actions-phase2-nonprod',
  maxAgeSeconds: 300,
  clockSkewSeconds: 0,
});

function compact(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }

function makeJwt(claimChanges = {}, options = {}) {
  const now = Math.floor(NOW / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: options.kid || 'gh-key-1' };
  const claims = {
    iss: ISSUER,
    aud: oidcConfig.audience,
    sub: oidcConfig.subject,
    repository: oidcConfig.repository,
    repository_id: oidcConfig.repositoryId,
    workflow_ref: oidcConfig.workflowRef,
    workflow_sha: oidcConfig.workflowSha,
    environment: oidcConfig.environment,
    sha: 'b'.repeat(40),
    run_id: '987654321',
    run_attempt: '2',
    iat: now - 30,
    exp: now + 120,
    ...claimChanges,
  };
  const input = `${compact(header)}.${compact(claims)}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(input), RSA.privateKey).toString('base64url');
  return options.tamper ? `${input}.${compact({ forged: true })}` : `${input}.${signature}`;
}

function makeVerifier(fetchImpl) {
  return createGitHubOidcVerifier({ config: oidcConfig, fetch: fetchImpl, clock: () => NOW });
}

function signedRegistry({ status = 'active', purpose = 'launcher', corrupt = false } = {}) {
  const payload = {
    registry_version: 1,
    keys: {
      'kms-launcher-01': {
        key_id: 'kms-launcher-01',
        algorithm: 'Ed25519',
        public_key_pem: ED.publicKey.export({ type: 'spki', format: 'pem' }),
        issuer_id: 'github-actions-phase2-nonprod',
        purposes: [purpose],
        status,
      },
    },
  };
  const signature = crypto.sign(null, Buffer.from(canonical(payload)), ROOT.privateKey);
  if (corrupt) signature[0] ^= 0xff;
  return {
    payload,
    signature: signature.toString('base64'),
    root: ROOT.publicKey.export({ type: 'spki', format: 'pem' }),
  };
}

function kmsProvider(registry = signedRegistry(), { invalidSignature = false } = {}) {
  const calls = [];
  const provider = createAwsKmsEd25519Provider({
    enabled: true,
    keyId: 'kms-launcher-01',
    registryEnvelope: { payload: registry.payload, signature: registry.signature },
    registryRootPublicKeyPem: registry.root,
    kms: {
      async sign(input) {
        calls.push(input);
        return { Signature: invalidSignature ? Buffer.alloc(64) : crypto.sign(null, input.Message, ED.privateKey) };
      },
    },
  });
  return { provider, calls };
}

function launcherEvidence() {
  return {
    contract_type: 'launcher-attestation',
    contract_version: '1.0.0',
    attestation_id: 'LAT-0123456789abcdef',
    issuer_id: 'github-actions-phase2-nonprod',
    issuer_key_id: 'kms-launcher-01',
    run_id: 'RUN-0123456789ab',
    task_id: 'T001',
    execution_id: '123456789:987654321:2',
    agent_id: 'planner',
    agent_role: 'planner',
    source_sha: 'b'.repeat(40),
    workflow_hash: 'c'.repeat(64),
    issued_at: '2027-01-15T08:00:00.000Z',
    expires_at: '2027-01-15T08:05:00.000Z',
    nonce: 'launcher-nonce-0123456789',
    signature: 'AA==',
  };
}

test('GitHub OIDC verifies signature and binds exact repository, workflow, environment, audience, and execution', async () => {
  let requestedUrl;
  const verifier = makeVerifier(async (url, options) => {
    requestedUrl = url;
    assert.equal(options.redirect, 'error');
    return { ok: true, text: async () => JSON.stringify(jwks), headers: { get: () => null } };
  });
  const identity = await verifier.verifyToken(makeJwt());
  assert.equal(requestedUrl, JWKS_URL);
  assert.equal(identity.provider_id, 'github-actions-oidc');
  assert.equal(identity.execution_id, '123456789:987654321:2');
  assert.equal(identity.source_sha, 'b'.repeat(40));
  assert.equal(identity.issuer_id, oidcConfig.issuerId);
  assert.equal(Object.hasOwn(identity, 'model_attested'), false);
});

test('OIDC supports an exact immutable GitHub repository subject without weakening repository bindings', async () => {
  const immutableSubject = 'repo:example@123/example/ai-workflow@123456789:environment:phase2-nonprod';
  const config = { ...oidcConfig, subject: immutableSubject };
  const verifier = createGitHubOidcVerifier({ config, fetch: async () => ({ ok: true, text: async () => JSON.stringify(jwks) }), clock: () => NOW });
  const token = makeJwt({ sub: immutableSubject });
  const claims = token.split('.')[1];
  const decoded = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'));
  decoded.sub = immutableSubject;
  const header = token.split('.')[0];
  const input = `${header}.${compact(decoded)}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(input), RSA.privateKey).toString('base64url');
  const identity = await verifier.verifyToken(`${input}.${signature}`);
  assert.equal(identity.subject, immutableSubject);
  assert.equal(identity.repository_id, '123456789');
  assert.throws(() => createGitHubOidcVerifier({ config: { ...config, subject: `${immutableSubject}*` }, fetch: async () => {} }), { code: 'GITHUB_OIDC_CONFIG_INVALID' });
});

test('OIDC rejects wrong issuer, audience, subject, repository, workflow, environment, expiry, and signature', async () => {
  const verifier = makeVerifier(async () => ({ ok: true, text: async () => JSON.stringify(jwks), headers: { get: () => null } }));
  const failures = [
    [{ iss: 'https://attacker.invalid' }, 'GITHUB_OIDC_ISSUER_MISMATCH'],
    [{ aud: ['sts.amazonaws.com'] }, 'GITHUB_OIDC_AUDIENCE_MISMATCH'],
    [{ sub: 'repo:example/other:environment:phase2-nonprod' }, 'GITHUB_OIDC_SUBJECT_MISMATCH'],
    [{ repository_id: '999' }, 'GITHUB_OIDC_WORKFLOW_MISMATCH'],
    [{ workflow_ref: 'attacker.yml' }, 'GITHUB_OIDC_WORKFLOW_MISMATCH'],
    [{ workflow_sha: 'd'.repeat(40) }, 'GITHUB_OIDC_WORKFLOW_MISMATCH'],
    [{ environment: 'production' }, 'GITHUB_OIDC_WORKFLOW_MISMATCH'],
    [{ exp: Math.floor(NOW / 1000) - 60 }, 'GITHUB_OIDC_TOKEN_EXPIRED'],
  ];
  for (const [claims, code] of failures) await assert.rejects(verifier.verifyToken(makeJwt(claims)), { code });
  await assert.rejects(verifier.verifyToken(makeJwt({}, { tamper: true })), { code: 'GITHUB_OIDC_SIGNATURE_INVALID' });
  await assert.rejects(verifier.verifyToken(makeJwt({}, { kid: 'unknown' })), { code: 'GITHUB_OIDC_SIGNING_KEY_UNKNOWN' });
});

test('OIDC fails closed when disabled, unconfigured, JWKS unavailable, or configuration is ambiguous', async () => {
  assert.throws(() => createGitHubOidcVerifier({ config: { ...oidcConfig, enabled: false }, fetch: async () => {} }), { code: 'GITHUB_OIDC_DISABLED' });
  assert.throws(() => createGitHubOidcVerifier({ config: oidcConfig }), { code: 'GITHUB_OIDC_PROVIDER_UNAVAILABLE' });
  assert.throws(() => createGitHubOidcVerifier({ config: { ...oidcConfig, subject: `${oidcConfig.subject}*` }, fetch: async () => {} }), { code: 'GITHUB_OIDC_CONFIG_INVALID' });
  const verifier = makeVerifier(async () => { throw new Error('network unavailable'); });
  await assert.rejects(verifier.verifyToken(makeJwt()), { code: 'GITHUB_OIDC_PROVIDER_UNAVAILABLE' });
});

test('KMS adapter signs canonical raw bytes with Ed25519 and verifies evidence against the pinned registry', async () => {
  const { provider, calls } = kmsProvider();
  const evidence = await provider.signEvidence(launcherEvidence(), 'launcher');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].KeyId, 'kms-launcher-01');
  assert.equal(calls[0].MessageType, 'RAW');
  assert.equal(calls[0].SigningAlgorithm, SIGNING_ALGORITHM);
  const { signature: _signature, ...unsigned } = evidence;
  assert.deepEqual(calls[0].Message, Buffer.from(canonical(unsigned)));
  const result = await provider.verifyEvidence({ kind: 'launcher', evidence, expected: { execution_id: '123456789:987654321:2', source_sha: 'b'.repeat(40) } });
  assert.equal(result.verified, true);
  assert.equal(result.provider_id, 'aws-kms-ed25519');
  assert.equal(typeof result.verification_id, 'string');
  assert.equal((await provider.asContractVerifier().verify({ kind: 'launcher', evidence, expected: { execution_id: '123456789:987654321:2' } })).verified, true);
  await assert.rejects(provider.verifyEvidence({ kind: 'launcher', evidence: { ...evidence, source_sha: 'd'.repeat(40) } }), { code: 'KMS_SIGNATURE_INVALID' });
  await assert.rejects(provider.verifyEvidence({ kind: 'launcher', evidence, expected: { execution_id: 'other' } }), { code: 'TRUST_BINDING_MISMATCH' });
});

test('KMS signer composes with protected journal-head anchor contract', async () => {
  const registry = signedRegistry({ purpose: 'journalHead' });
  const kms = createAwsKmsEd25519Provider({
    enabled: true,
    keyId: 'kms-launcher-01',
    registryEnvelope: { payload: registry.payload, signature: registry.signature },
    registryRootPublicKeyPem: registry.root,
    kms: { sign: async ({ Message }) => ({ Signature: crypto.sign(null, Message, ED.privateKey) }) },
  });
  const signer = createKmsJournalAnchorSigner({ provider: kms, authorityId: 'github-actions-phase2-nonprod', keyId: 'kms-launcher-01', clock: () => '2027-01-15T08:00:00.000Z', id: () => '0123456789abcdef' });
  const anchor = await signer.issue({ run_id: 'RUN-0123456789ab', sequence: 0, event_hash: 'a'.repeat(64), revision: 1 });
  assert.equal(anchor.anchor_id, 'JHA-0123456789abcdef');
  assert.equal(anchor.authority_id, 'github-actions-phase2-nonprod');
  assert.equal((await kms.verifyEvidence({ kind: 'journalHead', evidence: anchor, expected: { run_id: 'RUN-0123456789ab', sequence: 0 } })).verified, true);
});

test('KMS provider rejects tampered registry, revoked keys, unavailable signer, and invalid signatures', async () => {
  const badRegistry = signedRegistry({ corrupt: true });
  assert.throws(() => createAwsKmsEd25519Provider({ enabled: true, keyId: 'kms-launcher-01', registryEnvelope: { payload: badRegistry.payload, signature: badRegistry.signature }, registryRootPublicKeyPem: badRegistry.root, kms: { sign: async () => ({}) } }), { code: 'KMS_TRUST_REGISTRY_SIGNATURE_INVALID' });
  const revokedRegistry = signedRegistry({ status: 'revoked' });
  assert.throws(() => kmsProvider(revokedRegistry), { code: 'KMS_SIGNING_KEY_UNTRUSTED' });
  assert.throws(() => createAwsKmsEd25519Provider({ enabled: false }), { code: 'KMS_PROVIDER_DISABLED' });
  assert.throws(() => createAwsKmsEd25519Provider({ enabled: true, keyId: 'kms-launcher-01', registryEnvelope: {}, registryRootPublicKeyPem: 'no', kms: { sign: async () => ({}) } }), { code: 'KMS_TRUST_REGISTRY_INVALID' });
  const badKms = kmsProvider(signedRegistry(), { invalidSignature: true });
  const evidence = launcherEvidence();
  await assert.rejects(badKms.provider.signEvidence(evidence, 'launcher'), { code: 'KMS_SIGNATURE_INVALID' });
});

test('production provider has no implicit SDK or credential discovery dependency', () => {
  const registry = signedRegistry();
  assert.throws(() => createAwsKmsEd25519Provider({ enabled: true, keyId: 'kms-launcher-01', registryEnvelope: { payload: registry.payload, signature: registry.signature }, registryRootPublicKeyPem: registry.root }), { code: 'KMS_PROVIDER_UNAVAILABLE' });
});
