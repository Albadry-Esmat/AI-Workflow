'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const ROOT = path.resolve(__dirname, '../..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/evidence-reference.schema.json'), 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function verifyEvidenceReference(reference, { expectedSubject, content } = {}) {
  if (!validate(reference)) fail('EVIDENCE_REFERENCE_INVALID', `evidence reference schema invalid: ${validate.errors.map((error) => `${error.instancePath || '/'} ${error.message}`).join('; ')}`);
  if (!expectedSubject || typeof expectedSubject !== 'object') fail('EVIDENCE_SUBJECT_REQUIRED', 'expected run/task/source subject is required');
  for (const field of ['run_id', 'task_id', 'source_sha']) {
    if (reference.subject[field] !== expectedSubject[field]) fail('EVIDENCE_SUBJECT_MISMATCH', `${field} differs from the required evidence subject`);
  }
  if (expectedSubject.route_id !== undefined && reference.subject.route_id !== expectedSubject.route_id) {
    fail('EVIDENCE_SUBJECT_MISMATCH', 'route_id differs from the required evidence subject');
  }

  const now = Date.now();
  const createdAt = Date.parse(reference.created_at);
  const freshUntil = Date.parse(reference.fresh_until);
  if (!Number.isFinite(createdAt) || !Number.isFinite(freshUntil) || freshUntil <= createdAt) fail('EVIDENCE_FRESHNESS_INVALID', 'fresh_until must be later than created_at');
  if (createdAt > now || freshUntil <= now) fail('EVIDENCE_STALE', 'evidence is not currently fresh');
  if (!Buffer.isBuffer(content) && typeof content !== 'string') fail('EVIDENCE_CONTENT_REQUIRED', 'immutable evidence bytes are required for hash verification');
  const actualHash = crypto.createHash('sha256').update(content).digest('hex');
  if (actualHash !== reference.sha256) fail('EVIDENCE_HASH_MISMATCH', 'evidence bytes do not match the immutable reference hash');
  return { valid: true, evidence_id: reference.evidence_id, sha256: actualHash, subject: structuredClone(reference.subject), fresh_until: reference.fresh_until };
}

module.exports = { verifyEvidenceReference };
