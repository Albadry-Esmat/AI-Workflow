'use strict';

// Cloud-independent DynamoDB protected-state adapter. The AWS SDK is deliberately
// injected by the host: importing this module never discovers credentials,
// creates a client, or activates a production provider.
const crypto = require('node:crypto');
const contracts = require('../trust-provider-contracts');
const { copyJson } = require('../task-data');

function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function validTable(value) { return typeof value === 'string' && /^[A-Za-z0-9_.-]{3,255}$/.test(value); }
function validId(value, pattern = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,199}$/) { return typeof value === 'string' && pattern.test(value); }
function required(value, name) { if (!validTable(value)) fail('PROTECTED_STATE_CONFIG_INVALID', `${name} is missing or invalid`); return value; }

function validateReservation(input) {
  input = copyJson(input);
  const event = input?.event;
  const intent = require('../invocation-intent').validateInvocationIntent(event?.payload?.intent);
  const binding = input?.consumption;
  if (event.event_type !== 'INVOCATION_PREPARED' || intent.run_id !== input.run_id
      || !Number.isSafeInteger(event.sequence) || event.sequence < 0 || !/^[a-f0-9]{64}$/.test(event.event_hash || '')
      || event.run_id !== intent.run_id || event.task_id !== intent.task_id || event.grant_id !== intent.grant_id
      || !binding || binding.resource_type !== 'execution-grant' || binding.resource_id !== intent.grant_id
      || binding.run_id !== intent.run_id || binding.scope_hash !== intent.invocation_id.slice(4)
      || Object.keys(binding).length !== 5 || !validId(binding.execution_id)) {
    fail('PROTECTED_INVOCATION_BINDING_INVALID', 'reservation must bind the exact invocation and grant resource');
  }
  return input;
}

function createDynamoDbProtectedState({ enabled = false, provider_id, authority_id, head_table, consumption_table,
  client, commands, anchorSigner, clock = () => new Date().toISOString() } = {}) {
  // Explicit opt-in plus injected SDK pieces prevents accidental local/mock or
  // ambient-credential activation. The caller must register this instance only
  // after independently verifying its production trust configuration.
  if (enabled !== true) fail('PROTECTED_STATE_DISABLED', 'DynamoDB protected state is disabled until explicitly configured');
  if (!validId(provider_id) || !validId(authority_id) || !validId(anchorSigner?.issuer_key_id)
      || typeof anchorSigner?.issue !== 'function' || !client || typeof client.send !== 'function'
      || !commands || ['GetCommand', 'TransactWriteCommand', 'PutCommand'].some((key) => typeof commands[key] !== 'function')) {
    fail('PROTECTED_STATE_CONFIG_INVALID', 'DynamoDB adapter requires injected client, commands, signer, and identifiers');
  }
  required(head_table, 'head_table'); required(consumption_table, 'consumption_table');

  function headAnchor(row, run_id) {
    const anchor = contracts.parseEvidence('journalHead', row?.anchor);
    if (row.pk !== `RUN#${run_id}` || row.sk !== 'HEAD' || anchor.run_id !== run_id
        || anchor.sequence !== row.sequence || anchor.event_hash !== row.event_hash || anchor.revision !== row.revision
        || anchor.authority_id !== authority_id || anchor.issuer_key_id !== anchorSigner.issuer_key_id) {
      fail('PROTECTED_STATE_RESPONSE_INVALID', 'protected head does not match its configured authority, signer and metadata');
    }
    return anchor;
  }

  async function readInvocationRecord(event, consumption) {
    const run_id = event.run_id;
    const resourceKey = `RESOURCE#execution-grant#${consumption.resource_id}`;
    const eventKey = `EVENT#${String(event.sequence).padStart(12, '0')}`;
    const row = await provider._get(consumption_table, resourceKey, 'CONSUMED');
    const eventRow = await provider._get(head_table, `RUN#${run_id}`, eventKey);
    const record = contracts.parseEvidence('consumption', row?.record);
    if (!row || row.pk !== resourceKey || row.sk !== 'CONSUMED'
        || Object.entries(consumption).some(([key, value]) => row.binding?.[key] !== value || record[key] !== value)
        || record.authority_id !== authority_id || row.event_hash !== event.event_hash
        || row.invocation_id !== event.payload.intent.invocation_id
        || eventRow?.pk !== `RUN#${run_id}` || eventRow?.sk !== eventKey || eventRow?.run_id !== run_id || eventRow?.sequence !== event.sequence
        || eventRow?.event_hash !== event.event_hash || eventRow?.consumption_id !== record.consumption_id
        || eventRow?.consumption_scope_hash !== consumption.scope_hash) {
      fail('PROTECTED_STATE_RESPONSE_INVALID', 'committed invocation head, event and consumption are not exactly linked');
    }
    return record;
  }

  async function appendTransaction({ run_id, event, expected_head = null, consumption = null }) {
    if (!validId(run_id, /^RUN-[0-9a-f]{12}$/) || !event || event.run_id !== run_id
        || !Number.isInteger(event.sequence) || event.sequence < 0 || !/^[a-f0-9]{64}$/.test(event.event_hash || '')
        || (event.sequence === 0 ? event.previous_hash !== null : !/^[a-f0-9]{64}$/.test(event.previous_hash || ''))) {
      fail('PROTECTED_JOURNAL_EVENT_INVALID', 'journal event is not a canonical append candidate');
    }
    const resourceKey = consumption ? `RESOURCE#execution-grant#${consumption.resource_id}` : null;
    const eventKey = `EVENT#${String(event.sequence).padStart(12, '0')}`;
    async function exactResult(head) {
      if (!head || head.sequence !== event.sequence || head.event_hash !== event.event_hash) return null;
      const anchor = headAnchor(head, run_id);
      if (!consumption) return { provider_id, outcome: 'idempotent', anchor };
      const record = await readInvocationRecord(event, consumption);
      return { provider_id, outcome: 'idempotent', anchor, record };
    }
    const current = await provider._get(head_table, `RUN#${run_id}`, 'HEAD');
    if (current) headAnchor(current, run_id);
    const exact = await exactResult(current);
    if (exact) return exact;
    const expectedRevision = current ? current.revision : 0;
    const expectedSequence = current ? current.sequence : -1;
    const expectedHash = current ? current.event_hash : null;
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0
        || event.sequence !== expectedSequence + 1 || event.previous_hash !== expectedHash
        || (expected_head && (!current || expected_head.revision !== current.revision || expected_head.anchor_id !== current.anchor?.anchor_id))) {
      fail('PROTECTED_JOURNAL_CONFLICT', 'journal append does not extend the current protected head');
    }
    const revision = expectedRevision + 1;
    let anchor;
    try {
      anchor = await anchorSigner.issue({ run_id, sequence: event.sequence, event_hash: event.event_hash, revision });
    } catch (_) { fail('PROTECTED_SIGNING_UNAVAILABLE', 'trusted journal-head signer did not issue an anchor'); }
    anchor = contracts.parseEvidence('journalHead', anchor);
    if (anchor.run_id !== run_id || anchor.sequence !== event.sequence || anchor.event_hash !== event.event_hash
        || anchor.revision !== revision || anchor.authority_id !== authority_id || anchor.issuer_key_id !== anchorSigner.issuer_key_id) {
      fail('PROTECTED_SIGNING_INVALID', 'signed journal anchor does not match the requested state');
    }
    const headKey = { pk: `RUN#${run_id}`, sk: 'HEAD' };
    const update = {
      Update: {
        TableName: head_table, Key: headKey,
        UpdateExpression: 'SET #run_id = :run, #sequence = :sequence, #event_hash = :hash, #revision = :revision, #anchor = :anchor',
        ConditionExpression: current ? '#revision = :old_revision AND #sequence = :old_sequence AND #event_hash = :old_hash' : 'attribute_not_exists(#pk)',
        ExpressionAttributeNames: { ...(current ? {} : { '#pk': 'pk' }), '#run_id': 'run_id', '#sequence': 'sequence', '#event_hash': 'event_hash', '#revision': 'revision', '#anchor': 'anchor' },
        ExpressionAttributeValues: { ':run': run_id, ':sequence': event.sequence, ':hash': event.event_hash, ':revision': revision, ':anchor': anchor,
          ...(current ? { ':old_revision': expectedRevision, ':old_sequence': expectedSequence, ':old_hash': expectedHash } : {}) },
      },
    };
    const eventRow = {
      Put: { TableName: head_table, Item: { ...headKey, sk: eventKey,
        run_id, sequence: event.sequence, event_hash: event.event_hash, previous_hash: event.previous_hash,
        revision, anchor_id: anchor.anchor_id }, ConditionExpression: 'attribute_not_exists(#pk)', ExpressionAttributeNames: { '#pk': 'pk' } },
    };
    let record = null;
    const transaction = [update, eventRow];
    if (consumption) {
      record = contracts.parseEvidence('consumption', { contract_type: 'consumption-record', contract_version: '1.0.0',
        consumption_id: `CON-${crypto.randomBytes(8).toString('hex')}`, ...consumption,
        revision: 1, authority_id, consumed_at: clock() });
      Object.assign(eventRow.Put.Item, { consumption_id: record.consumption_id, consumption_scope_hash: consumption.scope_hash });
      transaction.push({ Put: { TableName: consumption_table, Item: { pk: resourceKey, sk: 'CONSUMED',
        binding: consumption, record, event_hash: event.event_hash, invocation_id: event.payload.intent.invocation_id },
        ConditionExpression: 'attribute_not_exists(#pk)', ExpressionAttributeNames: { '#pk': 'pk' } } });
    }
    // Event receipt and current head move atomically. The local JSONL journal
    // is intentionally not read or written by this provider.
    try {
      const result = await provider._send(commands.TransactWriteCommand,
        { TransactItems: transaction }, 'transaction');
      if (!result || (result.$metadata && result.$metadata.httpStatusCode !== 200)) fail('PROTECTED_STATE_RESPONSE_INVALID', 'DynamoDB transaction response is malformed');
      return { provider_id, outcome: 'appended', anchor, ...(record ? { record } : {}) };
    } catch (error) {
      if (error?.code && !['PROTECTED_STATE_UNAVAILABLE'].includes(error.code)) throw error;
      if (error?.name === 'ConditionalCheckFailedException' || error?.name === 'TransactionCanceledException') {
        const after = await provider._get(head_table, `RUN#${run_id}`, 'HEAD');
        const exact = await exactResult(after);
        if (exact) return exact;
        if (consumption && await provider._get(consumption_table, resourceKey, 'CONSUMED')) fail('PROTECTED_CONSUMPTION_REPLAYED', 'grant was already consumed by a different protected operation');
        fail('PROTECTED_JOURNAL_CONFLICT', 'journal head changed during conditional append');
      }
      // A lost reply is ambiguous. A strong read resolves only an exact
      // durable match; otherwise the caller receives a fail-closed error.
      try {
        const after = await provider._get(head_table, `RUN#${run_id}`, 'HEAD');
        const exact = await exactResult(after);
        if (exact) return exact;
      } catch (_) { /* preserve fail-closed unavailable result */ }
      if (error?.code === 'PROTECTED_STATE_RESPONSE_INVALID') throw error;
      fail('PROTECTED_APPEND_UNAVAILABLE', 'DynamoDB append outcome could not be confirmed');
    }
  }

  const provider = {
    provider_id, authority_id, issuer_key_id: anchorSigner.issuer_key_id,
    async _send(Command, input, operation) {
      try { return await client.send(new Command(input)); }
      catch (error) {
        if (error?.name === 'ConditionalCheckFailedException' || error?.name === 'TransactionCanceledException') throw error;
        fail('PROTECTED_STATE_UNAVAILABLE', `DynamoDB ${operation} failed`);
      }
    },
    async _get(table, pk, sk) {
      const result = await provider._send(commands.GetCommand, { TableName: table, Key: { pk, sk }, ConsistentRead: true }, 'read');
      if (!result || (result.Item !== undefined && (result.Item === null || typeof result.Item !== 'object' || Array.isArray(result.Item)))) {
        fail('PROTECTED_STATE_RESPONSE_INVALID', 'DynamoDB returned a malformed read response');
      }
      return result.Item || null;
    },
    async readHead({ run_id }) {
      if (!validId(run_id, /^RUN-[0-9a-f]{12}$/)) fail('PROTECTED_STATE_BINDING_INVALID', 'run id is invalid');
      const item = await provider._get(head_table, `RUN#${run_id}`, 'HEAD');
      if (!item) return null;
      return headAnchor(item, run_id);
    },
    async appendAndAdvance(input) {
      input = copyJson(input);
      if (input?.event?.event_type === 'INVOCATION_PREPARED') fail('PROTECTED_INVOCATION_ATOMIC_REQUIRED', 'invocation reservation requires atomic grant consumption');
      const { run_id, event, expected_head = null } = input;
      return appendTransaction({ run_id, event, expected_head });
    },
    async appendInvocation(input) {
      return appendTransaction(validateReservation(input));
    },
    async readInvocation(input) {
      const { event, consumption } = validateReservation(input);
      return { provider_id, record: await readInvocationRecord(event, consumption), event_hash: event.event_hash,
        invocation_id: event.payload.intent.invocation_id };
    },
    async consumeResource(binding) {
      const { resource_type, resource_id, run_id, execution_id, scope_hash } = binding || {};
      if (!['execution-grant', 'verified-approval'].includes(resource_type) || !validId(resource_id)
          || !validId(run_id, /^RUN-[0-9a-f]{12}$/) || !validId(execution_id)
          || !/^[a-f0-9]{64}$/.test(scope_hash || '')) fail('PROTECTED_CONSUMPTION_INVALID', 'resource consumption binding is invalid');
      const itemKey = `RESOURCE#${resource_type}#${resource_id}`;
      const record = { contract_type: 'consumption-record', contract_version: '1.0.0',
        consumption_id: `CON-${crypto.randomBytes(8).toString('hex')}`, resource_type, resource_id, run_id, execution_id, scope_hash,
        revision: 1, authority_id, consumed_at: clock() };
      contracts.parseEvidence('consumption', record);
      try {
        const result = await provider._send(commands.PutCommand, { TableName: consumption_table,
          Item: { pk: itemKey, sk: 'CONSUMED', binding: { resource_type, resource_id, run_id, execution_id, scope_hash }, record },
          ConditionExpression: 'attribute_not_exists(#pk)', ExpressionAttributeNames: { '#pk': 'pk' } }, 'single-use consume');
        if (!result || (result.$metadata && result.$metadata.httpStatusCode !== 200)) fail('PROTECTED_STATE_RESPONSE_INVALID', 'DynamoDB consumption response is malformed');
        return { provider_id, outcome: 'consumed', record };
      } catch (error) {
        if (error?.name === 'ConditionalCheckFailedException') return { provider_id, outcome: 'replayed' };
        if (error?.code === 'PROTECTED_STATE_RESPONSE_INVALID') throw error;
        // A lost response must never be interpreted as an unconsumed resource.
        // The caller must reconcile through audit/recovery, not repeat the grant.
        fail('PROTECTED_CONSUMPTION_UNCONFIRMED', 'single-use consumption outcome is unknown; refusing retry');
      }
    },
    async consumeNonce({ nonce, binding_hash, expires_at } = {}) {
      if (!validId(nonce, /^[A-Za-z0-9_-]{16,256}$/) || !/^[a-f0-9]{64}$/.test(binding_hash || '')
          || !Number.isFinite(Date.parse(expires_at || '')) || Date.parse(expires_at) <= Date.parse(clock())) {
        fail('PROTECTED_NONCE_INVALID', 'nonce consumption requires an unexpired nonce and canonical binding');
      }
      const nonceHash = crypto.createHash('sha256').update(nonce).digest('hex');
      try {
        const result = await provider._send(commands.PutCommand, { TableName: consumption_table,
          Item: { pk: `NONCE#${nonceHash}`, sk: 'CONSUMED', binding_hash, expires_at,
            ttl: Math.floor(Date.parse(expires_at) / 1000), authority_id, consumed_at: clock() },
          ConditionExpression: 'attribute_not_exists(#pk)', ExpressionAttributeNames: { '#pk': 'pk' } }, 'nonce consume');
        if (!result || (result.$metadata && result.$metadata.httpStatusCode !== 200)) fail('PROTECTED_STATE_RESPONSE_INVALID', 'DynamoDB nonce response is malformed');
        return { provider_id, outcome: 'consumed' };
      } catch (error) {
        if (error?.name === 'ConditionalCheckFailedException') return { provider_id, outcome: 'replayed' };
        if (error?.code === 'PROTECTED_STATE_RESPONSE_INVALID') throw error;
        fail('PROTECTED_CONSUMPTION_UNCONFIRMED', 'nonce consumption outcome is unknown; refusing retry');
      }
    },
  };
  return Object.freeze(provider);
}

module.exports = { createDynamoDbProtectedState };
