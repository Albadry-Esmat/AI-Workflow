'use strict';

// Pure data binding for the existing reducer journal. No tool, provider or
// adapter is invoked here; callers cannot turn an intent into authorization.
const crypto = require('node:crypto');
const Ajv = require('ajv');
const schema = require('../../config/execution-contracts/invocation-intent.schema.json');
const { canonical } = require('./compiler');
const { copyJson, isSafeRelativePath } = require('./task-data');
const validateSchema = new Ajv({ strict: false, allErrors: true }).compile(schema);

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function digest(value) { return crypto.createHash('sha256').update(canonical(copyJson(value))).digest('hex'); }
function intentId(intent) {
  const { invocation_id, ...body } = intent;
  return `INV-${digest(body)}`;
}

function validateInvocationIntent(value, { grant, decision } = {}) {
  const intent = copyJson(value);
  if (!validateSchema(intent) || !isSafeRelativePath(intent.path)) fail('INVOCATION_INTENT_INVALID', 'invocation intent requires a complete bounded relative operation binding');
  if (intent.invocation_id !== intentId(intent)) fail('INVOCATION_DIGEST_MISMATCH', 'invocation identity does not match its complete intent');
  if (grant && (intent.grant_sha256 !== digest(grant) || intent.grant_id !== grant.grant_id
      || intent.run_id !== grant.run_id || intent.task_id !== grant.task_id)) {
    fail('INVOCATION_GRANT_MISMATCH', 'invocation intent does not bind the exact recorded grant');
  }
  if (decision && (intent.decision_sha256 !== digest(decision) || intent.decision_id !== decision.decision_id
      || intent.grant_id !== decision.grant_id || intent.route_id !== decision.route_id
      || intent.tool !== decision.tool || intent.path !== decision.path || decision.allowed !== true)) {
    fail('INVOCATION_DECISION_MISMATCH', 'invocation intent does not bind the exact allowed operation decision');
  }
  return intent;
}

/** @req TASK-1033 TASK-1034 */
function createInvocationIntent({ grant, decision, adapterId, toolArguments } = {}) {
  const args = copyJson(toolArguments);
  if (!args || typeof args !== 'object' || Array.isArray(args)) fail('INVOCATION_ARGUMENTS_INVALID', 'actual tool arguments must be a bounded JSON object');
  const intent = {
    contract_type: 'invocation-intent', contract_version: '1.0.0',
    run_id: grant?.run_id, task_id: grant?.task_id, grant_id: grant?.grant_id,
    decision_id: decision?.decision_id, adapter_id: adapterId,
    route_id: decision?.route_id, tool: decision?.tool, path: decision?.path,
    grant_sha256: digest(grant), decision_sha256: digest(decision), argument_sha256: digest(args),
  };
  intent.invocation_id = intentId(intent);
  return validateInvocationIntent(intent, { grant, decision });
}

function classifyInvocation(record) {
  if (!record || !['prepared', 'dispatched', 'aborted', 'uncertain', 'observed', 'settled'].includes(record.status)) fail('INVOCATION_STATE_INVALID', 'unknown invocation recovery state');
  return Object.freeze({
    status: record.status,
    may_execute: false,
    recovery: record.status === 'prepared' ? 'abort-before-dispatch'
      : ['dispatched', 'uncertain'].includes(record.status) ? 'reconcile-possible-effect'
        : record.status === 'observed' ? 'persist-matching-receipt' : 'terminal-no-repeat',
  });
}

module.exports = { createInvocationIntent, validateInvocationIntent, classifyInvocation, digest };
