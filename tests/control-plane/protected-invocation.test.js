'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const reducer = require('../../scripts/control-plane/run-reducer');
const protectedState = require('../../scripts/control-plane/protected-state');
const { fixture } = require('./fixtures/invocation-journal');
const { makeProvider, NOW } = require('./fixtures/memory-dynamo');
const verifier = { provider_id: 'fixture-verifier', verify: async () => ({ verified: true,
  provider_id: 'fixture-verifier', verification_id: 'fixture-proof', verified_at: NOW }) };

async function setup(t, overrides = {}) {
  const f = fixture(t, { initialize: false });
  const { db, provider } = makeProvider(overrides);
  const context = { provider, verifier };
  function candidate(event_type, payload, actor_id = 'control-plane-dispatcher', bindings = {}) {
    const state = reducer.replayEvents(f.journal);
    return reducer.createEvent({ run_id: f.grant.run_id, task_id: f.grant.task_id, grant_id: f.grant.grant_id,
      event_type, payload, actor_id, sequence: state.events.length, previous_hash: state.events.at(-1)?.event_hash || null, ...bindings });
  }
  for (const [type, payload, actor, bindings] of [
    ['RUN_CREATED', { workflow: f.workflow }, undefined, { task_id: null, grant_id: null }],
    ['GRANT_ISSUED', { grant: f.grant }], ['TASK_STARTED', {}, 'agent:planner'], ['CAPABILITY_DECIDED', { decision: f.decision }],
  ]) await reducer.appendEventProtected(f.journal, candidate(type, payload, actor, bindings), context);
  return { ...f, db, provider, context, candidate };
}

test('protected reducer reservation consumes the exact grant with its intent/head and keeps proof during later replay', async (t) => {
  const f = await setup(t);
  const event = f.candidate('INVOCATION_PREPARED', { intent: f.intent });
  const state = await reducer.appendEventProtected(f.journal, event, f.context);
  assert.equal(state.invocations[f.intent.invocation_id].status, 'prepared');
  const row = [...f.db.tables.get('aiw-test-consumptions').values()][0];
  assert.equal(row.record.execution_id, f.grant.agent_identity.execution_id);
  assert.equal(row.record.scope_hash, f.intent.invocation_id.slice(4));
  assert.equal(row.event_hash, event.event_hash);
  assert.equal((await reducer.appendEventProtected(f.journal, event, f.context)).events.length, state.events.length);
  await reducer.appendEventProtected(f.journal, f.candidate('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id }), f.context);
  assert.equal((await reducer.replayEventsProtected(f.journal, f.context)).invocations[f.intent.invocation_id].status, 'dispatched');
  f.db.tables.get('aiw-test-consumptions').clear();
  await assert.rejects(reducer.replayEventsProtected(f.journal, f.context), { code: 'TRUST_CONTRACT_INVALID' });
  const before = fs.readFileSync(f.journal, 'utf8');
  await assert.rejects(reducer.appendEventProtected(f.journal,
    f.candidate('INVOCATION_UNCERTAIN', { invocation_id: f.intent.invocation_id, failure_code: 'LOST_PRODUCER' }), f.context));
  assert.equal(fs.readFileSync(f.journal, 'utf8'), before);
});

test('lost protected reservation acknowledgement repairs only the exact intent after lease/window expiry without consuming twice', async (t) => {
  const f = await setup(t);
  const event = f.candidate('INVOCATION_PREPARED', { intent: f.intent });
  let lose = true;
  const provider = { ...f.provider, async appendInvocation(input) {
    const result = await f.provider.appendInvocation(input);
    if (lose) { lose = false; throw new Error('reply lost after durable transaction'); }
    return result;
  } };
  const context = { provider, verifier };
  await assert.rejects(reducer.appendEventProtected(f.journal, event, context), { code: 'PROTECTED_APPEND_UNAVAILABLE' });
  assert.equal(reducer.replayEvents(f.journal).events.length, 4);
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
  const originalNow = Date.now;
  const later = originalNow() + 600000;
  try {
    Date.now = () => later;
    const state = await reducer.appendEventProtected(f.journal, event, context);
    assert.equal(state.events.length, 5);
    assert.equal(state.events.at(-1).event_hash, event.event_hash);
    assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    await assert.rejects(reducer.appendEventProtected(f.journal,
      f.candidate('INVOCATION_DISPATCHED', { invocation_id: f.intent.invocation_id }), context), { code: 'EVENT_TIMESTAMP_UNTRUSTED' });
  } finally { Date.now = originalNow; }
});

test('unpaired providers or substituted verified consumption cannot authorize protected reservation', async (t) => {
  const f = await setup(t);
  const event = f.candidate('INVOCATION_PREPARED', { intent: f.intent });
  await assert.rejects(protectedState.appendAndAdvance({ ...f.context, event }), { code: 'PROTECTED_INVOCATION_ATOMIC_REQUIRED' });
  const context = { verifier, provider: { ...f.provider, appendInvocation: undefined } };
  await assert.rejects(reducer.appendEventProtected(f.journal, event, context), { code: 'PROTECTED_STATE_UNAVAILABLE' });
  assert.equal(reducer.replayEvents(f.journal).events.length, 4);
  assert.equal(f.db.tables.has('aiw-test-consumptions'), false);
  const forged = { ...f.provider, async appendInvocation(input) {
    const result = await f.provider.appendInvocation(input);
    return { ...result, record: { ...result.record, scope_hash: 'f'.repeat(64) } };
  } };
  await assert.rejects(reducer.appendEventProtected(f.journal, event, { verifier, provider: forged }), { code: 'TRUST_BINDING_MISMATCH' });
  assert.equal(reducer.replayEvents(f.journal).events.length, 4, 'unverified provider result must not claim local acceptance');
  assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1, 'unknown acknowledgement never resets consumption');
  assert.equal((await reducer.appendEventProtected(f.journal, event, f.context)).events.length, 5);
});

test('a verifier trusting several authorities still cannot substitute the configured provider head owner or key', async (t) => {
  const f = await setup(t, { provider_id: 'fixture-transport-adapter' });
  const anchor = await f.provider.readHead({ run_id: f.grant.run_id });
  for (const change of [{ authority_id: 'other-trusted-owner' }, { issuer_key_id: 'other-trusted-key' }]) {
    const provider = { ...f.provider, async readHead() { return { ...anchor, ...change }; } };
    await assert.rejects(protectedState.readVerifiedHead({ provider, verifier, run_id: f.grant.run_id }), { code: 'TRUST_BINDING_MISMATCH' });
  }
  const event = f.candidate('RUN_FAILED', { reason: 'fixture-only' });
  const provider = { ...f.provider, async appendAndAdvance() { return { provider_id: f.provider.provider_id, outcome: 'appended',
    anchor: { ...anchor, sequence: event.sequence, event_hash: event.event_hash, revision: anchor.revision + 1, authority_id: 'other-trusted-owner' } }; } };
  await assert.rejects(protectedState.appendAndAdvance({ provider, verifier, event }), { code: 'TRUST_BINDING_MISMATCH' });
});
