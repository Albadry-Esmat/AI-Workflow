'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

test('health and preflight fail early with an actionable error on Git below 2.45.0', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-old-git-'));
  const bin = path.join(temp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'git'), '#!/bin/sh\necho "git version 2.44.9"\n', { mode: 0o755 });
  try {
    const env = { ...process.env, PATH: `${bin}:${path.join(ROOT, '.venv/bin')}:${process.env.PATH}` };
    for (const script of ['scripts/health-check.sh', 'scripts/preflight-check.sh']) {
      const result = spawnSync('bash', [path.join(ROOT, script)], {
        cwd: ROOT,
        env,
        encoding: 'utf8',
        timeout: 15000,
      });
      assert.notEqual(result.status, 0, `${script} must reject unsupported Git`);
      assert.match(result.stderr + result.stdout, /Git >= 2\.45\.0 is required/i);
      assert.match(result.stderr + result.stdout, /--no-lazy-fetch/);
      assert.doesNotMatch(result.stdout, /Pinned toolchain|Project-local tools/);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('health and preflight reject ripgrep below the declared 13.0.0 prerequisite', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-old-rg-'));
  const bin = path.join(temp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'rg'), '#!/bin/sh\necho "ripgrep 12.9.9"\n', { mode: 0o755 });
  try {
    const env = { ...process.env, PATH: `${bin}:${path.join(ROOT, '.venv/bin')}:${process.env.PATH}` };
    for (const script of ['scripts/health-check.sh', 'scripts/preflight-check.sh']) {
      const result = spawnSync('bash', [path.join(ROOT, script)], {
        cwd: ROOT,
        env,
        encoding: 'utf8',
        timeout: 15000,
      });
      assert.notEqual(result.status, 0, `${script} must reject unsupported ripgrep`);
      assert.match(result.stderr + result.stdout, /rg >= 13\.0\.0 is required/i);
      assert.doesNotMatch(result.stdout, /Pinned toolchain|Project-local tools/);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
