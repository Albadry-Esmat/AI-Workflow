'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const reducer = require('../../scripts/control-plane/run-reducer');
const { createProtectedJournalOutbox } = require('../../scripts/control-plane/protected-journal-outbox');
const { createInvocationIntent, classifyInvocation } = require('../../scripts/control-plane/invocation-intent');
const { managedSourceContext } = require('./fixtures/managed-source-context');
const { openManagedSourceBroker } = require('../../scripts/control-plane/managed-source-broker');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const trust = require('./trust-fixture');
const posix = { skip: !['darwin', 'linux'].includes(process.platform), timeout: 30000 };
function outbox(f, provider = f.context.provider) { return createProtectedJournalOutbox({ journalPath: f.journal, runId: f.grant.run_id, provider, verifier: f.context.verifier }); }
function candidate(f, type, payload) {
  const state = reducer.replayEvents(f.journal);
  return reducer.createEvent({ run_id: f.grant.run_id, task_id: f.grant.task_id, grant_id: f.grant.grant_id,
    event_type: type, actor_id: 'control-plane-dispatcher', payload, sequence: state.events.length, previous_hash: state.events.at(-1).event_hash });
}
async function preparation(t) {
  const f = await managedSourceContext(t);
  const decision = { ...f.decision, path: 'docs/input.txt', evaluated_at: new Date().toISOString() };
  await f.append('CAPABILITY_DECIDED', { decision });
  const intent = createInvocationIntent({ grant: f.grant, decision, adapterId: f.options.binding.adapter_id, toolArguments: { path: decision.path } });
  return { ...f, event: candidate(f, 'INVOCATION_PREPARED', { intent }), intent };
}
function pendingName(f, event = f.event) { return path.join(`${f.journal}.pending`, `${String(event.sequence).padStart(12, '0')}-${event.event_hash}.json`); }
async function lostAcknowledgements(f) {
  const provider = { ...f.context.provider, async appendInvocation(input) { await f.context.provider.appendInvocation(input); throw new Error('controlled post-commit lost reply'); } };
  await assert.rejects(outbox(f, provider).append(f.event), { code: 'PROTECTED_APPEND_UNAVAILABLE' });
  assert.equal(fs.existsSync(pendingName(f)), true);
}

test('durable exact events survive handle loss and repair after expiry without granting another execution', posix, async (t) => {
  const f = await preparation(t); const before = fs.readFileSync(f.journal);
  await lostAcknowledgements(f);
  assert.deepEqual(fs.readFileSync(f.journal), before);
  const now = Date.now;
  try {
    const later = now() + 600000; Date.now = () => later;
    const recovered = await outbox(f).recover();
    assert.equal(recovered.repaired, true); assert.equal(recovered.pending_count, 0);
    const invocation = recovered.state.invocations[f.intent.invocation_id];
    assert.equal(invocation.status, 'prepared'); assert.equal(classifyInvocation(invocation).may_execute, false);
    assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    assert.equal((await outbox(f).recover()).repaired, false);
    assert.deepEqual(fs.readdirSync(f.outputRoot), []);
  } finally { Date.now = now; }
});

test('matching torn bytes repair atomically, conflicting bytes and missing consumption never do', posix, async (t) => {
  const f = await preparation(t); const prefix = fs.readFileSync(f.journal);
  await lostAcknowledgements(f);
  const bytes = fs.readFileSync(pendingName(f));
  fs.appendFileSync(f.journal, bytes.subarray(0, Math.floor(bytes.length / 2)));
  const repaired = await outbox(f).recover();
  assert.equal(repaired.repaired, true);
  assert.deepEqual(fs.readFileSync(f.journal), Buffer.concat([prefix, bytes]));
  // The same exact recovery data does not excuse corrupt local tail bytes.
  fs.writeFileSync(pendingName(f), bytes, { mode: 0o600 });
  fs.writeFileSync(f.journal, Buffer.concat([prefix, Buffer.from('{"conflicting":')]));
  const conflict = fs.readFileSync(f.journal);
  await assert.rejects(outbox(f).recover(), { code: 'JOURNAL_RECOVERY_TAIL_CONFLICT' });
  assert.deepEqual(fs.readFileSync(f.journal), conflict);
  fs.writeFileSync(f.journal, prefix); f.db.tables.get('aiw-test-consumptions').clear();
  await assert.rejects(outbox(f).recover(), { code: 'TRUST_CONTRACT_INVALID' });
  assert.deepEqual(fs.readFileSync(f.journal), prefix);
});

test('a protected head without the exact signed candidate cannot invent missing journal data', posix, async (t) => {
  const f = await preparation(t); await lostAcknowledgements(f);
  fs.unlinkSync(pendingName(f)); const before = fs.readFileSync(f.journal);
  await assert.rejects(outbox(f).recover(), { code: 'JOURNAL_RECOVERY_CANDIDATE_MISSING' });
  assert.deepEqual(fs.readFileSync(f.journal), before);
});

test('only an exact internal staging alias can survive publication; external aliases still deny recovery', posix, async (t) => {
  const f = await preparation(t); await lostAcknowledgements(f);
  const before = fs.readFileSync(f.journal); const external = path.join(f.root, 'external-alias');
  fs.linkSync(pendingName(f), external);
  await assert.rejects(outbox(f).recover(), { code: 'JOURNAL_RECOVERY_FILE_INVALID' });
  assert.deepEqual(fs.readFileSync(f.journal), before);
  fs.unlinkSync(external);
  const internal = path.join(`${f.journal}.pending`, `.stage-${'a'.repeat(32)}`);
  fs.linkSync(pendingName(f), internal);
  assert.equal((await outbox(f).recover()).repaired, true);
  assert.deepEqual(fs.readdirSync(`${f.journal}.pending`), []);
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
});

test('multiple exact missing events and simultaneous repairs reconstruct only the protected chain', posix, async (t) => {
  const f = await managedSourceContext(t); const prefix = fs.readFileSync(f.journal); const box = outbox(f);
  const records = [];
  for (let i = 0; i < 2; i++) {
    const event = candidate(f, 'CAPABILITY_DECIDED', { decision: { ...f.decision, decision_id: `DECISION-${String(i + 1).padStart(16, '0')}`, path: 'docs/input.txt', evaluated_at: new Date().toISOString() } });
    await box.append(event); records.push(event);
  }
  for (const event of records) fs.writeFileSync(pendingName(f, event), `${JSON.stringify(event)}\n`, { mode: 0o600 });
  fs.writeFileSync(f.journal, prefix);
  const results = await Promise.all([outbox(f).recover(), outbox(f).recover()]);
  assert.ok(results.every((result) => result.state.events.at(-1).event_hash === records.at(-1).event_hash));
  assert.equal((await reducer.replayEventsProtected(f.journal, f.context)).events.length, 5);
  assert.deepEqual(fs.readdirSync(`${f.journal}.pending`), []);
});

test('actual killed writers leave recoverable pending events, including a torn append under the kernel lock', posix, async (t) => {
  for (const mode of ['after-stage-link', 'after-commit', 'torn']) await t.test(mode, async (t) => {
    const f = await preparation(t); let committed = false; let requests = 0;
    const server = http.createServer(async (req, res) => {
      requests++;
      try {
        let bytes = ''; for await (const chunk of req) { bytes += chunk; if (bytes.length > 1024 * 1024) throw new Error('fixture request too large'); }
        const { method, input } = JSON.parse(bytes);
        if (!['readHead', 'appendAndAdvance', 'appendInvocation', 'readInvocation'].includes(method) || input.run_id !== f.grant.run_id) throw new Error('fixture request denied');
        const result = await f.context.provider[method](input);
        if (method === 'appendInvocation') committed = true;
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(result));
      } catch (error) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: error.code || 'FIXTURE_DENIED' })); }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const config = path.join(f.root, 'child-input.json');
    fs.writeFileSync(config, JSON.stringify({ journalPath: f.journal, event: f.event, mode, endpoint: `http://127.0.0.1:${server.address().port}` }), { mode: 0o600 });
    const child = runBoundedProcess(process.execPath, [path.join(__dirname, 'fixtures/outbox-crash-writer.js'), config], {
      env: { PATH: '/usr/bin:/bin', AIW_CONTROL_PLANE_TRUST_STORE: trust.trustPath,
        AIW_CONTROL_PLANE_SIGNING_KEY_FILE: path.join(trust.fixtureRoot, 'signing-key.pem'), AIW_CONTROL_PLANE_SIGNING_KEY_ID: trust.keyId, AIW_CONTROL_PLANE_STATE_ROOT: f.root },
      timeoutMs: 7000,
    });
    // Both deaths are explicit child-owned fault injections, never a timer
    // used as evidence that a particular persistence boundary was reached.
    try {
      const outcome = await child.catch((error) => ({ code: error.code }));
      assert.equal(outcome.signal, 'SIGKILL', JSON.stringify(outcome));
      const recovered = await outbox(f).recover();
      if (mode === 'after-stage-link') {
        assert.equal(committed, false); assert.equal(requests, 0);
        assert.equal(recovered.pending_count, 1);
        assert.equal(Object.values(recovered.state.invocations).length, 0);
        assert.equal(f.db.tables.get('aiw-test-consumptions')?.size || 0, 0);
        assert.deepEqual(fs.readdirSync(f.outputRoot), []);
        return;
      }
      assert.equal(committed, true, JSON.stringify(outcome));
      assert.equal(recovered.state.invocations[f.intent.invocation_id].status, 'prepared');
      assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
      assert.deepEqual(fs.readdirSync(f.outputRoot), []);
      await assert.rejects((await openManagedSourceBroker(f.options)).call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } }), { code: 'BROKER_RECONCILIATION_REQUIRED' });
    } finally { await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); }
  });
});
