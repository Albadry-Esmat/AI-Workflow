'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const taskData = require('./task-data');

const ROOT = path.resolve(__dirname, '../..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/compiled-workflow.schema.json'), 'utf8'));
const routeRegistry = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/control-plane/routes.json'), 'utf8'));
const KNOWN_RUNTIME_ROUTES = new Set(routeRegistry.routes.map((route) => route.route_id));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);
const validateLegacy = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/compiled-workflow-v1.schema.json'), 'utf8')));
const MUTATING_TOOLS = new Set(['write', 'shell', 'git', 'deploy', 'network', 'secrets']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

function canonical(value) { return JSON.stringify(stable(value)); }

function compileWorkflow(input) {
  let workflow;
  try { workflow = taskData.copyJson(input); }
  catch (error) { fail('WORKFLOW_SCHEMA_INVALID', error.message); }
  const validator = workflow?.contract_version === '1.0.0' ? validateLegacy : validate;
  if (!validator(workflow)) {
    fail('WORKFLOW_SCHEMA_INVALID', `workflow schema invalid: ${validator.errors.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  }

  const byId = new Map();
  for (const task of workflow.tasks) {
    if (!KNOWN_RUNTIME_ROUTES.has(`runtime-${task.runtime_id}`)) fail('WORKFLOW_ROUTE_UNCLASSIFIED', `task ${task.task_id} names an unclassified runtime route: ${task.runtime_id}`);
    if (byId.has(task.task_id)) fail('WORKFLOW_TASK_DUPLICATE', `duplicate task id: ${task.task_id}`);
    byId.set(task.task_id, task);
    const usesMutationTool = task.tools.some((tool) => MUTATING_TOOLS.has(tool));
    if ((task.delegation_depth || 0) > (task.max_delegation_depth ?? 3)) fail('WORKFLOW_DELEGATION_DEPTH_EXCEEDED', `task ${task.task_id} exceeds its delegation-depth limit`);
    if (usesMutationTool && !task.mutates) fail('WORKFLOW_MUTATION_FLAG_REQUIRED', `task ${task.task_id} requests a mutation tool but is marked non-mutating`);
    if (task.mutates && (!Array.isArray(task.gate_ids) || task.gate_ids.length === 0)) {
      fail('WORKFLOW_MUTATION_UNGATED', `mutating task ${task.task_id} requires at least one gate`);
    }
    if (task.depends_on.includes(task.task_id)) fail('WORKFLOW_CYCLE', `task ${task.task_id} depends on itself`);
  }

  const indegree = new Map([...byId.keys()].map((id) => [id, 0]));
  const dependents = new Map([...byId.keys()].map((id) => [id, []]));
  for (const task of workflow.tasks) {
    for (const dependency of task.depends_on) {
      if (!byId.has(dependency)) fail('WORKFLOW_DEPENDENCY_UNKNOWN', `task ${task.task_id} depends on unknown task ${dependency}`);
      indegree.set(task.task_id, indegree.get(task.task_id) + 1);
      dependents.get(dependency).push(task.task_id);
    }
  }

  const ready = [...indegree].filter(([, degree]) => degree === 0).map(([id]) => id).sort();
  const topological_order = [];
  while (ready.length) {
    const id = ready.shift();
    topological_order.push(id);
    for (const dependent of dependents.get(id).sort()) {
      indegree.set(dependent, indegree.get(dependent) - 1);
      if (indegree.get(dependent) === 0) {
        ready.push(dependent);
        ready.sort();
      }
    }
  }
  if (topological_order.length !== workflow.tasks.length) fail('WORKFLOW_CYCLE', 'workflow dependencies contain a cycle');

  if (workflow.contract_version === '2.0.0') {
    const provenance = workflow.source_provenance;
    const evidenceIds = provenance.evidence.map((item) => item.evidence_id);
    const evidenceSet = [...provenance.evidence].sort((left, right) => left.evidence_id.localeCompare(right.evidence_id));
    if (new Set(evidenceIds).size !== evidenceIds.length || provenance.evidence.some((item) => item.source_type === 'repository' && item.source_revision !== workflow.source_sha)
        || crypto.createHash('sha256').update(canonical(evidenceSet)).digest('hex') !== provenance.evidence_set_sha256) fail('WORKFLOW_EVIDENCE_BINDING_INVALID', 'workflow evidence must have unique identities, exact repository revision and the canonical evidence-set digest');
    const diagnostics = taskData.validateTaskData(workflow.tasks, workflow.request_inputs);
    if (diagnostics.length) fail(diagnostics[0].code, diagnostics.map((item) => item.message).join('; '));
    taskData.validateValues(workflow.request_inputs, workflow.request_values);
    for (const task of workflow.tasks) {
      if (!task.owner.trim() || task.acceptance_criteria.some((item) => !item.trim())) fail('WORKFLOW_OWNER_ACCEPTANCE_INVALID', 'workflow owner and acceptance criteria cannot be blank');
      if (!task.tools.length || !task.paths.length || !task.paths.every(taskData.isSafeRelativePath)) fail('WORKFLOW_SCOPE_INVALID', 'workflow needs tools and canonical relative path scope');
    }
  }

  return {
    workflow,
    topological_order,
    workflow_hash: crypto.createHash('sha256').update(canonical(workflow), 'utf8').digest('hex'),
  };
}

module.exports = { compileWorkflow, canonical, MUTATING_TOOLS };
