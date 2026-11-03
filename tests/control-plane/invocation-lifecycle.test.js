'use strict';

// Component journal fixtures only. The fixture route below is never persisted
// to the project registry or registered as a host. No model/tool is invoked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const trust = require('./trust-fixture');
const reducer = require('../../scripts/control-plane/run-reducer');
const routePolicy = require('../../scripts/control-plane/route-policy');
const identity = require('../../scripts/execution-identity');
const { canonical } = require('../../scripts/control-plane/compiler');
const { createInvocationIntent, validateInvocationIntent, classifyInvocation, digest } = require('../../scripts/control-plane/invocation-intent');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const RUN = 'RUN-0123456789ab';
const ROUTE = { mode: 'governed', status: 'verified', authorization_path: ['feature-001-host-interposer'] };

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-invocation-journal-'));
  const journal = path.join(root, 'events.jsonl');
  const resolve = routePolicy.resolveRoute;
  routePolicy.resolveRoute = (id) => id === 'aiw-run-opencode' ? ROUTE : resolve(id);
  t.after(() => { routePolicy.resolveRoute = resolve; fs.rmSync(root, { recursive: true, force: true }); });
  const workflow = structuredClone(require('./fixtures/compiled-workflow.valid.json'));
  workflow.tasks = [workflow.tasks[0]];
  const grant = structuredClone(require('./fixtures/execution-grant.valid.json'));
  Object.assign(grant, { run_id: RUN, task_id: 'T001', tools: ['read', 'plan'], paths: ['specs/'], approval_ref: null,
    agent_identity: identity.createLauncherIdentity({ agent: 'planner', executionId: 'invocation-fixture', source: 'control-plane-test' }),
    issued_at: new Date(Date.now() - 1000).toISOString(), expires_at: new Date(Date.now() + 120000).toISOString() });
  grant.lease.expires_at = grant.expires_at;
  trust.signedGrant(grant);
  const decision = { contract_type: 'capability-decision', contract_version: '1.0.0',
    decision_id: 'DECISION-0123456789abcdef', grant_id: grant.grant_id, allowed: true,
    reason_code: 'CAPABILITY_ALLOWED', evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
    route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/spec.md' };
  function append(event_type, payload, actor_id = 'control-plane-dispatcher', overrides = {}) {
    const state = reducer.replayEvents(journal);
    return reducer.appendEvent(journal, reducer.createEvent({ run_id: RUN, sequence: state.events.length,
      event_type, actor_id, task_id: 'T001', grant_id: grant.grant_id, payload,
      previous_hash: state.events.at(-1)?.event_hash || null, ...overrides }));
  }
  append('RUN_CREATED', { workflow }, undefined, { task_id: null, grant_id: null });
  append('GRANT_ISSUED', { grant });
  append('TASK_STARTED', {}, 'agent:planner');
  append('CAPABILITY_DECIDED', { decision });
  const intent = createInvocationIntent({ grant, decision, adapterId: 'fixture-only', toolArguments: { path: decision.path } });
  return { root, journal, grant, decision, intent, append };
}

function observation(id, overrides = {}) {
  return { invocation_id: id, outcome: 'succeeded', output_sha256: digest({ fixture: 'output' }),
    evidence_refs: [{ uri: `urn:aiw:output:sha256:${digest({ fixture: 'output' })}`, sha256: digest({ fixture: 'output' }) }], ...overrides };
}
function receipt(f, observed) {
  return { contract_type: 'runtime-receipt', contract_version: '1.0.0', receipt_id: 'RCPT-0123456789abcdef',
    run_id: RUN, task_id: 'T001', grant_id: f.grant.grant_id, decision_id: f.decision.decision_id,
    route_id: f.decision.route_id, adapter_id: f.intent.adapter_id, input_sha256: f.intent.invocation_id.slice(4),
    outcome: observed.outcome, started_at: new Date().toISOString(), completed_at: new Date().toISOString(),
    tool_calls: [{ tool: 'read', path: f.decision.path, decision: 'allow' }], evidence_refs: observed.evidence_refs };
}

test('intent identity binds exact arguments, grant and decision without conferring execution authority', () => {
  const intent = require('../../config/execution-contracts/fixtures/valid/invocation-intent.json');
  assert.equal(validateInvocationIntent(intent).invocation_id, intent.invocation_id);
  assert.throws(() => validateInvocationIntent({ ...intent, argument_sha256: 'b'.repeat(64) }), { code: 'INVOCATION_DIGEST_MISMATCH' });
  assert.equal(classifyInvocation({ status: 'prepared' }).may_execute, false);
  assert.throws(() => classifyInvocation({ status: 'retry' }), { code: 'INVOCATION_STATE_INVALID' });
});

test('signed historical v1 events replay explicitly but cannot introduce lifecycle events or unknown versions', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-legacy-event-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const journal = path.join(root, 'events.jsonl');
  const created = reducer.createEvent({ run_id: RUN, sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher',
    payload: { workflow: require('./fixtures/compiled-workflow.valid.json') } });
  const { producer_signature, event_hash, ...body } = created;
  body.contract_version = '1.0.0';
  const legacy = { ...body, producer_signature: require('../../scripts/control-plane/trust-store').sign(body, 'event', body.actor_id, body.event_type).signature };
  legacy.event_hash = reducer.hashEvent(legacy);
  reducer.appendEvent(journal, legacy);
  assert.equal(reducer.replayEvents(journal).events[0].contract_version, '1.0.0');
  const base = { ...created, sequence: 1, previous_hash: legacy.event_hash };
  assert.throws(() => reducer.appendEvent(journal, { ...base, contract_version: '1.0.0', event_type: 'INVOCATION_PREPARED' }), { code: 'EVENT_SCHEMA_INVALID' });
  assert.throws(() => reducer.appendEvent(journal, { ...base, contract_version: '9.0.0' }), { code: 'EVENT_SCHEMA_INVALID' });
});

test('journal settles an exact observed invocation and rejects receipt substitutions or a second effect', (t) => {
  const f = fixture(t);
  f.append('INVOCATION_PREPARED', { intent: f.intent });
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: f.intent }), { code: 'INVOCATION_GRANT_ALREADY_BOUND' });
  const changedArgs = createInvocationIntent({ grant: f.grant, decision: f.decision, adapterId: 'fixture-only', toolArguments: { path: f.decision.path, offset: 1 } });
  assert.notEqual(changedArgs.invocation_id, f.intent.invocation_id);
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: changedArgs }), { code: 'INVOCATION_GRANT_ALREADY_BOUND' });
  f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id });
  assert.throws(() => f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id }), { code: 'INVOCATION_DISPATCH_INVALID' });
  const observed = observation(f.intent.invocation_id);
  const result = receipt(f, observed);
  assert.throws(() => f.append('RUNTIME_RECEIPT_RECORDED', { receipt: result, invocation_id: f.intent.invocation_id }), { code: 'RUNTIME_RECEIPT_INVOCATION_MISMATCH' });
  f.append('INVOCATION_OBSERVED', observed);
  assert.equal(classifyInvocation(reducer.replayEvents(f.journal).invocations[f.intent.invocation_id]).recovery, 'persist-matching-receipt');
  for (const change of [{ input_sha256: 'f'.repeat(64) }, { adapter_id: 'other-fixture' }, { outcome: 'failed' }, { evidence_refs: [] }]) {
    assert.throws(() => f.append('RUNTIME_RECEIPT_RECORDED', { receipt: { ...result, ...change }, invocation_id: f.intent.invocation_id }), { code: 'RUNTIME_RECEIPT_INVOCATION_MISMATCH' });
  }
  f.append('RUNTIME_RECEIPT_RECORDED', { receipt: result, invocation_id: f.intent.invocation_id });
  f.append('TASK_SUCCEEDED', {}, 'agent:planner');
  const before = reducer.replayEvents(f.journal);
  const record = before.invocations[f.intent.invocation_id];
  assert.equal(record.status, 'settled');
  assert.equal(record.receipt_id, result.receipt_id);
  assert.equal(before.tasks.T001.status, 'succeeded');
  assert.equal(classifyInvocation(record).recovery, 'terminal-no-repeat');
  assert.equal(canonical(reducer.replayEvents(f.journal)), canonical(before), 'restart replays identical lineage');
});

test('before-dispatch abort is terminal and cannot release the consumed grant for another operation', (t) => {
  const f = fixture(t);
  f.append('INVOCATION_PREPARED', { intent: f.intent });
  f.append('INVOCATION_ABORTED', { invocation_id: f.intent.invocation_id, failure_code: 'PRE_DISPATCH_FAILURE' });
  assert.throws(() => f.append('TASK_SUCCEEDED', {}, 'agent:planner'), { code: 'TASK_SUCCESS_RECEIPT_REQUIRED' });
  assert.throws(() => f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id }), { code: 'INVOCATION_DISPATCH_INVALID' });
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: f.intent }), { code: 'INVOCATION_GRANT_ALREADY_BOUND' });
  const state = f.append('TASK_FAILED', { failure_code: 'PRE_DISPATCH_FAILURE', retryable: true }, 'agent:planner');
  assert.equal(state.invocations[f.intent.invocation_id].status, 'aborted');
  assert.equal(state.grants[f.grant.grant_id].consumed, true);
});

for (const outcome of ['failed', 'timed_out', 'cancelled']) test(`settled ${outcome} invocation cannot become task success`, (t) => {
  const f = fixture(t);
  f.append('INVOCATION_PREPARED', { intent: f.intent });
  f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id });
  const observed = observation(f.intent.invocation_id, { outcome });
  f.append('INVOCATION_OBSERVED', observed);
  f.append('RUNTIME_RECEIPT_RECORDED', { receipt: receipt(f, observed), invocation_id: f.intent.invocation_id });
  assert.throws(() => f.append('TASK_SUCCEEDED', {}, 'agent:planner'), { code: 'TASK_SUCCESS_RECEIPT_REQUIRED' });
  assert.equal(f.append('TASK_FAILED', { failure_code: 'FIXTURE_FAILURE' }, 'agent:planner').tasks.T001.status, 'failed');
});

test('output digest is content-addressed in the exact receipt evidence and malformed objects cannot poison replay', (t) => {
  const f = fixture(t);
  f.append('INVOCATION_PREPARED', { intent: f.intent });
  f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id });
  const before = fs.readFileSync(f.journal, 'utf8');
  const good = observation(f.intent.invocation_id);
  assert.throws(() => f.append('INVOCATION_OBSERVED', { ...good, output_sha256: 'b'.repeat(64) }), { code: 'INVOCATION_OBSERVATION_INVALID' });
  assert.throws(() => f.append('INVOCATION_OBSERVED', { ...good, evidence_refs: [...good.evidence_refs, { uri: `urn:aiw:output:sha256:${'b'.repeat(64)}`, sha256: 'b'.repeat(64) }] }), { code: 'INVOCATION_OBSERVATION_INVALID' });
  let reads = 0;
  const inherited = Object.assign(Object.create({ uri: good.evidence_refs[0].uri }), { sha256: good.output_sha256, extra: true });
  const accessor = { sha256: good.output_sha256, get uri() { reads += 1; return good.evidence_refs[0].uri; } };
  const converter = { sha256: good.output_sha256, toJSON() { reads += 1; return good.evidence_refs[0]; } };
  for (const ref of [inherited, accessor, converter]) {
    const payload = { ...good, evidence_refs: [ref] };
    assert.throws(() => f.append('INVOCATION_OBSERVED', payload), { code: 'TASK_DATA_INVALID' });
    const state = reducer.replayEvents(f.journal);
    const event = reducer.createEvent({ run_id: RUN, task_id: 'T001', grant_id: f.grant.grant_id,
      event_type: 'INVOCATION_OBSERVED', actor_id: 'control-plane-dispatcher', sequence: state.events.length,
      previous_hash: state.events.at(-1).event_hash, payload: good });
    event.payload = payload; // Bypass event construction; append must still reject unsafe input.
    assert.throws(() => reducer.appendEvent(f.journal, event), { code: 'TASK_DATA_INVALID' });
  }
  assert.equal(reads, 0, 'getters and serialization callbacks must never run');
  assert.equal(fs.readFileSync(f.journal, 'utf8'), before);
  assert.equal(reducer.replayEvents(f.journal).invocations[f.intent.invocation_id].status, 'dispatched');
});

test('producer interruption after a disposable effect requires reconciliation and blocks blind retry', async (t) => {
  const f = fixture(t);
  f.append('INVOCATION_PREPARED', { intent: f.intent });
  f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id });
  const marker = path.join(f.root, 'disposable-effect');
  const child = await runBoundedProcess(process.execPath, ['-e', 'require("node:fs").writeFileSync(process.argv[1],"observed-once"); process.exit(23)', marker], { env: process.env });
  assert.equal(child.code, 23);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'observed-once');
  let state = reducer.replayEvents(f.journal);
  assert.equal(classifyInvocation(state.invocations[f.intent.invocation_id]).recovery, 'reconcile-possible-effect');
  assert.throws(() => f.append('TASK_FAILED', { retryable: true }, 'agent:planner'), { code: 'INVOCATION_RECONCILIATION_REQUIRED' });
  assert.throws(() => f.append('GRANT_ISSUED', { grant: f.grant }), { code: 'INVOCATION_RECONCILIATION_REQUIRED' });
  assert.throws(() => f.append('INVOCATION_ABORTED', { invocation_id: f.intent.invocation_id, failure_code: 'UNKNOWN_OUTCOME' }), { code: 'INVOCATION_RECOVERY_INVALID' });
  f.append('INVOCATION_UNCERTAIN', { invocation_id: f.intent.invocation_id, failure_code: 'PRODUCER_LOST_AFTER_EFFECT' });
  assert.throws(() => f.append('INVOCATION_OBSERVED', observation(f.intent.invocation_id)), { code: 'INVOCATION_OBSERVATION_INVALID' });
  assert.throws(() => f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id }), { code: 'INVOCATION_DISPATCH_INVALID' });
  state = reducer.replayEvents(f.journal);
  assert.equal(state.invocations[f.intent.invocation_id].status, 'uncertain');
  assert.equal(Object.keys(state.receipts).length, 0);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'observed-once');
});

test('journal rejects wrong actors, substituted grants/decisions, expired leases and malformed observations', (t) => {
  const f = fixture(t);
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: f.intent }, 'agent:planner'), { code: 'EVENT_ACTOR_ROLE_DENIED' });
  const wrongGrant = { ...f.grant, model_id: 'other/model' };
  const wrong = createInvocationIntent({ grant: wrongGrant, decision: f.decision, adapterId: 'fixture-only', toolArguments: { path: f.decision.path } });
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: wrong }), { code: 'INVOCATION_GRANT_MISMATCH' });
  const wrongDecision = { ...f.decision, evaluated_at: new Date(Date.now() - 1000).toISOString() };
  const other = createInvocationIntent({ grant: f.grant, decision: wrongDecision, adapterId: 'fixture-only', toolArguments: {} });
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: other }), { code: 'INVOCATION_DECISION_MISMATCH' });
  assert.throws(() => f.append('INVOCATION_PREPARED', { intent: f.intent, extra: true }), { code: 'INVOCATION_PAYLOAD_INVALID' });
  f.append('INVOCATION_PREPARED', { intent: f.intent });
  const state = reducer.replayEvents(f.journal);
  const dispatch = { run_id: RUN, task_id: 'T001', grant_id: f.grant.grant_id, event_type: 'INVOCATION_DISPATCHED', actor_id: 'control-plane-dispatcher', occurred_at: f.grant.expires_at, payload: { invocation_id: f.intent.invocation_id } };
  assert.throws(() => reducer.reduceEvent(state, dispatch, { replay: true }), { code: 'INVOCATION_LEASE_EXPIRED' });
  f.append('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id });
  for (const change of [{ output_sha256: 'bad' }, { evidence_refs: [] }, { outcome: 'denied' }, { evidence_refs: [{ uri: 'fixture://x', sha256: 'a'.repeat(64), extra: true }] }]) {
    assert.throws(() => f.append('INVOCATION_OBSERVED', observation(f.intent.invocation_id, change)), { code: 'INVOCATION_OBSERVATION_INVALID' });
  }
});

test('separate processes cannot prepare two invocation identities for one consumed grant', async (t) => {
  const f = fixture(t);
  const script = `
    const fs=require('node:fs'); const reducer=require('./scripts/control-plane/run-reducer');
    const routes=require('./scripts/control-plane/route-policy');
    const original=routes.resolveRoute; routes.resolveRoute=id=>id==='aiw-run-opencode'?${JSON.stringify(ROUTE)}:original(id);
    const intent=JSON.parse(process.env.AIW_TEST_INTENT); const journal=process.env.AIW_TEST_JOURNAL;
    try { const state=reducer.replayEvents(journal); const event=reducer.createEvent({run_id:intent.run_id,task_id:intent.task_id,grant_id:intent.grant_id,event_type:'INVOCATION_PREPARED',actor_id:'control-plane-dispatcher',payload:{intent},sequence:state.events.length,previous_hash:state.events.at(-1).event_hash});
      reducer.appendEvent(journal,event); process.stdout.write('accepted');
    } catch(error) { process.stdout.write(error.code||'UNEXPECTED_FAILURE'); process.exitCode=2; }
  `;
  const second = createInvocationIntent({ grant: f.grant, decision: f.decision, adapterId: 'fixture-only', toolArguments: { path: f.decision.path, offset: 2 } });
  const results = await Promise.all([f.intent, second].map((intent) => runBoundedProcess(process.execPath, ['-e', script], {
    cwd: path.resolve(__dirname, '../..'), env: { ...process.env, AIW_TEST_INTENT: JSON.stringify(intent), AIW_TEST_JOURNAL: f.journal },
  })));
  assert.equal(results.filter((r) => r.code === 0 && r.stdout === 'accepted').length, 1);
  const rejected = results.find((r) => r.code !== 0);
  assert.ok(['EVENT_SEQUENCE_INVALID', 'INVOCATION_GRANT_ALREADY_BOUND'].includes(rejected.stdout), rejected.stderr || rejected.stdout);
  const state = reducer.replayEvents(f.journal);
  assert.equal(Object.keys(state.invocations).length, 1);
  assert.equal(state.grants[f.grant.grant_id].invocation_id, Object.keys(state.invocations)[0]);
});
