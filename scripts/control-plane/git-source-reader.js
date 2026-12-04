'use strict';

// Broker-owned immutable source reads. No working-tree path is opened and no
// filter, hook, replacement ref or promisor fetch participates in the read.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { isSafeRelativePath } = require('./task-data');
const { validateGitVersion } = require('../check-git-version');

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function sha256(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }

function createGitSourceReader({ repositoryRoot, gitBinary, gitSha256 } = {}) {
  if (!path.isAbsolute(repositoryRoot || '') || !path.isAbsolute(gitBinary || '') || !/^[a-f0-9]{64}$/.test(gitSha256 || '')) {
    fail('SOURCE_CONFIG_INVALID', 'source reader requires explicit repository and pinned Git executable');
  }
  const root = fs.realpathSync(repositoryRoot);
  const binary = fs.realpathSync(gitBinary);
  if (!fs.statSync(root).isDirectory()) fail('SOURCE_CONFIG_INVALID', 'source repository is not a directory');
  const checkBinary = () => {
    const stat = fs.statSync(binary);
    if (!stat.isFile() || !(stat.mode & 0o111) || stat.mode & 0o022 || sha256(fs.readFileSync(binary)) !== gitSha256) {
      fail('SOURCE_GIT_UNVERIFIED', 'Git executable does not match the pinned read backend');
    }
  };
  const env = { PATH: '/usr/bin:/bin', LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
  const prefix = ['--no-pager', '--no-replace-objects', '--no-lazy-fetch', '--no-optional-locks', '-c', 'core.hooksPath=/dev/null',
    '-c', 'core.fsmonitor=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-C', root];
  checkBinary();
  let versionOutput;
  try { versionOutput = execFileSync(binary, ['--version'], { env, timeout: 2000, maxBuffer: 4096, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8'); }
  catch { fail('SOURCE_BACKEND_UNAVAILABLE', 'pinned Git executable could not report its version'); }
  const gitVersion = validateGitVersion(versionOutput);
  if (!gitVersion.supported) fail('SOURCE_GIT_UNSUPPORTED', gitVersion.message);
  try { execFileSync(binary, [...prefix, '--version'], { env, timeout: 2000, maxBuffer: 4096, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { fail('SOURCE_BACKEND_UNAVAILABLE', 'pinned Git must support offline object reads (--no-lazy-fetch)'); }

  /** @req TASK-1031 TASK-1032 001:FR-009 */
  function read({ sourceSha, relativePath }) {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sourceSha || '') || !isSafeRelativePath(relativePath)
        || relativePath.endsWith('/') || Buffer.byteLength(relativePath) > 4096 || relativePath.split('/').length > 32) {
      fail('SOURCE_PATH_INVALID', 'source read requires one bounded relative file path and exact commit');
    }
    checkBinary();
    const deadline = Date.now() + 5000;
    const algorithm = sourceSha.length === 40 ? 'sha1' : 'sha256'; // Git object identity, not an authorization signature.
    const oidBytes = sourceSha.length / 2;
    function object(type, oid, limit) {
      if (!new RegExp(`^[a-f0-9]{${sourceSha.length}}$`).test(oid || '')) fail('SOURCE_OBJECT_INVALID', 'source object identity is invalid');
      const remaining = deadline - Date.now();
      if (remaining <= 0) fail('SOURCE_READ_TIMEOUT', 'source read exceeded its total deadline');
      let bytes;
      try { bytes = execFileSync(binary, [...prefix, 'cat-file', type, oid], { env, timeout: remaining,
        killSignal: 'SIGKILL', maxBuffer: limit + 1, stdio: ['ignore', 'pipe', 'pipe'] }); }
      catch (error) { fail(error.code === 'ENOBUFS' ? 'SOURCE_LIMIT_EXCEEDED' : error.code === 'ETIMEDOUT' ? 'SOURCE_READ_TIMEOUT' : 'SOURCE_OBJECT_UNAVAILABLE', 'bounded offline source object read failed'); }
      if (bytes.length > limit) fail('SOURCE_LIMIT_EXCEEDED', 'source object exceeds the read limit');
      const actual = crypto.createHash(algorithm).update(Buffer.from(`${type} ${bytes.length}\0`)).update(bytes).digest('hex');
      if (actual !== oid) fail('SOURCE_OBJECT_HASH_MISMATCH', 'source object bytes do not match their claimed identity');
      return bytes;
    }
    const commit = object('commit', sourceSha, 1024 * 1024);
    const newline = commit.indexOf(10);
    if (newline < 0) fail('SOURCE_COMMIT_INVALID', 'source commit has no canonical tree header');
    const firstLine = commit.subarray(0, newline).toString('utf8');
    const match = new RegExp(`^tree ([a-f0-9]{${sourceSha.length}})$`).exec(firstLine);
    if (!match) fail('SOURCE_COMMIT_INVALID', 'source commit does not declare a canonical root tree');
    let oid = match[1];
    const parts = relativePath.split('/');
    for (let depth = 0; depth < parts.length; depth++) {
      const tree = object('tree', oid, 1024 * 1024);
      const wanted = Buffer.from(parts[depth]);
      let cursor = 0; let selected = null;
      while (cursor < tree.length) {
        const space = tree.indexOf(32, cursor); const nul = tree.indexOf(0, space + 1);
        if (space <= cursor || nul <= space || nul + 1 + oidBytes > tree.length) fail('SOURCE_TREE_INVALID', 'source tree is malformed');
        const mode = tree.subarray(cursor, space).toString('utf8');
        const name = tree.subarray(space + 1, nul);
        if (name.equals(wanted)) {
          if (selected) fail('SOURCE_TREE_AMBIGUOUS', 'source tree repeats the requested file name');
          selected = { mode, oid: tree.subarray(nul + 1, nul + 1 + oidBytes).toString('hex') };
        }
        cursor = nul + 1 + oidBytes;
      }
      if (!selected) fail('SOURCE_PATH_NOT_FOUND', 'requested file is absent from the approved source revision');
      if (depth < parts.length - 1) {
        if (selected.mode !== '40000') fail('SOURCE_PATH_TYPE_DENIED', 'source traversal cannot follow symlinks, submodules or files');
        oid = selected.oid;
      } else {
        if (!['100644', '100755'].includes(selected.mode)) fail('SOURCE_PATH_TYPE_DENIED', 'source read accepts regular files only');
        const content = object('blob', selected.oid, 256 * 1024);
        return { source_sha: sourceSha, path: relativePath, blob_id: selected.oid, byte_length: content.length,
          content_sha256: sha256(content), content };
      }
    }
    fail('SOURCE_PATH_INVALID', 'source read did not resolve one regular file');
  }
  return Object.freeze({ read });
}

module.exports = { createGitSourceReader };
