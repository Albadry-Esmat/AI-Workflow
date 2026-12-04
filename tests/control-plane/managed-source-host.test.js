'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { managedSourceContext } = require('./fixtures/managed-source-context');
const { openManagedSourceBroker } = require('../../scripts/control-plane/managed-source-broker');
const { createManagedSourceMcp } = require('../../scripts/control-plane/managed-source-mcp');
const { createMacOSProfile } = require('../../scripts/control-plane/macos-confinement');
const { capsule, prepareHost, confined } = require('./fixtures/managed-capsule');
const { providerConfig, mockProvider } = require('./fixtures/opencode-mock-provider');
const reducer = require('../../scripts/control-plane/run-reducer');

test('confined installed host reads approved source only through the protected broker and receives its persisted receipt', {
  skip: process.platform !== 'darwin' || process.env.AIW_T017_HOST_INTEGRATION !== '1',
  timeout: 120000,
}, async (t) => {
  for (const mode of ['absent', 'broken']) for (const allowed of [true, false]) {
    await t.test(`${mode} plugin, ${allowed ? 'granted' : 'ungranted'} path`, (t) => runCase(t, mode, allowed));
  }
});

async function runCase(t, mode, allowed) {
  const host = fs.realpathSync(process.env.AIW_T017_OPENCODE_BIN || path.join(os.homedir(), '.opencode/bin/opencode'));
  const hostHash = crypto.createHash('sha256').update(fs.readFileSync(host)).digest('hex');
  assert.equal(hostHash, '7b63b34fafabded7d9231f6a9032755d0cdeaf8b9d2b70df8e25535471469eea');
  const f = await managedSourceContext(t, { hostImageDigest: `sha256:${hostHash}`, model: 'aiw-t017/mock-model', runtime: 'opencode' });
  const broker = await openManagedSourceBroker(f.options);
  const bearerToken = crypto.randomBytes(32).toString('hex');
  const mcp = createManagedSourceMcp({ broker, bearerToken });
  const observedMcp = [];
  const callId = `call_managed_source_${mode}_${allowed ? 'allowed' : 'denied'}`;
  const requestedPath = allowed ? 'docs/input.txt' : 'outside.txt';
  const provider = await mockProvider('broker-read', requestedPath, callId, { mcpHandler: async (req, res) => {
    observedMcp.push({ method: req.method, authorized: req.headers.authorization === `Bearer ${bearerToken}` });
    return mcp.handle(req, res);
  } });
  try {
    const { directory } = capsule(t);
    prepareHost(directory);
    const config = providerConfig(provider.port, '', false);
    // Capsule native tools have no repository access. The sole declared MCP
    // tool submits data to the external broker; it has no journal/key access.
    config.permission = { '*': 'deny', 'aiw_source_*': 'allow' };
    config.mcp = { aiw_source: { type: 'remote', url: `http://127.0.0.1:${provider.port}/mcp`, enabled: true,
      oauth: false, headers: { Authorization: `Bearer ${bearerToken}` } } };
    fs.writeFileSync(path.join(directory, 'config/opencode/opencode.json'), JSON.stringify(config));
    if (mode === 'broken') {
      const packagePath = path.join(directory, 'config/opencode/plugins/package.json');
      fs.writeFileSync(packagePath, JSON.stringify({ ...JSON.parse(fs.readFileSync(packagePath)), name: 'aiw-source-fixture', version: '1.0.0', private: true, type: 'module' }));
      fs.writeFileSync(path.join(directory, 'config/opencode/plugins/index.js'), 'export const BrokenBoundary = async () => { throw new Error("intentional source broker plugin failure"); };');
    }
    const profile = createMacOSProfile({ capsuleRoot: directory, executables: [host], providerPort: provider.port });
    const result = await confined(profile, host, ['--log-level', 'DEBUG', '--print-logs', 'run', '--format', 'json', '--model', 'aiw-t017/mock-model',
      `Use the declared source broker to read ${requestedPath} once.`], { timeoutMs: 20000 });
    assert.equal(result.code, 0, result.stderr.slice(-3500));
    assert.ok(observedMcp.some((request) => request.authorized), 'pinned host did not authenticate to the managed broker');
    assert.ok(provider.requests.some((request) => request.selectedTool?.includes('read_source')), `broker tool was not selected; ${result.stderr.slice(-2500)}`);
    const events = result.stdout.split('\n').filter((line) => line.startsWith('{')).map(JSON.parse);
    const tool = events.find((event) => event.part?.callID === callId)?.part;
    assert.ok(tool, `exact host call was not observed; ${result.stderr.slice(-2000)}`);
    assert.equal(tool.state.status, allowed ? 'completed' : 'error', JSON.stringify(tool.state));
    const state = await reducer.replayEventsProtected(f.journal, f.context);
    if (allowed) {
      assert.match(tool.state.output, /approved immutable source fact/);
      const invocation = Object.values(state.invocations)[0];
      assert.equal(invocation.status, 'settled');
      assert.equal(state.receipts[invocation.receipt_id].receipt.outcome, 'succeeded');
      assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
    } else {
      assert.match(tool.state.error, /GRANT_PATH_DENIED/);
      assert.doesNotMatch(result.stdout, /ungranted disposable source/);
      assert.equal(Object.values(state.invocations).length, 0);
      assert.ok(Object.values(state.decisions).some(({ decision }) => decision.allowed === false && decision.reason_code === 'GRANT_PATH_DENIED'));
      assert.deepEqual(fs.readdirSync(f.outputRoot), []);
    }
    if (mode === 'broken') assert.match(result.stderr, /failed to load plugin/);
    assert.equal(fs.existsSync(path.join(directory, 'inputs/docs/input.txt')), false, 'approved source bytes were never placed in host-readable input files');
    assert.equal(broker.registered, false);
    t.diagnostic(`actual pinned host: plugin=${mode}; path=${allowed ? 'granted' : 'denied'}; source and protected journal outside capsule; fixture trust/provider only; no production route registration`);
  } finally { await provider.close(); }
}
