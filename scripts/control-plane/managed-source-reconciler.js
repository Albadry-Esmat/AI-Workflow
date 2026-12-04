'use strict';

// Trusted audit service for the existing source-read seam. The host gets no
// method on this object and no signing key. Reconciliation never runs a host,
// renews a grant or returns source bytes; Git reads here verify audit evidence.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const reducer = require('./run-reducer');
const proof = require('./invocation-reconciliation');
const { canonical } = require('./compiler');
const { digest } = require('./invocation-intent');
const { createProtectedJournalOutbox } = require('./protected-journal-outbox');
const { createBrokerArtifactStore } = require('./broker-artifact-store');
const { createGitSourceReader } = require('./git-source-reader');
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function loadKey(keyId, keyFile) {
  const record = proof.reconciliationKey(keyId);
  if (!path.isAbsolute(keyFile || '')) fail('RECONCILIATION_SIGNER_INVALID', 'audit signing key requires an explicit absolute private path');
  const fd = fs.openSync(keyFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const info = fs.fstatSync(fd);
    if (!info.isFile() || info.uid !== process.getuid() || info.nlink !== 1 || info.mode & 0o077 || info.size > 16384) fail('RECONCILIATION_SIGNER_INVALID', 'audit signing key must be a bounded private owned regular file');
    const key = crypto.createPrivateKey(fs.readFileSync(fd));
    if (key.asymmetricKeyType !== 'ed25519' || proof.fingerprint({ public_key: crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }) }) !== proof.fingerprint(record)) fail('RECONCILIATION_SIGNER_INVALID', 'audit private key does not match the dedicated trusted key');
    return key;
  } finally { fs.closeSync(fd); }
}
function verifyOutput(output, witness, record, grant, source) {
  const keys = Object.keys(output || {}).sort();
  if (witness.payload.outcome !== 'succeeded') {
    if (keys.length !== 1 || keys[0] !== 'failure_code' || typeof output.failure_code !== 'string'
        || !/^[A-Z][A-Z0-9_.-]{1,79}$/.test(output.failure_code)) fail('RECONCILIATION_OUTPUT_INVALID', 'failed read witness requires its exact typed failure result');
    return;
  }
  if (canonical(keys) !== canonical(['blob_id', 'byte_length', 'content', 'content_sha256', 'encoding', 'path', 'source_sha'])
      || output.source_sha !== grant.source_sha || output.path !== record.intent.path || !['utf8', 'base64'].includes(output.encoding)
      || typeof output.content !== 'string' || !Number.isSafeInteger(output.byte_length) || output.byte_length < 0) fail('RECONCILIATION_OUTPUT_INVALID', 'successful source result does not bind the approved path/revision and bounded bytes');
  const bytes = Buffer.from(output.content, output.encoding === 'utf8' ? 'utf8' : 'base64');
  if (output.encoding === 'base64' && bytes.toString('base64') !== output.content) fail('RECONCILIATION_OUTPUT_INVALID', 'binary result encoding is not canonical');
  const actual = source.read({ sourceSha: grant.source_sha, relativePath: record.intent.path });
  if (!bytes.equals(actual.content) || output.byte_length !== actual.byte_length || output.blob_id !== actual.blob_id
      || output.content_sha256 !== actual.content_sha256) fail('RECONCILIATION_SOURCE_MISMATCH', 'stored result differs from the independently verified approved Git object');
}

/** @req TASK-1034 CMP-REQ-006 Independently verify and settle known read outcomes. */
function createManagedSourceReconciler({ journalPath, runId, provider, verifier, repositoryRoot, outputRoot,
  gitBinary, gitSha256, reconciliationKeyId, reconciliationKeyFile } = {}) {
  loadKey(reconciliationKeyId, reconciliationKeyFile); // Missing configuration never enables a fallback authority.
  const context = { provider, verifier, run_id: runId };
  const outbox = createProtectedJournalOutbox({ journalPath, runId, provider, verifier });
  const outputs = createBrokerArtifactStore(outputRoot);
  const source = createGitSourceReader({ repositoryRoot, gitBinary, gitSha256 });
  async function append(state, record, type, payload) {
    return outbox.append(reducer.createEvent({ run_id: runId, task_id: record.intent.task_id, grant_id: record.intent.grant_id,
      sequence: state.events.length, previous_hash: state.events.at(-1).event_hash,
      event_type: type, actor_id: 'control-plane-dispatcher', occurred_at: new Date(Date.now()).toISOString(), payload }));
  }
  async function finishReceipt(state, record) {
    const event = state.events.find((item) => item.event_id === record.reconciliation_event_id);
    const { certificate, witness, receipt_witness: receiptWitness } = event.payload;
    verifyOutput(outputs.read(witness.payload.output_sha256), witness, record, state.grants[record.intent.grant_id].grant, source);
    outputs.persist(witness); outputs.persist(certificate); if (receiptWitness) outputs.persist(receiptWitness);
    const dispatched = state.events.find((item) => item.event_id === record.dispatched_event_id);
    const receipt = receiptWitness?.payload.receipt || { contract_type: 'runtime-receipt', contract_version: '1.0.0',
      receipt_id: `RCPT-${digest({ invocation_id: record.intent.invocation_id, reconciliation_id: certificate.reconciliation_id }).slice(0, 16)}`,
      run_id: runId, task_id: record.intent.task_id, grant_id: record.intent.grant_id, decision_id: record.intent.decision_id,
      route_id: record.intent.route_id, adapter_id: record.intent.adapter_id, input_sha256: record.intent.invocation_id.slice(4),
      outcome: record.observation.outcome, started_at: dispatched.occurred_at, completed_at: witness.occurred_at,
      tool_calls: [{ tool: record.intent.tool, path: record.intent.path, decision: 'allow' }], evidence_refs: record.observation.evidence_refs };
    // Historical model usage was not witnessed. It stays unknown, never zero.
    await outbox.retireObservation(witness);
    if (receiptWitness) await outbox.retireObservation(receiptWitness);
    async function retireAudits(candidates) {
      for (const prior of candidates) {
        await retireAudits(prior.payload.superseded_audits);
        await outbox.retireObservation(prior);
      }
    }
    await retireAudits(event.payload.superseded_audits);
    // A previous settlement attempt may already have durably staged the exact
    // signed receipt header. Reuse those bytes rather than strand another
    // competing header at this sequence after a crash before provider contact.
    const pending = outbox.inspectPending().filter((item) => item.event_type === 'RUNTIME_RECEIPT_RECORDED'
      && item.payload?.invocation_id === record.intent.invocation_id);
    if (pending.length) {
      const candidate = pending[0];
      if (pending.length !== 1 || candidate.sequence !== state.events.length || candidate.previous_hash !== state.events.at(-1).event_hash
          || canonical(candidate.payload) !== canonical({ receipt, invocation_id: record.intent.invocation_id })) fail('RECONCILIATION_RECEIPT_PENDING_CONFLICT', 'pending settlement differs from the exact audited receipt and current head');
      await outbox.append(candidate);
    } else await append(state, record, 'RUNTIME_RECEIPT_RECORDED', { receipt, invocation_id: record.intent.invocation_id });
    return { status: 'settled', receipt_id: receipt.receipt_id, may_execute: false, reconciled: true };
  }
  async function reconcile(invocationId) {
    if (typeof invocationId !== 'string' || !/^INV-[a-f0-9]{64}$/.test(invocationId)) fail('RECONCILIATION_INVOCATION_INVALID', 'audit requires an exact invocation identity');
    await outbox.recover();
    let state = await reducer.replayEventsProtected(journalPath, context);
    let record = state.invocations[invocationId];
    if (!record || record.intent.tool !== 'read' || record.intent.argument_sha256 !== digest({ path: record.intent.path })) fail('RECONCILIATION_INVOCATION_INVALID', 'audit profile accepts only the exact recorded immutable-source read');
    if (record.status === 'settled') return { status: 'settled', receipt_id: record.receipt_id, may_execute: false, reconciled: Boolean(record.reconciliation_event_id) };
    if (record.status === 'aborted') return { status: 'aborted', may_execute: false };
    if (record.status === 'prepared') {
      await append(state, record, 'INVOCATION_ABORTED', { invocation_id: invocationId, failure_code: 'RECOVERED_BEFORE_DISPATCH' });
      return { status: 'aborted', may_execute: false };
    }
    if (record.reconciliation_event_id) return finishReceipt(state, record);
    const candidates = record.status === 'observed'
      ? state.events.filter((event) => event.event_id === record.observed_event_id)
      : outbox.inspectPending().filter((event) => event.event_type === 'INVOCATION_OBSERVED' && event.payload?.invocation_id === invocationId);
    if (!candidates.length) {
      if (record.status === 'dispatched') await append(state, record, 'INVOCATION_UNCERTAIN', { invocation_id: invocationId, failure_code: 'OBSERVATION_WITNESS_MISSING' });
      return { status: 'uncertain', may_execute: false, failure_code: 'OBSERVATION_WITNESS_MISSING' };
    }
    if (candidates.length !== 1) fail('RECONCILIATION_WITNESS_AMBIGUOUS', 'multiple producer observations require explicit investigation');
    const witness = proof.observation(state, record, candidates[0]);
    const receiptCandidates = outbox.inspectPending().filter((event) => event.event_type === 'RUNTIME_RECEIPT_RECORDED' && event.payload?.invocation_id === invocationId);
    if (receiptCandidates.length > 1) fail('RECONCILIATION_WITNESS_AMBIGUOUS', 'multiple producer receipt candidates require investigation');
    const receiptWitness = proof.receiptObservation(state, record, witness, receiptCandidates[0] || null);
    verifyOutput(outputs.read(witness.payload.output_sha256), witness, record, state.grants[record.intent.grant_id].grant, source);
    const allPendingAudits = outbox.inspectPending().filter((item) => item.event_type === 'INVOCATION_RECONCILED'
      && item.payload?.certificate?.invocation_id === invocationId);
    // An earlier failed replacement may already embed another pending audit.
    // Keep only the outer candidates in the new certificate; preserve/retire
    // every exact nested original only after the replacement is accepted.
    function embeds(outer, candidate) {
      return (outer.payload?.superseded_audits || []).some((item) => canonical(item) === canonical(candidate) || embeds(item, candidate));
    }
    const pendingAudits = allPendingAudits.filter((candidate) => !allPendingAudits.some((other) => other !== candidate && embeds(other, candidate)));
    if (pendingAudits.length === 1) {
      const prior = pendingAudits[0];
      let reusable = false;
      try {
        reducer.validateSignedEvent(prior, state.events.length, state.events.at(-1).event_hash, runId);
        proof.verifyReconciliation(state, prior.payload.certificate, witness, receiptWitness, prior);
        reusable = true;
      } catch { /* A fresh decision may supersede only independently verifiable historical candidates. */ }
      if (reusable) {
        state = await outbox.append(prior);
        return finishReceipt(state, state.invocations[invocationId]);
      }
    }
    const issued = Date.now();
    const certificate = { contract_type: 'invocation-reconciliation', contract_version: '1.0.0', profile: 'immutable-source-read-v1',
      reconciliation_id: `RECON-${crypto.randomBytes(8).toString('hex')}`, run_id: runId, task_id: record.intent.task_id,
      grant_id: record.intent.grant_id, invocation_id: invocationId, subject_sha256: proof.subject(state, record),
      expected_head_sequence: state.events.at(-1).sequence, expected_head_hash: state.events.at(-1).event_hash, expected_status: record.status,
      witness_sha256: digest(witness), output_sha256: witness.payload.output_sha256, evidence_sha256: digest(witness.payload.evidence_refs),
      receipt_witness_sha256: receiptWitness ? digest(receiptWitness) : null,
      superseded_audits_sha256: digest(pendingAudits),
      issued_at: new Date(issued).toISOString(), expires_at: new Date(issued + 60000).toISOString(), issuer_id: proof.PRINCIPAL, issuer_key_id: reconciliationKeyId };
    const key = loadKey(reconciliationKeyId, reconciliationKeyFile);
    const signed = { ...certificate, signature: crypto.sign(null, Buffer.from(canonical(certificate)), key).toString('base64') };
    outputs.persist(witness); outputs.persist(signed); if (receiptWitness) outputs.persist(receiptWitness);
    state = await append(state, record, 'INVOCATION_RECONCILED', { certificate: signed, witness, receipt_witness: receiptWitness, superseded_audits: pendingAudits });
    record = state.invocations[invocationId];
    return finishReceipt(state, record);
  }
  return Object.freeze({ reconcile, registered: false });
}

module.exports = { createManagedSourceReconciler };
