'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const { projectEvidence } = require('../control-plane/projections');

const ROOT = path.resolve(__dirname, '../..');
const projectionSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/operations-contracts/operations-projection.schema.json'), 'utf8'));
const validateProjection = new Ajv({ strict: false, allErrors: true }).compile(projectionSchema);
const BUDGET_DIMENSIONS = Object.freeze(['input_tokens', 'output_tokens', 'tool_calls', 'estimated_cost_usd']);
const RECOVERY_ACTIONS = Object.freeze(['retry', 'resume', 'compensate', 'block', 'escalate', 'cancel']);

function fail(code, message) { throw Object.assign(new Error(message), { code }); }

function projectBudget(budgets, runId) {
  if (budgets === null || budgets === undefined) return null;
  if (!budgets || typeof budgets !== 'object' || Array.isArray(budgets)) fail('OPERATIONS_BUDGET_INVALID', 'budget snapshot must be an object');
  const unknown = Object.keys(budgets).filter((key) => !['run_id', 'limits', 'consumed', 'reserved', 'reservations'].includes(key));
  if (unknown.length) fail('OPERATIONS_BUDGET_INVALID', `budget snapshot contains unsupported fields: ${unknown.sort().join(', ')}`);
  if (budgets.run_id !== runId) fail('OPERATIONS_BUDGET_RUN_MISMATCH', 'budget snapshot must belong to the projected run');

  const projectDimensions = (value, label) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || BUDGET_DIMENSIONS.some((dimension) => !Object.hasOwn(value, dimension))
        || Object.keys(value).some((dimension) => !BUDGET_DIMENSIONS.includes(dimension))) {
      fail('OPERATIONS_BUDGET_INVALID', `${label} must contain exactly the supported budget dimensions`);
    }
    for (const dimension of BUDGET_DIMENSIONS) {
      const item = value[dimension];
      if (typeof item !== 'number' || !Number.isFinite(item) || item < 0
          || (dimension !== 'estimated_cost_usd' && !Number.isSafeInteger(item))) {
        fail('OPERATIONS_BUDGET_INVALID', `${label}.${dimension} must be a finite non-negative ${dimension === 'estimated_cost_usd' ? 'number' : 'integer'}`);
      }
    }
    return Object.fromEntries(BUDGET_DIMENSIONS.map((dimension) => [dimension, value[dimension]]));
  };

  if (!Array.isArray(budgets.reservations)) fail('OPERATIONS_BUDGET_INVALID', 'budget reservations must be an array');
  const reservations = budgets.reservations.map((reservation) => {
    if (!reservation || typeof reservation !== 'object' || Array.isArray(reservation)
        || Object.keys(reservation).some((key) => !['id', 'status'].includes(key))
        || typeof reservation.id !== 'string' || !/^RES-[A-Za-z0-9-]{1,80}$/.test(reservation.id)
        || !['denied', 'reserved', 'reconciled', 'released', 'overrun'].includes(reservation.status)) {
      fail('OPERATIONS_BUDGET_INVALID', 'budget reservation summary is malformed');
    }
    return { id: reservation.id, status: reservation.status };
  }).sort((a, b) => a.id.localeCompare(b.id));

  return {
    run_id: budgets.run_id,
    limits: projectDimensions(budgets.limits, 'limits'),
    consumed: projectDimensions(budgets.consumed, 'consumed'),
    reserved: projectDimensions(budgets.reserved, 'reserved'),
    reservations,
  };
}

function projectRun(state = {}, { budgets = null } = {}) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) fail('OPERATIONS_STATE_INVALID', 'run state must be an object');
  const tasks = Object.values(state.tasks || {}).map((task) => ({
    task_id: task.spec?.task_id || null, status: task.status, attempts: task.attempts || 0,
    dependency_count: task.spec?.depends_on?.length || 0, token_usage: Number.isInteger(task.tokens_used) ? task.tokens_used : null,
    token_limit: Number.isInteger(task.spec?.token_limit) ? task.spec.token_limit : null,
  })).sort((a, b) => String(a.task_id).localeCompare(String(b.task_id)));
  const grants = Object.entries(state.grants || {}).map(([grantId, value]) => ({
    grant_id: grantId, task_id: value.grant?.task_id || null, consumed: value.consumed === true,
    revoked: value.revoked === true, model_id: value.grant?.model_id || null, runtime_id: value.grant?.runtime_id || null,
    tools: [...(value.grant?.tools || [])].sort(),
  })).sort((a, b) => a.grant_id.localeCompare(b.grant_id));
  const decisions = Object.values(state.decisions || {}).map((entry) => ({
    decision_id: entry.decision?.decision_id || null, task_id: entry.task_id || null,
    allowed: entry.decision?.allowed === true, reason_code: entry.decision?.reason_code || null,
    route_id: entry.decision?.route_id || null, tool: entry.decision?.tool || null,
  })).sort((a, b) => String(a.decision_id).localeCompare(String(b.decision_id)));
  const receipts = Object.values(state.receipts || {}).map((entry) => ({
    receipt_id: entry.receipt?.receipt_id || null, task_id: entry.receipt?.task_id || null,
    outcome: entry.receipt?.outcome || null, failure_code: entry.receipt?.failure_code || null,
    evidence_count: entry.receipt?.evidence_refs?.length || 0,
  })).sort((a, b) => String(a.receipt_id).localeCompare(String(b.receipt_id)));
  const routes = Object.values(state.route_dispositions || {}).map((entry) => ({
    route_id: entry.route_disposition?.route_id || null, mode: entry.route_disposition?.mode || null,
    status: entry.route_disposition?.status || null, task_id: entry.task_id || null,
  })).sort((a, b) => String(a.route_id).localeCompare(String(b.route_id)));
  const models = Object.values(state.tasks || {}).map((task) => ({ task_id: task.spec?.task_id || null, model_id: task.spec?.model_id || null, runtime_id: task.spec?.runtime_id || null })).sort((a, b) => String(a.task_id).localeCompare(String(b.task_id)));
  const recoveryOutcomes = Object.values(state.tasks || {}).filter((task) => RECOVERY_ACTIONS.includes(task.recovery_action)).map((task) => ({
    task_id: task.spec?.task_id || null, action: task.recovery_action, resulting_status: task.status, attempts: task.attempts || 0,
  })).sort((a, b) => String(a.task_id).localeCompare(String(b.task_id)));
const projection = {
    contract_type: 'operations-projection', contract_version: '2.0.0', run_id: state.run_id || null,
    status: state.status || 'unknown', source_revision: state.workflow?.source_sha || null,
    tasks, grants, decisions, receipts, routes, budget: projectBudget(budgets, state.run_id || null), models, recovery_outcomes: recoveryOutcomes,
    evidence: [...new Map(projectEvidence(state).map((item) => [`${item.uri}\0${item.sha256}\0${item.event_id}\0${item.task_id || ''}`, {
      uri: item.uri, sha256: item.sha256, event_id: item.event_id || null, task_id: item.task_id || null,
    }])).values()].sort((a, b) => `${a.event_id}:${a.task_id}:${a.uri}:${a.sha256}`.localeCompare(`${b.event_id}:${b.task_id}:${b.uri}:${b.sha256}`)),
  };
  if (!validateProjection(projection)) fail('OPERATIONS_PROJECTION_INVALID', (validateProjection.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; '));
  return projection;
}

module.exports = { projectRun };
