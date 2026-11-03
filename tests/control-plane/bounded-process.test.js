'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runBoundedProcess } = require('./fixtures/bounded-process');

test('test-owned process groups do not survive a parent exit while retaining output handles', { skip: process.platform === 'win32' }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-group-cleanup-'));
  try {
    const marker = path.join(root, 'late-effect');
    const descendant = `setTimeout(()=>require('node:fs').writeFileSync(${JSON.stringify(marker)},'late'),1000);setTimeout(()=>{},1300);`;
    const parent = `const cp=require('node:child_process');cp.spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:['ignore',1,2]}).unref();console.log('parent finished');process.exit(0);`;
    const result = await runBoundedProcess(process.execPath, ['-e', parent], { cwd: root, env: { PATH: '/usr/bin:/bin' } });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /parent finished/);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(fs.existsSync(marker), false, 'descendant survived the direct child');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('test runner timeout and output bounds stop execution and return a typed failure', async () => {
  await assert.rejects(runBoundedProcess(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeoutMs: 100, env: { PATH: '/usr/bin:/bin' } }), { code: 'PROCESS_TIMEOUT' });
  await assert.rejects(runBoundedProcess(process.execPath, ['-e', 'console.log("x".repeat(50000));setInterval(()=>{},1000)'], { maxOutputBytes: 1000, env: { PATH: '/usr/bin:/bin' } }), { code: 'PROCESS_OUTPUT_LIMIT' });
});
