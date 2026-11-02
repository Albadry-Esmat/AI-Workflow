'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { normalizeUsage } = require('../../scripts/efficiency/usage-meter');
const { BudgetManager } = require('../../scripts/efficiency/budget-manager');
const { buildContextPackage } = require('../../scripts/efficiency/context-builder');
const { createCachePolicy } = require('../../scripts/efficiency/cache-policy');
const { resolveWithPrecedence } = require('../../scripts/resolve-model');

test('usage meter preserves provenance and never invents billed cost', () => {
  const provider = normalizeUsage({ input_tokens: 7, output_tokens: 5, provenance: 'provider-reported', source_id: 'provider-usage-v1' });
  assert.equal(provider.total_tokens, 12);
  assert.equal(provider.cost, null);
  assert.equal(normalizeUsage({ input_tokens: 1, output_tokens: 1, provenance: 'estimated', source_id: 'local-estimator' }).provenance, 'estimated');
  assert.throws(() => normalizeUsage({ input_tokens: -1, output_tokens: 1, provenance: 'measured-local', source_id: 'meter' }), { code: 'USAGE_RECORD_INVALID' });
});

test('budget reservations are atomic, idempotent, reconciled, and fail closed on overrun', () => {
  const manager = new BudgetManager({ max_input_tokens: 100, max_output_tokens: 80, max_tool_calls: 2, max_estimated_cost_usd: 1 });
  const first = manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-1', input_tokens: 40, output_tokens: 20, tool_calls: 1, estimated_cost_usd: 0.2 });
  assert.equal(first.status, 'reserved');
  assert.deepEqual(manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-1', input_tokens: 40, output_tokens: 20, tool_calls: 1, estimated_cost_usd: 0.2 }), first);
  assert.equal(manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-2', input_tokens: 70, output_tokens: 1, tool_calls: 1, estimated_cost_usd: 0 }).status, 'denied');
  const denied = manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-2', input_tokens: 70, output_tokens: 1, tool_calls: 1, estimated_cost_usd: 0 });
  assert.equal(denied.created_at, manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-2', input_tokens: 70, output_tokens: 1, tool_calls: 1, estimated_cost_usd: 0 }).created_at);
  assert.throws(() => manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-TYPO', input_tokens: 1, output_tokens: 1, tool_calls: 0, estimated_cost_usd: 0, output_token: 10 }), { code: 'BUDGET_DIMENSION_UNKNOWN' });
  const reconciled = manager.reconcile({ reservation_id: 'RES-1', input_tokens: 35, output_tokens: 15, tool_calls: 1, estimated_cost_usd: 0.1 });
  assert.equal(reconciled.status, 'reconciled');
  assert.equal(manager.snapshot('RUN-0123456789ab').consumed.input_tokens, 35);
  const overrun = manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-3', input_tokens: 70, output_tokens: 1, tool_calls: 1, estimated_cost_usd: 0 });
  assert.equal(overrun.status, 'denied');
  assert.throws(() => manager.reconcile({ reservation_id: 'RES-1', input_tokens: 1, output_tokens: 0, tool_calls: 0, estimated_cost_usd: 0 }), { code: 'BUDGET_RESERVATION_CLOSED' });
});

test('budget manager reports soft warning/compression and structured hard-limit escalation', () => {
  const manager = new BudgetManager({
    max_input_tokens: 100,
    max_output_tokens: 80,
    max_tool_calls: 2,
    max_estimated_cost_usd: 1,
    soft_limits: { input_tokens: 75, estimated_cost_usd: 0.7 },
    soft_action: 'compress',
  });
  const soft = manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-SOFT', input_tokens: 75, estimated_cost_usd: 0.7 });
  assert.equal(soft.status, 'reserved');
  assert.deepEqual(soft.threshold_decision, {
    threshold: 'soft',
    recommendation: 'compress',
    dimensions: ['input_tokens', 'estimated_cost_usd'],
    escalation_required: false,
  });
  assert.deepEqual(manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-SOFT', input_tokens: 75, estimated_cost_usd: 0.7 }), soft);

  const hard = manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-HARD', input_tokens: 26, estimated_cost_usd: 0 });
  assert.equal(hard.status, 'denied');
  assert.deepEqual(hard.threshold_decision, {
    threshold: 'hard',
    recommendation: 'block',
    dimensions: ['input_tokens'],
    escalation_required: true,
  });

  assert.throws(() => new BudgetManager({ max_input_tokens: 100, max_output_tokens: 100, max_tool_calls: 1, max_estimated_cost_usd: 1, soft_limits: { input_tokens: 101 } }), { code: 'BUDGET_SOFT_LIMIT_INVALID' });
  assert.throws(() => new BudgetManager({ max_input_tokens: 100, max_output_tokens: 100, max_tool_calls: 1, max_estimated_cost_usd: 1, soft_limits: { tokens: 50 } }), { code: 'BUDGET_DIMENSION_UNKNOWN' });
  assert.throws(() => new BudgetManager({ max_input_tokens: 100, max_output_tokens: 100, max_tool_calls: 1, max_estimated_cost_usd: 1, soft_action: 'pause' }), { code: 'BUDGET_SOFT_ACTION_INVALID' });
});

test('budget reconciliation escalates actual usage that exceeds a hard limit', () => {
  const manager = new BudgetManager({ max_input_tokens: 100, max_output_tokens: 80, max_tool_calls: 2, max_estimated_cost_usd: 1 });
  manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-OVERRUN', input_tokens: 50 });
  const result = manager.reconcile({ reservation_id: 'RES-OVERRUN', input_tokens: 101 });
  assert.equal(result.status, 'overrun');
  assert.equal(result.escalation_required, true);
  assert.deepEqual(result.threshold_decision, {
    threshold: 'hard',
    recommendation: 'escalate',
    dimensions: ['input_tokens'],
    escalation_required: true,
  });
});

test('context package ranks deterministically, pins protected context, and blocks if pins exceed budget', () => {
  const candidates = [
    { id: 'low', text: 'ordinary reference', score: 0.2, evidence_id: 'EVID-LOW', fresh: true },
    { id: 'pinned', text: 'mandatory policy', score: 0.1, evidence_id: 'EVID-PIN', protected: true, fresh: true },
    { id: 'stale', text: 'old note', score: 1, evidence_id: 'EVID-OLD', fresh: false },
  ];
  const one = buildContextPackage({ candidates, max_tokens: 20 });
  const two = buildContextPackage({ candidates, max_tokens: 20 });
  assert.equal(one.package_hash, two.package_hash);
  assert.deepEqual(one.items.map((item) => item.id), ['pinned', 'low']);
  assert.ok(one.excluded.some((item) => item.id === 'stale' && item.reason === 'stale-evidence'));
  const duplicates = [
    { id: 'alias-z', text: 'same content', evidence_id: 'EVID-Z', score: 0.4, fresh: true },
    { id: 'alias-a', text: 'same content', evidence_id: 'EVID-A', score: 0.8, protected: true, fresh: true },
  ];
  assert.equal(
    buildContextPackage({ candidates: duplicates, max_tokens: 20 }).package_hash,
    buildContextPackage({ candidates: [...duplicates].reverse(), max_tokens: 20 }).package_hash,
  );
  assert.throws(() => buildContextPackage({ candidates: [{ id: 'pin', text: 'too much'.repeat(30), protected: true, fresh: true }], max_tokens: 2 }), { code: 'PROTECTED_CONTEXT_OVER_BUDGET' });
});

test('cache policy separates purposes and prevents cache evidence from authorizing a gate', () => {
  const policy = createCachePolicy();
  const base = { purpose: 'context', source_sha: 'a'.repeat(40), model_id: 'provider/model', context_hash: 'b'.repeat(64), policy_version: '1.0.0' };
  const contextKey = policy.key(base);
  const analysisKey = policy.key({ ...base, purpose: 'analysis' });
  assert.notEqual(contextKey, analysisKey);
  assert.equal(policy.eligibility({ purpose: 'gate-evidence', cache_hit: true }).eligible, false);
  assert.equal(policy.eligibility({ purpose: 'context', cache_hit: true, ...base }).eligible, true);
});

test('exact agent model precedence remains authoritative and unavailable explicit models fail closed', () => {
  const entry = { model: 'provider/exact', fallbacks: [], on_unavailable: 'fail_closed' };
  const manifest = { global_agent_model: 'provider/global', agents: { reviewer: entry }, tasks: {} };
  const resolved = resolveWithPrecedence('agent', 'reviewer', { manifest, available: ['provider/exact', 'provider/global', 'provider/session'], sessionModel: 'provider/session' });
  assert.equal(resolved.selected_model_id, 'provider/exact');
  const blocked = resolveWithPrecedence('agent', 'reviewer', { manifest, available: ['provider/global', 'provider/session'], sessionModel: 'provider/session' });
  assert.equal(blocked.resolution_result, 'fail_closed');
  assert.equal(blocked.selected_model_id, null);
});

test('efficiency contract schemas are registered and fixture files are present', () => {
  const contractDir = path.join(__dirname, '../../config/execution-contracts/efficiency');
  const index = JSON.parse(fs.readFileSync(path.join(contractDir, 'index.json'), 'utf8'));
  assert.deepEqual(index.contracts.map((entry) => entry.contract_type).sort(), ['budget-reservation', 'context-package', 'usage-record']);
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  for (const entry of index.contracts) {
    const schema = JSON.parse(fs.readFileSync(path.join(contractDir, entry.schema), 'utf8'));
    assert.equal(fs.existsSync(path.join(contractDir, entry.schema)), true);
    ajv.addSchema(schema);
  }
  const usage = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/provider-usage.json'), 'utf8'));
  assert.equal(ajv.getSchema('https://github.com/Albadry-Esmat/AI-Workflow/schemas/efficiency/usage-record.schema.json')(usage), true);
  const validateReservation = ajv.getSchema('https://github.com/Albadry-Esmat/AI-Workflow/schemas/efficiency/budget-reservation.schema.json');
  const manager = new BudgetManager({ max_input_tokens: 1, max_output_tokens: 1, max_tool_calls: 1, max_estimated_cost_usd: 0 });
  const denied = manager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-SCHEMA', input_tokens: 2 });
  assert.equal(validateReservation(denied), true);
  const thresholdManager = new BudgetManager({ max_input_tokens: 10, max_output_tokens: 10, max_tool_calls: 1, max_estimated_cost_usd: 1, soft_limits: { input_tokens: 5 } });
  const soft = thresholdManager.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-SOFT-SCHEMA', input_tokens: 5 });
  assert.equal(validateReservation(soft), true);
});

test('local efficiency components compose without activating a runtime route', () => {
  const context = buildContextPackage({ candidates: [{ id: 'design', text: 'dependency-aware execution', evidence_id: 'EVID-0123456789abcdef', fresh: true, score: 0.9 }], max_tokens: 100 });
  const usage = normalizeUsage({ input_tokens: 12, output_tokens: 8, provenance: 'provider-reported', source_id: 'fixture-runtime', observed_at: '2026-10-17T12:00:00.000Z' });
  const budgets = new BudgetManager({ max_input_tokens: 100, max_output_tokens: 100, max_tool_calls: 1, max_estimated_cost_usd: 0 });
  budgets.reserve({ run_id: 'RUN-0123456789ab', reservation_id: 'RES-E2E', input_tokens: 30, output_tokens: 30, tool_calls: 1, estimated_cost_usd: 0 });
  assert.equal(budgets.reconcile({ reservation_id: 'RES-E2E', input_tokens: usage.input_tokens, output_tokens: usage.output_tokens, tool_calls: 1, estimated_cost_usd: 0 }).status, 'reconciled');
  const cache = createCachePolicy();
  const cacheKey = cache.key({ purpose: 'context', source_sha: 'a'.repeat(40), model_id: 'provider/exact', context_hash: context.package_hash, policy_version: '1.0.0' });
  assert.ok(cacheKey.startsWith('aiw-context:'));
  assert.equal(budgets.snapshot('RUN-0123456789ab').consumed.input_tokens, 12);
});
