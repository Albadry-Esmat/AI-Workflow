'use strict';

// Test-owned producer. Only the parent's disposable loopback state provider is
// contacted. It kills itself at the published observation, not on a timer.
const fs = require('node:fs');
const path = require('node:path');
const routes = require('../../../scripts/control-plane/route-policy');
const { openManagedSourceBroker } = require('../../../scripts/control-plane/managed-source-broker');
const config = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const resolve = routes.resolveRoute;
routes.resolveRoute = (id) => id === 'aiw-run-opencode'
  ? { mode: 'governed', status: 'verified', authorization_path: ['feature-001-host-interposer'] } : resolve(id);
const provider = { provider_id: 'dynamodb-control-state', authority_id: 'dynamodb-control-state', issuer_key_id: 'fixture-ed25519' };
for (const method of ['readHead', 'appendAndAdvance', 'appendInvocation', 'readInvocation']) provider[method] = async (input) => {
  const response = await fetch(config.endpoint, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, input }), signal: AbortSignal.timeout(5000) });
  const result = await response.json();
  if (result.error) throw Object.assign(new Error(result.error), { code: result.error });
  return result;
};
// Parent independently verifies actual signatures and all protected state.
const verifier = { provider_id: 'child-fixture', async verify() { return { verified: true, provider_id: 'child-fixture',
  verification_id: 'child-local-transport', verified_at: new Date().toISOString() }; } };
const link = fs.linkSync;
fs.linkSync = function(source, destination) {
  link.apply(fs, arguments);
  if (path.dirname(destination) === fs.realpathSync(`${config.options.journalPath}.pending`) && JSON.parse(fs.readFileSync(source, 'utf8')).event_type === 'INVOCATION_OBSERVED') process.kill(process.pid, 'SIGKILL');
};
openManagedSourceBroker({ ...config.options, provider, verifier })
  .then((broker) => broker.call({ tool: 'read_source', arguments: { path: 'docs/input.txt' } }))
  .then(() => { process.stderr.write('EXPECTED_FAULT_NOT_REACHED\n'); process.exitCode = 1; },
    (error) => { process.stderr.write(`${error.code || 'CHILD_FAILED'}\n`); process.exitCode = 1; });
