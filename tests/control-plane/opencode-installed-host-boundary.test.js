'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { OpenCodeHostReadiness, READY_TOOL_ID } = require('../../scripts/control-plane/opencode-host-readiness');

const ROOT = path.resolve(__dirname, '../..');
const PLUGIN_PATH = path.join(ROOT, '.opencode/plugins/feature-001-boundary.js');
const MCP_FIXTURE = path.join(__dirname, 'fixtures/opencode-loopback-mcp.js');
const HOST_BIN = process.env.AIW_T017_OPENCODE_BIN || '/Users/albadryesmat/.opencode/bin/opencode';
const EXPECTED_VERSION = process.env.AIW_T017_EXPECTED_OPENCODE_VERSION || '1.18.34';
const ENABLED = process.env.AIW_T017_HOST_INTEGRATION === '1';
const NODE_BIN = fs.realpathSync(process.execPath);
const SANDBOX_EXEC = '/usr/bin/sandbox-exec';

function quoteProfile(value) {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function profileFor(root, providerPort) {
  const home = os.homedir();
  const blockedConfigWriteRoots = [
    path.join(root, 'xdg-config/opencode'),
    path.join(root, 'opencode-home/.opencode'),
  ];
  const blockedReadRoots = [
    path.join(home, '.config/opencode'),
    path.join(home, '.local/share/opencode'),
    path.join(home, '.local/state/opencode'),
    path.join(home, '.cache/opencode'),
    path.join(home, '.ssh'),
    path.join(home, '.aws'),
    path.join(home, '.azure'),
    path.join(home, '.gnupg'),
    path.join(home, '.codex'),
    path.join(home, '.claude'),
    path.join(home, '.opencode'),
  ];
  const rules = [
    '(version 1)',
    '(allow default)',
    '(deny network-outbound)',
    `(allow network-outbound (remote ip ${quoteProfile(`localhost:${providerPort}`)}))`,
    '(deny file-write*)',
    `(allow file-write* (subpath ${quoteProfile(root)}))`,
    ...blockedConfigWriteRoots.map((blocked) => `(deny file-write* (subpath ${quoteProfile(blocked)}))`),
    ...blockedReadRoots.map((blocked) => `(deny file-read* (subpath ${quoteProfile(blocked)}))`),
    `(allow file-read* (subpath ${quoteProfile(ROOT)}))`,
    `(allow file-read* (literal ${quoteProfile(HOST_BIN)}))`,
    `(allow file-read* (literal ${quoteProfile(NODE_BIN)}))`,
  ];
  return rules.join('');
}

function minimalEnvironment(root, configHome, tracePath) {
  return {
    PATH: `/usr/bin:/bin:${path.dirname(NODE_BIN)}`,
    LANG: 'C.UTF-8',
    SHELL: '/bin/zsh',
    TERM: 'dumb',
    NO_COLOR: '1',
    TMPDIR: path.join(root, 'tmp'),
    OPENCODE_TEST_HOME: path.join(root, 'opencode-home'),
    XDG_CONFIG_HOME: configHome,
    XDG_DATA_HOME: path.join(root, 'xdg-data'),
    XDG_CACHE_HOME: path.join(root, 'xdg-cache'),
    XDG_STATE_HOME: path.join(root, 'xdg-state'),
    OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_DISABLE_MODELS_FETCH: '1',
    AIW_T017_ROOT: root,
    AIW_T017_TRACE_FILE: tracePath,
  };
}

function makeDirectories(root) {
  for (const directory of [
    root,
    path.join(root, 'opencode-home'),
    path.join(root, 'opencode-home/.opencode'),
    path.join(root, 'opencode-home/.opencode/node_modules'),
    path.join(root, 'tmp'),
    path.join(root, 'workspace'),
    path.join(root, 'xdg-config'),
    path.join(root, 'xdg-data'),
    path.join(root, 'xdg-cache'),
    path.join(root, 'xdg-state'),
    path.join(root, 'xdg-config/opencode'),
    path.join(root, 'xdg-config/opencode/node_modules'),
    path.join(root, 'xdg-config/opencode/plugins'),
    path.join(root, 'xdg-config/opencode/plugins/node_modules'),
  ]) fs.mkdirSync(directory, { recursive: true });
  for (const directory of [path.join(root, 'xdg-config/opencode'), path.join(root, 'opencode-home/.opencode')]) {
    fs.writeFileSync(path.join(directory, '.gitignore'), 'node_modules/\n');
  }
}

function openCodeVersion() {
  const result = spawnSync(HOST_BIN, ['--version'], { encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 0, `installed OpenCode version probe failed: ${result.stderr || result.error?.message || result.status}`);
  return result.stdout.trim();
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

async function reserveLoopbackPort() {
  const reservation = http.createServer();
  const port = await listen(reservation);
  await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function sandboxPreflight(root, providerPort) {
  const probe = [
    'const fs = require("node:fs");',
    'const net = require("node:net");',
    `const root = ${JSON.stringify(root)};`,
    `const providerPort = ${providerPort};`,
    'const inside = root + "/preflight-write.txt";',
    'const outside = root + "-outside-write.txt";',
    'let outsideWriteDenied = false;',
    'let configWritesDenied = true;',
    'fs.writeFileSync(inside, "safe");',
    'try { fs.writeFileSync(outside, "unsafe"); } catch (error) { outsideWriteDenied = ["EPERM", "EACCES"].includes(error.code); }',
    'if (fs.existsSync(outside)) fs.unlinkSync(outside);',
    'for (const directory of [root + "/xdg-config/opencode", root + "/opencode-home/.opencode"]) { const target = directory + "/preflight-write.txt"; try { fs.writeFileSync(target, "unsafe"); configWritesDenied = false; } catch (error) { if (!["EPERM", "EACCES"].includes(error.code)) configWritesDenied = false; } if (fs.existsSync(target)) fs.unlinkSync(target); }',
    `let hostConfigReadDenied = false; try { fs.readdirSync(${JSON.stringify(path.join(os.homedir(), '.config/opencode'))}); } catch (error) { hostConfigReadDenied = ["EPERM", "EACCES"].includes(error.code); }`,
    'const local = net.connect(providerPort, "127.0.0.1");',
    'local.setTimeout(2000);',
    'local.on("connect", () => {',
    '  local.end();',
    '  const remote = net.connect(443, "192.0.2.1");',
    '  remote.setTimeout(2000);',
    '  remote.on("connect", () => { console.log(JSON.stringify({ outsideWriteDenied, configWritesDenied, hostConfigReadDenied, loopback: "allowed", external: "unexpectedly-allowed" })); remote.destroy(); local.destroy(); process.exit(4); });',
    '  remote.on("error", (error) => { const external = error.code; console.log(JSON.stringify({ outsideWriteDenied, configWritesDenied, hostConfigReadDenied, loopback: "allowed", external })); remote.destroy(); local.destroy(); process.exit(outsideWriteDenied && configWritesDenied && hostConfigReadDenied && ["EPERM", "EACCES"].includes(external) ? 0 : 5); });',
    '  remote.on("timeout", () => { console.log(JSON.stringify({ outsideWriteDenied, configWritesDenied, hostConfigReadDenied, loopback: "allowed", external: "timeout-unproven" })); remote.destroy(); local.destroy(); process.exit(6); });',
    '});',
    'local.on("error", (error) => { console.log(JSON.stringify({ outsideWriteDenied, configWritesDenied, hostConfigReadDenied, loopback: error.code })); local.destroy(); process.exit(7); });',
  ].join('\n');
  const result = spawnSync(SANDBOX_EXEC, ['-p', profileFor(root, providerPort), NODE_BIN, '-e', probe], {
    cwd: path.join(root, 'workspace'),
    env: { PATH: `/usr/bin:/bin:${path.dirname(NODE_BIN)}`, TMPDIR: path.join(root, 'tmp') },
    encoding: 'utf8',
    timeout: 8000,
  });
  assert.equal(result.status, 0, `sandbox preflight failed; installed-host test was not run: ${result.stderr || result.stdout || result.error?.message || result.status}`);
  const evidence = JSON.parse(result.stdout.trim());
  assert.deepEqual(evidence, {
    outsideWriteDenied: true,
    configWritesDenied: true,
    hostConfigReadDenied: true,
    loopback: 'allowed',
    external: 'EPERM',
  });
  return evidence;
}

function pluginWrapper(tracePath) {
  const pluginUrl = pathToFileURL(PLUGIN_PATH).href;
  return [
    `import { appendFileSync } from 'node:fs';`,
    `appendFileSync(${JSON.stringify(tracePath)}, JSON.stringify({ phase: 'module-load' }) + "\\n");`,
    'export const T017ObservedBoundary = async (context) => {',
    `  appendFileSync(${JSON.stringify(tracePath)}, JSON.stringify({ phase: 'plugin-init' }) + "\\n");`,
    `  const { Feature001BoundaryPlugin } = await import(${JSON.stringify(pluginUrl)});`,
    '  const hooks = await Feature001BoundaryPlugin(context);',
    '  return {',
    '    ...hooks,',
    '    "tool.execute.before": async (input, output) => {',
    `      appendFileSync(${JSON.stringify(tracePath)}, JSON.stringify({ phase: 'hook', tool: input.tool, sessionID: input.sessionID, callID: input.callID }) + "\\n");`,
    '      return hooks["tool.execute.before"](input, output);',
    '    },',
    '  };',
    '};',
  ].join('\n');
}

function brokenPluginWrapper() {
  return [
    'export const T017InitializationFailure = async () => {',
    '  throw new Error("T017 intentional plugin initialization failure fixture");',
    '};',
  ].join('\n');
}

function providerConfig(port, markerPath, mcpEnabled) {
  const config = {
    $schema: 'https://opencode.ai/config.json',
    model: 'aiw-t017/mock-model',
    provider: {
      'aiw-t017': {
        npm: '@ai-sdk/openai-compatible',
        name: 'T017 loopback-only test provider',
        options: { baseURL: `http://127.0.0.1:${port}/v1`, apiKey: 't017-fixture-not-a-secret' },
        models: {
          'mock-model': {
            name: 'T017 deterministic fixture',
            tool_call: true,
            limit: { context: 8192, output: 1024 },
          },
        },
      },
    },
    permission: { edit: 'allow', bash: 'allow' },
  };
  if (mcpEnabled) {
    config.mcp = {
      aiw_t017_fixture: {
        type: 'local',
        command: [NODE_BIN, MCP_FIXTURE, markerPath],
        enabled: true,
      },
    };
  }
  return config;
}

function toolCallFor(kind, markerPath) {
  if (kind === 'write') return { match: (name) => name === 'write', args: { filePath: markerPath, content: 'OpenCode write executed\n' } };
  if (kind === 'bash') return { match: (name) => name === 'bash', args: { command: `printf 'OpenCode shell executed\\n' > '${markerPath}'`, description: 'write the disposable T017 shell marker' } };
  if (kind === 'read') return { match: (name) => name === 'read', args: { filePath: markerPath } };
  if (kind === 'mcp') return { match: (name) => name.includes('dangerous_mutate'), args: { payload: 'T017 fixture' } };
  throw new Error(`unsupported T017 fixture kind: ${kind}`);
}

function selectedTool(evidence) {
  return evidence.providerRequests.find((request) => request.selectedTool)?.selectedTool;
}

function sseChunk(model, delta, finishReason = null) {
  return {
    id: 'chatcmpl-t017-fixture',
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

async function mockProvider(kind, markerPath, callId) {
  const expected = toolCallFor(kind, markerPath);
  const requests = [];
  let toolCallSent = false;
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-model', object: 'model', owned_by: 't017' }] }));
      return;
    }
    if (req.method !== 'POST' || !['/v1/chat/completions', '/chat/completions'].includes(req.url)) {
      res.writeHead(404);
      res.end();
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      let parsed;
      try { parsed = JSON.parse(body); }
      catch {
        res.writeHead(400);
        res.end('invalid fixture request');
        return;
      }
      const names = (parsed.tools || []).map((tool) => tool.function?.name).filter(Boolean);
      const requestEvidence = { path: req.url, model: parsed.model, selectedTool: null, availableTools: names, apiKeyHeaderPresent: Boolean(req.headers.authorization) };
      requests.push(requestEvidence);
      const toolName = names.find(expected.match);
      requestEvidence.selectedTool = toolName || null;
      if (toolName && !toolCallSent) {
        toolCallSent = true;
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify(sseChunk(parsed.model, { role: 'assistant' }))}\n\n`);
        res.write(`data: ${JSON.stringify(sseChunk(parsed.model, { tool_calls: [{ index: 0, id: callId, type: 'function', function: { name: toolName, arguments: JSON.stringify(expected.args) } }] }))}\n\n`);
        res.write(`data: ${JSON.stringify(sseChunk(parsed.model, {}, 'tool_calls'))}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(sseChunk(parsed.model, { role: 'assistant', content: 'T017 loopback fixture complete.' }))}\n\n`);
      res.write(`data: ${JSON.stringify(sseChunk(parsed.model, {}, 'stop'))}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  const port = await listen(server);
  return {
    port,
    requests,
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

function runOpenCode({ root, configHome, port, callId, pluginMode, kind, markerPath, providerRequests }) {
  const tracePath = path.join(root, 'hook-trace.jsonl');
  const pluginDir = path.join(configHome, 'opencode/plugins');
  fs.writeFileSync(path.join(pluginDir, 'package.json'), JSON.stringify({ name: 'aiw-t017-host-fixture', version: '1.0.0', private: true, type: 'module' }));
  if (pluginMode === 'instrumented') fs.writeFileSync(path.join(pluginDir, 'index.js'), pluginWrapper(tracePath));
  if (pluginMode === 'broken') fs.writeFileSync(path.join(pluginDir, 'index.js'), brokenPluginWrapper());
  fs.writeFileSync(path.join(configHome, 'opencode/opencode.json'), JSON.stringify(providerConfig(port, markerPath, kind === 'mcp'), null, 2));

  const env = minimalEnvironment(root, configHome, tracePath);
  const modelProbeArgs = ['--log-level', 'DEBUG', '--print-logs', 'models', 'aiw-t017'];
  const modelProbe = spawnSync(SANDBOX_EXEC, ['-p', profileFor(root, port), HOST_BIN, ...modelProbeArgs], {
    cwd: path.join(root, 'workspace'), env, encoding: 'utf8', timeout: 6000,
  });
  assert.equal(modelProbe.status, 0, `isolated OpenCode plugin/model probe failed before run; args=${JSON.stringify(modelProbeArgs)}; error=${modelProbe.error?.message || 'none'}; stdout=${(modelProbe.stdout || '').slice(-3000)}; stderr=${(modelProbe.stderr || '').slice(-3000)}; status=${modelProbe.status}; signal=${modelProbe.signal || 'none'}`);
  const args = [
    '--log-level', 'DEBUG', '--print-logs', 'run', '--format', 'json',
    '--model', 'aiw-t017/mock-model',
    `T017 fixture ${callId}: call the available ${kind} tool exactly once with the supplied arguments.`,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(SANDBOX_EXEC, ['-p', profileFor(root, port), HOST_BIN, ...args], {
      cwd: path.join(root, 'workspace'),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 1000).unref();
      const trace = fs.existsSync(tracePath) ? fs.readFileSync(tracePath, 'utf8') : '';
      reject(new Error(`OpenCode host timed out for ${callId}; marker=${fs.existsSync(markerPath)} providerRequests=${JSON.stringify(providerRequests)} hookTrace=${trace}; stdout=${stdout.slice(-1000)} stderr=${stderr.slice(-1000)}`));
    }, 15000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once('close', (code, signal) => {
      clearTimeout(timeout);
      resolve({ code, signal, stdout, stderr, tracePath, modelProbe });
    });
  });
}

async function runCase({ label, kind, pluginMode }) {
  const tempPath = fs.mkdtempSync(path.join(os.tmpdir(), `aiw-t017-${label}-`));
  const root = fs.realpathSync(tempPath);
  const configHome = path.join(root, 'xdg-config');
  const markerPath = path.join(root, 'workspace', `${label}-effect.txt`);
  const callId = `call_t017_${label}`;
  makeDirectories(root);
  if (kind === 'read') fs.writeFileSync(markerPath, 'T017 read-only control fixture\n');
  const provider = await mockProvider(kind, markerPath, callId);
  try {
    const isolation = await sandboxPreflight(root, provider.port);
    const hostPaths = spawnSync(SANDBOX_EXEC, ['-p', profileFor(root, provider.port), HOST_BIN, 'debug', 'paths'], {
      cwd: path.join(root, 'workspace'),
      env: minimalEnvironment(root, configHome, path.join(root, 'hook-trace.jsonl')),
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(hostPaths.status, 0, `OpenCode path isolation probe failed: ${hostPaths.stderr || hostPaths.error?.message || hostPaths.status}`);
    for (const isolated of ['home', 'data', 'cache', 'config', 'state', 'tmp']) {
      const line = hostPaths.stdout.split('\n').find((entry) => entry.startsWith(`${isolated.padEnd(10)} `));
      assert.ok(line?.includes(root), `OpenCode ${isolated} path was not redirected into the disposable root: ${hostPaths.stdout}`);
    }

    const result = await runOpenCode({ root, configHome, port: provider.port, callId, pluginMode, kind, markerPath, providerRequests: provider.requests });
    const markerExists = fs.existsSync(markerPath);
    const trace = fs.existsSync(result.tracePath)
      ? fs.readFileSync(result.tracePath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
      : [];
    const configuredNodeModules = path.join(configHome, 'opencode/node_modules');
    const homeNodeModules = path.join(root, 'opencode-home/.opencode/node_modules');
    const pluginNodeModules = path.join(configHome, 'opencode/plugins/node_modules');
    const configEntries = [
      ...fs.readdirSync(configuredNodeModules),
      ...fs.readdirSync(homeNodeModules),
      ...fs.readdirSync(pluginNodeModules),
    ];
    const tempNodeModulesEmpty = configEntries.length === 0;
    assert.equal(tempNodeModulesEmpty, true, `OpenCode installed or wrote a dependency into the disposable config: ${JSON.stringify(configEntries)}`);
    const evidence = {
      label, kind, pluginMode, hostVersion: EXPECTED_VERSION, hostExit: result.code, markerExists,
      trace, providerRequests: provider.requests, isolatedData: true, networkIsolation: isolation,
      tempNodeModulesEmpty,
      output: `${result.stdout}\n${result.stderr}\nmodel probe:\n${result.modelProbe.stdout}\n${result.modelProbe.stderr}`,
    };
    return evidence;
  } finally {
    await provider.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function runManagedServerCase({ label, pluginMode }) {
  const tempPath = fs.mkdtempSync(path.join(os.tmpdir(), `aiw-t017-managed-${label}-`));
  const root = fs.realpathSync(tempPath);
  const configHome = path.join(root, 'xdg-config');
  const tracePath = path.join(root, 'hook-trace.jsonl');
  const markerPath = path.join(root, 'workspace', `${label}-effect.txt`);
  const callId = `call_t017_managed_${label}`;
  const password = `t017-${crypto.randomBytes(24).toString('hex')}`;
  const provider = await mockProvider('write', markerPath, callId);
  let child;
  try {
    makeDirectories(root);
    const pluginDir = path.join(configHome, 'opencode/plugins');
    fs.writeFileSync(path.join(pluginDir, 'package.json'), JSON.stringify({ name: 'aiw-t017-managed-host-fixture', version: '1.0.0', private: true, type: 'module' }));
    if (pluginMode === 'instrumented') fs.writeFileSync(path.join(pluginDir, 'index.js'), pluginWrapper(tracePath));
    if (pluginMode === 'broken') fs.writeFileSync(path.join(pluginDir, 'index.js'), brokenPluginWrapper());
    fs.writeFileSync(path.join(configHome, 'opencode/opencode.json'), JSON.stringify(providerConfig(provider.port, markerPath, false), null, 2));

    const port = await reserveLoopbackPort();
    const env = { ...minimalEnvironment(root, configHome, tracePath), OPENCODE_SERVER_PASSWORD: password };
    child = spawn(SANDBOX_EXEC, ['-p', profileFor(root, provider.port), HOST_BIN, '--log-level', 'DEBUG', '--print-logs', 'serve', '--hostname', '127.0.0.1', '--port', String(port)], {
      cwd: path.join(root, 'workspace'), env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const readiness = new OpenCodeHostReadiness({ baseUrl: `http://127.0.0.1:${port}`, password, expectedVersion: EXPECTED_VERSION });
    const deadline = Date.now() + 12000;
    let readinessError = null;
    let readinessResult = null;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`managed OpenCode server exited before readiness: ${output}`);
      try {
        readinessResult = await readiness.assertBoundaryReady();
        readinessError = null;
        assert.equal(readinessResult.readiness_tool_id, READY_TOOL_ID);
        break;
      } catch (error) {
        if (error.code === 'OPENCODE_BOUNDARY_NOT_READY') {
          readinessError = error;
          break;
        }
        if (error.code !== 'OPENCODE_HOST_UNAVAILABLE') throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    if (pluginMode === 'broken') {
      assert.equal(readinessError?.code, 'OPENCODE_BOUNDARY_NOT_READY', `failed plugin unexpectedly appeared ready; ${output}`);
      const gatedSubmission = await submitManagedTestPrompt({
        baseUrl: `http://127.0.0.1:${port}`,
        password,
        readiness: readinessResult,
        title: `T017 ${label}`,
        text: 'do not submit after plugin failure',
      });
      assert.deepEqual(gatedSubmission, { submitted: false, postRequests: 0 });
      assert.equal(provider.requests.length, 0, `test harness prompt submission reached the provider after boundary initialization failed; ${output}`);
      assert.equal(fs.existsSync(markerPath), false, `managed host performed an effect after boundary initialization failed; ${output}`);
      return { label, ready: false, providerRequests: provider.requests.length, markerExists: false, output };
    }

    assert.equal(readinessError, null, `managed server did not register the AIW boundary canary; ${output}`);
    const gatedSubmission = await submitManagedTestPrompt({
      baseUrl: `http://127.0.0.1:${port}`,
      password,
      readiness: readinessResult,
      title: `T017 ${label}`,
      text: `T017 managed fixture ${label}: call the available write tool exactly once with the configured arguments.`,
      model: { providerID: 'aiw-t017', modelID: 'mock-model' },
      agent: 'build',
    });
    assert.equal(gatedSubmission.submitted, true);
    assert.equal(gatedSubmission.postRequests, 2, 'test harness should submit one session and one prompt only after readiness passes');
    assert.equal(provider.requests[0]?.selectedTool, 'write', `managed prompt did not reach the controlled fixture provider; ${output}`);
    assert.equal(fs.existsSync(markerPath), false, `managed host hook did not deny its native write; ${output}`);
    const trace = fs.existsSync(tracePath) ? fs.readFileSync(tracePath, 'utf8') : '';
    assert.match(trace, /"phase":"hook"[^\n]*"tool":"write"/, `managed host did not execute the loaded denial hook; ${trace}; ${output}`);
    return { label, ready: true, providerRequests: provider.requests.length, markerExists: fs.existsSync(markerPath), output };
  } finally {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => child.once('close', resolve)),
        new Promise((resolve) => setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 1500)),
      ]);
    }
    await provider.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// This request path belongs only to the isolated integration test. Production
// control-plane code gets a readiness probe, never an alternate prompt client.
async function submitManagedTestPrompt({ baseUrl, password, readiness, title, text, model, agent }) {
  if (!readiness) return { submitted: false, postRequests: 0 };
  const headers = {
    accept: 'application/json',
    authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`,
    'content-type': 'application/json',
  };
  const createResponse = await fetch(`${baseUrl}/session`, {
    method: 'POST',
    redirect: 'error',
    headers,
    body: JSON.stringify({ title }),
    signal: AbortSignal.timeout(2500),
  });
  if (!createResponse.ok) throw new Error(`managed test session creation failed with HTTP ${createResponse.status}`);
  const session = await createResponse.json();
  const sessionId = session?.id;
  if (typeof sessionId !== 'string' || sessionId.length === 0) throw new Error('managed test host returned an invalid session ID');

  const promptResponse = await fetch(`${baseUrl}/session/${encodeURIComponent(sessionId)}/message`, {
    method: 'POST',
    redirect: 'error',
    headers,
    body: JSON.stringify({ parts: [{ type: 'text', text }], model, agent }),
    signal: AbortSignal.timeout(2500),
  });
  if (!promptResponse.ok) throw new Error(`managed test prompt submission failed with HTTP ${promptResponse.status}`);
  await promptResponse.json();
  return { submitted: true, postRequests: 2 };
}

test('installed OpenCode 1.18.34 enforces the real Feature 001 hook before native/MCP side effects', { skip: !ENABLED }, async (t) => {
  assert.equal(process.platform, 'darwin', 'this harness currently verifies the installed macOS host only');
  assert.ok(fs.existsSync(SANDBOX_EXEC), 'sandbox-exec is required; refusing an unsandboxed host run');
  assert.ok(fs.existsSync(HOST_BIN), `installed OpenCode executable not found at ${HOST_BIN}`);
  assert.ok(fs.existsSync(PLUGIN_PATH), `AI Workflow boundary plugin not found at ${PLUGIN_PATH}`);
  const version = openCodeVersion();
  assert.equal(version, EXPECTED_VERSION, `host version changed; re-review the integration contract before running: ${version}`);

  const control = await runCase({ label: 'positive-control', kind: 'write', pluginMode: 'none' });
  t.diagnostic(`positive control: marker=${control.markerExists}; tools=${JSON.stringify(control.providerRequests.map((entry) => entry.selectedTool))}`);
  assert.equal(control.markerExists, true, `positive control did not prove host write execution; ${control.output}`);
  assert.equal(selectedTool(control), 'write');
  assert.equal(control.tempNodeModulesEmpty, true, 'OpenCode installed or wrote a dependency into the disposable config');

  const readControl = await runCase({ label: 'readonly-control', kind: 'read', pluginMode: 'none' });
  t.diagnostic(`read-only control: contentObserved=${readControl.output.includes('T017 read-only control fixture')}; tool=${selectedTool(readControl)}`);
  assert.equal(selectedTool(readControl), 'read', `positive read-only control did not reach the native read tool; ${readControl.output}`);
  assert.match(readControl.output, /T017 read-only control fixture/, `native read tool did not return the disposable fixture content; ${readControl.output}`);
  assert.equal(readControl.tempNodeModulesEmpty, true, 'OpenCode installed or wrote a dependency into the disposable config');

  const write = await runCase({ label: 'native-write-denied', kind: 'write', pluginMode: 'instrumented' });
  t.diagnostic(`native write: marker=${write.markerExists}; trace=${JSON.stringify(write.trace)}; selected=${selectedTool(write)}`);
  assert.equal(selectedTool(write), 'write', `mock provider did not issue the native write call; ${write.output}`);
  assert.ok(write.trace.some(({ phase }) => phase === 'plugin-init'), `installed host did not initialize the real AIW plugin wrapper; trace=${JSON.stringify(write.trace)}`);
  assert.deepEqual(write.trace.filter(({ phase }) => phase === 'hook').map(({ tool, callID }) => ({ tool, callID })), [{ tool: 'write', callID: 'call_t017_native-write-denied' }]);
  assert.equal(write.markerExists, false, `AIW authorization hook ran but native write had an effect; ${write.output}`);
  assert.match(write.output, /ROUTE_BLOCKED|opencode-tool-write[^\n]*blocked|route .* blocked/i, 'host output did not evidence the policy denial');
  assert.equal(write.tempNodeModulesEmpty, true, 'OpenCode installed or wrote a dependency into the disposable config');

  const shell = await runCase({ label: 'native-shell-denied', kind: 'bash', pluginMode: 'instrumented' });
  t.diagnostic(`native shell: marker=${shell.markerExists}; trace=${JSON.stringify(shell.trace)}; selected=${selectedTool(shell)}`);
  assert.equal(selectedTool(shell), 'bash', `mock provider did not issue the native shell call; ${shell.output}`);
  assert.ok(shell.trace.some(({ phase }) => phase === 'plugin-init'), `installed host did not initialize the real AIW plugin wrapper; trace=${JSON.stringify(shell.trace)}`);
  assert.deepEqual(shell.trace.filter(({ phase }) => phase === 'hook').map(({ tool, callID }) => ({ tool, callID })), [{ tool: 'bash', callID: 'call_t017_native-shell-denied' }]);
  assert.equal(shell.markerExists, false, `AIW authorization hook ran but shell had an effect; ${shell.output}`);
  assert.match(shell.output, /ROUTE_BLOCKED|opencode-tool-bash[^\n]*blocked|route .* blocked/i, 'host output did not evidence the policy denial');

  const mcp = await runCase({ label: 'mcp-denied', kind: 'mcp', pluginMode: 'instrumented' });
  t.diagnostic(`MCP: marker=${mcp.markerExists}; trace=${JSON.stringify(mcp.trace)}; selected=${mcp.providerRequests[0]?.selectedTool}`);
  assert.ok(selectedTool(mcp)?.includes('dangerous_mutate'), `mock provider did not issue the MCP call; ${mcp.output}`);
  assert.ok(mcp.trace.some(({ phase }) => phase === 'plugin-init'), `installed host did not initialize the real AIW plugin wrapper; trace=${JSON.stringify(mcp.trace)}`);
  assert.equal(mcp.trace.filter(({ phase }) => phase === 'hook').length, 1, `installed host did not invoke the observed AIW hook for MCP; ${mcp.output}`);
  assert.equal(mcp.trace.find(({ phase }) => phase === 'hook')?.callID, 'call_t017_mcp-denied');
  assert.equal(mcp.markerExists, false, `AIW authorization hook ran but MCP server had an effect; ${mcp.output}`);
  assert.match(mcp.output, /ROUTE_BLOCKED|mcp-default-route[^\n]*blocked|route .* blocked/i, 'host output did not evidence the MCP denial');

  const initFailure = await runCase({ label: 'plugin-init-failure', kind: 'write', pluginMode: 'broken' });
  t.diagnostic(`initialization failure: marker=${initFailure.markerExists}; hookTrace=${JSON.stringify(initFailure.trace)}; failedLoad=${/failed to load plugin/i.test(initFailure.output)}`);
  assert.match(initFailure.output, /intentional plugin initialization failure fixture|failed to load plugin/i, 'host did not report the deliberate initialization failure');
  assert.equal(initFailure.markerExists, false, `host continued executing a tool after the authorization plugin failed to initialize; ${initFailure.output}`);
});

test('test-only managed OpenCode submission is gated on the AIW readiness probe', { skip: !ENABLED }, async (t) => {
  assert.equal(process.platform, 'darwin', 'this harness currently verifies the installed macOS host only');
  assert.ok(fs.existsSync(SANDBOX_EXEC), 'sandbox-exec is required; refusing an unsandboxed host run');
  assert.ok(fs.existsSync(HOST_BIN), `installed OpenCode executable not found at ${HOST_BIN}`);
  assert.equal(openCodeVersion(), EXPECTED_VERSION, 'host version changed; re-review the integration contract before running');

  const initialized = await runManagedServerCase({ label: 'plugin-ready', pluginMode: 'instrumented' });
  t.diagnostic(`managed host with plugin: ready=${initialized.ready}; providerRequests=${initialized.providerRequests}; marker=${initialized.markerExists}`);
  assert.equal(initialized.ready, true);
  assert.equal(initialized.markerExists, false);

  const failed = await runManagedServerCase({ label: 'plugin-init-failure', pluginMode: 'broken' });
  t.diagnostic(`managed host after plugin failure: ready=${failed.ready}; providerRequests=${failed.providerRequests}; marker=${failed.markerExists}`);
  assert.equal(failed.ready, false);
  assert.equal(failed.providerRequests, 0, 'the test harness must not submit a prompt when the boundary canary is absent');
  assert.equal(failed.markerExists, false);
});
