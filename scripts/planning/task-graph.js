'use strict';

const crypto = require('node:crypto');
const { validatePlan } = require('./requirement-validator');
const { inspectDependencies } = require('./dependencies');

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  return value;
}

function canonical(value) { return JSON.stringify(stable(value)); }
function fail(code, message) { throw Object.assign(new Error(message), { code }); }

function compileTaskGraph(plan) {
  const validated = validatePlan(plan);
  if (!validated.ready) {
    const dependency = validated.diagnostics.find((item) => ['TASK_DEPENDENCY_UNKNOWN', 'TASK_GRAPH_CYCLE'].includes(item.code));
    if (dependency) fail(dependency.code, dependency.message);
    fail('TASK_GRAPH_PLAN_INVALID', validated.diagnostics.map((item) => `${item.code}: ${item.message}`).join('; '));
  }
  const nodes = new Map();
  for (const task of plan.tasks) {
    if (nodes.has(task.task_id)) fail('TASK_ID_DUPLICATE', `duplicate task id ${task.task_id}`);
    nodes.set(task.task_id, task);
  }
  const { topologicalOrder } = inspectDependencies(plan.tasks);
  const graph = {
    contract_type: 'task-graph', contract_version: '2.0.0', graph_id: `GRAPH-${plan.plan_id.slice(5)}`,
    source_revision: plan.source_revision,
    source_plan_id: plan.plan_id,
    source_plan_sha256: crypto.createHash('sha256').update(canonical(plan), 'utf8').digest('hex'),
    nodes: topologicalOrder.map((taskId) => {
      const task = nodes.get(taskId);
      return { task_id: taskId, requirement_ids: [...task.requirement_ids].sort(), depends_on: [...task.depends_on].sort(), acceptance_criteria: [...task.acceptance_criteria] };
    }),
    topological_order: topologicalOrder,
  };
  const graphHash = crypto.createHash('sha256').update(canonical(graph), 'utf8').digest('hex');
  return { ...graph, graph_hash: graphHash };
}

module.exports = { compileTaskGraph, canonical };
