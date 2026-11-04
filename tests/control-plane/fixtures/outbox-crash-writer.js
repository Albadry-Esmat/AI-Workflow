'use strict';
// Test-owned child. Its only remote peer is the parent's disposable provider.
const fs = require('node:fs');
const { createProtectedJournalOutbox } = require('../../../scripts/control-plane/protected-journal-outbox');
const routes = require('../../../scripts/control-plane/route-policy');
const [inputFile] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
const original = routes.resolveRoute;
routes.resolveRoute = (id) => id === 'aiw-run-opencode' ? { mode: 'governed', status: 'verified', authorization_path: ['feature-001-host-interposer'] } : original(id);
const provider = { provider_id: 'dynamodb-control-state', authority_id: 'dynamodb-control-state', issuer_key_id: 'fixture-ed25519' };
for (const method of ['readHead', 'appendAndAdvance', 'appendInvocation', 'readInvocation']) provider[method] = async (input) => {
  const response = await fetch(config.endpoint, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, input }), signal: AbortSignal.timeout(5000) });
  const result = await response.json();
  if (result.error) throw Object.assign(new Error(result.error), { code: result.error });
  if (config.mode === 'after-commit' && method === 'appendInvocation') process.kill(process.pid, 'SIGKILL');
  return result;
};
// The parent has the cryptographic fixture verifier. Child transport verification
// is intentionally a test stub; recovery is verified independently by the parent.
const verifier = { provider_id: 'child-fixture', async verify() { return { verified: true, provider_id: 'child-fixture', verification_id: 'child-local-transport', verified_at: new Date().toISOString() }; } };
if (config.mode === 'after-stage-link') {
  const link = fs.linkSync;
  fs.linkSync = function() { link.apply(fs, arguments); process.kill(process.pid, 'SIGKILL'); };
}
if (config.mode === 'torn') {
  const write = fs.writeSync;
  fs.writeSync = function(fd, buffer, offset, length, position) {
    if (Buffer.isBuffer(buffer) && fs.existsSync(config.journalPath) && fs.fstatSync(fd).ino === fs.statSync(config.journalPath).ino) {
      write.call(fs, fd, buffer, offset, Math.max(1, Math.floor(length / 2)), position);
      fs.fsyncSync(fd);
      process.kill(process.pid, 'SIGKILL');
    }
    return write.apply(fs, arguments);
  };
}
createProtectedJournalOutbox({ journalPath: config.journalPath, runId: config.event.run_id, provider, verifier }).append(config.event)
  .then(() => process.exitCode = 0, (error) => { process.stderr.write(`${error.code || 'CHILD_FAILED'}\n`); process.exitCode = 1; });
