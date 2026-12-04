'use strict';

// Private disposable installed-host capsule used by boundary acceptance fixtures.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runBoundedProcess } = require('./bounded-process');

function capsule(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-capsule-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, 'capsule');
  fs.mkdirSync(directory, { mode: 0o700 });
  for (const name of ['config', 'inputs', 'state']) fs.mkdirSync(path.join(directory, name), { mode: 0o700 });
  return { root, directory };
}

function environment(roots) {
  return { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', TMPDIR: roots.state,
    OPENCODE_TEST_HOME: path.join(roots.state, 'host-home'), XDG_CONFIG_HOME: roots.config,
    XDG_DATA_HOME: path.join(roots.state, 'data'), XDG_CACHE_HOME: path.join(roots.state, 'cache'),
    XDG_STATE_HOME: path.join(roots.state, 'state'), OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_MODELS_FETCH: '1' };
}

function prepareHost(directory) {
  for (const item of ['config/opencode', 'config/opencode/node_modules', 'config/opencode/plugins', 'config/opencode/plugins/node_modules', 'state/host-home', 'state/host-home/.opencode', 'state/host-home/.opencode/node_modules']) fs.mkdirSync(path.join(directory, item), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(directory, 'config/opencode/.gitignore'), 'node_modules/\n');
  fs.writeFileSync(path.join(directory, 'state/host-home/.opencode/.gitignore'), 'node_modules/\n');
  // The pinned host awaits background dependency checks when plugins exist.
  // Supply the already-installed lockfile snapshot; the child cannot install
  // packages or contact a package registry during this offline acceptance.
  const dependencies = path.resolve(__dirname, '../../../.opencode');
  for (const item of ['config/opencode', 'config/opencode/plugins', 'state/host-home/.opencode']) {
    const target = path.join(directory, item);
    fs.copyFileSync(path.join(dependencies, 'package.json'), path.join(target, 'package.json'));
    fs.copyFileSync(path.join(dependencies, 'package-lock.json'), path.join(target, 'package-lock.json'));
    fs.cpSync(path.join(dependencies, 'node_modules'), path.join(target, 'node_modules'), { recursive: true });
  }
}

function confined(profile, executable, args, options = {}) {
  return runBoundedProcess('/usr/bin/sandbox-exec', ['-p', profile.profile, executable, ...args], {
    cwd: profile.roots.state, env: environment(profile.roots),
    ...options,
  });
}


module.exports = { capsule, environment, prepareHost, confined };
