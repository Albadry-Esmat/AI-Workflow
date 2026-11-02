'use strict';

const { isDeepStrictEqual } = require('node:util');

const DIMENSIONS = Object.freeze(['input_tokens', 'output_tokens', 'tool_calls', 'estimated_cost_usd']);

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function clone(value) { return structuredClone(value); }
function roundCost(value) { return Math.round(value * 1e8) / 1e8; }
function rejectUnknown(input, allowed, code) {
  const unknown = Object.keys(input).filter((key) => !allowed.has(key));
  if (unknown.length) fail(code, `unsupported budget fields: ${unknown.sort().join(', ')}`);
}

function normalizeDimensions(input = {}) {
  const result = {};
  for (const key of DIMENSIONS) {
    const value = input[key] ?? 0;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (key !== 'estimated_cost_usd' && !Number.isSafeInteger(value))) {
      fail('BUDGET_DIMENSION_INVALID', `${key} must be a finite non-negative ${key === 'estimated_cost_usd' ? 'number' : 'integer'}`);
    }
    result[key] = key === 'estimated_cost_usd' ? roundCost(value) : value;
  }
  return result;
}

function add(left, right) { return Object.fromEntries(DIMENSIONS.map((key) => [key, key === 'estimated_cost_usd' ? roundCost(left[key] + right[key]) : left[key] + right[key]])); }
function subtract(left, right) { return Object.fromEntries(DIMENSIONS.map((key) => [key, key === 'estimated_cost_usd' ? roundCost(Math.max(0, left[key] - right[key])) : Math.max(0, left[key] - right[key])])); }
function exceededDimensions(current, amount, limits) {
  return DIMENSIONS.filter((key) => current[key] + amount[key] > limits[key]);
}

function reachedSoftDimensions(projected, softLimits) {
  return DIMENSIONS.filter((key) => Object.hasOwn(softLimits, key) && projected[key] >= softLimits[key]);
}

function decision(threshold, recommendation, dimensions, escalationRequired) {
  return { threshold, recommendation, dimensions, escalation_required: escalationRequired };
}

class BudgetManager {
  constructor(limits) {
    if (!limits || typeof limits !== 'object' || ['max_input_tokens', 'max_output_tokens', 'max_tool_calls', 'max_estimated_cost_usd'].some((key) => !Object.hasOwn(limits, key))) {
      fail('BUDGET_LIMITS_INVALID', 'all token, tool-call, and estimated-cost limits must be explicit');
    }
    rejectUnknown(limits, new Set(['max_input_tokens', 'max_output_tokens', 'max_tool_calls', 'max_estimated_cost_usd', 'soft_limits', 'soft_action']), 'BUDGET_LIMIT_UNKNOWN');
    this.limits = normalizeDimensions({
      input_tokens: limits?.max_input_tokens,
      output_tokens: limits?.max_output_tokens,
      tool_calls: limits?.max_tool_calls,
      estimated_cost_usd: limits?.max_estimated_cost_usd,
    });
    const softLimits = limits.soft_limits === undefined ? {} : limits.soft_limits;
    if (!softLimits || typeof softLimits !== 'object' || Array.isArray(softLimits)) fail('BUDGET_SOFT_LIMITS_INVALID', 'soft_limits must be an object keyed by supported budget dimensions');
    rejectUnknown(softLimits, new Set(DIMENSIONS), 'BUDGET_DIMENSION_UNKNOWN');
    this.softLimits = {};
    for (const [key, value] of Object.entries(softLimits)) {
      const normalized = normalizeDimensions({ [key]: value })[key];
      if (normalized > this.limits[key]) fail('BUDGET_SOFT_LIMIT_INVALID', `${key} soft limit must not exceed its hard limit`);
      this.softLimits[key] = normalized;
    }
    this.softAction = limits.soft_action ?? 'warn';
    if (!['warn', 'compress'].includes(this.softAction)) fail('BUDGET_SOFT_ACTION_INVALID', 'soft_action must be warn or compress');
    this.runs = new Map();
    this.reservations = new Map();
  }

  _run(runId) {
    if (typeof runId !== 'string' || !/^RUN-[0-9a-f]{12}$/.test(runId)) fail('BUDGET_RUN_INVALID', 'a canonical run id is required');
    if (!this.runs.has(runId)) this.runs.set(runId, { consumed: normalizeDimensions(), reserved: normalizeDimensions(), reservations: [] });
    return this.runs.get(runId);
  }

  reserve({ run_id: runId, reservation_id: reservationId, ...requested } = {}) {
    if (typeof reservationId !== 'string' || !/^RES-[A-Za-z0-9-]{1,80}$/.test(reservationId)) fail('BUDGET_RESERVATION_ID_INVALID', 'a bounded reservation id is required');
    rejectUnknown(requested, new Set(['input_tokens', 'output_tokens', 'tool_calls', 'estimated_cost_usd']), 'BUDGET_DIMENSION_UNKNOWN');
    const amount = normalizeDimensions(requested);
    const body = { run_id: runId, reservation_id: reservationId, amount };
    const existing = this.reservations.get(reservationId);
    if (existing) {
      if (!isDeepStrictEqual(existing.request, body)) fail('BUDGET_RESERVATION_CONFLICT', 'reservation id was reused with different run or dimensions');
      return clone({ ...existing.result, status: existing.status, ...(existing.actual ? { actual: existing.actual } : {}) });
    }
    const run = this._run(runId);
    const createdAt = new Date().toISOString();
    const current = add(run.consumed, run.reserved);
    const hardDimensions = exceededDimensions(current, amount, this.limits);
    if (hardDimensions.length) {
      const result = { contract_type: 'budget-reservation', contract_version: '1.0.0', reservation_id: reservationId, run_id: runId, amount, status: 'denied', reason: 'budget reservation would exceed a configured hard limit', escalation_required: true, threshold_decision: decision('hard', 'block', hardDimensions, true), created_at: createdAt };
      this.reservations.set(reservationId, { request: body, runId, amount, status: 'denied', result: clone(result) });
      run.reservations.push(reservationId);
      return clone(result);
    }
    run.reserved = add(run.reserved, amount);
    const softDimensions = reachedSoftDimensions(add(current, amount), this.softLimits);
    const result = {
      contract_type: 'budget-reservation', contract_version: '1.0.0', reservation_id: reservationId, run_id: runId, amount, status: 'reserved', created_at: createdAt,
      ...(softDimensions.length ? { threshold_decision: decision('soft', this.softAction, softDimensions, false) } : {}),
    };
    this.reservations.set(reservationId, { request: body, runId, amount, status: 'reserved', result: clone(result) });
    run.reservations.push(reservationId);
    return clone(result);
  }

  reconcile({ reservation_id: reservationId, ...actualInput } = {}) {
    rejectUnknown(actualInput, new Set(['input_tokens', 'output_tokens', 'tool_calls', 'estimated_cost_usd']), 'BUDGET_DIMENSION_UNKNOWN');
    const reservation = this.reservations.get(reservationId);
    if (!reservation || reservation.status !== 'reserved') fail('BUDGET_RESERVATION_CLOSED', 'reservation is missing or no longer open');
    const actual = normalizeDimensions(actualInput);
    const run = this._run(reservation.runId);
    run.reserved = subtract(run.reserved, reservation.amount);
    run.consumed = add(run.consumed, actual);
    const reservationOverrun = DIMENSIONS.filter((key) => actual[key] > reservation.amount[key]);
    const runOverrun = exceededDimensions(add(run.consumed, run.reserved), normalizeDimensions(), this.limits);
    const hardDimensions = DIMENSIONS.filter((key) => reservationOverrun.includes(key) || runOverrun.includes(key));
    reservation.status = hardDimensions.length ? 'overrun' : 'reconciled';
    reservation.actual = actual;
    const softDimensions = reachedSoftDimensions(add(run.consumed, run.reserved), this.softLimits);
    const escalationRequired = reservation.status === 'overrun';
    const thresholdDecision = escalationRequired
      ? decision('hard', 'escalate', hardDimensions, true)
      : softDimensions.length ? decision('soft', this.softAction, softDimensions, false) : undefined;
    return {
      reservation_id: reservationId, run_id: reservation.runId, status: reservation.status, actual: clone(actual), escalation_required: escalationRequired,
      ...(thresholdDecision ? { threshold_decision: thresholdDecision } : {}),
    };
  }

  release(reservationId) {
    const reservation = this.reservations.get(reservationId);
    if (!reservation) fail('BUDGET_RESERVATION_UNKNOWN', 'reservation was not found');
    if (reservation.status === 'released') return { reservation_id: reservationId, status: 'released' };
    if (reservation.status !== 'reserved') fail('BUDGET_RESERVATION_CLOSED', 'only an open reservation may be released');
    const run = this._run(reservation.runId);
    run.reserved = subtract(run.reserved, reservation.amount);
    reservation.status = 'released';
    return { reservation_id: reservationId, status: 'released' };
  }

  snapshot(runId) {
    const run = this._run(runId);
    return { run_id: runId, limits: clone(this.limits), consumed: clone(run.consumed), reserved: clone(run.reserved), reservations: run.reservations.map((id) => ({ id, status: this.reservations.get(id).status })) };
  }
}

module.exports = { BudgetManager, DIMENSIONS, normalizeDimensions };
