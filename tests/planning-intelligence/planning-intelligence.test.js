'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { collectEvidence } = require('../../scripts/planning/evidence-collector');
const { validatePlan } = require('../../scripts/planning/requirement-validator');
const { compileTaskGraph } = require('../../scripts/planning/task-graph');
const { compilePipeline } = require('../../scripts/planning/pipeline-compiler');
const { compileWorkflow } = require('../../scripts/control-plane/compiler');
const { satisfiesVersion } = require('../../scripts/planning/pipeline-step-resolver');

function validPlan() {
  return {
    contract_type: 'planning-plan', contract_version: '1.0.0',
    plan_id: 'PLAN-001', source_revision: 'a'.repeat(40),
    requirements: [{ requirement_id: 'REQ-001', statement: 'The system records bounded plans.', evidence_ids: ['EVID-0000000000000001'], priority: 'P1', confidence: 0.9, assumptions: [], risks: [], acceptance_criteria: ['A valid plan is emitted.'] }],
    architecture: { summary: 'One planning graph compiler.', components: ['requirement-validator', 'task-graph'], authoritative_control_plane: 'feature-001', additional_execution_engines: [] },
    verification_strategy: ['Run deterministic planning fixtures.'],
    tasks: [
      { task_id: 'T001', title: 'Validate inputs', requirement_ids: ['REQ-001'], depends_on: [], owner: 'planner', acceptance_criteria: ['Reject malformed input.'] },
      { task_id: 'T002', title: 'Compile graph', requirement_ids: ['REQ-001'], depends_on: ['T001'], owner: 'builder', acceptance_criteria: ['Return stable topological order.'] },
    ],
  };
}

test('planning schema registry validates contracts and graph compiler rejects the cyclic fixture', () => {
  const contracts = path.join(__dirname, '../../config/planning-contracts');
  const index = JSON.parse(fs.readFileSync(path.join(contracts, 'index.json'), 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(require('../../config/execution-contracts/compiled-workflow.schema.json'));
  for (const item of index.contracts) ajv.addSchema(JSON.parse(fs.readFileSync(path.join(contracts, item.schema), 'utf8')));
  const validatePlanSchema = ajv.getSchema('https://github.com/Albadry-Esmat/AI-Workflow/schemas/planning/plan.schema.json');
  const validateGraphSchema = ajv.getSchema('https://github.com/Albadry-Esmat/AI-Workflow/schemas/planning/task-graph.schema.json');
  const fixtures = path.join(contracts, 'fixtures');
  const valid = JSON.parse(fs.readFileSync(path.join(fixtures, 'valid-plan.json'), 'utf8'));
  const invalidGraph = JSON.parse(fs.readFileSync(path.join(fixtures, 'invalid-task-graph.json'), 'utf8'));
  assert.equal(validatePlanSchema(valid), true);
  assert.equal(validateGraphSchema(invalidGraph), true);
  assert.throws(() => compileTaskGraph({ ...valid, tasks: [
    { ...valid.tasks[0], depends_on: ['T002'] }, valid.tasks[1],
  ] }), { code: 'TASK_GRAPH_CYCLE' });
});

test('requirement validation preserves traceability and reports duplicate and missing acceptance links', () => {
  const plan = validPlan();
  assert.deepEqual(validatePlan(plan).diagnostics, []);
  plan.requirements.push({ ...plan.requirements[0] });
  plan.tasks[1].requirement_ids = ['REQ-MISSING'];
  plan.tasks[1].acceptance_criteria = [];
  const result = validatePlan(plan);
  assert.equal(result.ready, false);
  assert.ok(result.diagnostics.some((item) => item.code === 'REQUIREMENT_DUPLICATE'));
  assert.ok(result.diagnostics.some((item) => item.code === 'TASK_REQUIREMENT_UNKNOWN'));
  assert.ok(result.diagnostics.some((item) => item.code === 'TASK_ACCEPTANCE_MISSING'));
});

test('planning fixtures diagnose duplicate requirements, missing acceptance, and stale evidence', () => {
  const fixtures = path.join(__dirname, 'fixtures');
  const duplicate = JSON.parse(fs.readFileSync(path.join(fixtures, 'duplicate-requirement.json'), 'utf8'));
  const missingAcceptance = JSON.parse(fs.readFileSync(path.join(fixtures, 'missing-acceptance.json'), 'utf8'));
  const staleEvidence = JSON.parse(fs.readFileSync(path.join(fixtures, 'stale-evidence.json'), 'utf8'));
  assert.ok(validatePlan(duplicate).diagnostics.some((item) => item.code === 'REQUIREMENT_DUPLICATE'));
  assert.ok(validatePlan(missingAcceptance).diagnostics.some((item) => item.code === 'PLAN_SCHEMA_INVALID'));
  assert.ok(validatePlan(validPlan(), { evidence: [staleEvidence], now: new Date('2026-10-17T12:00:00.000Z') }).diagnostics.some((item) => item.code === 'EVIDENCE_STALE'));
});

test('plan readiness rejects malformed nested records without throwing', () => {
  for (const mutate of [
    (plan) => { plan.requirements = [null]; },
    (plan) => { plan.tasks = [null]; },
    (plan) => { delete plan.tasks[0].acceptance_criteria; },
    (plan) => { plan.tasks[0].acceptance_criteria = null; },
    (plan) => { plan.tasks[0].requirement_ids = 'REQ-001'; },
  ]) {
    const plan = validPlan();
    mutate(plan);
    const result = validatePlan(plan);
    assert.equal(result.ready, false);
    assert.ok(result.diagnostics.some((item) => item.code === 'PLAN_SCHEMA_INVALID'));
  }
  assert.equal(validatePlan(validPlan(), { evidence: {} }).ready, false);
});

test('repository evidence must match the plan revision, unique identity and valid observation window', () => {
  const now = new Date('2026-10-17T12:00:00.000Z');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/stale-evidence.json'), 'utf8'));
  const evidence = { ...fixture, source_revision: 'a'.repeat(40), observed_at: '2026-10-17T11:00:00.000Z', fresh_until: '2026-10-17T13:00:00.000Z' };
  assert.equal(validatePlan(validPlan(), { evidence: [evidence], now }).ready, true);
  for (const source_revision of ['b'.repeat(40), null, undefined]) {
    const result = validatePlan(validPlan(), { evidence: [{ ...evidence, source_revision }], now });
    assert.equal(result.ready, false);
    assert.ok(result.diagnostics.some((item) => item.code === 'EVIDENCE_REVISION_MISMATCH'));
  }
  assert.ok(validatePlan(validPlan(), { evidence: [evidence, evidence], now }).diagnostics.some((item) => item.code === 'EVIDENCE_DUPLICATE'));
  assert.ok(validatePlan(validPlan(), { evidence: [{ ...evidence, observed_at: '2026-10-17T14:00:00.000Z' }], now }).diagnostics.some((item) => item.code === 'EVIDENCE_TIME_INVALID'));
});

test('public plan readiness includes dependency, accountable owner and single-authority checks', () => {
  const cycle = validPlan();
  cycle.tasks[0].depends_on = ['T002'];
  assert.ok(validatePlan(cycle).diagnostics.some((item) => item.code === 'TASK_GRAPH_CYCLE'));
  const missing = validPlan();
  missing.tasks[0].depends_on = ['T404'];
  assert.ok(validatePlan(missing).diagnostics.some((item) => item.code === 'TASK_DEPENDENCY_UNKNOWN'));
  const owner = validPlan();
  owner.tasks[0].owner = ' ';
  assert.ok(validatePlan(owner).diagnostics.some((item) => item.code === 'TASK_OWNER_INVALID'));
  owner.architecture.authoritative_control_plane = 'another-engine';
  assert.ok(validatePlan(owner).diagnostics.some((item) => item.code === 'PLAN_AUTHORITY_INVALID'));
});

test('task graph compiles deterministically and rejects missing dependencies and cycles', () => {
  const plan = validPlan();
  const first = compileTaskGraph(plan);
  const second = compileTaskGraph(plan);
  assert.deepEqual(first.topological_order, ['T001', 'T002']);
  assert.equal(first.graph_hash, second.graph_hash);
  const graphSchema = JSON.parse(fs.readFileSync(path.join(__dirname, '../../config/planning-contracts/task-graph.schema.json'), 'utf8'));
  const validateGraph = new Ajv({ allErrors: true, strict: false }).compile(graphSchema);
  assert.equal(validateGraph(first), true);
  assert.throws(() => compileTaskGraph({ ...plan, tasks: [{ ...plan.tasks[0], depends_on: ['T404'] }] }), { code: 'TASK_DEPENDENCY_UNKNOWN' });
  assert.throws(() => compileTaskGraph({ ...plan, tasks: [
    { ...plan.tasks[0], depends_on: ['T002'] }, plan.tasks[1],
  ] }), { code: 'TASK_GRAPH_CYCLE' });
  const executionIndex = JSON.parse(fs.readFileSync(path.join(__dirname, '../../config/execution-contracts/index.json'), 'utf8'));
  const exported = executionIndex.contracts.find((item) => item.contract_type === 'task-graph');
  assert.equal(path.resolve(__dirname, '../../config/execution-contracts', exported.schema), path.resolve(__dirname, '../../config/planning-contracts/task-graph.schema.json'));
  assert.throws(() => compileWorkflow(first), { code: 'WORKFLOW_SCHEMA_INVALID' });
});

test('graph identity binds source revision and complete source-plan meaning', () => {
  const plan = validPlan();
  const original = compileTaskGraph(plan);
  assert.equal(original.contract_version, '2.0.0');
  assert.equal(original.source_revision, plan.source_revision);
  assert.equal(original.source_plan_id, plan.plan_id);
  for (const mutate of [
    (value) => { value.source_revision = 'b'.repeat(40); },
    (value) => { value.requirements[0].statement = 'A changed obligation.'; },
    (value) => { value.tasks[0].owner = 'independent-reviewer'; },
    (value) => { value.tasks[0].file_paths = ['src/another-file.js']; },
  ]) {
    const changed = structuredClone(plan);
    mutate(changed);
    const graph = compileTaskGraph(changed);
    assert.notEqual(graph.graph_hash, original.graph_hash);
    assert.notEqual(graph.source_plan_sha256, original.source_plan_sha256);
  }
});

test('pipeline compiler validates existing definitions without becoming a runtime router', () => {
  const root = path.resolve(__dirname, '../..');
  const pipeline = JSON.parse(fs.readFileSync(path.join(root, 'skills/pipelines/requirements-only.json'), 'utf8'));
  const compiled = compilePipeline(pipeline, { root });
  assert.equal(compiled.pipeline_id, 'requirements-only');
  assert.deepEqual(compiled.steps.map((step) => step.skill), ['requirement-analyzer']);
  assert.equal(Object.hasOwn(compiled, 'execute'), false);
  const conditionalPipeline = {
    ...pipeline, phases: [{ id: 'conditional-review', label: 'Conditional review', condition: 'approved === true', parallel: true,
      skills: [{ name: 'architecture-design', version: '^1.0.0', config: { mode: 'review-only' } }] }],
  };
  delete conditionalPipeline.skills;
  const conditionalResult = compilePipeline(conditionalPipeline, { root });
  assert.equal(conditionalResult.conditions_are_data_only, true);
  const conditionalStep = conditionalResult.steps[0];
  assert.equal(conditionalStep.condition, 'approved === true');
  assert.equal(conditionalStep.parallel, true);
  assert.deepEqual(conditionalStep.config, { mode: 'review-only' });
  assert.throws(() => compilePipeline({ ...pipeline, skills: [{ name: 'missing-skill', version: '1.0.0' }] }, { root }), { code: 'PIPELINE_SKILL_UNKNOWN' });
});

test('pipeline compiler rejects skill symlinks that escape the local catalog root', () => {
  const root = path.resolve(__dirname, '../..');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-pipeline-root-'));
  try {
    const skillRoot = path.join(temp, '.agents/skills');
    fs.mkdirSync(skillRoot, { recursive: true });
    fs.mkdirSync(path.join(temp, 'skills/schema'), { recursive: true });
    fs.copyFileSync(path.join(root, 'skills/schema/pipeline-schema.json'), path.join(temp, 'skills/schema/pipeline-schema.json'));
    fs.symlinkSync(path.join(root, '.agents/skills/requirement-analyzer'), path.join(skillRoot, 'escape'), 'dir');
    const pipeline = JSON.parse(fs.readFileSync(path.join(root, 'skills/pipelines/requirements-only.json'), 'utf8'));
    assert.throws(() => compilePipeline({ ...pipeline, skills: [{ name: 'escape', version: '1.0.0' }] }, { root: temp }), { code: 'PIPELINE_SKILL_PATH_ESCAPE' });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('all supported pipelines compile with content-bound roles and non-dispatching placeholders', () => {
  const root = path.resolve(__dirname, '../..');
  const directory = path.join(root, 'skills/pipelines');
  const definitions = fs.readdirSync(directory).filter((name) => name.endsWith('.json')).sort();
  const compiled = new Map();
  for (const name of definitions) {
    const pipeline = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
    compiled.set(name, compilePipeline(pipeline, { root }));
  }
  assert.equal(definitions.length, 25);
  assert.equal(compiled.size, 25);
  const reviewers = compiled.get('full-pipeline.json').steps.filter((step) => step.resolution.kind === 'pipeline-role');
  assert.equal(reviewers.length, 5);
  for (const step of reviewers) {
    assert.match(step.resolution.content_sha256, /^[a-f0-9]{64}$/);
    assert.equal(step.resolution.path, `skills/pipelines/${step.skill}.md`);
    assert.equal(step.resolution.dispatchable, false);
  }
  const reserved = compiled.get('data-ml-pipeline.json').steps.find((step) => step.skill === 'ml-specialist');
  assert.equal(reserved.placeholder_skipped, true);
  assert.equal(reserved.resolution.kind, 'placeholder');
  assert.equal(reserved.resolution.dispatchable, false);
  assert.equal(reserved.resolution.path, null);
});

test('pipeline resolution rejects undeclared workflows and unsafe placeholder or role metadata', () => {
  const root = path.resolve(__dirname, '../..');
  const pipeline = JSON.parse(fs.readFileSync(path.join(root, 'skills/pipelines/requirements-only.json'), 'utf8'));
  assert.throws(() => compilePipeline({ ...pipeline, skills: [{ name: 'speckit-plan', version: '1.1.0' }] }, { root }), { code: 'PIPELINE_SKILL_UNKNOWN' });
  assert.throws(() => compilePipeline({ ...pipeline, skills: [{ name: 'future-skill', version: '0.0.0', config: { placeholder: true, reason: 'not implemented' } }] }, { root }), { code: 'PIPELINE_PLACEHOLDER_INVALID' });
  const hideReview = { ...pipeline, phases: [{ id: 'conditional', label: 'Review', condition: 'true', skills: [{ name: 'security-review', version: '^1.0.0', config: { placeholder: true, reason: 'future' } }] }] };
  delete hideReview.skills;
  assert.throws(() => compilePipeline(hideReview, { root }), { code: 'PIPELINE_PLACEHOLDER_INVALID' });
  assert.throws(() => compilePipeline({ ...pipeline, skills: [{ name: 'requirement-analyzer', version: '99.0.0' }] }, { root }), { code: 'PIPELINE_SKILL_VERSION_MISMATCH' });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-role-root-'));
  try {
    fs.mkdirSync(path.join(temp, 'skills/schema'), { recursive: true });
    fs.mkdirSync(path.join(temp, 'skills/pipelines'), { recursive: true });
    fs.copyFileSync(path.join(root, 'skills/schema/pipeline-schema.json'), path.join(temp, 'skills/schema/pipeline-schema.json'));
    const role = path.join(temp, 'skills/pipelines/architecture-reviewer.md');
    fs.symlinkSync(path.join(root, 'skills/pipelines/architecture-reviewer.md'), role);
    const selected = { ...pipeline, skills: [{ name: 'architecture-reviewer', version: '1.0.0' }] };
    assert.throws(() => compilePipeline(selected, { root: temp }), { code: 'PIPELINE_SKILL_PATH_ESCAPE' });
    fs.unlinkSync(role);
    fs.writeFileSync(role, '---\nname: another-role\nversion: 1.0.0\n---\n');
    assert.throws(() => compilePipeline(selected, { root: temp }), { code: 'PIPELINE_SKILL_METADATA_INVALID' });
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test('skill selectors preserve exact and caret semver boundaries including zero major versions', () => {
  for (const [actual, selector, expected] of [
    ['1.3.0', '1.3.0', true], ['1.3.0', '1.0.0', false], ['1.3.0', '^1.0.0', true],
    ['2.0.0', '^1.0.0', false], ['1.0.0', '^1.3.0', false],
    ['0.2.3', '^0.2.1', true], ['0.3.0', '^0.2.1', false], ['0.0.2', '^0.0.1', false],
  ]) assert.equal(satisfiesVersion(actual, selector), expected, `${actual} ${selector}`);
});

test('repository evidence is deterministic, bounded, content-addressed, and omits matched source text', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-planning-evidence-'));
  try {
    fs.writeFileSync(path.join(root, 'guide.md'), 'alpha requirement\nbeta design\nalpha acceptance\n');
    const observedAt = new Date('2026-10-17T12:00:00.000Z');
    const calls = [];
    const searchRunner = (executable, args, options) => {
      calls.push({ executable, args, options });
      return { status: 0, stdout: `${JSON.stringify({ type: 'match', data: { path: { text: 'guide.md' }, line_number: 1 } })}\n`, stderr: '' };
    };
    const first = collectEvidence({ query: 'alpha', repoRoot: root, maxResults: 1, observedAt, searchRunner });
    const second = collectEvidence({ query: 'alpha', repoRoot: root, maxResults: 1, observedAt, searchRunner });
    assert.equal(first.evidence.length, 1);
    assert.deepEqual(first.evidence, second.evidence);
    assert.equal(first.evidence[0].path, 'guide.md');
    assert.equal(first.evidence[0].line_start, 1);
    assert.match(first.evidence[0].content_sha256, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(first).includes('alpha requirement'), false);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].executable, 'rg');
    assert.deepEqual(calls[0].args.slice(0, 6), ['--json', '--line-number', '--fixed-strings', '--max-count', '1', '--hidden']);
    assert.equal(calls[0].options.cwd, fs.realpathSync(root));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('repository evidence reports a clear prerequisite failure when ripgrep is unavailable', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-planning-no-rg-'));
  try {
    assert.throws(() => collectEvidence({
      query: 'alpha',
      repoRoot: root,
      searchRunner: () => ({ error: Object.assign(new Error('spawn rg ENOENT'), { code: 'ENOENT' }) }),
    }), (error) => error.code === 'EVIDENCE_SEARCH_FAILED' && /missing prerequisite: ripgrep/i.test(error.message));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
