'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('./trust-fixture');
const dispatcher = require('../../scripts/control-plane/dispatcher');
const runtime = require('../../scripts/control-plane/agent-runtime');
const identity = require('../../scripts/execution-identity');
const { verifiedGrantInput } = require('./verified-grant-fixture');

const ROOT = path.resolve(__dirname, '../..');
const policy = require('../../scripts/control-plane/route-policy');

function denialAuditFailedWith(code) {
  return (error) => error.code === 'RUNTIME_DENIAL_AUDIT_FAILED' && error.cause?.code === code;
}

test('unknown and blocked runtime routes fail closed before tool execution', () => {
  const registry = policy.loadRegistry();
  const routes = registry.routes.filter((route) => route.route_id !== 'aiw-plan');
  for (const route of routes) {
    assert.throws(
      () => policy.assertRouteInvocable(route.route_id, { tool: 'read' }),
      (error) => ['ROUTE_BLOCKED', 'ROUTE_READ_ONLY_UNVERIFIED', 'GOVERNED_BOUNDARY_CONTEXT_REQUIRED'].includes(error.code),
      `${route.route_id} unexpectedly became executable`,
    );
  }
  assert.throws(() => policy.assertRouteInvocable('not-registered'), { code: 'ROUTE_UNCLASSIFIED' });
});

test('legacy dispatchers reject work before adapter or worker launch', () => {
  const live = require('../../scripts/live-dispatch');
  const review = require('../../scripts/native-review');
  const liveResult = live.dispatch('boundary-fixture', { adapter: 'codex', prompt: 'must not run', tool: 'read' });
  const reviewResult = review.nativeReview('boundary-fixture', { adapter: 'codex' });
  assert.equal(liveResult.denied, true);
  assert.equal(liveResult.code, 'ROUTE_BLOCKED');
  assert.equal(reviewResult.denied, true);
  assert.equal(reviewResult.code, 'ROUTE_BLOCKED');

  const child = spawnSync(process.execPath, [path.join(ROOT, 'scripts/orchestrate-workers.js'), '--parent', 'boundary-fixture', 'must-not-run'], { cwd: ROOT, encoding: 'utf8' });
  assert.notEqual(child.status, 0);
  assert.match(child.stderr, /ROUTE_BLOCKED/);
});

test('read-only live-dispatch launch arguments explicitly constrain runtime tools', () => {
  const live = require('../../scripts/live-dispatch');
  assert.deepEqual(live.codexExecArgs('inspect only'), ['exec', '--sandbox', 'read-only', '--json', 'inspect only']);
  const claudeArgs = live.claudeExecArgs('inspect only');
  assert.deepEqual(claudeArgs, ['-p', 'inspect only', '--bare', '--no-session-persistence', '--output-format', 'json', '--tools', 'Read', '--allowedTools', 'Read', '--max-turns', '3']);
  assert.equal(claudeArgs.includes('Bash'), false);
  assert.equal(claudeArgs.includes('Edit'), false);
  assert.ok(live.LIVE_TOOLS.has('read'));
  assert.equal(live.LIVE_TOOLS.has('bash'), false);
});

test('aiw start and aiw run stop before runtime resolution or adapter contact', () => {
  const start = spawnSync('bash', ['aiw', 'start', '--for', 'opencode'], { cwd: ROOT, encoding: 'utf8' });
  assert.notEqual(start.status, 0);
  assert.match(start.stderr + start.stdout, /direct runtime launch is blocked/);

  const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/aiw-run.js'), '--thread', 'boundary-fixture', 'must-not-run'], { cwd: ROOT, encoding: 'utf8' });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /ROUTE_BLOCKED/);
});

test('OpenCode host hook denies built-in, dynamic MCP, and unknown tools before execution', async () => {
  const pluginPath = path.join(ROOT, '.opencode/plugins/feature-001-boundary.js');
  const plugin = await import(pluginPath);
  const hooks = await plugin.Feature001BoundaryPlugin({ directory: ROOT });
  const before = hooks['tool.execute.before'];
  const knownTools = ['bash', 'edit', 'write', 'apply_patch', 'read', 'grep', 'glob', 'list', 'task', 'skill', 'lsp', 'webfetch', 'websearch', 'question', 'todowrite', 'todoread'];
  for (const tool of [...knownTools, 'memory_store', 'unregistered_tool']) {
    await assert.rejects(before({ tool }, { args: {} }), { code: 'ROUTE_BLOCKED' }, `${tool} reached native execution`);
  }
});

test('runtime entrypoint rejects caller-supplied executable adapters before any tool call', async () => {
  const sourceSha = '0123456789abcdef0123456789abcdef01234567';
  const runId = 'RUN-0123456789ab';
  const workflow = {
    contract_type: 'compiled-workflow', contract_version: '1.0.0',
    workflow_id: 'adapter-boundary-fixture', workflow_version: '1.0.0', source_sha: sourceSha,
    created_at: '2026-10-09T00:00:00.000Z',
    tasks: [{ task_id: 'T001', depends_on: [], agent_id: 'planner', model_id: 'provider/model', runtime_id: 'codex', tools: ['read'], paths: ['specs/'], mutates: false }],
  };
  const agentIdentity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'untrusted-adapter-fixture', source: 'control-plane-test' });
  const grant = await dispatcher.issueVerifiedTaskGrant({
    ...verifiedGrantInput({ workflow, runId, taskId: 'T001', agentIdentity }),
  });
  const request = {
    run_id: runId, task_id: 'T001', source_sha: sourceSha, model_id: 'provider/model',
    runtime_id: 'codex', agentIdentity, route_id: 'live-dispatch-codex', tool: 'read', path: 'specs/001/spec.md',
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-untrusted-adapter-'));
  const previousRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  let executeCalls = 0;
  try {
    await assert.rejects(runtime.invoke({
      grant, request,
      adapter: { id: 'caller-controlled', tools: ['read'], async execute() { executeCalls += 1; return { result: 'must not execute' }; } },
    }), denialAuditFailedWith('RUNTIME_ADAPTER_UNTRUSTED'));
    await assert.rejects(
      runtime.invoke({ grant, request, adapterId: 'opencode' }),
      (error) => error.code === 'RUNTIME_DENIAL_AUDIT_FAILED' && error.cause?.code === 'RUNTIME_RUN_STATE_UNAVAILABLE',
      'runtime must fail closed when it cannot persist the denial before execution',
    );
    assert.equal(executeCalls, 0);
  } finally {
    if (previousRoot === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousRoot;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
