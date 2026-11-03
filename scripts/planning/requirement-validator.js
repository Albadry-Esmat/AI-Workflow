'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { inspectDependencies } = require('./dependencies');
const taskData = require('../control-plane/task-data');

const CONTRACTS = path.resolve(__dirname, '../../config/planning-contracts');
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'requirement.schema.json'), 'utf8')));
ajv.addSchema(JSON.parse(fs.readFileSync(path.join(CONTRACTS, '../execution-contracts/compiled-workflow.schema.json'), 'utf8')));
const validateEvidence = ajv.compile(JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'evidence.schema.json'), 'utf8')));
const validateSchema = ajv.compile(JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'plan.schema.json'), 'utf8')));
const validateLegacySchema = ajv.compile(JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'plan-v1.schema.json'), 'utf8')));

function validatePlan(plan, { evidence = null, now = new Date() } = {}) {
  const diagnostics = [];
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    return { ready: false, diagnostics: [{ code: 'PLAN_SCHEMA_INVALID', path: '/', message: 'plan must be an object' }] };
  }
  try { plan = taskData.copyJson(plan); }
  catch (error) { return { ready: false, diagnostics: [{ code: 'PLAN_SCHEMA_INVALID', path: '/', message: error.message }] }; }
  const validator = plan.contract_version === '1.0.0' ? validateLegacySchema : validateSchema;
  if (!validator(plan)) {
    for (const error of validator.errors || []) diagnostics.push({ code: 'PLAN_SCHEMA_INVALID', path: error.instancePath || '/', message: error.message || 'invalid plan' });
    // Type/required errors make nested traversal unsafe. Other constraints can
    // still receive the more specific traceability diagnostics below.
    if ((validator.errors || []).some((error) => ['type', 'required'].includes(error.keyword))) return { ready: false, diagnostics };
  }
  if (!Array.isArray(plan.requirements) || !Array.isArray(plan.tasks)) return { ready: false, diagnostics };
  const requirementIds = new Set();
  const taskIds = new Set();
  const requirements = new Map();
  if (evidence !== null && !Array.isArray(evidence)) {
    return { ready: false, diagnostics: [...diagnostics, { code: 'EVIDENCE_SET_INVALID', path: '/evidence', message: 'evidence must be an array of versioned evidence records' }] };
  }
  const knownEvidence = evidence !== null ? new Map() : null;
  if (evidence !== null) {
    const instant = new Date(now).getTime();
    for (const item of evidence) {
      if (!validateEvidence(item)) {
        for (const error of validateEvidence.errors || []) diagnostics.push({ code: 'EVIDENCE_SCHEMA_INVALID', path: error.instancePath || '/', message: error.message || 'invalid evidence record' });
        continue;
      }
      if (knownEvidence.has(item.evidence_id)) diagnostics.push({ code: 'EVIDENCE_DUPLICATE', path: `/evidence/${item.evidence_id}`, message: 'evidence id must identify one record' });
      knownEvidence.set(item.evidence_id, item);
      if (item.source_type === 'repository' && item.source_revision !== plan.source_revision) diagnostics.push({ code: 'EVIDENCE_REVISION_MISMATCH', path: `/evidence/${item.evidence_id}/source_revision`, message: 'repository evidence must match the exact plan source revision' });
      if (Date.parse(item.observed_at) > instant || Date.parse(item.fresh_until) <= Date.parse(item.observed_at)) diagnostics.push({ code: 'EVIDENCE_TIME_INVALID', path: `/evidence/${item.evidence_id}`, message: 'evidence observation must not be in the future and freshness must follow observation' });
      if (!Number.isFinite(instant) || Date.parse(item.fresh_until) <= instant) diagnostics.push({ code: 'EVIDENCE_STALE', path: `/evidence/${item.evidence_id}`, message: 'repository evidence is stale or the validation clock is invalid' });
    }
  }
  for (const requirement of plan.requirements) {
    if (requirements.has(requirement.requirement_id)) diagnostics.push({ code: 'REQUIREMENT_DUPLICATE', path: `/requirements/${requirement.requirement_id}`, message: 'requirement id must be unique' });
    requirementIds.add(requirement.requirement_id);
    requirements.set(requirement.requirement_id, requirement);
    if (knownEvidence) for (const evidenceId of requirement.evidence_ids) {
      if (!knownEvidence.has(evidenceId)) diagnostics.push({ code: 'REQUIREMENT_EVIDENCE_UNKNOWN', path: `/requirements/${requirement.requirement_id}/evidence_ids`, message: `unknown evidence id ${evidenceId}` });
    }
  }
  const coveredRequirements = new Set();
  for (const task of plan.tasks) {
    if (taskIds.has(task.task_id)) diagnostics.push({ code: 'TASK_DUPLICATE', path: `/tasks/${task.task_id}`, message: 'task id must be unique' });
    taskIds.add(task.task_id);
    if (!task.acceptance_criteria.length || task.acceptance_criteria.some((item) => !item.trim())) diagnostics.push({ code: 'TASK_ACCEPTANCE_MISSING', path: `/tasks/${task.task_id}/acceptance_criteria`, message: 'task needs independently testable non-empty acceptance criteria' });
    if (!task.owner.trim()) diagnostics.push({ code: 'TASK_OWNER_INVALID', path: `/tasks/${task.task_id}/owner`, message: 'task needs a non-empty accountable owner' });
    for (const requirementId of task.requirement_ids) {
      if (!requirementIds.has(requirementId)) diagnostics.push({ code: 'TASK_REQUIREMENT_UNKNOWN', path: `/tasks/${task.task_id}/requirement_ids`, message: `unknown requirement ${requirementId}` });
      else coveredRequirements.add(requirementId);
    }
  }
  for (const requirement of plan.requirements) {
    if (!coveredRequirements.has(requirement.requirement_id)) diagnostics.push({ code: 'REQUIREMENT_UNPLANNED', path: `/requirements/${requirement.requirement_id}`, message: 'requirement is not linked to an implementation task' });
  }
  if (plan.architecture.authoritative_control_plane !== 'feature-001') diagnostics.push({ code: 'PLAN_AUTHORITY_INVALID', path: '/architecture/authoritative_control_plane', message: 'Feature 001 must remain the sole execution authority' });
  diagnostics.push(...inspectDependencies(plan.tasks).diagnostics);
  if (plan.contract_version === '2.0.0') {
    diagnostics.push(...taskData.validateTaskData(plan.tasks, plan.request_inputs));
    for (const task of plan.tasks) {
      if (!task.file_paths.length || !task.file_paths.every(taskData.isSafeRelativePath)) diagnostics.push({ code: 'TASK_PATH_SCOPE_INVALID', path: `/tasks/${task.task_id}/file_paths`, message: 'task needs canonical relative file/directory scope' });
    }
  }
  return { ready: diagnostics.length === 0, diagnostics };
}

module.exports = { validatePlan };
