'use strict';

// Test-only command model. It never creates an AWS SDK client or makes network calls.
const { createDynamoDbProtectedState } = require('../../../scripts/control-plane/providers/dynamodb-protected-state');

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
    const operations = command instanceof TransactWriteCommand ? input.TransactItems.map((entry) => entry.Update || entry.Put) : [input];
    for (const operation of operations) {
      const expressions = [operation.UpdateExpression, operation.ConditionExpression, operation.ProjectionExpression].filter(Boolean).join(' ');
      const names = new Set(expressions.match(/#[A-Za-z0-9_]+/g) || []);
      const values = new Set(expressions.match(/:[A-Za-z0-9_]+/g) || []);
      if (Object.keys(operation.ExpressionAttributeNames || {}).some((name) => !names.has(name))
          || Object.keys(operation.ExpressionAttributeValues || {}).some((value) => !values.has(value))) {
        throw Object.assign(new Error('unused expression name/value'), { name: 'ValidationException' });
      }
    }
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
      const [update, ...puts] = input.TransactItems;
      const heads = table(update.Update.TableName);
      const current = heads.get(keyOf(update.Update.Key));
      const values = update.Update.ExpressionAttributeValues;
      const conditionMatches = current
        ? current.revision === values[':old_revision'] && current.sequence === values[':old_sequence'] && current.event_hash === values[':old_hash']
        : !heads.has(keyOf(update.Update.Key));
      if (!conditionMatches || puts.some(({ Put }) => table(Put.TableName).has(keyOf(Put.Item)))) { const error = new Error('transaction canceled'); error.name = 'TransactionCanceledException'; throw error; }
      const head = { ...update.Update.Key, run_id: values[':run'], sequence: values[':sequence'], event_hash: values[':hash'], revision: values[':revision'], anchor: values[':anchor'] };
      heads.set(keyOf(update.Update.Key), head);
      for (const { Put } of puts) table(Put.TableName).set(keyOf(Put.Item), structuredClone(Put.Item));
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


module.exports = { NOW, RUN, HASH_A, HASH_B, makeProvider };
