#!/usr/bin/env node
'use strict';
// Cooperating local writers share a persistent inode, never an age-based lease.
// The helper locks an inherited descriptor; its exit does not release the
// parent's reference. Closing that reference (including process death) does.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const HELPER = `import errno, fcntl, sys
if sys.version_info < (3, 9):
    sys.exit(78)
try:
    fcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError as error:
    sys.exit(75 if error.errno in (errno.EACCES, errno.EAGAIN, errno.EWOULDBLOCK) else 78)
`;
function failure(code, message) { return Object.assign(new Error(message), { code }); }
function lockPath(targetPath) { return `${targetPath}.lock`; }

function pythonBinary() {
  // A repository executable or PATH entry is not a trusted lock backend.
  // Use only the administrator-owned system interpreter and directory chain.
  const binary = fs.realpathSync('/usr/bin/python3');
  const stat = fs.statSync(binary);
  if (!stat.isFile() || stat.uid !== 0 || !(stat.mode & 0o111) || stat.mode & 0o022) {
    throw failure('FILE_LOCK_BACKEND_UNAVAILABLE', 'kernel state locking requires administrator-owned /usr/bin/python3');
  }
  for (let directory = path.dirname(binary); ; directory = path.dirname(directory)) {
    const info = fs.statSync(directory);
    if (info.uid !== 0 || info.mode & 0o022) throw failure('FILE_LOCK_BACKEND_UNAVAILABLE', 'system Python directory chain is not administrator controlled');
    if (directory === path.dirname(directory)) break;
  }
  return binary;
}
function sameInode(fd, name) {
  const opened = fs.fstatSync(fd); const current = fs.lstatSync(name);
  return opened.dev === current.dev && opened.ino === current.ino && current.isFile()
    && current.uid === process.getuid() && (current.mode & 0o777) === 0o600 && current.nlink === 1;
}

/** @req TASK-1033 CMP-REQ-005 Lock state until completion or owner death. */
function withLock(targetPath, fn, { timeoutMs = 10000, maxAgeMs = 30000 } = {}) {
  // maxAgeMs is retained for API compatibility. Age never authorizes stealing.
  void maxAgeMs;
  if (!['darwin', 'linux'].includes(process.platform)) throw failure('FILE_LOCK_PLATFORM_UNSUPPORTED', 'kernel state locking supports local macOS/Linux filesystems, including Linux under WSL');
  if (typeof targetPath !== 'string' || !targetPath || targetPath.includes('\0') || typeof fn !== 'function'
      || !Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > 60000) {
    throw failure('FILE_LOCK_CONFIG_INVALID', 'file lock requires a path, callback and finite timeout between zero and sixty seconds');
  }
  let helper;
  try { helper = pythonBinary(); }
  catch { throw failure('FILE_LOCK_BACKEND_UNAVAILABLE', 'kernel state locking requires trusted system Python 3 with Unix fcntl support'); }
  const name = lockPath(targetPath);
  fs.mkdirSync(path.dirname(name), { recursive: true });
  if (fs.existsSync(name) && fs.lstatSync(name).isDirectory()) {
    throw failure('FILE_LOCK_LEGACY_DIRECTORY', 'legacy directory lock requires quiescing old writers and explicit migration; it was not removed');
  }
  const fd = fs.openSync(name, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600);
  let deferred = false;
  try {
    if (!sameInode(fd, name)) throw failure('FILE_LOCK_INODE_INVALID', 'lock must be a private owned regular file with one stable name');
    const deadline = performance.now() + timeoutMs;
    for (;;) {
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw failure('FILE_LOCK_TIMEOUT', `file-lock timeout: ${targetPath}`);
      const child = spawnSync(helper, ['-I', '-S', '-c', HELPER], {
        env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, stdio: ['ignore', 'ignore', 'pipe', fd],
        timeout: Math.max(1, Math.min(1500, Math.floor(remaining))), killSignal: 'SIGKILL', maxBuffer: 4096,
      });
      if (performance.now() >= deadline) throw failure('FILE_LOCK_TIMEOUT', `file-lock timeout: ${targetPath}`);
      if (child.status === 0 && !child.error && !child.signal) break;
      // A killed timed-out attempt may already have locked this same open
      // description. Retrying it is idempotent and stays inside the total wait.
      if (child.error?.code === 'ETIMEDOUT' && child.signal === 'SIGKILL') continue;
      if (child.status !== 75 || child.error || child.signal) {
        throw failure('FILE_LOCK_BACKEND_UNAVAILABLE', 'isolated kernel-lock helper did not complete successfully');
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(25, Math.max(0, deadline - performance.now())));
    }
    if (!sameInode(fd, name)) throw failure('FILE_LOCK_INODE_INVALID', 'lock inode changed before critical section');
    const result = fn();
    if (result && typeof result.then === 'function') {
      deferred = true;
      return Promise.resolve(result).finally(() => fs.closeSync(fd));
    }
    return result;
  } finally { if (!deferred) fs.closeSync(fd); }
}

module.exports = { withLock, lockPath };
