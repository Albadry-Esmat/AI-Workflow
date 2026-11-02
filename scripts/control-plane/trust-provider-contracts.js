'use strict';

// Provider-neutral R1 seam. It validates evidence shapes and requires a verifier
// callback; it deliberately contains no cloud SDK, credential, or trust-root
// selection. R2–R6 own the production registry and effect integrations.
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const ROOT = path.resolve(__dirname, '../..');
const DEFINITIONS = Object.freeze({
  launcher: { type: 'launcher-attestation', schema: 'launcher-attestation.schema.json' },
  modelRuntime: { type: 'model-runtime-attestation', schema: 'model-runtime-attestation.schema.json' },
  approval: { type: 'verified-approval', schema: 'verified-approval.schema.json' },
  journalHead: { type: 'journal-head-anchor', schema: 'journal-head-anchor.schema.json' },
  consumption: { type: 'consumption-record', schema: 'consumption-record.schema.json' },
  adapter: { type: 'adapter-registration', schema: 'adapter-registration.schema.json' },
  checkpoint: { type: 'checkpoint-proof', schema: 'checkpoint-proof.schema.json' },
});

const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validators = Object.fromEntries(Object.entries(DEFINITIONS).map(([kind, definition]) => [
  kind,
  ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts', definition.schema), 'utf8'))),
]));

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function definitionFor(kind) {
  const definition = DEFINITIONS[kind];
  if (!definition) fail('TRUST_CONTRACT_UNKNOWN', `unknown trust contract '${kind}'`);
  return definition;
}

function parseEvidence(kind, evidence) {
  const definition = definitionFor(kind);
  const validate = validators[kind];
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence) || evidence.contract_type !== definition.type || !validate(evidence)) {
    const details = (validate.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; ');
    fail('TRUST_CONTRACT_INVALID', `${kind} evidence is invalid${details ? `: ${details}` : ''}`);
  }
  if (kind === 'approval') {
    const expectedLength = evidence.subject_hash_algorithm === 'sha1' ? 40 : evidence.subject_hash_algorithm === 'sha256' ? 64 : 0;
    if (!expectedLength || evidence.subject_hash.length !== expectedLength
        || (evidence.subject_hash_algorithm === 'sha1' && evidence.subject_kind !== 'repo_head')) {
      fail('TRUST_CONTRACT_INVALID', 'approval subject kind, hash algorithm, and exact digest length are inconsistent');
    }
  }
  const issuedAt = Date.parse(evidence.issued_at || evidence.recorded_at || evidence.consumed_at || '');
  const expiresAt = evidence.expires_at === undefined ? null : Date.parse(evidence.expires_at);
  if (!Number.isFinite(issuedAt) || (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= issuedAt))) {
    fail('TRUST_CONTRACT_TIME_INVALID', `${kind} evidence has invalid issuance or expiry ordering`);
  }
  return Object.freeze(structuredClone(evidence));
}

function assertBindings(evidence, expected = {}) {
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) fail('TRUST_EXPECTATION_INVALID', 'expected bindings must be an object');
  for (const [field, value] of Object.entries(expected)) {
    if (!Object.prototype.hasOwnProperty.call(evidence, field) || !isDeepStrictEqual(evidence[field], value)) {
      fail('TRUST_BINDING_MISMATCH', `trust evidence binding mismatch for '${field}'`);
    }
  }
}

async function verifyEvidence({ verifier, kind, evidence, expected = {} } = {}) {
  const parsed = parseEvidence(kind, evidence);
  assertBindings(parsed, expected);
  if (!verifier || typeof verifier !== 'object' || typeof verifier.provider_id !== 'string' || !verifier.provider_id || typeof verifier.verify !== 'function') {
    fail('TRUST_PROVIDER_UNAVAILABLE', `no configured verifier is available for ${kind} evidence`);
  }
  let result;
  try {
    result = await verifier.verify({ kind, evidence: parsed, expected: structuredClone(expected) });
  } catch (error) {
    if (error?.code) throw error;
    fail('TRUST_PROVIDER_UNAVAILABLE', `verifier '${verifier.provider_id}' did not produce a decision`);
  }
  if (!result || result.verified !== true || result.provider_id !== verifier.provider_id
      || typeof result.verification_id !== 'string' || !result.verification_id
      || !Number.isFinite(Date.parse(result.verified_at || ''))) {
    fail('TRUST_EVIDENCE_UNVERIFIED', `verifier '${verifier.provider_id}' did not return valid verified evidence`);
  }
  return Object.freeze({ evidence: parsed, verification: Object.freeze(structuredClone(result)) });
}

module.exports = { DEFINITIONS, parseEvidence, assertBindings, verifyEvidence };
