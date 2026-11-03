'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const ROOT = path.resolve(__dirname, '../..');
const CONTRACTS = path.join(ROOT, 'config/execution-contracts');
const FIXTURES = path.join(CONTRACTS, 'fixtures');
const validators = new Map();
function compile(schema) {
  const key = schema.$id || JSON.stringify(schema);
  if (!validators.has(key)) {
    const instance = new Ajv({ strict: false, allErrors: true });
    addFormats(instance);
    validators.set(key, instance.compile(schema));
  }
  return validators.get(key);
}

test('every registered execution contract has a valid schema and fixture', () => {
  const index = JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'index.json'), 'utf8'));
  const types = index.contracts.map((item) => item.contract_type);
  assert.equal(new Set(types).size, types.length, 'contract_type registrations must be unique');
  for (const item of index.contracts) {
    const schema = JSON.parse(fs.readFileSync(path.join(CONTRACTS, item.schema), 'utf8'));
    const fixture = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'valid', `${item.contract_type}.json`), 'utf8'));
    assert.equal(fixture.contract_type, item.contract_type);
    assert.equal(fixture.contract_version, item.contract_version);
    const validate = compile(schema);
    assert.equal(validate(fixture), true, `${item.contract_type}: ${JSON.stringify(validate.errors)}`);
    for (const legacy of item.legacy_versions || []) {
      const legacySchema = JSON.parse(fs.readFileSync(path.join(CONTRACTS, legacy.schema), 'utf8'));
      const legacyValidate = compile(legacySchema);
      const valid = JSON.parse(fs.readFileSync(path.join(FIXTURES, legacy.valid_fixture), 'utf8'));
      const invalid = JSON.parse(fs.readFileSync(path.join(FIXTURES, legacy.invalid_fixture), 'utf8'));
      assert.equal(valid.contract_version, legacy.contract_version);
      assert.equal(legacyValidate(valid), true);
      assert.equal(legacyValidate(invalid), false);
      assert.equal(validate(valid), false, 'legacy data must not silently acquire the latest contract version');
    }
  }

  const requiredEntities = [
    'compiled-workflow', 'run-event', 'task-lease', 'execution-grant', 'capability-decision',
    'runtime-receipt', 'recovery-decision', 'evidence-reference', 'route-disposition',
  ];
  for (const type of requiredEntities) assert.ok(types.includes(type), `missing required entity contract: ${type}`);
});

test('every invalid execution fixture is rejected by its registered schema', () => {
  const index = JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'index.json'), 'utf8'));
  const byType = new Map(index.contracts.map((item) => [item.contract_type, item]));
  const invalidDir = path.join(FIXTURES, 'invalid');
  for (const name of fs.readdirSync(invalidDir).filter((file) => file.endsWith('.json'))) {
    const type = name.slice(0, -'.json'.length);
    const registration = byType.get(type);
    assert.ok(registration, `invalid fixture has no registered schema: ${type}`);
    const schema = JSON.parse(fs.readFileSync(path.join(CONTRACTS, registration.schema), 'utf8'));
    const fixture = JSON.parse(fs.readFileSync(path.join(invalidDir, name), 'utf8'));
    const validate = compile(schema);
    assert.equal(validate(fixture), false, `invalid fixture unexpectedly accepted: ${type}`);
  }
});

test('control-plane contracts reject unknown fields and unsafe grants', () => {
  const grantSchema = JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'execution-grant.schema.json'), 'utf8'));
  const grant = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'valid', 'execution-grant.json'), 'utf8'));
  const validate = compile(grantSchema);
  assert.equal(validate({ ...grant, unexpected: true }), false);
  assert.equal(validate({ ...grant, single_use: false }), false);
});

test('route registry validates and covers configured runtime, dispatcher, and MCP routes', () => {
  const routeSchema = JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'route-disposition.schema.json'), 'utf8'));
  const validateRoute = compile(routeSchema);
  const registry = JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'control-plane', 'routes.json'), 'utf8'));
  const routeIds = registry.routes.map((route) => route.route_id);
  assert.equal(new Set(routeIds).size, routeIds.length, 'route ids must be unique');
  for (const route of registry.routes) assert.equal(validateRoute(route), true, `${route.route_id}: ${JSON.stringify(validateRoute.errors)}`);

  const byId = new Map(registry.routes.map((route) => [route.route_id, route]));
  assert.ok(byId.has('mcp-default-route'), 'unknown MCP tools must have a blocking sink route');
  for (const route of registry.routes) {
    if (route.mode === 'governed') assert.equal(route.status, 'verified', `${route.route_id} cannot be governed while unverified`);
    if (route.mode === 'blocked') assert.equal(route.status, 'blocked', `${route.route_id} blocking status must be explicit`);
  }
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/agent-runtime-catalog.json'), 'utf8'));
  for (const adapter of catalog.adapters) {
    const route = byId.get(`runtime-${adapter.id}`);
    assert.ok(route, `runtime catalog adapter lacks disposition: ${adapter.id}`);
    assert.equal(route.adapter_id, adapter.id);
  }

  const aiwRun = require('../../scripts/aiw-run');
  for (const adapterId of aiwRun.ADAPTER_IDS) assert.ok(byId.has(`aiw-run-${adapterId}`), `aiw run adapter lacks disposition: ${adapterId}`);
  const liveDispatch = require('../../scripts/live-dispatch');
  for (const adapterId of liveDispatch.RUNNER_IDS) assert.ok(byId.has(`live-dispatch-${adapterId}`), `live dispatcher lacks disposition: ${adapterId}`);
  const nativeReview = require('../../scripts/native-review');
  for (const adapterId of Object.keys(nativeReview.RUNNERS)) assert.ok(byId.has(`native-review-${adapterId}`), `native review lacks disposition: ${adapterId}`);

  const opencode = JSON.parse(fs.readFileSync(path.join(ROOT, 'opencode.json'), 'utf8'));
  for (const mcpId of Object.keys(opencode.mcp || {})) {
    const route = byId.get(`mcp-${mcpId}`);
    assert.ok(route, `configured MCP server lacks disposition: ${mcpId}`);
    assert.equal(route.mcp_server_id, mcpId);
    assert.equal(route.enabled, opencode.mcp[mcpId].enabled !== false);
  }

  for (const required of ['aiw-start', 'aiw-plan', 'aiw-run', 'aiw-workers', 'opencode-native-tools']) {
    assert.ok(byId.has(required), `missing required CLI/native route disposition: ${required}`);
  }
  for (const tool of ['bash', 'edit', 'write', 'apply-patch', 'read', 'grep', 'glob', 'list', 'task', 'skill', 'lsp', 'webfetch', 'websearch', 'question', 'todowrite', 'todoread']) {
    assert.ok(byId.has(`opencode-tool-${tool}`), `OpenCode native tool lacks disposition: ${tool}`);
  }
  for (const permission of ['external-directory', 'doom-loop']) assert.ok(byId.has(`opencode-permission-${permission}`), `OpenCode permission guard lacks disposition: ${permission}`);
  assert.ok(registry.unknown_route_mode === 'blocked');
  assert.ok(registry.unknown_mcp_tool_mode === 'blocked');
});
