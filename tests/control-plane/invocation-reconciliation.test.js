'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const trust = require('./trust-fixture');
const { managedSourceContext } = require('./fixtures/managed-source-context');
const reducer = require('../../scripts/control-plane/run-reducer');
const protectedState = require('../../scripts/control-plane/protected-state');
const { openManagedSourceBroker } = require('../../scripts/control-plane/managed-source-broker');
const { createManagedSourceReconciler } = require('../../scripts/control-plane/managed-source-reconciler');
const { createProtectedJournalOutbox } = require('../../scripts/control-plane/protected-journal-outbox');
const { createBrokerArtifactStore } = require('../../scripts/control-plane/broker-artifact-store');
const { canonical } = require('../../scripts/control-plane/compiler');
const { digest } = require('../../scripts/control-plane/invocation-intent');
const proof = require('../../scripts/control-plane/invocation-reconciliation');
const { createInvocationIntent } = require('../../scripts/control-plane/invocation-intent');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const posix = { skip: process.platform === 'win32' && 'source reconciliation requires POSIX private storage' };
const request = { tool: 'read_source', arguments: { path: 'docs/input.txt' } };

async function context(t) {
  const f = await managedSourceContext(t);
  const originalTrust = fs.readFileSync(trust.trustPath);
  t.after(() => fs.writeFileSync(trust.trustPath, originalTrust));
  const pair = crypto.generateKeyPairSync('ed25519');
  const keyFile = path.join(f.root, 'reconciliation.pem');
  fs.writeFileSync(keyFile, pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  function editTrust(change) {
    const registry = JSON.parse(fs.readFileSync(trust.trustPath)); change(registry);
    fs.writeFileSync(trust.trustPath, JSON.stringify(registry));
  }
  editTrust((registry) => {
    registry.keys[trust.keyId].allow_unanchored_observation_reconciliation = true;
    registry.keys['fixture-auditor'] = { public_key: pair.publicKey.export({ type: 'spki', format: 'pem' }),
      purposes: ['reconciliation'], principals: [proof.PRINCIPAL] };
  });
  const options = { ...f.options, runId: f.grant.run_id, reconciliationKeyId: 'fixture-auditor', reconciliationKeyFile: keyFile };
  const outbox = createProtectedJournalOutbox(options);
  const replay = () => reducer.replayEventsProtected(f.journal, f.context);
  const reconcile = (id) => createManagedSourceReconciler(options).reconcile(id);
  async function interrupt(type) {
    const broker = await openManagedSourceBroker(f.options);
    const original = protectedState.appendAndAdvance;
    protectedState.appendAndAdvance = async (input) => {
      if (input.event.event_type === type) throw new Error('private fixture stops before protected admission');
      return original(input);
    };
    try { await assert.rejects(broker.call(request), { code: 'BROKER_OUTCOME_UNCONFIRMED' }); }
    finally { protectedState.appendAndAdvance = original; }
    const state = await replay();
    return { state, record: Object.values(state.invocations)[0], pending: outbox.inspectPending() };
  }
  return { ...f, options, outbox, replay, reconcile, interrupt, editTrust, pair };
}

test('separate audit settles an unanchored signed read using the approved Git object, with one consumption and no source disclosure', posix, async (t) => {
  const f = await context(t); const { record, pending } = await f.interrupt('INVOCATION_OBSERVED');
  assert.equal(record.status, 'dispatched'); assert.equal(pending.length, 1);
  fs.writeFileSync(path.join(f.repositoryRoot, 'docs/input.txt'), 'working tree is not audit authority');
  const result = await f.reconcile(record.intent.invocation_id);
  assert.deepEqual(Object.keys(result).sort(), ['may_execute', 'receipt_id', 'reconciled', 'status']);
  assert.equal(result.status, 'settled'); assert.equal(result.may_execute, false);
  const state = await f.replay(); const current = state.invocations[record.intent.invocation_id];
  assert.equal(current.status, 'settled'); assert.equal(current.reconciled_from, 'dispatched');
  assert.equal(current.reconciliation_evidence_refs.length, 2);
  assert.equal(state.tasks.T001.usage_complete, false);
  assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_DISPATCHED').length, 1);
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
  assert.deepEqual(f.outbox.inspectPending(), []);
  const count = state.events.length;
  assert.deepEqual(await f.reconcile(record.intent.invocation_id), result);
  assert.equal((await f.replay()).events.length, count);
  assert.equal((await (await openManagedSourceBroker(f.options)).call(request)).replayed, true);
});

test('a saved producer receipt retains its exact identity, timing and result after reconciliation', posix, async (t) => {
  const f = await context(t); const { record, pending } = await f.interrupt('RUNTIME_RECEIPT_RECORDED');
  assert.equal(record.status, 'observed');
  const original = pending.find((event) => event.event_type === 'RUNTIME_RECEIPT_RECORDED');
  assert.ok(original);
  const result = await f.reconcile(record.intent.invocation_id); const state = await f.replay();
  assert.equal(result.receipt_id, original.payload.receipt.receipt_id);
  assert.deepEqual(state.receipts[result.receipt_id].receipt, original.payload.receipt);
  assert.deepEqual(state.events.find((event) => event.event_type === 'INVOCATION_RECONCILED').payload.receipt_witness, original);
  assert.deepEqual(f.outbox.inspectPending(), []);
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
});

test('missing signed observation stays uncertain despite an available output blob and cannot repeat the host operation', posix, async (t) => {
  const f = await context(t); const { record, pending } = await f.interrupt('INVOCATION_OBSERVED');
  const witness = pending[0];
  fs.unlinkSync(path.join(`${f.journal}.pending`, `${String(witness.sequence).padStart(12, '0')}-${witness.event_hash}.json`));
  assert.ok(fs.readdirSync(f.outputRoot).length);
  const result = await f.reconcile(record.intent.invocation_id);
  assert.deepEqual(result, { status: 'uncertain', may_execute: false, failure_code: 'OBSERVATION_WITNESS_MISSING' });
  const state = await f.replay(); assert.equal(Object.keys(state.receipts).length, 0);
  const count = state.events.length;
  assert.deepEqual(await f.reconcile(record.intent.invocation_id), result);
  assert.equal((await f.replay()).events.length, count);
  await assert.rejects((await openManagedSourceBroker(f.options)).call(request), { code: 'BROKER_RECONCILIATION_REQUIRED' });
});

test('the signer must have a separate public key, dedicated purpose and matching private key', posix, async (t) => {
  const f = await context(t); const baseline = fs.readFileSync(trust.trustPath);
  for (const [change, code] of [
    [(registry) => { registry.keys['fixture-auditor'].public_key = registry.keys[trust.keyId].public_key; }, 'RECONCILIATION_KEY_NOT_INDEPENDENT'],
    [(registry) => { registry.keys['fixture-auditor'].purposes.push('event'); }, 'RECONCILIATION_KEY_UNTRUSTED'],
    [(registry) => { registry.keys['fixture-auditor'].principals = ['agent:planner']; }, 'RECONCILIATION_KEY_UNTRUSTED'],
    [(registry) => { registry.keys['fixture-auditor'].revoked = true; }, 'RECONCILIATION_KEY_UNAVAILABLE'],
    [(registry) => { registry.keys['fixture-auditor'].public_key = crypto.generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' }); }, 'RECONCILIATION_SIGNER_INVALID'],
  ]) {
    f.editTrust(change);
    assert.throws(() => createManagedSourceReconciler(f.options), { code });
    fs.writeFileSync(trust.trustPath, baseline);
  }
});

test('unanchored evidence requires explicit current producer trust; revocation and compromise fail closed', posix, async (t) => {
  const f = await context(t); const { record } = await f.interrupt('INVOCATION_OBSERVED');
  const baseline = fs.readFileSync(trust.trustPath);
  for (const [change, code] of [
    [(key) => { delete key.allow_unanchored_observation_reconciliation; }, 'RECONCILIATION_WITNESS_POLICY_REQUIRED'],
    [(key) => { key.revoked = true; }, 'RECONCILIATION_KEY_UNAVAILABLE'],
    [(key) => { key.compromised_at = new Date().toISOString(); }, 'RECONCILIATION_KEY_UNAVAILABLE'],
  ]) {
    f.editTrust((registry) => change(registry.keys[trust.keyId]));
    await assert.rejects(f.reconcile(record.intent.invocation_id), { code });
    fs.writeFileSync(trust.trustPath, baseline);
  }
  assert.equal((await f.replay()).invocations[record.intent.invocation_id].status, 'dispatched');
});

test('a correctly signed producer witness cannot certify substituted source bytes', posix, async (t) => {
  const f = await context(t); const { state, record, pending } = await f.interrupt('INVOCATION_OBSERVED');
  const original = pending[0]; const store = createBrokerArtifactStore(f.outputRoot);
  const output = store.read(original.payload.output_sha256);
  const content = 'producer signed the wrong bytes\n';
  const stored = store.persist({ ...output, content, byte_length: Buffer.byteLength(content), content_sha256: crypto.createHash('sha256').update(content).digest('hex') });
  const witness = reducer.createEvent({ ...original, payload: { ...original.payload, output_sha256: stored.sha256, evidence_refs: [stored.reference] } });
  fs.unlinkSync(path.join(`${f.journal}.pending`, `${String(original.sequence).padStart(12, '0')}-${original.event_hash}.json`));
  fs.writeFileSync(path.join(`${f.journal}.pending`, `${String(witness.sequence).padStart(12, '0')}-${witness.event_hash}.json`), `${JSON.stringify(witness)}\n`, { mode: 0o600 });
  assert.equal(proof.observation(state, record, witness).event_hash, witness.event_hash);
  await assert.rejects(f.reconcile(record.intent.invocation_id), { code: 'RECONCILIATION_SOURCE_MISMATCH' });
  assert.equal(Object.keys((await f.replay()).receipts).length, 0);
});

test('interrupted receipt publication resumes from the accepted audit without a second audit or dispatch', posix, async (t) => {
  const f = await context(t); const { record } = await f.interrupt('INVOCATION_OBSERVED');
  const original = protectedState.appendAndAdvance;
  protectedState.appendAndAdvance = async (input) => {
    if (input.event.event_type === 'RUNTIME_RECEIPT_RECORDED') throw new Error('private fixture interruption before receipt commit');
    return original(input);
  };
  try { await assert.rejects(f.reconcile(record.intent.invocation_id), /fixture interruption/); }
  finally { protectedState.appendAndAdvance = original; }
  assert.equal((await f.replay()).invocations[record.intent.invocation_id].status, 'observed');
  const result = await f.reconcile(record.intent.invocation_id);
  assert.equal(result.status, 'settled'); const state = await f.replay();
  assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_RECONCILED').length, 1);
  assert.equal(state.events.filter((event) => event.event_type === 'RUNTIME_RECEIPT_RECORDED').length, 1);
  assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_DISPATCHED').length, 1);
  assert.deepEqual(f.outbox.inspectPending(), []);
});

test('failed-result evidence requires a typed string failure code rather than a coercible array', posix, async (t) => {
  const f = await context(t); const { record, pending } = await f.interrupt('INVOCATION_OBSERVED');
  const original = pending[0]; const stored = createBrokerArtifactStore(f.outputRoot).persist({ failure_code: ['FORGED_FAILURE'] });
  const witness = reducer.createEvent({ ...original, payload: { ...original.payload, outcome: 'failed', output_sha256: stored.sha256, evidence_refs: [stored.reference] } });
  fs.unlinkSync(path.join(`${f.journal}.pending`, `${String(original.sequence).padStart(12, '0')}-${original.event_hash}.json`));
  fs.writeFileSync(path.join(`${f.journal}.pending`, `${String(witness.sequence).padStart(12, '0')}-${witness.event_hash}.json`), `${JSON.stringify(witness)}\n`, { mode: 0o600 });
  await assert.rejects(f.reconcile(record.intent.invocation_id), { code: 'RECONCILIATION_OUTPUT_INVALID' });
  assert.equal(Object.keys((await f.replay()).receipts).length, 0);
});

test('accepted certificates replay after their window; new expired, stale-head or modified evidence is rejected', posix, async (t) => {
  const f = await context(t); const { state, record } = await f.interrupt('INVOCATION_OBSERVED');
  await f.reconcile(record.intent.invocation_id);
  const event = (await f.replay()).events.find((item) => item.event_type === 'INVOCATION_RECONCILED');
  const { certificate, witness, receipt_witness: receipt } = event.payload;
  function signed(change) {
    const { signature, ...body } = { ...certificate, ...change };
    return { ...body, signature: crypto.sign(null, Buffer.from(canonical(body)), f.pair.privateKey).toString('base64') };
  }
  const before = Date.now; Date.now = () => Date.parse(certificate.expires_at) + 1;
  try {
    assert.throws(() => proof.verifyReconciliation(state, certificate, witness, receipt, event), { code: 'RECONCILIATION_CERTIFICATE_EXPIRED' });
    assert.ok(proof.verifyReconciliation(state, certificate, witness, receipt, event, { replay: true }));
    assert.equal((await f.replay()).invocations[record.intent.invocation_id].status, 'settled');
  } finally { Date.now = before; }
  assert.throws(() => proof.verifyReconciliation(state, signed({ expected_head_hash: 'f'.repeat(64) }), witness, receipt, event), { code: 'RECONCILIATION_SUBJECT_MISMATCH' });
  assert.throws(() => proof.verifyReconciliation(state, signed({ expected_status: 'uncertain' }), witness, receipt, event), { code: 'RECONCILIATION_SUBJECT_MISMATCH' });
  assert.throws(() => proof.verifyReconciliation(state, signed({ output_sha256: 'f'.repeat(64) }), witness, receipt, event), { code: 'RECONCILIATION_EVIDENCE_MISMATCH' });
  assert.equal(digest(witness), certificate.witness_sha256);
});

test('a prepared operation is aborted, remains terminal and never gains dispatch authority', posix, async (t) => {
  const f = await context(t);
  const decision = { ...f.decision, path: 'docs/input.txt', evaluated_at: new Date().toISOString() };
  await f.append('CAPABILITY_DECIDED', { decision });
  const intent = createInvocationIntent({ grant: f.grant, decision, adapterId: f.options.binding.adapter_id, toolArguments: request.arguments });
  await f.append('INVOCATION_PREPARED', { intent });
  assert.deepEqual(await f.reconcile(intent.invocation_id), { status: 'aborted', may_execute: false });
  const state = await f.replay(); const count = state.events.length;
  assert.deepEqual(await f.reconcile(intent.invocation_id), { status: 'aborted', may_execute: false });
  assert.equal((await f.replay()).events.length, count);
  assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_DISPATCHED').length, 0);
  assert.deepEqual(fs.readdirSync(f.outputRoot), []);
});

test('an accepted audit cannot settle from corrupt output after a restart', posix, async (t) => {
  const f = await context(t); const { record, pending } = await f.interrupt('INVOCATION_OBSERVED');
  const original = protectedState.appendAndAdvance;
  protectedState.appendAndAdvance = async (input) => {
    if (input.event.event_type === 'RUNTIME_RECEIPT_RECORDED') throw new Error('stop before receipt');
    return original(input);
  };
  try { await assert.rejects(f.reconcile(record.intent.invocation_id), /stop before receipt/); }
  finally { protectedState.appendAndAdvance = original; }
  const file = path.join(f.outputRoot, `${pending[0].payload.output_sha256}.json`); const bytes = fs.readFileSync(file);
  fs.writeFileSync(file, '{"forged":true}');
  await assert.rejects(f.reconcile(record.intent.invocation_id), { code: 'BROKER_OUTPUT_HASH_MISMATCH' });
  assert.equal(Object.keys((await f.replay()).receipts).length, 0);
  fs.writeFileSync(file, bytes);
  assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled');
});

test('an unadmitted audit retries exact live bytes, or durably embeds and retires an expired candidate', posix, async (t) => {
  for (const expire of [false, true]) await t.test(expire ? 'expired candidate' : 'live candidate', async (t) => {
    const f = await context(t); const { record } = await f.interrupt('INVOCATION_OBSERVED');
    const original = protectedState.appendAndAdvance;
    protectedState.appendAndAdvance = async (input) => {
      if (input.event.event_type === 'INVOCATION_RECONCILED') throw new Error('before audit admission');
      return original(input);
    };
    try { await assert.rejects(f.reconcile(record.intent.invocation_id), /before audit admission/); }
    finally { protectedState.appendAndAdvance = original; }
    const pending = f.outbox.inspectPending().find((item) => item.event_type === 'INVOCATION_RECONCILED'); assert.ok(pending);
    const now = Date.now;
    if (expire) Date.now = () => Date.parse(pending.payload.certificate.expires_at) + 1;
    try { assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled'); }
    finally { Date.now = now; }
    const state = await f.replay(); const accepted = state.events.find((item) => item.event_type === 'INVOCATION_RECONCILED');
    if (expire) {
      assert.notEqual(accepted.event_id, pending.event_id);
      assert.deepEqual(accepted.payload.superseded_audits, [pending]);
      assert.equal(accepted.payload.certificate.superseded_audits_sha256, digest([pending]));
    } else assert.deepEqual(accepted, pending);
    assert.deepEqual(f.outbox.inspectPending(), []);
    assert.equal(state.events.filter((item) => item.event_type === 'INVOCATION_RECONCILED').length, 1);
    assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
  });
});

test('a signed observation that was invalid at its actual historical prefix cannot be audited', posix, async (t) => {
  const f = await context(t); const { record, pending } = await f.interrupt('INVOCATION_OBSERVED');
  await f.append('INVOCATION_UNCERTAIN', { invocation_id: record.intent.invocation_id, failure_code: 'CONTROLLED_UNCERTAIN' });
  const state = await f.replay(); const original = pending[0];
  const witness = reducer.createEvent({ ...original, sequence: state.events.length, previous_hash: state.events.at(-1).event_hash });
  assert.throws(() => proof.observation(state, state.invocations[record.intent.invocation_id], witness), { code: 'INVOCATION_OBSERVATION_INVALID' });
  // The earlier witness remains valid at its earlier actual prefix, even
  // though an UNCERTAIN event now occupies that same sequence in this branch.
  assert.equal(proof.observation(state, state.invocations[record.intent.invocation_id], original).event_hash, original.event_hash);
  assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled');
});

test('repeated expired audit interruptions retain every raw candidate exactly once, then clear pending files', posix, async (t) => {
  const f = await context(t); const { record } = await f.interrupt('INVOCATION_OBSERVED');
  const original = protectedState.appendAndAdvance; const now = Date.now; let clock = now();
  Date.now = () => clock;
  protectedState.appendAndAdvance = async (input) => {
    if (input.event.event_type === 'INVOCATION_RECONCILED') throw new Error('repeated pre-admission interruption');
    return original(input);
  };
  let pending;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(f.reconcile(record.intent.invocation_id), /repeated pre-admission interruption/);
      pending = f.outbox.inspectPending().filter((item) => item.event_type === 'INVOCATION_RECONCILED');
      clock = Math.max(...pending.map((item) => Date.parse(item.payload.certificate.expires_at))) + 1;
    }
    protectedState.appendAndAdvance = original;
    assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled');
  } finally { protectedState.appendAndAdvance = original; Date.now = now; }
  assert.equal(pending.length, 2);
  const accepted = (await f.replay()).events.find((item) => item.event_type === 'INVOCATION_RECONCILED');
  assert.equal(accepted.payload.superseded_audits.length, 1);
  assert.equal(accepted.payload.superseded_audits[0].payload.superseded_audits.length, 1);
  assert.deepEqual(f.outbox.inspectPending(), []);
});

test('lost acknowledgements after protected audit or receipt commit repair exact events without duplicate effects', posix, async (t) => {
  for (const boundary of ['INVOCATION_RECONCILED', 'RUNTIME_RECEIPT_RECORDED']) await t.test(boundary, async (t) => {
    const f = await context(t); const { record } = await f.interrupt('INVOCATION_OBSERVED');
    const original = protectedState.appendAndAdvance;
    protectedState.appendAndAdvance = async (input) => {
      const result = await original(input);
      if (input.event.event_type === boundary) throw new Error('after protected commit');
      return result;
    };
    try { await assert.rejects(f.reconcile(record.intent.invocation_id), /after protected commit/); }
    finally { protectedState.appendAndAdvance = original; }
    assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled');
    const state = await f.replay();
    assert.equal(state.events.filter((item) => item.event_type === boundary).length, 1);
    assert.equal(state.events.filter((item) => item.event_type === 'INVOCATION_DISPATCHED').length, 1);
    assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    assert.deepEqual(f.outbox.inspectPending(), []);
  });
});

test('reconciliation after cancellation settles only historical facts and never reactivates the run or releases source bytes', posix, async (t) => {
  const f = await context(t); const { record } = await f.interrupt('INVOCATION_OBSERVED');
  await f.append('RUN_CANCELLED', {}, undefined, { task_id: null, grant_id: null });
  assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled');
  assert.equal((await f.replay()).status, 'cancelled');
  await assert.rejects((await openManagedSourceBroker(f.options)).call(request));
});

test('actual producer death after observation publication is audited by a fresh service with no second dispatch', { ...posix, timeout: 30000 }, async (t) => {
  const f = await context(t); let observationRequests = 0;
  const server = http.createServer(async (req, res) => {
    try {
      let bytes = ''; for await (const chunk of req) { bytes += chunk; if (bytes.length > 1024 * 1024) throw new Error('fixture request limit'); }
      const { method, input } = JSON.parse(bytes);
      if (!['readHead', 'appendAndAdvance', 'appendInvocation', 'readInvocation'].includes(method) || input.run_id !== f.grant.run_id) throw new Error('fixture request denied');
      if (input.event?.event_type === 'INVOCATION_OBSERVED') observationRequests++;
      const result = await f.context.provider[method](input);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(result));
    } catch (error) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: error.code || 'FIXTURE_DENIED' })); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const input = path.join(f.root, 'producer.json');
  const { provider, verifier, ...options } = f.options;
  fs.writeFileSync(input, JSON.stringify({ options, endpoint: `http://127.0.0.1:${server.address().port}` }), { mode: 0o600 });
  try {
    const result = await runBoundedProcess(process.execPath, [path.join(__dirname, 'fixtures/source-observation-crash.js'), input], {
      env: { PATH: '/usr/bin:/bin', AIW_CONTROL_PLANE_TRUST_STORE: trust.trustPath,
        AIW_CONTROL_PLANE_SIGNING_KEY_FILE: path.join(trust.fixtureRoot, 'signing-key.pem'), AIW_CONTROL_PLANE_SIGNING_KEY_ID: trust.keyId,
        AIW_CONTROL_PLANE_STATE_ROOT: f.root }, timeoutMs: 10000,
    });
    assert.equal(result.signal, 'SIGKILL', JSON.stringify(result));
    const before = await f.replay(); const record = Object.values(before.invocations)[0];
    assert.equal(record.status, 'dispatched'); assert.equal(observationRequests, 0);
    assert.ok(f.outbox.inspectPending().some((event) => event.event_type === 'INVOCATION_OBSERVED'));
    assert.equal((await f.reconcile(record.intent.invocation_id)).status, 'settled');
    const state = await f.replay();
    assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_DISPATCHED').length, 1);
    assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_RECONCILED').length, 1);
    assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    assert.deepEqual(f.outbox.inspectPending(), []);
    assert.deepEqual(fs.readdirSync(`${f.journal}.pending`), []);
    assert.equal(state.tasks.T001.usage_complete, false);
  } finally { await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); }
});
