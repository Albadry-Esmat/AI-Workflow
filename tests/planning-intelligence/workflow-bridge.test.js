'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { bindWorkflow } = require('../../scripts/planning/workflow-bridge');
const { compileTaskGraph } = require('../../scripts/planning/task-graph');
const { validatePlan } = require('../../scripts/planning/requirement-validator');
const { compileWorkflow } = require('../../scripts/control-plane/compiler');
const { copyJson, validateValues, resolveTaskInputs, evaluateCondition } = require('../../scripts/control-plane/task-data');

function fixture() {
  const plan = structuredClone(require('../../config/planning-contracts/fixtures/valid-plan.json'));
  const graph = compileTaskGraph(plan);
  const evidence = [{ ...require('./fixtures/stale-evidence.json'), observed_at: '2026-11-03T00:00:00.000Z', fresh_until: '2026-11-04T00:00:00.000Z' }];
  const now = new Date('2026-11-03T12:00:00.000Z');
  const bindings = structuredClone(require('../../config/planning-contracts/fixtures/valid-workflow-bindings.json'));
  return { plan, graph, evidence, bindings, now };
}

test('workflow-binding contract has reproducible valid and invalid artifacts', () => {
  const Ajv = require('ajv');
  const addFormats = require('ajv-formats');
  const ajv = new Ajv({ strict: false }); addFormats(ajv);
  const validate = ajv.compile(require('../../config/planning-contracts/workflow-bindings.schema.json'));
  assert.equal(validate(fixture().bindings), true);
  assert.equal(validate(require('../../config/planning-contracts/fixtures/invalid-workflow-bindings.json')), false);
  const missingEvidence = fixture(); delete missingEvidence.evidence;
  assert.throws(() => bindWorkflow(missingEvidence), { code: 'PLAN_EVIDENCE_REQUIRED' });
});

test('workflow export retains typed dataflow, conditions, ownership and exact provenance without authorizing dispatch', () => {
  const input = fixture();
  const before = structuredClone(input);
  const compiled = bindWorkflow(input);
  assert.deepEqual(input, before, 'binding must not mutate source artifacts');
  assert.equal(compiled.dispatchable, false);
  assert.equal(compiled.workflow.contract_version, '2.0.0');
  assert.equal(compiled.workflow.source_provenance.graph_hash, input.graph.graph_hash);
  assert.equal(compiled.workflow.source_provenance.source_plan_sha256, input.graph.source_plan_sha256);
  assert.equal(compiled.workflow.source_provenance.binding_owner, input.bindings.binding_owner);
  assert.match(compiled.workflow.source_provenance.binding_sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(compiled.workflow.tasks[1].inputs, input.plan.tasks[1].inputs);
  assert.deepEqual(compiled.workflow.tasks[1].condition, input.plan.tasks[1].condition);
  assert.deepEqual(compiled.workflow.tasks[1].acceptance_criteria, input.plan.tasks[1].acceptance_criteria);
  input.bindings.tasks.reverse();
  // The exact supplied binding order is provenance, even though task order is canonical.
  const reordered = bindWorkflow(input);
  assert.deepEqual(reordered.topological_order, compiled.topological_order);
  assert.deepEqual(reordered.workflow.tasks, compiled.workflow.tasks);
  assert.notEqual(reordered.workflow_hash, compiled.workflow_hash);
});

test('v2 readiness rejects missing, mistyped, duplicate and non-predecessor producers', () => {
  for (const [change, code] of [
    [(p) => { p.tasks[1].inputs[0].source.task_id = 'T099'; }, 'TASK_INPUT_PRODUCER_UNKNOWN'],
    [(p) => { p.tasks[1].inputs[0].source.output = 'missing'; }, 'TASK_INPUT_PRODUCER_UNKNOWN'],
    [(p) => { p.tasks[1].depends_on = []; }, 'TASK_INPUT_DEPENDENCY_MISSING'],
    [(p) => { p.tasks[1].inputs[0].type = 'number'; }, 'TASK_INPUT_TYPE_MISMATCH'],
    [(p) => { p.tasks[0].outputs.push({ ...p.tasks[0].outputs[0] }); }, 'TASK_DATA_NAME_INVALID'],
    [(p) => { p.request_inputs.push({ ...p.request_inputs[0] }); }, 'TASK_DATA_NAME_INVALID'],
    [(p) => { p.tasks[0].inputs[0].source.name = 'missing'; }, 'TASK_INPUT_SOURCE_UNKNOWN'],
    [(p) => { p.tasks[1].condition.left.input = 'not_declared'; }, 'TASK_CONDITION_INPUT_UNKNOWN'],
    [(p) => { p.tasks[1].condition.op = 'gt'; }, 'TASK_CONDITION_TYPE_MISMATCH'],
    [(p) => { p.tasks[1].file_paths = ['../outside']; }, 'TASK_PATH_SCOPE_INVALID'],
  ]) {
    const { plan } = fixture();
    change(plan);
    const result = validatePlan(plan);
    assert.equal(result.ready, false, code);
    assert.ok(result.diagnostics.some((item) => item.code === code), JSON.stringify(result.diagnostics));
  }
});

test('workflow export rejects substituted source, graph, binding or evidence', () => {
  for (const [change, code] of [
    [(x) => { x.graph.nodes[0].acceptance_criteria = ['Substituted']; }, 'PLAN_GRAPH_BINDING_MISMATCH'],
    [(x) => { x.plan.tasks[0].owner = 'other-owner'; }, 'PLAN_GRAPH_BINDING_MISMATCH'],
    [(x) => { x.bindings.source_revision = 'b'.repeat(40); }, 'WORKFLOW_BINDING_SOURCE_MISMATCH'],
    [(x) => { x.bindings.source_plan_sha256 = 'b'.repeat(64); }, 'WORKFLOW_BINDING_SOURCE_MISMATCH'],
    [(x) => { x.bindings.graph_hash = 'b'.repeat(64); }, 'WORKFLOW_BINDING_SOURCE_MISMATCH'],
    [(x) => { x.evidence = []; }, 'PLAN_NOT_READY'],
    [(x) => { x.evidence[0].source_revision = 'b'.repeat(40); }, 'PLAN_NOT_READY'],
    [(x) => { x.evidence[0].fresh_until = '2026-11-02T00:00:00.000Z'; }, 'PLAN_NOT_READY'],
    [(x) => { x.bindings.approved = true; }, 'WORKFLOW_BINDINGS_INVALID'],
  ]) {
    const input = fixture(); change(input);
    assert.throws(() => bindWorkflow(input), { code });
  }
});

test('the exported identity retains evidence contents and rejects a modified evidence-set digest', () => {
  const input = fixture();
  const first = bindWorkflow(input);
  input.evidence[0].content_sha256 = 'f'.repeat(64);
  input.evidence[0].source = 'repo://different-source.md#L1';
  const changed = bindWorkflow(input);
  assert.notEqual(changed.workflow_hash, first.workflow_hash);
  assert.notEqual(changed.workflow.source_provenance.evidence_set_sha256, first.workflow.source_provenance.evidence_set_sha256);
  assert.equal(changed.workflow.source_provenance.evidence[0].source, input.evidence[0].source);
  const tampered = structuredClone(changed.workflow);
  tampered.source_provenance.evidence[0].content_sha256 = 'a'.repeat(64);
  assert.throws(() => compileWorkflow(tampered), { code: 'WORKFLOW_EVIDENCE_BINDING_INVALID' });
});

test('runtime bindings cannot omit tasks, widen paths, infer a model or bypass mutation gates', () => {
  for (const [change, code] of [
    [(x) => { x.bindings.tasks.pop(); }, 'WORKFLOW_BINDING_TASK_MISMATCH'],
    [(x) => { x.bindings.tasks[1] = structuredClone(x.bindings.tasks[0]); }, 'WORKFLOW_BINDING_DUPLICATE'],
    [(x) => { x.bindings.tasks[0].paths = ['specs-other/']; }, 'WORKFLOW_BINDING_SCOPE_EXCEEDED'],
    [(x) => { x.bindings.tasks[0].paths = ['specs/../.env']; }, 'WORKFLOW_BINDING_SCOPE_EXCEEDED'],
    [(x) => { x.bindings.tasks[0].model_id = 'inherit'; }, 'WORKFLOW_BINDING_MODEL_INVALID'],
    [(x) => { x.bindings.tasks[0].runtime_id = 'unknown'; }, 'WORKFLOW_ROUTE_UNCLASSIFIED'],
    [(x) => { x.bindings.tasks[0].tools = ['write']; }, 'WORKFLOW_MUTATION_FLAG_REQUIRED'],
    [(x) => { Object.assign(x.bindings.tasks[0], { tools: ['write'], mutates: true }); }, 'WORKFLOW_MUTATION_UNGATED'],
    [(x) => { x.bindings.request_values.request = false; }, 'TASK_VALUE_TYPE_MISMATCH'],
    [(x) => { x.bindings.request_values.undeclared = 'extra'; }, 'TASK_VALUE_UNDECLARED'],
    [(x) => { x.bindings.binding_owner = ' '; }, 'WORKFLOW_BINDING_OWNER_REQUIRED'],
  ]) {
    const input = fixture(); change(input);
    assert.throws(() => bindWorkflow(input), { code });
  }
});

test('typed inputs resolve by producer and reject missing, incompatible or undeclared runtime values', () => {
  const { workflow } = bindWorkflow(fixture());
  assert.deepEqual(resolveTaskInputs(workflow.tasks[0], { requestValues: workflow.request_values }), { request: 'Validate the bounded fixture plan.' });
  const task = workflow.tasks[1];
  assert.deepEqual(resolveTaskInputs(task, { taskOutputs: { T001: { validated: true } } }), { validated: true });
  assert.throws(() => resolveTaskInputs(task), { code: 'TASK_VALUE_MISSING' });
  assert.throws(() => resolveTaskInputs(task, { taskOutputs: { T001: { validated: 'true' } } }), { code: 'TASK_VALUE_TYPE_MISMATCH' });
  assert.throws(() => validateValues(task.inputs, { validated: true, extra: false }), { code: 'TASK_VALUE_UNDECLARED' });
  assert.equal(evaluateCondition(task.condition, { validated: true }, task.inputs), true);
  assert.equal(evaluateCondition(task.condition, { validated: false }, task.inputs), false);
});

test('condition language is bounded, typed data and cannot execute JavaScript or access global objects', () => {
  const declarations = [{ name: 'items', type: 'array' }, { name: 'mode', type: 'string' }, { name: 'count', type: 'integer' }];
  const values = { items: ['high', 'medium'], mode: 'review', count: 2 };
  const condition = { op: 'all', args: [
    { op: 'contains', left: { input: 'items' }, right: { literal: 'high' } },
    { op: 'gte', left: { length_of: 'items' }, right: { input: 'count' } },
    { op: 'not', arg: { op: 'eq', left: { input: 'mode' }, right: { literal: 'deploy' } } },
  ] };
  assert.equal(evaluateCondition(condition, values, declarations), true);
  assert.equal(evaluateCondition({ op: 'any', args: [condition, { op: 'eq', left: { literal: 1 }, right: { literal: 0 } }] }, values, declarations), true);
  for (const expression of ['process.exit(1)', { op: 'call', left: { literal: 'process' }, right: { literal: 'exit' } },
    { op: 'eq', left: { input: 'process' }, right: { literal: true } },
    { op: 'gt', left: { input: 'mode' }, right: { literal: 1 } }]) {
    assert.throws(() => evaluateCondition(expression, values, declarations), (error) => /^TASK_CONDITION_/.test(error.code));
  }
  let deep = { op: 'eq', left: { literal: true }, right: { literal: true } };
  for (let index = 0; index < 20; index++) deep = { op: 'not', arg: deep };
  assert.throws(() => evaluateCondition(deep, values, declarations), { code: 'TASK_CONDITION_INVALID' });
});

test('runtime task data rejects accessors, reserved keys, non-finite numbers, sparse arrays and oversized values', () => {
  let calls = 0;
  const accessor = Object.defineProperty({}, 'value', { enumerable: true, get() { calls++; return 'unsafe'; } });
  for (const value of [accessor, JSON.parse('{"__proto__":{}}'), new Date(), { x: NaN }, { x: Infinity }, { x: undefined }, { x: () => true }, new Array(2)]) {
    assert.throws(() => copyJson(value), { code: 'TASK_DATA_INVALID' });
  }
  assert.equal(calls, 0);
  assert.throws(() => copyJson('x'.repeat(1024 * 1024 + 1)), { code: 'TASK_DATA_LIMIT' });
  assert.throws(() => validateValues([{ name: 'constructor', type: 'object' }], {}), { code: 'TASK_DATA_DECLARATION_INVALID' });
  assert.throws(() => validateValues([{ name: 'count', type: 'integer' }], { count: Number.MAX_SAFE_INTEGER + 1 }), { code: 'TASK_VALUE_TYPE_MISMATCH' });
});

test('legacy versions remain explicit and cannot silently acquire typed bindings or execution readiness', () => {
  const legacyPlan = structuredClone(require('../../config/planning-contracts/fixtures/valid-plan-v1.json'));
  assert.equal(validatePlan(legacyPlan).ready, true);
  const input = fixture(); input.plan = legacyPlan;
  assert.throws(() => bindWorkflow(input), { code: 'PLAN_TYPED_BINDINGS_REQUIRED' });
  const legacy = structuredClone(require('../../config/execution-contracts/fixtures/legacy/compiled-workflow-v1.valid.json'));
  assert.equal(compileWorkflow(legacy).workflow.contract_version, '1.0.0');
  legacy.tasks[0].inputs = [];
  assert.throws(() => compileWorkflow(legacy), { code: 'WORKFLOW_SCHEMA_INVALID' });
  const unknown = bindWorkflow(fixture()).workflow; unknown.contract_version = '99.0.0';
  assert.throws(() => compileWorkflow(unknown), { code: 'WORKFLOW_SCHEMA_INVALID' });
});

test('a bound workflow can be journaled but its dataflow runtime cannot start before receipt integration', () => {
  require('../control-plane/trust-fixture');
  const reducer = require('../../scripts/control-plane/run-reducer');
  const { workflow } = bindWorkflow(fixture());
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-bound-workflow-'));
  const journal = path.join(directory, 'events.jsonl');
  const runId = 'RUN-abcdefabcdef';
  try {
    reducer.appendEvent(journal, reducer.createEvent({ run_id: runId, sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } }));
    const state = reducer.replayEvents(journal);
    assert.deepEqual(state.workflow.tasks[1].condition, workflow.tasks[1].condition);
    const event = reducer.createEvent({ run_id: runId, sequence: 1, event_type: 'TASK_STARTED', task_id: 'T001', actor_id: 'agent:planner', previous_hash: state.events[0].event_hash });
    assert.throws(() => reducer.appendEvent(journal, event), { code: 'WORKFLOW_DATAFLOW_RUNTIME_NOT_READY' });
    assert.equal(reducer.replayEvents(journal).events.length, 1);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
