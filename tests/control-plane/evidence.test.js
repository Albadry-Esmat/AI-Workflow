'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const evidence = require('../../scripts/control-plane/evidence-reference');

function fixture({ createdAt = Date.now() - 1000, freshUntil = Date.now() + 60_000, content = 'immutable fixture evidence', subject = {} } = {}) {
  const reference = {
    contract_type: 'evidence-reference', contract_version: '1.0.0', evidence_id: 'EVID-1111111111111111', kind: 'test-result',
    subject: { run_id: 'RUN-0123456789ab', task_id: 'T001', source_sha: 'a'.repeat(40), ...subject },
    sha256: crypto.createHash('sha256').update(content).digest('hex'), created_at: new Date(createdAt).toISOString(),
    fresh_until: new Date(freshUntil).toISOString(), source: 'fixture://evidence', immutable: true,
  };
  return { reference, content };
}

const subject = { run_id: 'RUN-0123456789ab', task_id: 'T001', source_sha: 'a'.repeat(40) };

test('evidence references require exact subject, unexpired freshness, and matching immutable bytes', () => {
  const { reference: record, content } = fixture();
  const result = evidence.verifyEvidenceReference(record, { expectedSubject: subject, content });
  assert.equal(result.valid, true);
  assert.equal(result.evidence_id, record.evidence_id);
  assert.throws(() => evidence.verifyEvidenceReference(record, { expectedSubject: { ...subject, task_id: 'T002' }, content }), { code: 'EVIDENCE_SUBJECT_MISMATCH' });
  assert.throws(() => evidence.verifyEvidenceReference(record, { expectedSubject: subject, content: 'tampered bytes' }), { code: 'EVIDENCE_HASH_MISMATCH' });
});

test('stale, future-dated, and malformed freshness intervals fail closed', () => {
  const stale = fixture({ createdAt: Date.now() - 120_000, freshUntil: Date.now() - 60_000 });
  assert.throws(() => evidence.verifyEvidenceReference(stale.reference, { expectedSubject: subject, content: stale.content }), { code: 'EVIDENCE_STALE' });
  const future = fixture({ createdAt: Date.now() + 60_000, freshUntil: Date.now() + 120_000 });
  assert.throws(() => evidence.verifyEvidenceReference(future.reference, { expectedSubject: subject, content: future.content }), { code: 'EVIDENCE_STALE' });
  const malformed = fixture({ createdAt: Date.now() - 1000, freshUntil: Date.now() - 2000 });
  assert.throws(() => evidence.verifyEvidenceReference(malformed.reference, { expectedSubject: subject, content: malformed.content }), { code: 'EVIDENCE_FRESHNESS_INVALID' });
});
