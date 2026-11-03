'use strict';

const crypto = require('node:crypto');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { copyJson, isSafeRelativePath } = require('../control-plane/task-data');
const { compileWorkflow, canonical } = require('../control-plane/compiler');
const { compileTaskGraph } = require('./task-graph');
const { validatePlan } = require('./requirement-validator');

const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validateBindings = ajv.compile(require('../../config/planning-contracts/workflow-bindings.schema.json'));
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function digest(value) { return crypto.createHash('sha256').update(canonical(value)).digest('hex'); }
function covered(scope, value) {
  return value === scope || scope.endsWith('/') && value.startsWith(scope);
}

/**
 * Export explicitly bound planning data. Owner attribution is a claim recorded
 * in the digest, not authenticated approval or permission to execute.
 * @req TASK-1024 002:FR-003
 * @req TASK-1024 002:FR-004
 */
function bindWorkflow({ plan, graph, bindings, evidence, now = new Date() } = {}) {
  plan = copyJson(plan);
  if (plan?.contract_version !== '2.0.0') fail('PLAN_TYPED_BINDINGS_REQUIRED', 'v1 planning records must receive explicit v2 data declarations before workflow export');
  if (!Array.isArray(evidence)) fail('PLAN_EVIDENCE_REQUIRED', 'workflow export needs the complete versioned evidence set');
  graph = copyJson(graph);
  bindings = copyJson(bindings);
  evidence = copyJson(evidence);
  const validated = validatePlan(plan, { evidence, now });
  if (!validated.ready) fail('PLAN_NOT_READY', validated.diagnostics.map((item) => `${item.code}: ${item.message}`).join('; '));
  const computed = compileTaskGraph(plan);
  if (canonical(graph) !== canonical(computed)) fail('PLAN_GRAPH_BINDING_MISMATCH', 'graph must exactly reproduce the validated source plan and its provenance');
  if (!validateBindings(bindings)) fail('WORKFLOW_BINDINGS_INVALID', validateBindings.errors.map((item) => `${item.instancePath || '/'} ${item.message}`).join('; '));
  if (!bindings.binding_owner.trim()) fail('WORKFLOW_BINDING_OWNER_REQUIRED', 'workflow binding needs an accountable owner');
  if (bindings.source_revision !== plan.source_revision || bindings.graph_hash !== computed.graph_hash
      || bindings.source_plan_sha256 !== computed.source_plan_sha256) fail('WORKFLOW_BINDING_SOURCE_MISMATCH', 'runtime bindings must match the exact plan revision, graph and plan digest');
  const byId = new Map();
  for (const task of bindings.tasks) {
    if (byId.has(task.task_id)) fail('WORKFLOW_BINDING_DUPLICATE', `duplicate task binding ${task.task_id}`);
    byId.set(task.task_id, task);
  }
  if (byId.size !== plan.tasks.length || plan.tasks.some((task) => !byId.has(task.task_id))) fail('WORKFLOW_BINDING_TASK_MISMATCH', 'every source task needs exactly one binding and no unknown tasks');
  const sourceTasks = new Map(plan.tasks.map((task) => [task.task_id, task]));
  const tasks = computed.topological_order.map((taskId) => {
    const source = sourceTasks.get(taskId);
    const binding = byId.get(taskId);
    if (!binding.paths.length || !binding.paths.every((value) => isSafeRelativePath(value) && source.file_paths.some((scope) => covered(scope, value)))) fail('WORKFLOW_BINDING_SCOPE_EXCEEDED', `binding ${taskId} exceeds the source plan's file scope`);
    if (!/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._/-]*$/i.test(binding.model_id)) fail('WORKFLOW_BINDING_MODEL_INVALID', 'bindings require an explicit provider/model identifier without selectors');
    return {
      ...binding, depends_on: [...source.depends_on], owner: source.owner,
      requirement_ids: [...source.requirement_ids], acceptance_criteria: [...source.acceptance_criteria],
      inputs: source.inputs, outputs: source.outputs,
      ...(source.condition !== undefined ? { condition: source.condition } : {}),
    };
  });
  const compiled = compileWorkflow({
    contract_type: 'compiled-workflow', contract_version: '2.0.0',
    workflow_id: bindings.workflow_id, workflow_version: bindings.workflow_version,
    source_sha: bindings.source_revision, created_at: bindings.created_at,
    source_provenance: { plan_id: plan.plan_id, source_plan_sha256: computed.source_plan_sha256,
      graph_hash: computed.graph_hash, binding_owner: bindings.binding_owner, binding_sha256: digest(bindings),
      evidence: [...evidence].sort((left, right) => left.evidence_id.localeCompare(right.evidence_id)),
      evidence_set_sha256: digest([...evidence].sort((left, right) => left.evidence_id.localeCompare(right.evidence_id))) },
    request_inputs: plan.request_inputs, request_values: bindings.request_values, tasks,
  });
  return { ...compiled, dispatchable: false, authority: 'feature-001-control-plane-only' };
}

module.exports = { bindWorkflow };
