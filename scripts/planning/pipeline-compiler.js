'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const { createStepResolver } = require('./pipeline-step-resolver');

function fail(code, message) { throw Object.assign(new Error(message), { code }); }

function compilePipeline(pipeline, { root = path.resolve(__dirname, '../..') } = {}) {
  const schemaPath = path.join(root, 'skills/schema/pipeline-schema.json');
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);
  if (!validate(pipeline)) fail('PIPELINE_SCHEMA_INVALID', (validate.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; '));
  const resolveStep = createStepResolver({ root });
  const steps = [];
  const addStep = (step, phase, phaseDefinition = {}) => {
    const resolution = resolveStep(step, { condition: phaseDefinition.condition ?? null });
    steps.push({
      skill: step.name, version: step.version, phase, retries: step.max_retries ?? 0,
      parallel: phaseDefinition.parallel === true,
      condition: phaseDefinition.condition ?? null,
      resolution,
      ...(resolution.kind === 'placeholder' ? { placeholder_skipped: true } : {}),
      ...(step.type ? { type: step.type } : {}),
      ...(step.config ? { config: structuredClone(step.config) } : {}),
    });
  };
  if (Array.isArray(pipeline.skills)) pipeline.skills.forEach((step) => addStep(step, 'default'));
  if (Array.isArray(pipeline.phases)) pipeline.phases.forEach((phase, index) => phase.skills.forEach((step) => addStep(step, phase.id || `phase-${index + 1}`, phase)));
  return {
    contract_type: 'compiled-pipeline-plan', contract_version: '1.0.0',
    pipeline_id: pipeline.name, pipeline_version: pipeline.version,
    mode: pipeline.mode || 'sequential', steps, gates: pipeline.gates || [],
    conditions_are_data_only: true, execution_authority: 'feature-001-control-plane',
  };
}

module.exports = { compilePipeline };
