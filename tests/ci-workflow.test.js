'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const yaml = require('js-yaml');

const workflow = yaml.load(fs.readFileSync('.github/workflows/preflight.yml', 'utf8'));

test('read-only repository preflight runs on pull requests to main and pushes to main', () => {
  assert.deepEqual(workflow.on.pull_request.branches, ['main']);
  assert.deepEqual(workflow.on.push.branches, ['main']);
  assert.deepEqual(workflow.permissions, { contents: 'read' });
  assert.equal(workflow.jobs.preflight.steps.some((step) => step.run === 'make preflight'), true);
});

test('CI actions are immutable-pinned and do not persist credentials or use secrets', () => {
  const steps = workflow.jobs.preflight.steps;
  const actionSteps = steps.filter((step) => step.uses);
  assert.equal(actionSteps.length, 3);
  for (const step of actionSteps) assert.match(step.uses, /^[^@]+@[a-f0-9]{40}$/);
  const checkout = actionSteps.find((step) => step.uses.startsWith('actions/checkout@'));
  assert.equal(checkout.with['persist-credentials'], false);
  assert.equal(JSON.stringify(workflow).includes('secrets.'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(workflow, 'pull_request_target'), false);
});
