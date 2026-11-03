'use strict';

// Experimental profile renderer for the managed-host feasibility tests. It
// launches nothing and is not an adapter registration, grant or acceptance gate.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function quote(value) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) fail('CONFINEMENT_PATH_INVALID', 'profile paths must not contain control characters');
  return JSON.stringify(value);
}
function directory(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) fail('CONFINEMENT_PATH_INVALID', 'capsule directories must be absolute');
  quote(value);
  const resolved = fs.realpathSync(value);
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory() || stat.uid !== process.getuid?.() || stat.mode & 0o022) fail('CONFINEMENT_DIRECTORY_UNSAFE', 'capsule directories must be owned by the launcher and not group/world writable');
  return resolved;
}

/** @req TASK-1030 001:FR-009 */
function createMacOSProfile({ capsuleRoot, executables, providerPort = null } = {}) {
  if (typeof process.getuid !== 'function') fail('CONFINEMENT_PLATFORM_UNSUPPORTED', 'this experimental profile requires POSIX directory ownership checks');
  const root = directory(capsuleRoot);
  if (root === path.parse(root).root || fs.statSync(root).mode & 0o077) fail('CONFINEMENT_DIRECTORY_UNSAFE', 'capsule root must be a private directory');
  const roots = Object.fromEntries(['config', 'inputs', 'state'].map((name) => {
    const expected = path.join(root, name);
    const real = directory(expected);
    if (real !== expected) fail('CONFINEMENT_DIRECTORY_ESCAPE', 'capsule roots cannot be symlinks or redirect outside the capsule');
    return [name, real];
  }));
  if (!Array.isArray(executables) || !executables.length || executables.length > 4) fail('CONFINEMENT_EXECUTABLE_INVALID', 'one to four explicit executable paths are required');
  const binaries = executables.map((value) => {
    quote(value);
    if (!path.isAbsolute(value)) fail('CONFINEMENT_EXECUTABLE_INVALID', 'executable paths must be absolute');
    const resolved = fs.realpathSync(value);
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || !(stat.mode & 0o111) || stat.mode & 0o022) fail('CONFINEMENT_EXECUTABLE_INVALID', 'executables must be regular executable files without group/world write permission');
    return resolved;
  });
  if (new Set(binaries).size !== binaries.length) fail('CONFINEMENT_EXECUTABLE_INVALID', 'duplicate executable aliases are not allowed');
  if (providerPort !== null && (!Number.isInteger(providerPort) || providerPort < 1 || providerPort > 65535)) fail('CONFINEMENT_NETWORK_INVALID', 'only one explicit loopback provider port is supported');
  const literal = (value) => `(literal ${quote(value)})`;
  const subpath = (value) => `(subpath ${quote(value)})`;
  // /System itself includes the Data volume; never allow that entire tree.
  // Only public runtime assets and the invocation capsule receive read data.
  const runtimeReads = ['/System/Library', '/usr/lib', '/usr/share/icu', '/private/var/db/timezone'];
  // Public hw.* metadata is an explicit runtime baseline, as are these fixed
  // OS version facts. Generic kern.* and process-argument queries stay denied.
  // Exact hardware-name lists did not support this pinned Bun's bootstrap;
  // this experiment does not claim a minimum hardware fingerprint surface.
  const runtimeSysctls = ['kern.osrelease', 'kern.osversion', 'kern.ostype',
    'kern.osrevision', 'kern.version', 'sysctl.proc_translated'];
  const profile = [
    '(version 1)', '(deny default)', '(allow process-fork)',
    `(allow process-exec ${binaries.map(literal).join(' ')})`,
    '(allow signal (target self))',
    '(deny process-info*)', '(allow process-info* (target self))', '(deny sysctl*)',
    `(allow sysctl-read (sysctl-name-prefix "hw.") (sysctl-name ${runtimeSysctls.map(quote).join(' ')}))`,
    '(allow file-read-metadata)',
    '(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo"))',
    `(allow file-read* ${literal('/')} ${runtimeReads.map(subpath).join(' ')} ${Object.values(roots).map(subpath).join(' ')} ${[...binaries, '/dev/null', '/dev/urandom'].map(literal).join(' ')})`,
    `(allow file-write* ${subpath(roots.state)} ${literal('/dev/null')})`,
    ...(providerPort === null ? [] : [`(allow network-outbound (remote ip "localhost:${providerPort}"))`]),
  ].join('\n');
  return Object.freeze({ profile, profile_sha256: crypto.createHash('sha256').update(profile).digest('hex'),
    target_platform: 'darwin', roots: Object.freeze(roots), executables: Object.freeze(binaries),
    registered: false, acceptance_status: 'experimental-unaccepted' });
}

module.exports = { createMacOSProfile };
