'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { managedSourceContext } = require('./fixtures/managed-source-context');
const { openManagedSourceBroker } = require('../../scripts/control-plane/managed-source-broker');
const reducer = require('../../scripts/control-plane/run-reducer');
const crypto = require('node:crypto');
const protectedState = require('../../scripts/control-plane/protected-state');
const posix = { skip: process.platform === 'win32' && 'managed source prototype requires POSIX private storage' };

test('managed source broker reads the approved revision and returns only a persisted exact observation/receipt', posix, async (t) => {
  const f = await managedSourceContext(t);
  const broker = await openManagedSourceBroker(f.options);
  fs.writeFileSync(path.join(f.repositoryRoot, 'docs/input.txt'), 'uncommitted replacement must not be read');
  const request = { tool: 'read_source', arguments: { path: 'docs/input.txt' } };
  const result = await broker.call(request);
  assert.equal(result.output.content, 'approved immutable source fact\n');
  assert.equal(result.output.source_sha, f.sourceSha);
  assert.equal(result.receipt.outcome, 'succeeded');
  assert.equal(result.replayed, false);
  assert.equal(broker.registered, false);
  const state = await reducer.replayEventsProtected(f.journal, f.context);
  const invocation = Object.values(state.invocations)[0];
  assert.equal(invocation.status, 'settled');
  assert.equal(invocation.receipt_id, result.receipt.receipt_id);
  assert.equal(state.tasks.T001.usage_complete, false, 'tool receipt cannot claim complete model usage');
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
  const count = state.events.length;
  const again = await (await openManagedSourceBroker(f.options)).call(request);
  assert.deepEqual(again, { ...result, replayed: true });
  assert.equal((await reducer.replayEventsProtected(f.journal, f.context)).events.length, count, 'duplicate reply must not perform a second operation');
});

test('malformed tools/arguments and ungranted paths persist denial without output or reservation', posix, async (t) => {
  const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
  const cases = [
    [{ tool: 'shell', arguments: { command: 'unused' } }, 'BROKER_TOOL_UNKNOWN'],
    [{ tool: 'read_source', arguments: { path: '../outside.txt' } }, 'BROKER_ARGUMENTS_INVALID'],
    [{ tool: 'read_source', arguments: { path: 'outside.txt' } }, 'GRANT_PATH_DENIED'],
    [{ tool: 'read_source', arguments: { path: 'docs/input.txt', source_sha: 'f'.repeat(40) } }, 'BROKER_ARGUMENTS_INVALID'],
    [{ tool: 'read_source', arguments: { path: 'docs/input.txt' }, adapter: {} }, 'BROKER_REQUEST_INVALID'],
  ];
  for (const [request, code] of cases) await assert.rejects(broker.call(request), { code });
  const state = await reducer.replayEventsProtected(f.journal, f.context);
  assert.equal(Object.values(state.decisions).length, cases.length);
  assert.ok(Object.values(state.decisions).every((row) => row.decision.allowed === false));
  assert.equal(Object.values(state.invocations).length, 0);
  assert.deepEqual(fs.readdirSync(f.outputRoot), []);
});

test('signed but wrong host/model/runtime/revision evidence, bad signatures and expired evidence cannot open a broker', posix, async (t) => {
  const f = await managedSourceContext(t);
  for (const change of [{ model_id: 'other/model' }, { runtime_id: 'other-runtime' }, { source_sha: 'f'.repeat(40) }, { runtime_image_digest: `sha256:${'f'.repeat(64)}` }, { execution_id: 'other-execution' }]) {
    const evidence = structuredClone(f.options.hostEvidence);
    evidence.modelRuntime = f.sign({ ...evidence.modelRuntime, ...change });
    await assert.rejects(openManagedSourceBroker({ ...f.options, hostEvidence: evidence }), { code: 'TRUST_BINDING_MISMATCH' });
  }
  const expired = structuredClone(f.options.hostEvidence);
  expired.adapter = f.sign({ ...expired.adapter, issued_at: new Date(Date.now() - 120000).toISOString(), expires_at: new Date(Date.now() - 60000).toISOString() });
  await assert.rejects(openManagedSourceBroker({ ...f.options, hostEvidence: expired }), { code: 'BROKER_ATTESTATION_EXPIRED' });
  const bad = structuredClone(f.options.hostEvidence);
  const bytes = Buffer.from(bad.launcher.signature, 'base64'); bytes[0] ^= 1; bad.launcher.signature = bytes.toString('base64');
  await assert.rejects(openManagedSourceBroker({ ...f.options, hostEvidence: bad }), { code: 'TRUST_EVIDENCE_UNVERIFIED' });
  assert.deepEqual(fs.readdirSync(f.outputRoot), []);
});

test('revoked verifier evidence and an unavailable audit journal fail closed before a read', posix, async (t) => {
  const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
  f.deniedKinds.add('modelRuntime');
  await assert.rejects(broker.call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } }), { code: 'TRUST_EVIDENCE_UNVERIFIED' });
  assert.deepEqual(fs.readdirSync(f.outputRoot), []);
  fs.writeFileSync(f.journal, '');
  await assert.rejects(broker.call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } }), { code: 'BROKER_DENIAL_AUDIT_FAILED' });
  assert.deepEqual(fs.readdirSync(f.outputRoot), []);
});

test('one grant cannot change arguments after settlement and corrupt stored replies never become accepted output', posix, async (t) => {
  const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
  await broker.call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } });
  await assert.rejects(broker.call({ tool: 'read_source', arguments: { path: 'docs/other.txt' } }), { code: 'BROKER_GRANT_ALREADY_BOUND' });
  const blob = fs.readdirSync(f.outputRoot).find((name) => name.endsWith('.json'));
  fs.writeFileSync(path.join(f.outputRoot, blob), '{"forged":true}');
  await assert.rejects(broker.call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } }), { code: 'BROKER_OUTPUT_HASH_MISMATCH' });
});

test('UTF-8 BOM and binary results round-trip to the exact approved source bytes', posix, async (t) => {
  for (const content of [Buffer.from('\ufeffexact source\n'), Buffer.from([0, 0xff, 0xc0, 0x80, 10])]) {
    const f = await managedSourceContext(t, { content });
    const result = await (await openManagedSourceBroker(f.options)).call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } });
    const bytes = Buffer.from(result.output.content, result.output.encoding === 'utf8' ? 'utf8' : 'base64');
    assert.deepEqual(bytes, content);
    assert.equal(bytes.length, result.output.byte_length);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), result.output.content_sha256);
  }
});

test('runtime revocation during dispatch or settlement withholds source bytes and blocks cached replies', posix, async (t) => {
  for (const boundary of ['INVOCATION_DISPATCHED', 'RUNTIME_RECEIPT_RECORDED']) {
    const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
    const original = protectedState.appendAndAdvance;
    protectedState.appendAndAdvance = async (input) => {
      const result = await original(input);
      if (input.event.event_type === boundary) f.deniedKinds.add('modelRuntime');
      return result;
    };
    try {
      const request = { tool: 'read_source', arguments: { path: 'docs/input.txt' } };
      await assert.rejects(broker.call(request), { code: 'TRUST_EVIDENCE_UNVERIFIED' });
      const state = await reducer.replayEventsProtected(f.journal, f.context);
      const invocation = Object.values(state.invocations)[0];
      assert.equal(invocation.status, 'settled');
      assert.equal(invocation.observation.outcome, boundary === 'INVOCATION_DISPATCHED' ? 'failed' : 'succeeded');
      if (boundary === 'INVOCATION_DISPATCHED') {
        const stored = JSON.parse(fs.readFileSync(path.join(f.outputRoot, `${invocation.observation.output_sha256}.json`), 'utf8'));
        assert.deepEqual(stored, { failure_code: 'TRUST_EVIDENCE_UNVERIFIED' });
      }
      await assert.rejects(broker.call(request), { code: 'TRUST_EVIDENCE_UNVERIFIED' });
      assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    } finally { protectedState.appendAndAdvance = original; }
  }
});

test('one exact-event retry repairs a lost acknowledgement at each invocation boundary', posix, async (t) => {
  for (const boundary of ['CAPABILITY_DECIDED', 'INVOCATION_PREPARED', 'INVOCATION_DISPATCHED', 'INVOCATION_OBSERVED', 'RUNTIME_RECEIPT_RECORDED']) {
    const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
    const method = boundary === 'INVOCATION_PREPARED' ? 'appendInvocation' : 'appendAndAdvance';
    const original = protectedState[method]; let lost = false;
    protectedState[method] = async (input) => {
      const result = await original(input);
      if (!lost && input.event.event_type === boundary) { lost = true; throw new Error('controlled lost acknowledgement'); }
      return result;
    };
    try {
      const result = await broker.call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } });
      assert.equal(lost, true);
      assert.equal(result.output.content, 'approved immutable source fact\n');
      const state = await reducer.replayEventsProtected(f.journal, f.context);
      assert.equal(Object.values(state.receipts).length, 1);
      assert.equal(state.events.filter((event) => event.event_type === boundary).length, 1);
      assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    } finally { protectedState[method] = original; }
  }
});

test('competing broker handles cannot execute or settle the same grant twice', posix, async (t) => {
  const f = await managedSourceContext(t);
  const brokers = await Promise.all([openManagedSourceBroker(f.options), openManagedSourceBroker(f.options)]);
  const request = { tool: 'read_source', arguments: { path: 'docs/input.txt' } };
  const results = await Promise.allSettled(brokers.map((broker) => broker.call(request)));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const state = await reducer.replayEventsProtected(f.journal, f.context);
  assert.equal(Object.values(state.receipts).length, 1);
  assert.equal(state.events.filter((event) => event.event_type === 'INVOCATION_DISPATCHED').length, 1);
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
});

test('failed output persistence returns no content and cannot repeat an unresolved invocation', posix, async (t) => {
  const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
  const original = protectedState.appendAndAdvance; let interrupted = false;
  protectedState.appendAndAdvance = async (input) => {
    const result = await original(input);
    if (!interrupted && input.event.event_type === 'INVOCATION_DISPATCHED') {
      interrupted = true;
      fs.renameSync(f.outputRoot, `${f.outputRoot}-unavailable`);
      fs.writeFileSync(f.outputRoot, 'controlled unavailable output directory');
    }
    return result;
  };
  try {
    const request = { tool: 'read_source', arguments: { path: 'docs/input.txt' } };
    await assert.rejects(broker.call(request), { code: 'BROKER_OUTCOME_UNCONFIRMED' });
    fs.unlinkSync(f.outputRoot); fs.renameSync(`${f.outputRoot}-unavailable`, f.outputRoot);
    await assert.rejects(broker.call(request), { code: 'BROKER_RECONCILIATION_REQUIRED' });
    const state = await reducer.replayEventsProtected(f.journal, f.context);
    assert.equal(Object.values(state.invocations)[0].status, 'dispatched');
    assert.equal(Object.values(state.receipts).length, 0);
    assert.deepEqual(fs.readdirSync(f.outputRoot), []);
  } finally { protectedState.appendAndAdvance = original; }
});
