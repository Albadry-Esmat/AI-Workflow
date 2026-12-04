'use strict';

// Deterministic, in-memory provider fixture.  It is intentionally local to
// this test and never registered as a runtime or production trust provider.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('./trust-fixture');
const protectedState = require('../../scripts/control-plane/protected-state');
const reducer = require('../../scripts/control-plane/run-reducer');

const RUN = 'RUN-0123456789ab';
const NOW = '2030-01-01T00:00:00.000Z';
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function verifier() {
  return { provider_id: 'fixture-verifier', verify: async () => ({ verified: true, provider_id: 'fixture-verifier', verification_id: 'fixture-verify', verified_at: NOW }) };
}

function event(sequence, previous_hash = null) {
  return reducer.createEvent({ run_id: RUN, sequence, event_type: sequence === 0 ? 'RUN_CREATED' : 'RUN_FAILED',
    actor_id: 'control-plane-dispatcher', payload: sequence === 0 ? { workflow: require('./fixtures/compiled-workflow.valid.json') } : {},
    previous_hash, occurred_at: new Date().toISOString() });
}

function fixtureProvider() {
  const heads = new Map();
  const consumptions = new Map();
  let serial = 0;
  const anchor = (entry) => ({ contract_type: 'journal-head-anchor', contract_version: '1.0.0',
    anchor_id: `JHA-${String(++serial).padStart(16, '0')}`, run_id: entry.run_id, sequence: entry.event.sequence,
    event_hash: entry.event.event_hash, revision: entry.revision, authority_id: 'fixture-protected-state',
    issuer_key_id: 'fixture-key', recorded_at: NOW, signature: 'c2lnbmF0dXJl' });
  return {
    provider_id: 'fixture-protected-state',
    async readHead({ run_id }) { return heads.get(run_id)?.anchor || null; },
    async appendAndAdvance({ run_id, event: candidate, expected_head }) {
      const current = heads.get(run_id);
      if (current && current.event.event_hash === candidate.event_hash && current.event.sequence === candidate.sequence) {
        return { provider_id: 'fixture-protected-state', outcome: 'idempotent', anchor: current.anchor };
      }
      const expectedSequence = current ? current.event.sequence : -1;
      const expectedHash = current ? current.event.event_hash : null;
      if (candidate.sequence !== expectedSequence + 1 || candidate.previous_hash !== expectedHash
          || (expected_head && (!current || expected_head.revision !== current.revision))) {
        const error = new Error('compare-and-set conflict'); error.code = 'PROTECTED_JOURNAL_CONFLICT'; throw error;
      }
      const entry = { run_id, event: candidate, revision: (current?.revision || 0) + 1 };
      entry.anchor = anchor(entry);
      heads.set(run_id, entry);
      return { provider_id: 'fixture-protected-state', outcome: 'appended', anchor: entry.anchor };
    },
    async consumeResource(binding) {
      const key = [binding.resource_type, binding.resource_id].join(':');
      if (consumptions.has(key)) return { provider_id: 'fixture-protected-state', outcome: 'replayed' };
      const record = { contract_type: 'consumption-record', contract_version: '1.0.0',
        consumption_id: `CON-${String(++serial).padStart(16, '0')}`, ...binding,
        revision: serial, authority_id: 'fixture-protected-state', consumed_at: NOW };
      consumptions.set(key, record);
      return { provider_id: 'fixture-protected-state', outcome: 'consumed', record };
    },
  };
}

test('R4 atomically advances a protected head, recovers an interrupted retry, and rejects a conflicting writer', async () => {
  const provider = fixtureProvider();
  const first = event(0);
  const concurrent = await Promise.all([
    protectedState.appendAndAdvance({ provider, verifier: verifier(), event: first }),
    protectedState.appendAndAdvance({ provider, verifier: verifier(), event: first }),
  ]);
  assert.deepEqual(concurrent.map((result) => result.outcome).sort(), ['appended', 'idempotent']);
  const appended = concurrent.find((result) => result.outcome === 'appended');
  // Simulates retry after an interruption after durable protected acceptance.
  assert.equal((await protectedState.appendAndAdvance({ provider, verifier: verifier(), event: first })).outcome, 'idempotent');
  await assert.rejects(protectedState.appendAndAdvance({ provider, verifier: verifier(), event: event(1, 'c'.repeat(64)), expected_head: appended.anchor }), { code: 'PROTECTED_JOURNAL_CONFLICT' });
});

test('R4 reducer append recovers a lost provider response and concurrent exact-event retry', async () => {
  const provider = fixtureProvider();
  const durableAppend = provider.appendAndAdvance.bind(provider);
  let loseResponse = true;
  provider.appendAndAdvance = async (input) => {
    const result = await durableAppend(input);
    if (loseResponse) { loseResponse = false; throw new Error('simulated response loss after durable head advance'); }
    return result;
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-protected-retry-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const first = event(0);
    await assert.rejects(reducer.appendEventProtected(journal, first, { provider, verifier: verifier() }), { code: 'PROTECTED_APPEND_UNAVAILABLE' });
    assert.equal(fs.existsSync(journal), false, 'interrupted append must not claim local persistence');
    const recovered = await Promise.all([
      reducer.appendEventProtected(journal, first, { provider, verifier: verifier() }),
      reducer.appendEventProtected(journal, first, { provider, verifier: verifier() }),
    ]);
    assert.equal(recovered[0].events.length, 1);
    assert.equal(recovered[1].events.length, 1);
    assert.equal((await reducer.replayEventsProtected(journal, { provider, verifier: verifier() })).events.length, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('R4 rejects a rolled-back journal prefix during protected replay and preserves canonical replay', async () => {
  const provider = fixtureProvider();
  const first = event(0);
  const second = event(1, first.event_hash);
  const one = await protectedState.appendAndAdvance({ provider, verifier: verifier(), event: first });
  await protectedState.appendAndAdvance({ provider, verifier: verifier(), event: second, expected_head: one.anchor });
  assert.equal((await protectedState.verifyJournalReplay({ provider, verifier: verifier(), run_id: RUN, events: [first, second] })).evidence.sequence, 1);
  await assert.rejects(protectedState.verifyJournalReplay({ provider, verifier: verifier(), run_id: RUN, events: [first] }), { code: 'JOURNAL_HEAD_MISMATCH' });
});

test('R4 repairs the exact non-initial event after a lost response even after the live append window expires', async () => {
  const provider = fixtureProvider();
  const durableAppend = provider.appendAndAdvance.bind(provider);
  let loseResponse = false;
  provider.appendAndAdvance = async (input) => {
    const result = await durableAppend(input);
    if (loseResponse) { loseResponse = false; throw new Error('lost response after protected commit'); }
    return result;
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-protected-suffix-repair-'));
  const journal = path.join(dir, 'events.jsonl');
  const actualNow = Date.now;
  try {
    const first = event(0);
    await reducer.appendEventProtected(journal, first, { provider, verifier: verifier() });
    const second = event(1, first.event_hash);
    loseResponse = true;
    await assert.rejects(reducer.appendEventProtected(journal, second, { provider, verifier: verifier() }), { code: 'PROTECTED_APPEND_UNAVAILABLE' });
    assert.equal(reducer.replayEvents(journal).events.length, 1);
    await assert.rejects(reducer.replayEventsProtected(journal, { provider, verifier: verifier() }), { code: 'JOURNAL_HEAD_MISMATCH' });
    const different = event(1, first.event_hash);
    await assert.rejects(reducer.appendEventProtected(journal, different, { provider, verifier: verifier() }), { code: 'JOURNAL_HEAD_MISMATCH' });
    const future = actualNow() + 600000;
    Date.now = () => future;
    const repaired = await reducer.appendEventProtected(journal, second, { provider, verifier: verifier() });
    assert.equal(repaired.events.length, 2);
    assert.equal(repaired.events[1].event_hash, second.event_hash);
    assert.equal((await reducer.appendEventProtected(journal, second, { provider, verifier: verifier() })).events.length, 2);
    const unanchored = event(2, second.event_hash);
    await assert.rejects(reducer.appendEventProtected(journal, unanchored, { provider, verifier: verifier() }), { code: 'EVENT_TIMESTAMP_UNTRUSTED' });
  } finally { Date.now = actualNow; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('R4 reducer protected append rejects local suffix deletion and replays exact signed events', async () => {
  const provider = fixtureProvider(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-protected-journal-')); const journal = path.join(dir, 'events.jsonl');
  try {
    const first = event(0);
    await reducer.appendEventProtected(journal, first, { provider, verifier: verifier() });
    const second = event(1, first.event_hash);
    await reducer.appendEventProtected(journal, second, { provider, verifier: verifier() });
    assert.equal((await reducer.replayEventsProtected(journal, { provider, verifier: verifier() })).events.length, 2);
    fs.writeFileSync(journal, `${JSON.stringify(first)}\n`);
    await assert.rejects(reducer.replayEventsProtected(journal, { provider, verifier: verifier() }), { code: 'JOURNAL_HEAD_MISMATCH' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('R4 atomically consumes protected grants and verified decisions exactly once', async () => {
  const provider = fixtureProvider();
  const grant = { grant_id: 'GRANT-0123456789abcdef', run_id: RUN, task_id: 'T001', source_sha: 'c'.repeat(40),
    model_id: 'openai/codex', runtime_id: 'codex', agent_identity: { execution_id: 'fixture-execution' } };
  const request = { tool: 'read', path: 'specs/' };
  const grantResults = await Promise.allSettled([
    protectedState.consumeProtectedGrant({ provider, verifier: verifier(), grant, request }),
    protectedState.consumeProtectedGrant({ provider, verifier: verifier(), grant, request }),
  ]);
  assert.equal(grantResults.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(grantResults.filter((result) => result.status === 'rejected' && result.reason.code === 'PROTECTED_CONSUMPTION_REPLAYED').length, 1);
  const decision = { decision_id: 'gd_0123456789abcdef', execution_id: 'fixture-execution', subject_hash: HASH_A, gate_class: 'completeness' };
  const decisionResults = await Promise.allSettled([
    protectedState.consumeProtectedDecision({ provider, verifier: verifier(), decision, run_id: RUN, gate_id: 'implementation', action: 'execution-gate:T001' }),
    protectedState.consumeProtectedDecision({ provider, verifier: verifier(), decision, run_id: RUN, gate_id: 'implementation', action: 'execution-gate:T001' }),
  ]);
  assert.equal(decisionResults.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(decisionResults.filter((result) => result.status === 'rejected' && result.reason.code === 'PROTECTED_CONSUMPTION_REPLAYED').length, 1);
});

test('R4 distinguishes an absent new run from full local journal truncation using a known run id', async () => {
  const provider = fixtureProvider(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-protected-empty-'));
  const journal = path.join(dir, 'events.jsonl'); const context = { provider, verifier: verifier(), run_id: RUN };
  try {
    assert.equal((await reducer.replayEventsProtected(journal, context)).events.length, 0);
    await assert.rejects(reducer.replayEventsProtected(journal, { provider, verifier: verifier() }), { code: 'PROTECTED_REPLAY_RUN_REQUIRED' });
    await reducer.appendEventProtected(journal, event(0), context);
    await assert.rejects(reducer.replayEventsProtected(journal, { ...context, run_id: 'RUN-abcdefabcdef' }), { code: 'EVENT_RUN_MISMATCH' });
    fs.writeFileSync(journal, '');
    await assert.rejects(reducer.replayEventsProtected(journal, context), { code: 'JOURNAL_HEAD_MISMATCH' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
