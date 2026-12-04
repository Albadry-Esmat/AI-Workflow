// Fail-closed OpenCode tool boundary. No host-grant bridge is active yet, so
// every native and dynamically exposed MCP tool is denied before execution.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const routePolicy = require('../../scripts/control-plane/route-policy.js');

export const Feature001BoundaryPlugin = async () => ({
  // A readiness canary proves only that this plugin registered with the host.
  // It carries no authority and is itself denied by the same catch-all hook.
  tool: {
    aiw_boundary_ready: {
      description: 'AI Workflow boundary canary; invoking it grants no capability.',
      args: {},
      execute: async () => 'AI Workflow boundary plugin is loaded; authorization is not implied.',
    },
  },
  'tool.execute.before': async (input) => {
    routePolicy.assertOpenCodeToolBlocked(input?.tool);
  },
});
