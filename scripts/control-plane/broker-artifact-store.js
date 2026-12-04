'use strict';

// Private, content-addressed broker output. These bytes are evidence data;
// only the existing signed/protected journal can authorize a transition.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { copyJson } = require('./task-data');
const { canonical } = require('./compiler');
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function digest(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }

function createBrokerArtifactStore(directory) {
  if (!path.isAbsolute(directory || '') || !fs.existsSync(directory)) fail('BROKER_STORE_INVALID', 'broker output store requires an existing private directory');
  const root = fs.realpathSync(directory); const stat = fs.statSync(root);
  if (!stat.isDirectory() || stat.uid !== process.getuid?.() || stat.mode & 0o077) fail('BROKER_STORE_INVALID', 'broker output store must be private and owned by its process');
  function read(hash) {
    if (!/^[a-f0-9]{64}$/.test(hash || '')) fail('BROKER_OUTPUT_INVALID', 'broker output requires a content digest');
    const fd = fs.openSync(path.join(root, `${hash}.json`), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    try {
      const info = fs.fstatSync(fd);
      if (!info.isFile() || info.uid !== process.getuid?.() || info.mode & 0o077 || info.size > 1024 * 1024) fail('BROKER_OUTPUT_INVALID', 'stored output is not a bounded private regular file');
      const buffer = Buffer.alloc(1024 * 1024 + 1); let size = 0;
      while (size < buffer.length) {
        const count = fs.readSync(fd, buffer, size, buffer.length - size, null);
        if (!count) break;
        size += count;
      }
      if (size > 1024 * 1024) fail('BROKER_OUTPUT_LIMIT', 'stored output exceeds its read limit');
      const bytes = buffer.subarray(0, size);
      if (digest(bytes) !== hash) fail('BROKER_OUTPUT_HASH_MISMATCH', 'stored broker output does not match its journal digest');
      return copyJson(JSON.parse(bytes.toString('utf8')));
    } finally { fs.closeSync(fd); }
  }
  function persist(value) {
    const bytes = Buffer.from(canonical(copyJson(value)));
    if (bytes.length > 1024 * 1024) fail('BROKER_OUTPUT_LIMIT', 'broker output exceeds its storage limit');
    const hash = digest(bytes); const target = path.join(root, `${hash}.json`);
    const temporary = path.join(root, `.pending-${crypto.randomBytes(16).toString('hex')}`);
    const fd = fs.openSync(temporary, 'wx', 0o600);
    try {
      try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      try { fs.linkSync(temporary, target); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      // Existing content must be verified too; a corrupt entry is never silently repaired.
      const existing = read(hash);
      if (canonical(existing) !== bytes.toString('utf8')) fail('BROKER_OUTPUT_HASH_MISMATCH', 'stored output differs from the exact broker result');
    } finally { fs.unlinkSync(temporary); }
    const dirfd = fs.openSync(root, fs.constants.O_RDONLY);
    try { fs.fsyncSync(dirfd); } finally { fs.closeSync(dirfd); }
    return { sha256: hash, reference: { uri: `urn:aiw:output:sha256:${hash}`, sha256: hash } };
  }
  return Object.freeze({ persist, read });
}

module.exports = { createBrokerArtifactStore };
