'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDynamoDbProtectedState } = require('../../scripts/control-plane/providers/dynamodb-protected-state');

const NOW = '2030-01-01T00:00:00.000Z';
const RUN = 'RUN-0123456789ab';
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
class GetCommand { constructor(input) { this.input = input; } }
class PutCommand { constructor(input) { this.input = input; } }
class TransactWriteCommand { constructor(input) { this.input = input; } }
const commands = { GetCommand, PutCommand, TransactWriteCommand };
const keyOf = (key) => `${key.pk}\u0000${key.sk}`;

function memoryDynamo() {
  const tables = new Map();
  const table = (name) => { if (!tables.has(name)) tables.set(name, new Map()); return tables.get(name); };
  let loseTransactionResponse = false;
  let losePutResponse = false;
  let malformedRead = false;
  const client = { async send(command) {
    const input = command.input;
    if (command instanceof GetCommand) {
      if (malformedRead) return { Item: 'not-an-object' };
      const item = table(input.TableName).get(keyOf(input.Key));
      return item ? { Item: structuredClone(item) } : {};
    }
    if (command instanceof PutCommand) {
      const rows = table(input.TableName); const key = keyOf(input.Item);
      if (rows.has(key)) { const error = new Error('conditional'); error.name = 'ConditionalCheckFailedException'; throw error; }
      rows.set(key, structuredClone(input.Item));
      if (losePutResponse) { losePutResponse = false; throw new Error('lost response'); }
      return {};
    }
    if (command instanceof TransactWriteCommand) {
      const [update, put] = input.TransactItems;
      const heads = table(update.Update.TableName); const events = table(put.Put.TableName);
      const current = heads.get(keyOf(update.Update.Key)); const eventKey = keyOf(put.Put.Item);
      const values = update.Update.ExpressionAttributeValues;
      const conditionMatches = current
        ? current.revision === values[':old_revision'] && current.sequence === values[':old_sequence'] && current.event_hash === values[':old_hash']
        : !heads.has(keyOf(update.Update.Key));
      if (!conditionMatches || events.has(eventKey)) { const error = new Error('transaction canceled'); error.name = 'TransactionCanceledException'; throw error; }
      const head = { ...update.Update.Key, run_id: values[':run'], sequence: values[':sequence'], event_hash: values[':hash'], revision: values[':revision'], anchor: values[':anchor'] };
      heads.set(keyOf(update.Update.Key), head); events.set(eventKey, structuredClone(put.Put.Item));
      if (loseTransactionResponse) { loseTransactionResponse = false; throw new Error('lost response'); }
      return {};
    }
    throw new Error('unexpected command');
  } };
  return { client, loseNextTransactionResponse() { loseTransactionResponse = true; }, loseNextPutResponse() { losePutResponse = true; }, malformedRead(value = true) { malformedRead = value; }, tables };
}

function makeProvider(overrides = {}) {
  const db = memoryDynamo();
  let serial = 0;
  const anchorSigner = { issuer_key_id: 'kms-journal-test', async issue({ run_id, sequence, event_hash, revision }) {
    return { contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: `JHA-${String(++serial).padStart(16, '0')}`,
      run_id, sequence, event_hash, revision, authority_id: 'dynamodb-control-state', issuer_key_id: 'kms-journal-test', recorded_at: NOW, signature: 'c2lnbmF0dXJl' };
  } };
  return { db, provider: createDynamoDbProtectedState({ enabled: true, provider_id: 'dynamodb-control-state', authority_id: 'dynamodb-control-state',
    head_table: 'aiw-test-heads', consumption_table: 'aiw-test-consumptions', client: db.client, commands, anchorSigner, clock: () => NOW, ...overrides }) };
}

function candidate(sequence = 0, previous_hash = null, event_hash = HASH_A) {
  return { run_id: RUN, sequence, event_hash, previous_hash };
}
const binding = { resource_type: 'execution-grant', resource_id: 'GRANT-0123456789abcdef', run_id: RUN,
  execution_id: 'execution-001', scope_hash: HASH_A };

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
