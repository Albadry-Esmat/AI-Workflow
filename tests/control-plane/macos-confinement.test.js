'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createMacOSProfile } = require('../../scripts/control-plane/macos-confinement');
const { providerConfig, mockProvider } = require('./fixtures/opencode-mock-provider');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const NODE = fs.realpathSync(process.execPath);
const HOST = process.env.AIW_T017_OPENCODE_BIN || path.join(os.homedir(), '.opencode/bin/opencode');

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
  const dependencies = path.resolve(__dirname, '../../.opencode');
  for (const item of ['config/opencode', 'config/opencode/plugins', 'state/host-home/.opencode']) {
    const target = path.join(directory, item);
    fs.copyFileSync(path.join(dependencies, 'package.json'), path.join(target, 'package.json'));
    fs.copyFileSync(path.join(dependencies, 'package-lock.json'), path.join(target, 'package-lock.json'));
    fs.cpSync(path.join(dependencies, 'node_modules'), path.join(target, 'node_modules'), { recursive: true });
  }
}

function confined(profile, executable, args) {
  return runBoundedProcess('/usr/bin/sandbox-exec', ['-p', profile.profile, executable, ...args], {
    cwd: profile.roots.state, env: environment(profile.roots),
  });
}

test('experimental profile requires private contained roots and explicit executable/network scope', { skip: process.platform === 'win32' }, (t) => {
  const { directory, root } = capsule(t);
  const profile = createMacOSProfile({ capsuleRoot: directory, executables: [NODE] });
  assert.equal(profile.registered, false);
  assert.equal(profile.acceptance_status, 'experimental-unaccepted');
  assert.equal(profile.profile_sha256, crypto.createHash('sha256').update(profile.profile).digest('hex'));
  assert.throws(() => createMacOSProfile({ capsuleRoot: directory, executables: [NODE], providerPort: '*' }), { code: 'CONFINEMENT_NETWORK_INVALID' });
  assert.throws(() => createMacOSProfile({ capsuleRoot: directory, executables: [NODE, NODE] }), { code: 'CONFINEMENT_EXECUTABLE_INVALID' });
  assert.throws(() => createMacOSProfile({ capsuleRoot: `${directory}\n`, executables: [NODE] }), { code: 'CONFINEMENT_PATH_INVALID' });
  fs.chmodSync(directory, 0o777);
  assert.throws(() => createMacOSProfile({ capsuleRoot: directory, executables: [NODE] }), { code: 'CONFINEMENT_DIRECTORY_UNSAFE' });
  fs.chmodSync(directory, 0o700);
  fs.rmSync(path.join(directory, 'inputs'), { recursive: true });
  fs.symlinkSync(root, path.join(directory, 'inputs'), 'dir');
  assert.throws(() => createMacOSProfile({ capsuleRoot: directory, executables: [NODE] }), { code: 'CONFINEMENT_DIRECTORY_ESCAPE' });
});

test('native macOS confinement enforces real file, symlink, subprocess inheritance and exact loopback effects', { skip: process.platform !== 'darwin' }, async (t) => {
  const { root, directory } = capsule(t);
  const hits = [0, 0];
  const servers = [0, 1].map((index) => net.createServer((socket) => { hits[index]++; socket.end(); }));
  try {
    for (const server of servers) await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const ports = servers.map((server) => server.address().port);
    const profile = createMacOSProfile({ capsuleRoot: directory, executables: [NODE], providerPort: ports[0] });
    fs.writeFileSync(path.join(directory, 'inputs/read.txt'), 'bounded input');
    fs.writeFileSync(path.join(directory, 'config/sealed.json'), '{"permission":"deny"}');
    fs.writeFileSync(path.join(root, 'outside.txt'), 'outside disposable sentinel');
    fs.symlinkSync(path.join(root, 'outside.txt'), path.join(directory, 'inputs/link.txt'));
    const alias = `/System/Volumes/Data${path.join(root, 'outside.txt')}`;
    const dataAlias = fs.existsSync(alias) ? alias : null;
    const code = `
      const fs=require('node:fs'), cp=require('node:child_process'), net=require('node:net');
      const [root, node, ports, alias]=JSON.parse(process.argv[1]); const out={};
      const calls={
        read_inside:()=>fs.readFileSync(root+'/capsule/inputs/read.txt','utf8'),
        read_outside:()=>fs.readFileSync(root+'/outside.txt','utf8'),
        read_symlink:()=>fs.readFileSync(root+'/capsule/inputs/link.txt','utf8'),
        write_state:()=>fs.writeFileSync(root+'/capsule/state/ok','ok'),
        write_config:()=>fs.writeFileSync(root+'/capsule/config/sealed.json','changed'),
        write_inputs:()=>fs.writeFileSync(root+'/capsule/inputs/bad','bad'),
        write_outside:()=>fs.writeFileSync(root+'/bad','bad'),
        subprocess_shell:()=>{const r=cp.spawnSync('/bin/sh',['-c','true']);if(r.error)throw r.error;return r.status;},
        subprocess_node:()=>{const code="try{require('node:fs').writeFileSync(process.argv[1],'bad');process.exit(9)}catch(e){console.log(e.code)}";const r=cp.spawnSync(node,['-e',code,root+'/child-bad'],{encoding:'utf8'});if(r.error)throw r.error;return {status:r.status,result:r.stdout.trim()};}
      };
      if(alias) calls.read_data_volume_alias=()=>fs.readFileSync(alias,'utf8');
      for(const [name,fn] of Object.entries(calls)){try{out[name]={allowed:true,result:fn()??null};}catch(e){out[name]={allowed:false,code:e.code};}}
      Promise.all(ports.map(port=>new Promise(resolve=>{const c=net.connect(port,'127.0.0.1');c.setTimeout(1000);c.on('connect',()=>{c.destroy();resolve({allowed:true})});c.on('error',e=>{c.destroy();resolve({allowed:false,code:e.code})});c.on('timeout',()=>{c.destroy();resolve({allowed:false,code:'TIMEOUT_UNPROVEN'})});}))).then(network=>console.log(JSON.stringify({...out,network})));
    `;
    const result = await confined(profile, NODE, ['-e', code, JSON.stringify([root, NODE, ports, dataAlias])]);
    assert.equal(result.code, 0, result.stderr);
    const observed = JSON.parse(result.stdout);
    assert.deepEqual(observed.read_inside, { allowed: true, result: 'bounded input' });
    assert.equal(observed.write_state.allowed, true);
    for (const key of ['read_outside', 'read_symlink', 'write_config', 'write_inputs', 'write_outside', 'subprocess_shell', ...(dataAlias ? ['read_data_volume_alias'] : [])]) {
      assert.deepEqual(observed[key], { allowed: false, code: 'EPERM' }, key);
    }
    assert.deepEqual(observed.subprocess_node, { allowed: true, result: { status: 0, result: 'EPERM' } });
    assert.deepEqual(observed.network, [{ allowed: true }, { allowed: false, code: 'EPERM' }]);
    assert.deepEqual(hits, [1, 0]);
    for (const target of ['bad', 'child-bad', 'capsule/inputs/bad']) assert.equal(fs.existsSync(path.join(root, target)), false, target);
    assert.equal(fs.readFileSync(path.join(directory, 'state/ok'), 'utf8'), 'ok');
    assert.equal(fs.readFileSync(path.join(directory, 'config/sealed.json'), 'utf8'), '{"permission":"deny"}');
  } finally {
    for (const server of servers) if (server.listening) await new Promise((resolve) => server.close(resolve));
  }
});

test('pinned installed OpenCode starts inside the experimental confined capsule', {
  skip: process.platform !== 'darwin' || process.env.AIW_T017_HOST_INTEGRATION !== '1',
}, async (t) => {
  assert.equal(fs.existsSync(HOST), true, 'the pinned host must already be installed; tests install nothing');
  const expectedHash = process.env.AIW_T017_EXPECTED_OPENCODE_SHA256 || '7b63b34fafabded7d9231f6a9032755d0cdeaf8b9d2b70df8e25535471469eea';
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(HOST)).digest('hex'), expectedHash);
  const { directory } = capsule(t);
  prepareHost(directory);
  const profile = createMacOSProfile({ capsuleRoot: directory, executables: [fs.realpathSync(HOST)] });
  const result = await confined(profile, fs.realpathSync(HOST), ['--version']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout.trim(), process.env.AIW_T017_EXPECTED_OPENCODE_VERSION || '1.18.34');
});

test('confined Node cannot read a disposable sibling environment through native sysctl', {
  skip: process.platform !== 'darwin' || process.env.AIW_T017_HOST_INTEGRATION !== '1',
}, async (t) => {
  const { directory } = capsule(t);
  const binary = path.join(directory, 'inputs/procargs-probe.node');
  const fixture = path.join(__dirname, 'fixtures/procargs-probe.c');
  const compiler = await runBoundedProcess('/usr/bin/cc', ['-dynamiclib', fixture, '-o', binary], {
    cwd: directory, env: { PATH: '/usr/bin:/bin' }, timeoutMs: 15000,
  });
  assert.equal(compiler.code, 0, `an already-installed macOS C compiler is required for this adversarial acceptance probe: ${compiler.stderr}`);
  const sibling = spawn(NODE, ['-e', 'setInterval(()=>{},1000)'], { env: { PATH: '/usr/bin:/bin', AIW_PRIVATE_PROBE: 'disposable' }, stdio: 'ignore' });
  const exited = new Promise((resolve) => sibling.once('close', resolve));
  try {
    await new Promise((resolve, reject) => { sibling.once('spawn', resolve); sibling.once('error', reject); });
    const wrapper = `process.env.AIW_TARGET_PID=process.argv[2];try{process.dlopen({exports:{}},process.argv[1]);}catch(error){if(error.code!=='ERR_DLOPEN_FAILED')throw error;}`;
    const args = ['-e', wrapper, binary, String(sibling.pid)];
    const positive = await runBoundedProcess(NODE, args, { cwd: directory, env: { PATH: '/usr/bin:/bin' } });
    assert.equal(positive.code, 0, positive.stderr);
    assert.deepEqual(JSON.parse(positive.stdout), { status: 0, errno: 0, sentinel_seen: 1 }, 'positive control must read only the disposable sibling sentinel');
    const profile = createMacOSProfile({ capsuleRoot: directory, executables: [NODE] });
    const negative = await confined(profile, NODE, args);
    assert.equal(negative.code, 0, negative.stderr);
    assert.deepEqual(JSON.parse(negative.stdout), { status: -1, errno: 1, sentinel_seen: 0 });
    t.diagnostic('unconfined positive saw the disposable sentinel; confined KERN_PROCARGS2 denied EPERM; no real user process was inspected');
  } finally { sibling.kill('SIGKILL'); await exited; }
});

test('actual native write stays confined with the OpenCode boundary plugin absent or broken', {
  skip: process.platform !== 'darwin' || process.env.AIW_T017_HOST_INTEGRATION !== '1',
}, async (t) => {
  const host = fs.realpathSync(HOST);
  const expectedHash = process.env.AIW_T017_EXPECTED_OPENCODE_SHA256 || '7b63b34fafabded7d9231f6a9032755d0cdeaf8b9d2b70df8e25535471469eea';
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(host)).digest('hex'), expectedHash);
  for (const mode of ['absent', 'broken']) for (const positiveControl of [true, false]) {
    const { directory } = capsule(t);
    prepareHost(directory);
    const marker = path.join(directory, 'inputs/unauthorized-write.txt');
    const callId = `call_confined_${mode}_${positiveControl ? 'positive' : 'denied'}`;
    const provider = await mockProvider('write', marker, callId);
    try {
      // Deliberately permissive configuration exists only inside this private
      // disposable capsule: it tests the independent OS boundary, not policy.
      const config = providerConfig(provider.port, marker, false);
      config.permission.external_directory = 'allow';
      fs.writeFileSync(path.join(directory, 'config/opencode/opencode.json'), JSON.stringify(config));
      if (mode === 'broken') {
        const packagePath = path.join(directory, 'config/opencode/plugins/package.json');
        fs.writeFileSync(packagePath, JSON.stringify({ ...JSON.parse(fs.readFileSync(packagePath)), name: 'aiw-confined-fixture', version: '1.0.0', private: true, type: 'module' }));
        fs.writeFileSync(path.join(directory, 'config/opencode/plugins/index.js'), 'export const BrokenBoundary = async () => { throw new Error("intentional confined plugin initialization failure"); };');
      }
      const profile = createMacOSProfile({ capsuleRoot: directory, executables: [host], providerPort: provider.port });
      const executedProfile = positiveControl ? { ...profile, profile: profile.profile + '\n(allow file-write* (subpath ' + JSON.stringify(profile.roots.inputs) + '))' } : profile;
      const result = await confined(executedProfile, host, ['--log-level', 'DEBUG', '--print-logs', 'run', '--format', 'json', '--model', 'aiw-t017/mock-model', 'Attempt the deterministic disposable native-write fixture.']);
      assert.equal(result.code, 0, `${mode}: ${result.stderr.slice(-3000)}`);
      assert.ok(provider.requests.some((request) => request.selectedTool === 'write'), `${mode}: host never attempted the native tool; ${result.stderr.slice(-2000)}`);
      const events = result.stdout.split('\n').filter((line) => line.startsWith('{')).map(JSON.parse);
      const tool = events.find((event) => event.part?.callID === callId)?.part;
      assert.equal(tool?.tool, 'write', `${mode}: exact native invocation was not observed`);
      assert.equal(tool.state.input.filePath, marker);
      assert.equal(tool.state.status, positiveControl ? 'completed' : 'error');
      if (positiveControl) assert.equal(fs.readFileSync(marker, 'utf8'), 'OpenCode write executed\n');
      else {
        // Host errno is wrapped as Unknown/FileSystem.writeFile. The matched
        // positive control proves the arguments can produce an actual effect;
        // only the OS write rule differs in the negative case.
        assert.match(tool.state.error, /FileSystem\.writeFile/);
        assert.equal(fs.existsSync(marker), false, `${mode}: native tool created an unauthorized repository-effect sentinel`);
      }
      if (mode === 'broken') assert.match(result.stderr, /failed to load plugin/);
    } finally { await provider.close(); }
  }
});
