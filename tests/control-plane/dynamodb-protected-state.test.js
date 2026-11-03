'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDynamoDbProtectedState } = require('../../scripts/control-plane/providers/dynamodb-protected-state');

const { NOW, RUN, HASH_A, HASH_B, makeProvider } = require('./fixtures/memory-dynamo');

function candidate(sequence = 0, previous_hash = null, event_hash = HASH_A) {
  return { run_id: RUN, sequence, event_hash, previous_hash };
}
const binding = { resource_type: 'execution-grant', resource_id: 'GRANT-0123456789abcdef', run_id: RUN,
  execution_id: 'execution-001', scope_hash: HASH_A };

function reservation({ argument = HASH_A, hash = HASH_B } = {}) {
  const { digest } = require('../../scripts/control-plane/invocation-intent');
  const { invocation_id, ...body } = structuredClone(require('../../config/execution-contracts/fixtures/valid/invocation-intent.json'));
  body.argument_sha256 = argument;
  const intent = { ...body, invocation_id: `INV-${digest(body)}` };
  return { run_id: RUN, event: { ...candidate(1, HASH_A, hash), event_type: 'INVOCATION_PREPARED', task_id: intent.task_id,
    grant_id: intent.grant_id, payload: { intent } }, consumption: { ...binding, resource_id: intent.grant_id, scope_hash: intent.invocation_id.slice(4) } };
}

test('DynamoDB adapter is opt-in and rejects incomplete/untrusted configuration', () => {
  assert.throws(() => createDynamoDbProtectedState(), { code: 'PROTECTED_STATE_DISABLED' });
  assert.throws(() => makeProvider({ head_table: 'bad table' }), { code: 'PROTECTED_STATE_CONFIG_INVALID' });
  assert.throws(() => createDynamoDbProtectedState({ enabled: true }), { code: 'PROTECTED_STATE_CONFIG_INVALID' });
});

test('atomic head transaction supports concurrency, exact retry, and rejects rollback/conflicting append', async () => {
  const { provider } = makeProvider();
  const results = await Promise.all([provider.appendAndAdvance({ run_id: RUN, event: candidate() }),
    provider.appendAndAdvance({ run_id: RUN, event: candidate() })]);
  assert.deepEqual(results.map((result) => result.outcome).sort(), ['appended', 'idempotent']);
  const head = await provider.readHead({ run_id: RUN });
  assert.equal(head.sequence, 0);
  assert.equal((await provider.appendAndAdvance({ run_id: RUN, event: candidate() })).outcome, 'idempotent');
  await assert.rejects(provider.appendAndAdvance({ run_id: RUN, event: candidate(1, HASH_B, HASH_B) }), { code: 'PROTECTED_JOURNAL_CONFLICT' });
  await assert.rejects(provider.appendAndAdvance({ run_id: RUN, event: candidate(0, null, HASH_B) }), { code: 'PROTECTED_JOURNAL_CONFLICT' });
});

test('lost append response is resolved by strong read only when exact signed head was committed', async () => {
  const { db, provider } = makeProvider();
  db.loseNextTransactionResponse();
  assert.equal((await provider.appendAndAdvance({ run_id: RUN, event: candidate() })).outcome, 'idempotent');
  assert.equal((await provider.readHead({ run_id: RUN })).event_hash, HASH_A);
});

test('single-use consumption is atomic under concurrency and lost response fails closed', async () => {
  const { db, provider } = makeProvider();
  const concurrent = await Promise.all([provider.consumeResource(binding), provider.consumeResource(binding)]);
  assert.deepEqual(concurrent.map((result) => result.outcome).sort(), ['consumed', 'replayed']);
  const second = { ...binding, resource_id: 'GRANT-fedcba9876543210' };
  db.loseNextPutResponse();
  await assert.rejects(provider.consumeResource(second), { code: 'PROTECTED_CONSUMPTION_UNCONFIRMED' });
  assert.equal((await provider.consumeResource(second)).outcome, 'replayed');
});

test('nonce consumption hashes the nonce and rejects replay, malformed input, and provider failure', async () => {
  const { provider } = makeProvider();
  const nonceInput = { nonce: 'nonce_0123456789abcdef', binding_hash: HASH_A, expires_at: '2030-01-01T00:05:00.000Z' };
  assert.equal((await provider.consumeNonce(nonceInput)).outcome, 'consumed');
  assert.equal((await provider.consumeNonce(nonceInput)).outcome, 'replayed');
  await assert.rejects(provider.consumeNonce({ ...nonceInput, expires_at: NOW }), { code: 'PROTECTED_NONCE_INVALID' });
  const broken = makeProvider({ client: { send: async () => { throw new Error('offline'); } } }).provider;
  await assert.rejects(broken.consumeNonce(nonceInput), { code: 'PROTECTED_CONSUMPTION_UNCONFIRMED' });
});

test('malformed protected-state reads and signer binding failures are rejected', async () => {
  const { db, provider } = makeProvider();
  await provider.appendAndAdvance({ run_id: RUN, event: candidate() });
  db.malformedRead();
  await assert.rejects(provider.readHead({ run_id: RUN }), { code: 'PROTECTED_STATE_RESPONSE_INVALID' });
  const { provider: wrongSigner } = makeProvider({ anchorSigner: { issuer_key_id: 'wrong-key', issue: async () => ({
    contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: 'JHA-0123456789abcdef', run_id: RUN,
    sequence: 0, event_hash: HASH_A, revision: 1, authority_id: 'wrong-authority', issuer_key_id: 'wrong-key', recorded_at: NOW, signature: 'c2lnbmF0dXJl' }) } });
  await assert.rejects(wrongSigner.appendAndAdvance({ run_id: RUN, event: candidate() }), { code: 'PROTECTED_SIGNING_INVALID' });
});

test('invocation reservation atomically links grant consumption, event and head and supports only exact retry', async () => {
  const { db, provider } = makeProvider();
  await provider.appendAndAdvance({ run_id: RUN, event: candidate() });
  const input = reservation();
  await assert.rejects(provider.appendAndAdvance(input), { code: 'PROTECTED_INVOCATION_ATOMIC_REQUIRED' });
  const result = await provider.appendInvocation(input);
  assert.equal(result.outcome, 'appended');
  assert.equal(result.record.scope_hash, input.event.payload.intent.invocation_id.slice(4));
  const eventRow = [...db.tables.get('aiw-test-heads').values()].find((row) => row.sk === 'EVENT#000000000001');
  const consumed = [...db.tables.get('aiw-test-consumptions').values()][0];
  assert.equal(eventRow.consumption_id, result.record.consumption_id);
  assert.equal(consumed.event_hash, input.event.event_hash);
  assert.equal(consumed.invocation_id, input.event.payload.intent.invocation_id);
  const retry = await provider.appendInvocation(input);
  assert.equal(retry.outcome, 'idempotent');
  assert.deepEqual(retry.record, result.record);
  assert.equal((await provider.consumeResource(input.consumption)).outcome, 'replayed');
});

test('a previously consumed grant prevents the entire invocation transaction without advancing head or adding event', async () => {
  const { db, provider } = makeProvider();
  await provider.appendAndAdvance({ run_id: RUN, event: candidate() });
  const input = reservation();
  await provider.consumeResource(input.consumption);
  await assert.rejects(provider.appendInvocation(input), { code: 'PROTECTED_CONSUMPTION_REPLAYED' });
  assert.equal((await provider.readHead({ run_id: RUN })).sequence, 0);
  assert.equal([...db.tables.get('aiw-test-heads').values()].filter((row) => row.sk.startsWith('EVENT#')).length, 1);
});

test('concurrent reservation of different exact arguments can consume one grant only once', async () => {
  const { db, provider } = makeProvider();
  await provider.appendAndAdvance({ run_id: RUN, event: candidate() });
  const results = await Promise.allSettled([provider.appendInvocation(reservation()), provider.appendInvocation(reservation({ argument: HASH_B, hash: 'c'.repeat(64) }))]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
  assert.equal(db.tables.get('aiw-test-consumptions').size, 1);
  assert.equal((await provider.readHead({ run_id: RUN })).sequence, 1);
});

test('lost reservation response requires exact head/event/consumption proof and malformed linkage fails closed', async () => {
  const { db, provider } = makeProvider();
  await provider.appendAndAdvance({ run_id: RUN, event: candidate() });
  db.loseNextTransactionResponse();
  const input = reservation();
  const result = await provider.appendInvocation(input);
  assert.equal(result.outcome, 'idempotent');
  assert.equal(db.tables.get('aiw-test-consumptions').size, 1);
  const eventRow = [...db.tables.get('aiw-test-heads').values()].find((row) => row.sk === 'EVENT#000000000001');
  eventRow.consumption_id = 'CON-ffffffffffffffff';
  await assert.rejects(provider.appendInvocation(input), { code: 'PROTECTED_STATE_RESPONSE_INVALID' });
  eventRow.consumption_id = result.record.consumption_id;
  const row = [...db.tables.get('aiw-test-consumptions').values()][0];
  row.record.scope_hash = HASH_A;
  await assert.rejects(provider.appendInvocation(input), { code: 'PROTECTED_STATE_RESPONSE_INVALID' });
});

test('configured head authority and signer are enforced on reads, extensions and exact retries', async () => {
  const { db, provider } = makeProvider();
  await provider.appendAndAdvance({ run_id: RUN, event: candidate() });
  const head = [...db.tables.get('aiw-test-heads').values()].find((row) => row.sk === 'HEAD');
  const original = structuredClone(head.anchor);
  for (const change of [{ authority_id: 'another-trusted-authority' }, { issuer_key_id: 'another-trusted-key' }]) {
    head.anchor = { ...original, ...change };
    await assert.rejects(provider.readHead({ run_id: RUN }), { code: 'PROTECTED_STATE_RESPONSE_INVALID' });
    await assert.rejects(provider.appendAndAdvance({ run_id: RUN, event: candidate() }), { code: 'PROTECTED_STATE_RESPONSE_INVALID' });
    await assert.rejects(provider.appendAndAdvance({ run_id: RUN, event: candidate(1, HASH_A, HASH_B) }), { code: 'PROTECTED_STATE_RESPONSE_INVALID' });
  }
  head.anchor = original;
  assert.equal((await provider.readHead({ run_id: RUN })).event_hash, HASH_A);
});
