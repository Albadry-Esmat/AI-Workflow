'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { withLock, lockPath } = require('../../scripts/file-lock');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const posix = { skip: !['darwin', 'linux'].includes(process.platform), timeout: 20000 };
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-kernel-mutex-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, target: path.join(root, 'state.json') };
}

test('kernel mutex keeps one private inode and releases on callback success, throw and promise settlement', posix, async (t) => {
  const { target } = fixture(t);
  assert.equal(withLock(target, () => 42), 42);
  const before = fs.statSync(lockPath(target));
  assert.ok(before.isFile()); assert.equal(before.mode & 0o777, 0o600);
  assert.throws(() => withLock(target, () => { throw new Error('controlled callback failure'); }), /controlled callback failure/);
  assert.equal(await withLock(target, () => Promise.resolve('settled')), 'settled');
  assert.equal(withLock(target, () => 'reacquired'), 'reacquired');
  const after = fs.statSync(lockPath(target));
  assert.equal(after.ino, before.ino); assert.equal(after.nlink, 1);
});

test('a live old lock is never stolen and killing its actual owner releases it without deleting the inode', posix, async (t) => {
  const { target, root } = fixture(t); const ready = path.join(root, 'ready');
  const child = spawn(process.execPath, [path.join(__dirname, 'fixtures/lock-holder.js'), target, ready], {
    detached: true, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = ''; child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4096); });
  const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } };
  const closed = new Promise((resolve, reject) => { child.once('close', resolve); child.once('error', reject); });
  const timer = setTimeout(kill, 10000);
  t.after(() => { clearTimeout(timer); kill(); });
  try {
    const deadline = performance.now() + 5000;
    while (!fs.existsSync(ready)) {
      if (child.exitCode !== null || child.signalCode !== null || performance.now() >= deadline) assert.fail(`fixture owner did not acquire: ${stderr}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const inode = fs.statSync(lockPath(target)).ino;
    fs.utimesSync(lockPath(target), new Date(0), new Date(0));
    let executed = false;
    assert.throws(() => withLock(target, () => { executed = true; }, { timeoutMs: 500, maxAgeMs: 0 }), { code: 'FILE_LOCK_TIMEOUT' });
    assert.equal(executed, false);
    kill(); await closed;
    assert.equal(withLock(target, () => 'recovered'), 'recovered');
    assert.equal(fs.statSync(lockPath(target)).ino, inode, 'process-death recovery must retain the same lock inode');
  } finally { clearTimeout(timer); kill(); await closed; }
});

test('separate writers serialize actual state updates through the same kernel inode', posix, async (t) => {
  const { target } = fixture(t); fs.writeFileSync(target, '0');
  const modulePath = path.join(__dirname, '../../scripts/file-lock');
  const program = `const fs=require('node:fs');const {withLock}=require(process.argv[1]);const file=process.argv[2];
    for(let i=0;i<4;i++)withLock(file,()=>{const value=Number(fs.readFileSync(file,'utf8'));Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);fs.writeFileSync(file,String(value+1));});`;
  const results = await Promise.all(Array.from({ length: 3 }, () => runBoundedProcess(process.execPath, ['-e', program, modulePath, target], { timeoutMs: 10000 })));
  for (const result of results) assert.equal(result.code, 0, result.stderr);
  assert.equal(fs.readFileSync(target, 'utf8'), '12');
});

test('malformed locks, legacy directories and invalid waits never execute a critical section', posix, (t) => {
  const { target, root } = fixture(t); const lock = lockPath(target); let executed = false;
  const critical = () => { executed = true; };
  for (const timeoutMs of [-1, NaN, Infinity, 60001]) assert.throws(() => withLock(target, critical, { timeoutMs }), { code: 'FILE_LOCK_CONFIG_INVALID' });
  fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'pid'), 'not authority');
  assert.throws(() => withLock(target, critical), { code: 'FILE_LOCK_LEGACY_DIRECTORY' });
  assert.equal(fs.readFileSync(path.join(lock, 'pid'), 'utf8'), 'not authority'); fs.rmSync(lock, { recursive: true });
  const outside = path.join(root, 'other'); fs.writeFileSync(outside, 'fixture'); fs.symlinkSync(outside, lock);
  assert.throws(() => withLock(target, critical)); fs.unlinkSync(lock);
  fs.writeFileSync(lock, '', { mode: 0o644 }); fs.chmodSync(lock, 0o644);
  assert.throws(() => withLock(target, critical), { code: 'FILE_LOCK_INODE_INVALID' });
  fs.chmodSync(lock, 0o600); fs.linkSync(lock, path.join(root, 'alias'));
  assert.throws(() => withLock(target, critical), { code: 'FILE_LOCK_INODE_INVALID' });
  assert.equal(executed, false);
});
