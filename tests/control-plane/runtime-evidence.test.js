'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const runtime = require('../../scripts/control-plane/agent-runtime');

function receiptContext() {
  const grant = {
    grant_id: 'GRANT-0123456789abcdef', run_id: 'RUN-0123456789ab', task_id: 'T001',
    source_sha: '0123456789abcdef0123456789abcdef01234567',
  };
  const request = { route_id: 'live-dispatch-codex', tool: 'read', path: 'specs/001/spec.md', args: { startLine: 1 } };
  const decision = { decision_id: 'DECISION-0123456789abcdef', allowed: true };
  const content = 'immutable runtime output';
  const now = Date.now();
  const reference = {
    contract_type: 'evidence-reference', contract_version: '1.0.0', evidence_id: 'EVID-0123456789abcdef',
    kind: 'runtime-receipt', subject: { run_id: grant.run_id, task_id: grant.task_id, source_sha: grant.source_sha, route_id: request.route_id },
    sha256: crypto.createHash('sha256').update(content).digest('hex'),
    created_at: new Date(now - 1000).toISOString(), fresh_until: new Date(now + 60_000).toISOString(),
    source: 'fixture://runtime-output', immutable: true,
  };
  return { grant, request, decision, evidenceRefs: [{ reference, content }] };
}

test('runtime receipts bind route, decision, normalized input hash, and verified immutable evidence', () => {
  const context = receiptContext();
  const receipt = runtime.makeReceipt({
    ...context, adapterId: 'fixture-runtime', outcome: 'succeeded', startedAt: new Date().toISOString(),
  });
  assert.equal(receipt.route_id, context.request.route_id);
  assert.equal(receipt.decision_id, context.decision.decision_id);
  assert.match(receipt.input_sha256, /^[0-9a-f]{64}$/);
  assert.equal(receipt.evidence_refs[1].uri, context.evidenceRefs[0].reference.source);
  assert.equal(receipt.evidence_refs[1].sha256, context.evidenceRefs[0].reference.sha256);
});

test('malformed runtime receipts return typed contract diagnostics', () => {
  assert.throws(() => runtime.makeReceipt({
    ...receiptContext(), adapterId: null, outcome: 'succeeded', startedAt: new Date().toISOString(),
  }), (error) => error.code === 'RUNTIME_RECEIPT_INVALID' && /adapter_id/.test(error.message));
});

test('runtime receipts reject mismatched or stale evidence and success without an allow decision', () => {
  const context = receiptContext();
  const mismatched = structuredClone(context.evidenceRefs[0]);
  mismatched.reference.subject.task_id = 'T002';
  assert.throws(() => runtime.makeReceipt({
    ...context, evidenceRefs: [mismatched], adapterId: 'fixture-runtime', outcome: 'succeeded', startedAt: new Date().toISOString(),
  }), { code: 'EVIDENCE_SUBJECT_MISMATCH' });

  const stale = structuredClone(context.evidenceRefs[0]);
  stale.reference.created_at = new Date(Date.now() - 120_000).toISOString();
  stale.reference.fresh_until = new Date(Date.now() - 60_000).toISOString();
  assert.throws(() => runtime.makeReceipt({
    ...context, evidenceRefs: [stale], adapterId: 'fixture-runtime', outcome: 'succeeded', startedAt: new Date().toISOString(),
  }), { code: 'EVIDENCE_STALE' });

  assert.throws(() => runtime.makeReceipt({
    ...context, decision: { ...context.decision, allowed: false }, adapterId: 'fixture-runtime', outcome: 'succeeded', startedAt: new Date().toISOString(),
  }), { code: 'RUNTIME_RECEIPT_UNAUTHORIZED' });
});
