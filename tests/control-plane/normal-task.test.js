'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('./trust-fixture');
const dispatcher = require('../../scripts/control-plane/dispatcher');
const routePolicy = require('../../scripts/control-plane/route-policy');
const reducer = require('../../scripts/control-plane/run-reducer');
const runtime = require('../../scripts/control-plane/agent-runtime');
const projections = require('../../scripts/control-plane/projections');

test('Normal Task classification creates only a single-task correlation, never a compiled DAG', () => {
  const input = { runId: 'RUN-0123456789ab', taskId: 'T001', routeId: 'aiw-run-opencode', tool: 'read', sourceSha: 'a'.repeat(40) };
  const first = dispatcher.classifyNormalTask(input);
  const second = dispatcher.classifyNormalTask(input);
  assert.equal(first.mode, 'normal');
  assert.equal(first.compiled_workflow, null);
  assert.equal(first.correlation_id, second.correlation_id);
  assert.match(first.correlation_id, /^NORM-[0-9a-f]{16}$/);
});

test('Normal Task privileged invocation produces a correlated denial without calling a runtime', () => {
  let runtimeCalls = 0;
  const task = dispatcher.classifyNormalTask({ runId: 'RUN-0123456789ab', taskId: 'T001', routeId: 'aiw-run-opencode', tool: 'write', sourceSha: 'a'.repeat(40) });
  assert.equal(task.status, 'blocked');
  assert.equal(task.denial.code, 'ROUTE_BLOCKED');
  assert.equal(task.compiled_workflow, null);
  assert.equal(runtimeCalls, 0);
});

test('Normal Task dispatch records its route, decision, and correlation through the shared runtime boundary', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-normal-task-'));
  const previousRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  const runId = 'RUN-0123456789ab';
  const sourceSha = 'a'.repeat(40);
  const journal = runtime.runJournalPath(runId);
  try {
    const compiler = require('../../scripts/control-plane/compiler');
    const reducerModulePath = require.resolve('../../scripts/control-plane/run-reducer');
    const cachedReducer = require.cache[reducerModulePath];
    const originalCompileWorkflow = compiler.compileWorkflow;
    delete require.cache[reducerModulePath];
    compiler.compileWorkflow = () => { throw new Error('Normal Task must not compile a Flow DAG'); };
    let result;
    try {
      result = await dispatcher.invokeNormalTask({
        runId, taskId: 'T001', routeId: 'aiw-run-opencode', tool: 'read', sourceSha,
        request: { path: 'specs/001/spec.md', args: {} },
      });
    } finally {
      compiler.compileWorkflow = originalCompileWorkflow;
      if (cachedReducer) require.cache[reducerModulePath] = cachedReducer;
      else delete require.cache[reducerModulePath];
    }

    assert.equal(result.mode, 'normal');
    assert.equal(result.compiled_workflow, null);
    assert.equal(result.status, 'blocked');
    assert.equal(result.denial.code, 'ROUTE_BLOCKED');
    assert.equal(result.runtime_receipt, null);
    const state = reducer.replayEvents(journal);
    assert.deepEqual(state.events.map((event) => event.event_type), ['NORMAL_TASK_SUBMITTED', 'ROUTE_DISPOSITION_RECORDED', 'CAPABILITY_DECIDED']);
    assert.equal(state.mode, 'normal');
    assert.equal(state.status, 'blocked');
    assert.equal(state.workflow, null, 'Normal Task persistence must not construct a Flow DAG');
    assert.equal(state.normal_task.correlation_id, result.correlation_id);
    assert.equal(state.tasks.T001.status, 'blocked');
    const routeEvent = state.events[1];
    assert.equal(routeEvent.payload.correlation_id, result.correlation_id);
    assert.equal(state.route_dispositions[`T001:aiw-run-opencode`].correlation_id, result.correlation_id);
    const decision = Object.values(state.decisions)[0];
    assert.equal(decision.decision.reason_code, 'ROUTE_BLOCKED');
    assert.equal(decision.correlation_id, result.correlation_id);
    assert.deepEqual(Object.keys(state.receipts), []);
    assert.equal(projections.projectRun(state).mode, 'normal');
    assert.equal(projections.projectRun(state).normal_task.correlation_id, result.correlation_id);
    assert.equal(fs.existsSync(path.join(dir, 'control-plane', 'grant-consumptions.jsonl')), false);

    const beforeForgedCorrelation = state.events.length;
    const forgedCorrelation = 'NORM-aaaaaaaaaaaaaaaa';
    assert.notEqual(forgedCorrelation, result.correlation_id);
    assert.throws(() => reducer.appendEvent(journal, reducer.createEvent({
      run_id: runId, sequence: beforeForgedCorrelation, event_type: 'CAPABILITY_DECIDED', actor_id: 'control-plane-dispatcher',
      task_id: 'T001', grant_id: null,
      payload: {
        decision: {
          contract_type: 'capability-decision', contract_version: '1.0.0', decision_id: 'DECISION-aaaaaaaaaaaaaaaa',
          grant_id: null, allowed: false, reason_code: 'ROUTE_BLOCKED', evaluated_at: new Date().toISOString(),
          policy_version: '1.0.0', route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
        },
        correlation_id: forgedCorrelation,
      },
      previous_hash: state.events.at(-1).event_hash,
    })), { code: 'NORMAL_DECISION_BINDING_MISMATCH' });
    assert.equal(reducer.replayEvents(journal).events.length, beforeForgedCorrelation);

    assert.throws(() => reducer.appendEvent(journal, reducer.createEvent({
      run_id: runId, sequence: beforeForgedCorrelation, event_type: 'TASK_QUEUED', actor_id: 'control-plane-dispatcher',
      task_id: 'T001', payload: {}, previous_hash: state.events.at(-1).event_hash,
    })), { code: 'NORMAL_FLOW_TRANSITION_DENIED' });
    assert.equal(reducer.replayEvents(journal).events.length, beforeForgedCorrelation);
  } finally {
    if (previousRoot === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousRoot;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('unclassified Normal Task invocation persists its submission and correlated denial without inventing a route disposition', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-normal-unclassified-'));
  const previousRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  const runId = 'RUN-abcdef012345';
  try {
    const result = await dispatcher.invokeNormalTask({ runId, taskId: 'T001', routeId: 'unknown-route', tool: 'read' });
    const state = reducer.replayEvents(runtime.runJournalPath(runId));
    assert.equal(result.status, 'blocked');
    assert.equal(result.denial.code, 'ROUTE_UNCLASSIFIED');
    assert.deepEqual(state.events.map((event) => event.event_type), ['NORMAL_TASK_SUBMITTED', 'CAPABILITY_DECIDED']);
    assert.equal(state.normal_task.correlation_id, result.correlation_id);
    assert.equal(Object.keys(state.route_dispositions).length, 0);
    assert.equal(Object.values(state.decisions)[0].correlation_id, result.correlation_id);
    assert.equal(state.status, 'blocked');
  } finally {
    if (previousRoot === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousRoot;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('unclassified Normal Task routes are returned as correlated denials and native tool calls are denied at the route boundary', async () => {
  const unclassified = dispatcher.classifyNormalTask({ runId: 'RUN-0123456789ab', taskId: 'T001', routeId: 'unclassified-route', tool: 'read' });
  assert.equal(unclassified.status, 'blocked');
  assert.equal(unclassified.denial.code, 'ROUTE_UNCLASSIFIED');
  assert.match(unclassified.correlation_id, /^NORM-[0-9a-f]{16}$/);
  const pluginPath = require('node:path').resolve(__dirname, '../../.opencode/plugins/feature-001-boundary.js');
  const plugin = await import(pluginPath);
  const hooks = await plugin.Feature001BoundaryPlugin({ directory: process.cwd() });
  await assert.rejects(hooks['tool.execute.before']({ tool: 'write' }, { args: { filePath: 'src/example.js' } }), { code: 'ROUTE_BLOCKED' });
  assert.throws(() => routePolicy.assertOpenCodeToolBlocked('bash'), { code: 'ROUTE_BLOCKED' });
});
