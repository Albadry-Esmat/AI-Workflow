'use strict';

// Actual CLI processes must reject with zero subprocess contacts and no
// execution checkpoint at the submitted thread. This is containment evidence,
// not a successful runtime or exhaustive state/effect audit.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = process.argv[2];
const scenario = process.argv[3];
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-legacy-containment-'));
const contact = path.join(directory, 'runtime-contact');
const preload = path.join(directory, 'no-runtime.cjs');
const thread = `test-containment-${process.pid}-${Date.now()}`;
try {
  fs.writeFileSync(preload, `
    const fs = require('node:fs');
    const cp = require('node:child_process');
    for (const name of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork']) {
      cp[name] = () => { fs.writeFileSync(${JSON.stringify(contact)}, name); throw new Error('unexpected runtime contact'); };
    }
  `);
  let args;
  if (scenario === 'run') args = [path.join(root, 'scripts/aiw-run.js'), '--template', 'release-producer', '--thread', thread, '--path', 'docs/a.md', 'must not execute'];
  else if (scenario === 'workers') args = [path.join(root, 'scripts/orchestrate-workers.js'), '--parent', thread, '--template', 'quick-fix', 'first', 'second'];
  else if (scenario === 'live') args = ['-e', `
    const assert = require('node:assert/strict');
    const dispatch = require(${JSON.stringify(path.join(root, 'scripts/live-dispatch.js'))}).dispatch;
    for (const adapter of ['codex','claude-code']) {
      const result = dispatch(${JSON.stringify(thread)}, {adapter,prompt:'must not execute',tool:'read',targetPath:'',agent_identity:{agent:'analyzer'},gate_id:'fake',subject_hash:'ab'.repeat(32),execution_id:'fake'});
      assert.equal(result.denied,true);
      assert.equal(result.code,'ROUTE_BLOCKED');
      assert.equal(result.trace_id,undefined);
    }
  `];
  else throw new Error(`unknown scenario: ${scenario}`);
  const result = spawnSync(process.execPath, ['--require', preload, ...args], {
    cwd: root, encoding: 'utf8', timeout: 10000,
    env: { ...process.env, AIW_AVAILABLE_MODELS: 'openai/gpt-5.6', AIW_RUNTIME_MODEL: 'openai/gpt-5.6' },
  });
  assert.ifError(result.error);
  if (scenario === 'live') assert.equal(result.status, 0, result.stderr);
  else {
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /ROUTE_BLOCKED/);
    assert.equal(result.stdout, '');
  }
  assert.equal(fs.existsSync(contact), false, 'route attempted a subprocess contact');
  assert.equal(fs.existsSync(path.join(root, '.opencode/state', thread)), false, 'route wrote a misleading execution checkpoint');
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
