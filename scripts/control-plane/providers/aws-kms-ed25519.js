'use strict';

const crypto = require('node:crypto');
const { canonical } = require('../compiler');
const contracts = require('../trust-provider-contracts');
const { providerError } = require('./provider-errors');

const SIGNING_ALGORITHM = 'ED25519_SHA_512';

function fail(code, message) { throw providerError(code, message); }

function decodeSignature(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) fail('KMS_SIGNATURE_INVALID', 'signature must be canonical base64');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) fail('KMS_SIGNATURE_INVALID', 'signature must be canonical base64');
  return bytes;
}

function publicEd25519(pem, label) {
  let key;
  try { key = crypto.createPublicKey(pem); } catch { fail('KMS_TRUST_REGISTRY_INVALID', `${label} must be a valid pinned public key`); }
  if (key.asymmetricKeyType !== 'ed25519') fail('KMS_TRUST_REGISTRY_INVALID', `${label} must use Ed25519`);
  return key;
}

function parseRegistry(envelope, rootPublicKeyPem) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || !envelope.payload || typeof envelope.payload !== 'object' || Array.isArray(envelope.payload)) {
    fail('KMS_TRUST_REGISTRY_INVALID', 'a signed trust registry envelope is required');
  }
  const root = publicEd25519(rootPublicKeyPem, 'trust registry root');
  const signature = decodeSignature(envelope.signature);
  let valid = false;
  try { valid = crypto.verify(null, Buffer.from(canonical(envelope.payload), 'utf8'), root, signature); } catch { valid = false; }
  if (!valid) fail('KMS_TRUST_REGISTRY_SIGNATURE_INVALID', 'trust registry signature does not verify against the pinned root');
  const registry = envelope.payload;
  if (registry.registry_version !== 1 || !registry.keys || typeof registry.keys !== 'object' || Array.isArray(registry.keys)) {
    fail('KMS_TRUST_REGISTRY_INVALID', 'trust registry has an unsupported version or key map');
  }
  const entries = new Map();
  for (const [keyId, record] of Object.entries(registry.keys)) {
    if (!keyId || !record || typeof record !== 'object' || Array.isArray(record)
        || record.key_id !== keyId || record.algorithm !== 'Ed25519'
        || !['active', 'verify-only', 'revoked'].includes(record.status)
        || typeof record.issuer_id !== 'string' || !record.issuer_id
        || !Array.isArray(record.purposes) || record.purposes.length === 0
        || record.purposes.some((purpose) => !contracts.DEFINITIONS[purpose])
        || new Set(record.purposes).size !== record.purposes.length) {
      fail('KMS_TRUST_REGISTRY_INVALID', `trust registry record '${keyId}' is invalid`);
    }
    const publicKey = publicEd25519(record.public_key_pem, `registry public key '${keyId}'`);
    entries.set(keyId, Object.freeze({ ...record, publicKey }));
  }
  if (entries.size === 0) fail('KMS_TRUST_REGISTRY_INVALID', 'trust registry must contain at least one key');
  return entries;
}

function stripSignature(evidence) {
  const { signature, ...payload } = evidence;
  return payload;
}

function evidenceIssuer(evidence) {
  return evidence?.issuer_id ?? evidence?.authority_id;
}

function createAwsKmsEd25519Provider({ enabled, keyId, registryEnvelope, registryRootPublicKeyPem, kms } = {}) {
  if (enabled !== true) fail('KMS_PROVIDER_DISABLED', 'AWS KMS provider is disabled until explicitly configured with verified trust');
  if (typeof keyId !== 'string' || !keyId.trim()) fail('KMS_PROVIDER_CONFIG_INVALID', 'a configured KMS key identifier is required');
  if (!kms || typeof kms.sign !== 'function') fail('KMS_PROVIDER_UNAVAILABLE', 'an explicit KMS Sign adapter must be injected; implicit SDK and credential discovery are disabled');
  const registry = parseRegistry(registryEnvelope, registryRootPublicKeyPem);
  const signingRecord = registry.get(keyId);
  if (!signingRecord || signingRecord.status !== 'active') fail('KMS_SIGNING_KEY_UNTRUSTED', 'configured KMS key is absent, revoked, or not active for signing');

  function assertRecord(record, purpose, issuerId) {
    if (!record || record.status === 'revoked' || !record.purposes.includes(purpose)
        || (issuerId !== undefined && record.issuer_id !== issuerId)) {
      fail('KMS_SIGNING_KEY_UNTRUSTED', `key is not trusted for ${purpose} and the requested issuer`);
    }
  }

  async function signPayload(payload, purpose, issuerId = signingRecord.issuer_id) {
    assertRecord(signingRecord, purpose, issuerId);
    const message = Buffer.from(canonical(payload), 'utf8');
    let response;
    try {
      response = await kms.sign({
        KeyId: keyId,
        Message: message,
        MessageType: 'RAW',
        SigningAlgorithm: SIGNING_ALGORITHM,
      });
    } catch {
      fail('KMS_PROVIDER_UNAVAILABLE', 'AWS KMS signing operation failed');
    }
    const signature = Buffer.isBuffer(response) ? response : response?.Signature;
    if (!Buffer.isBuffer(signature) || signature.length !== 64) fail('KMS_SIGNATURE_INVALID', 'KMS did not return a 64-byte Ed25519 signature');
    let valid = false;
    try { valid = crypto.verify(null, message, signingRecord.publicKey, signature); } catch { valid = false; }
    if (!valid) fail('KMS_SIGNATURE_INVALID', 'KMS signature does not match the verified public-key registry');
    return { issuer_key_id: keyId, signature: signature.toString('base64') };
  }

  async function signEvidence(evidence, kind) {
    const definition = contracts.DEFINITIONS[kind];
    if (!definition || evidence?.contract_type !== definition.type) fail('KMS_EVIDENCE_INVALID', 'evidence kind does not match a supported R1 contract');
    if (evidenceIssuer(evidence) !== signingRecord.issuer_id) fail('KMS_SIGNING_KEY_UNTRUSTED', 'evidence issuer or authority does not match the configured key registry');
    const unsigned = stripSignature(evidence);
    if (unsigned.issuer_key_id !== keyId) fail('KMS_SIGNING_KEY_UNTRUSTED', 'evidence key identifier does not match the configured KMS key');
    const signed = await signPayload(unsigned, kind, evidenceIssuer(unsigned));
    const result = { ...unsigned, issuer_key_id: signed.issuer_key_id, signature: signed.signature };
    contracts.parseEvidence(kind, result);
    return Object.freeze(result);
  }

  async function verifyEvidence({ kind, evidence, expected = {} } = {}) {
    const parsed = contracts.parseEvidence(kind, evidence);
    contracts.assertBindings(parsed, expected);
    const record = registry.get(parsed.issuer_key_id);
    assertRecord(record, kind, evidenceIssuer(parsed));
    const signature = decodeSignature(parsed.signature);
    const message = Buffer.from(canonical(stripSignature(parsed)), 'utf8');
    let verified = false;
    try { verified = crypto.verify(null, message, record.publicKey, signature); } catch { verified = false; }
    if (!verified) fail('KMS_SIGNATURE_INVALID', `${kind} evidence signature is invalid`);
    return Object.freeze({
      verified: true,
      provider_id: 'aws-kms-ed25519',
      verification_id: `kms:${parsed.issuer_key_id}:${crypto.createHash('sha256').update(signature).digest('hex').slice(0, 24)}`,
      verified_at: new Date().toISOString(),
    });
  }

  return Object.freeze({
    provider_id: 'aws-kms-ed25519',
    algorithm: SIGNING_ALGORITHM,
    signPayload,
    signEvidence,
    verifyEvidence,
    asContractVerifier() {
      return Object.freeze({
        provider_id: 'aws-kms-ed25519',
        verify: ({ kind, evidence, expected = {} }) => verifyEvidence({ kind, evidence, expected }),
      });
    },
  });
}

function createKmsJournalAnchorSigner({ provider, authorityId, keyId, clock = () => new Date().toISOString(), id = () => crypto.randomBytes(8).toString('hex') } = {}) {
  if (!provider || typeof provider.signEvidence !== 'function' || typeof authorityId !== 'string' || !authorityId
      || typeof keyId !== 'string' || !keyId || typeof clock !== 'function' || typeof id !== 'function') {
    fail('KMS_PROVIDER_CONFIG_INVALID', 'journal anchor signer requires the configured KMS evidence provider, authority, key, and clock');
  }
  return Object.freeze({
    issuer_key_id: keyId,
    async issue({ run_id, sequence, event_hash, revision } = {}) {
      const suffix = id();
      if (typeof suffix !== 'string' || !/^[0-9a-f]{16}$/.test(suffix)) fail('KMS_EVIDENCE_INVALID', 'journal anchor ID source must return 16 lowercase hex characters');
      const anchor = {
        contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: `JHA-${suffix}`,
        run_id, sequence, event_hash, revision, authority_id: authorityId, issuer_key_id: keyId, recorded_at: clock(),
        signature: 'AA==',
      };
      return provider.signEvidence(anchor, 'journalHead');
    },
  });
}

module.exports = { createAwsKmsEd25519Provider, createKmsJournalAnchorSigner, SIGNING_ALGORITHM };
