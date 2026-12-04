'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const ROUTES_PATH = path.join(ROOT, 'config/execution-contracts/control-plane/routes.json');
const SAFE_READ_ONLY_TOOLS = new Set(['read', 'grep', 'glob', 'list', 'plan']);

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function loadRegistry() {
  let registry;
  try { registry = JSON.parse(fs.readFileSync(ROUTES_PATH, 'utf8')); }
  catch (error) { throw failure('ROUTE_REGISTRY_UNAVAILABLE', `route registry unavailable: ${error.message}`); }
  if (!registry || !Array.isArray(registry.routes) || registry.unknown_route_mode !== 'blocked' || registry.unknown_mcp_tool_mode !== 'blocked') {
    throw failure('ROUTE_REGISTRY_INVALID', 'route registry must enumerate routes and block unknown routes and MCP tools');
  }
  return registry;
}

function resolveRoute(routeId, registry = loadRegistry()) {
  const route = registry.routes.find((entry) => entry.route_id === routeId);
  if (!route) throw failure('ROUTE_UNCLASSIFIED', `route '${routeId}' has no explicit disposition; unknown routes are blocked`);
  return route;
}

function assertRouteInvocable(routeId, { tool = null } = {}) {
  const route = resolveRoute(routeId);
  if (route.mode === 'blocked' || route.status === 'blocked') {
    throw failure('ROUTE_BLOCKED', `route '${routeId}' is blocked: ${route.rationale}`);
  }
  if (route.mode === 'unmanaged-read-only') {
    if (route.status !== 'verified' || !SAFE_READ_ONLY_TOOLS.has(tool)) {
      throw failure('ROUTE_READ_ONLY_UNVERIFIED', `route '${routeId}' has no verified read-only execution for '${tool || 'unspecified tool'}'`);
    }
    return route;
  }
  if (route.mode === 'governed'
      && route.status === 'verified'
      && route.authorization_path.includes('feature-001-host-interposer')) {
    throw failure('GOVERNED_BOUNDARY_CONTEXT_REQUIRED', `route '${routeId}' requires a live capability decision and receipt from the host interposer`);
  }
  throw failure('ROUTE_DISPOSITION_INVALID', `route '${routeId}' is not eligible for execution`);
}

function routeForOpenCodeTool(tool) {
  const known = new Set(['bash', 'edit', 'write', 'read', 'grep', 'glob', 'list', 'task', 'skill', 'lsp', 'webfetch', 'websearch', 'question', 'todowrite', 'todoread']);
  if (typeof tool === 'string' && known.has(tool)) return `opencode-tool-${tool === 'apply_patch' ? 'apply-patch' : tool}`;
  if (tool === 'apply_patch') return 'opencode-tool-apply-patch';
  return 'mcp-default-route';
}

function assertOpenCodeToolBlocked(tool) {
  return assertRouteInvocable(routeForOpenCodeTool(tool), { tool });
}

if (require.main === module) {
  const [, , action, routeId, tool] = process.argv;
  if (action !== 'assert' || !routeId) {
    console.error('Usage: node scripts/control-plane/route-policy.js assert <route-id> [tool]');
    process.exitCode = 2;
  } else {
    try { assertRouteInvocable(routeId, { tool }); }
    catch (error) { console.error(`${error.code}: ${error.message}`); process.exitCode = 1; }
  }
}

module.exports = { assertRouteInvocable, assertOpenCodeToolBlocked, resolveRoute, routeForOpenCodeTool, loadRegistry };
