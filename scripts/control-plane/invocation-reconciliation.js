'use strict';

// Audit-only certificate checks. No source access, dispatch, grant issuance or
// signing key is present here; live acceptance and replay use the same checks.
const crypto = require('node:crypto');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const trust = require('./trust-store');
const { canonical } = require('./compiler');
const { copyJson } = require('./task-data');
const { digest } = require('./invocation-intent');
const ajv = new Ajv({ strict: false, allErrors: true }); addFormats(ajv);
const validate = ajv.compile(require('../../config/execution-contracts/invocation-reconciliation.schema.json'));
const validateReceipt = ajv.compile(require('../../config/execution-contracts/runtime-receipt.schema.json'));
const PRINCIPAL = 'control-plane-reconciler';
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function fingerprint(record) {
  try { return crypto.createHash('sha256').update(crypto.createPublicKey(record.public_key).export({ type: 'spki', format: 'der' })).digest('hex'); }
  catch { fail('RECONCILIATION_KEY_INVALID', 'reconciliation key material is invalid'); }
}
function currentKey(record) {
  if (!record || record.revoked !== undefined && record.revoked !== false || record.disabled !== undefined && record.disabled !== false
      || record.compromised_at || record.status !== undefined && record.status !== 'active') fail('RECONCILIATION_KEY_UNAVAILABLE', 'current trust policy cannot establish evidence-key validity');
  return record;
}

/** @req TASK-1034 CMP-REQ-006 Require a cryptographically separate audit key. */
function reconciliationKey(keyId) {
  const keys = trust.trustStore().keys; const record = currentKey(keys[keyId]);
  if (!Array.isArray(record.purposes) || record.purposes.length !== 1 || record.purposes[0] !== 'reconciliation'
      || !Array.isArray(record.principals) || record.principals.length !== 1 || record.principals[0] !== PRINCIPAL) fail('RECONCILIATION_KEY_UNTRUSTED', 'reconciliation key must be dedicated to the reconciliation purpose and principal');
  const keyFingerprint = fingerprint(record);
  for (const [otherId, other] of Object.entries(keys)) {
    if (otherId !== keyId && other.purposes?.some((purpose) => ['event', 'grant'].includes(purpose)) && fingerprint(other) === keyFingerprint) fail('RECONCILIATION_KEY_NOT_INDEPENDENT', 'a producer/grant key alias cannot become an independent reconciliation key');
  }
  return record;
}
function subject(state, record) {
  const prepared = state.events.find((event) => event.event_id === record.prepared_event_id);
  const dispatched = state.events.find((event) => event.event_id === record.dispatched_event_id);
  if (!prepared || !dispatched) fail('RECONCILIATION_DISPATCH_REQUIRED', 'reconciliation requires the exact prepared and dispatched history');
  return digest({ intent: record.intent, grant: state.grants[record.intent.grant_id].grant,
    decision: state.decisions[record.intent.decision_id].decision, prepared_event_hash: prepared.event_hash, dispatched_event_hash: dispatched.event_hash });
}
function prefixState(state, sequence, historicalPrefix) {
  if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence > state.events.length) fail('RECONCILIATION_PREFIX_INVALID', 'audit requires an existing protected historical prefix');
  const hash = sequence ? state.events[sequence - 1].event_hash : null;
  return historicalPrefix ? historicalPrefix(sequence, hash) : require('./run-reducer').replaySignedEvents(state.events.slice(0, sequence));
}
function historicalAdmission(state, event, historicalPrefix) {
  const reducer = require('./run-reducer');
  const prefix = prefixState(state, event.sequence, historicalPrefix);
  reducer.validateSignedEvent(event, event.sequence, prefix.events.at(-1)?.event_hash || null, state.run_id);
  reducer.reduceEvent(prefix, event, { consumeGovernance: false, replay: true, historicalPrefix });
}
function observation(state, record, input, historicalPrefix) {
  const witness = copyJson(input); const payload = witness?.payload;
  const dispatched = state.events.find((event) => event.event_id === record.dispatched_event_id);
  const refs = payload?.evidence_refs;
  if (!dispatched || witness.event_type !== 'INVOCATION_OBSERVED' || witness.actor_id !== 'control-plane-dispatcher'
      || witness.run_id !== state.run_id || witness.task_id !== record.intent.task_id || witness.grant_id !== record.intent.grant_id
      || !Number.isSafeInteger(witness.sequence) || witness.sequence <= dispatched.sequence || witness.sequence > state.events.length
      || !payload || Object.keys(payload).length !== 4 || payload.invocation_id !== record.intent.invocation_id
      || !['succeeded', 'failed', 'timed_out', 'cancelled'].includes(payload.outcome) || !/^[a-f0-9]{64}$/.test(payload.output_sha256 || '')
      || !Array.isArray(refs) || !refs.length || refs.length > 100
      || refs.some((ref) => !ref || Object.keys(ref).length !== 2 || typeof ref.uri !== 'string' || !ref.uri || ref.uri.length > 4096 || !/^[a-f0-9]{64}$/.test(ref.sha256 || ''))
      || refs.filter((ref) => ref.uri.startsWith('urn:aiw:output:')).length !== 1
      || !refs.some((ref) => ref.uri === `urn:aiw:output:sha256:${payload.output_sha256}` && ref.sha256 === payload.output_sha256)
      || refs.some((ref) => /^urn:aiw:(?:observation|reconciliation):/.test(ref.uri))
      || Date.parse(witness.occurred_at) < Date.parse(dispatched.occurred_at)) fail('RECONCILIATION_WITNESS_INVALID', 'observation does not bind the historical dispatched invocation');
  historicalAdmission(state, witness, historicalPrefix);
  const anchored = state.events.some((event) => event.event_hash === witness.event_hash && canonical(event) === canonical(witness));
  const producerKey = currentKey(trust.trustStore().keys[witness.producer_key_id]);
  if (!anchored && producerKey.allow_unanchored_observation_reconciliation !== true) fail('RECONCILIATION_WITNESS_POLICY_REQUIRED', 'unanchored observation requires explicit current producer-key policy; its timestamp cannot establish pre-compromise validity');
  if (record.status === 'observed' && (!anchored || witness.event_id !== record.observed_event_id
      || canonical(record.observation) !== canonical({ outcome: payload.outcome, output_sha256: payload.output_sha256, evidence_refs: refs }))) fail('RECONCILIATION_OBSERVATION_CONFLICT', 'reconciliation cannot replace an already accepted observation');
  return witness;
}
function receiptObservation(state, record, witness, input, historicalPrefix) {
  if (input === null) return null;
  const event = copyJson(input); const receipt = event?.payload?.receipt;
  if (!event || event.event_type !== 'RUNTIME_RECEIPT_RECORDED' || event.actor_id !== 'control-plane-dispatcher'
      || event.run_id !== state.run_id || event.task_id !== record.intent.task_id || event.grant_id !== record.intent.grant_id
      || !Number.isSafeInteger(event.sequence) || event.sequence <= witness.sequence || event.sequence > state.events.length
      || Object.keys(event.payload || {}).length !== 2 || event.payload.invocation_id !== record.intent.invocation_id
      || !validateReceipt(receipt) || Object.hasOwn(receipt, 'token_usage')
      || receipt.run_id !== state.run_id || receipt.task_id !== record.intent.task_id || receipt.grant_id !== record.intent.grant_id
      || receipt.decision_id !== record.intent.decision_id || receipt.route_id !== record.intent.route_id || receipt.adapter_id !== record.intent.adapter_id
      || receipt.input_sha256 !== record.intent.invocation_id.slice(4) || receipt.outcome !== witness.payload.outcome
      || canonical(receipt.evidence_refs) !== canonical(witness.payload.evidence_refs)
      || canonical(receipt.tool_calls) !== canonical([{ tool: 'read', path: record.intent.path, decision: 'allow' }])
      || Date.parse(receipt.started_at) < Date.parse(state.grants[record.intent.grant_id].grant.issued_at)
      || Date.parse(receipt.started_at) > Date.parse(witness.occurred_at) || Date.parse(receipt.completed_at) < Date.parse(witness.occurred_at)
      || Date.parse(receipt.completed_at) > Date.parse(event.occurred_at)) fail('RECONCILIATION_RECEIPT_WITNESS_INVALID', 'producer receipt does not bind the exact witnessed tool result; model usage needs its own authenticated protocol');
  historicalAdmission(state, event, historicalPrefix);
  const key = currentKey(trust.trustStore().keys[event.producer_key_id]);
  if (key.allow_unanchored_observation_reconciliation !== true) fail('RECONCILIATION_WITNESS_POLICY_REQUIRED', 'unanchored receipt requires explicit current producer-key policy');
  return event;
}
function references(certificate, witness, receiptWitness = null) {
  return [
    { uri: `urn:aiw:observation:sha256:${digest(witness)}`, sha256: digest(witness) },
    { uri: `urn:aiw:reconciliation:sha256:${digest(certificate)}`, sha256: digest(certificate) },
    ...(receiptWitness ? [{ uri: `urn:aiw:producer-receipt:sha256:${digest(receiptWitness)}`, sha256: digest(receiptWitness) }] : [])];
}

/** @req TASK-1034 CMP-REQ-006 Verify audit evidence at the exact admission head. */
function verifyReconciliation(state, input, inputWitness, inputReceiptWitness, event, { replay = false, historicalPrefix, depth = 0, seen = new Set() } = {}) {
  const certificate = copyJson(input);
  if (!validate(certificate)) fail('RECONCILIATION_CERTIFICATE_INVALID', 'independent reconciliation certificate is invalid');
  const superseded = event.payload?.superseded_audits;
  if (event.event_type !== 'INVOCATION_RECONCILED' || event.actor_id !== 'control-plane-dispatcher'
      || !event.payload || Object.keys(event.payload).length !== 4
      || !Array.isArray(superseded) || superseded.length > 4 || depth > 4
      || Buffer.byteLength(canonical(superseded)) > 1024 * 1024 || certificate.superseded_audits_sha256 !== digest(superseded)) fail('RECONCILIATION_SUPERSESSION_INVALID', 'supersession requires bounded exact signed prior candidates bound by this certificate');
  const record = state.invocations[certificate.invocation_id]; const head = state.events.at(-1);
  if (!record || record.reconciliation_event_id || !['dispatched', 'uncertain', 'observed'].includes(record.status)
      || certificate.run_id !== state.run_id || certificate.task_id !== record.intent.task_id || certificate.grant_id !== record.intent.grant_id
      || certificate.expected_status !== record.status || certificate.expected_head_sequence !== head?.sequence || certificate.expected_head_hash !== head?.event_hash
      || event.previous_hash !== head?.event_hash || event.run_id !== state.run_id || event.task_id !== record.intent.task_id || event.grant_id !== record.intent.grant_id
      || record.intent.tool !== 'read' || record.intent.argument_sha256 !== digest({ path: record.intent.path })
      || certificate.subject_sha256 !== subject(state, record)) fail('RECONCILIATION_SUBJECT_MISMATCH', 'certificate does not bind the exact current head, state and immutable-read invocation');
  const witness = observation(state, record, inputWitness, historicalPrefix);
  const receiptWitness = receiptObservation(state, record, witness, inputReceiptWitness, historicalPrefix);
  if (certificate.witness_sha256 !== digest(witness) || certificate.output_sha256 !== witness.payload.output_sha256
      || certificate.evidence_sha256 !== digest(witness.payload.evidence_refs)
      || certificate.receipt_witness_sha256 !== (receiptWitness ? digest(receiptWitness) : null)) fail('RECONCILIATION_EVIDENCE_MISMATCH', 'certificate does not bind the exact producer observation, receipt and output evidence');
  // These old candidates were not admitted. Verify their original signatures,
  // historical prefixes and certificates without claiming protected acceptance.
  // A new independent decision binds the exact complete raw candidate bytes.
  for (const old of superseded) {
    if (!old || typeof old !== 'object' || Array.isArray(old)) fail('RECONCILIATION_SUPERSESSION_INVALID', 'prior audit candidate must be a signed event object');
    if (seen.has(old.event_hash)) fail('RECONCILIATION_SUPERSESSION_INVALID', 'duplicate or cyclic prior audit candidate');
    seen.add(old.event_hash);
    if (seen.size > 16) fail('RECONCILIATION_SUPERSESSION_INVALID', 'too many prior audit candidates require explicit investigation');
    const reducer = require('./run-reducer');
    const prefix = prefixState(state, old.sequence, historicalPrefix);
    reducer.validateSignedEvent(old, old.sequence, prefix.events.at(-1)?.event_hash || null, state.run_id);
    const prior = verifyReconciliation(prefix, old.payload?.certificate, old.payload?.witness, old.payload?.receipt_witness, old,
      { replay: true, historicalPrefix, depth: depth + 1, seen });
    if (prior.certificate.invocation_id !== certificate.invocation_id || digest(prior.witness) !== digest(witness)
        || canonical(prior.receiptWitness) !== canonical(receiptWitness)) fail('RECONCILIATION_SUPERSESSION_INVALID', 'superseded candidate names different invocation or producer evidence');
  }
  reconciliationKey(certificate.issuer_key_id);
  const { signature, ...body } = certificate;
  if (Buffer.from(signature, 'base64').toString('base64') !== signature) fail('RECONCILIATION_SIGNATURE_INVALID', 'certificate signature encoding is not canonical');
  trust.verify(body, certificate.issuer_key_id, signature, 'reconciliation', PRINCIPAL);
  const issued = Date.parse(certificate.issued_at); const expires = Date.parse(certificate.expires_at);
  const accepted = replay ? Date.parse(event.occurred_at) : Date.now();
  if (expires <= issued || expires - issued > 60000 || issued > accepted || expires <= accepted
      || Date.parse(event.occurred_at) < issued || Date.parse(event.occurred_at) >= expires || Date.parse(witness.occurred_at) > issued) fail('RECONCILIATION_CERTIFICATE_EXPIRED', 'new certificate acceptance requires its current short-lived audit window');
  return { certificate, witness, receiptWitness, evidence_refs: references(certificate, witness, receiptWitness) };
}

module.exports = { PRINCIPAL, fingerprint, reconciliationKey, subject, observation, receiptObservation, references, verifyReconciliation };
