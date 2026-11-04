'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { fixture } = require('./invocation-journal');
const { makeProvider } = require('./memory-dynamo');
const trust = require('../trust-fixture');
const reducer = require('../../../scripts/control-plane/run-reducer');
const { canonical, compileWorkflow } = require('../../../scripts/control-plane/compiler');

const GIT = process.platform === 'win32' ? null : fs.realpathSync('/usr/bin/git');
const gitSha256 = GIT && crypto.createHash('sha256').update(fs.readFileSync(GIT)).digest('hex');

async function managedSourceContext(t, { hostImageDigest = `sha256:${'b'.repeat(64)}`, model = 'provider/model', runtime = 'codex', content = 'approved immutable source fact\n' } = {}) {
  const f = fixture(t, { initialize: false });
  const previousState = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = f.root;
  t.after(() => { if (previousState === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT; else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousState; });
  const repositoryRoot = path.join(f.root, 'source');
  const outputRoot = path.join(f.root, 'broker-output');
  fs.mkdirSync(repositoryRoot, { mode: 0o700 }); fs.mkdirSync(outputRoot, { mode: 0o700 });
  fs.mkdirSync(path.join(repositoryRoot, 'docs'));
  fs.writeFileSync(path.join(repositoryRoot, 'docs/input.txt'), content);
  fs.writeFileSync(path.join(repositoryRoot, 'outside.txt'), 'ungranted disposable source\n');
  const git = (...args) => execFileSync(GIT, ['-C', repositoryRoot, ...args], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin',
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' },
    timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '--quiet'); git('add', '.'); git('-c', 'user.name=AIW Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'Disposable managed-source fixture');
  const sourceSha = git('rev-parse', 'HEAD');
  f.workflow.source_sha = sourceSha;
  f.workflow.tasks[0].paths = ['docs/']; f.grant.paths = ['docs/'];
  f.workflow.tasks[0].model_id = model; f.workflow.tasks[0].runtime_id = runtime;
  Object.assign(f.grant, { source_sha: sourceSha, model_id: model, runtime_id: runtime });
  trust.signedGrant(f.grant);
  const pem = fs.readFileSync(process.env.AIW_CONTROL_PLANE_SIGNING_KEY_FILE);
  const publicPem = JSON.parse(fs.readFileSync(trust.trustPath)).keys[trust.keyId].public_key;
  function sign(evidence) {
    const { signature, ...body } = evidence;
    return { ...body, signature: crypto.sign(null, Buffer.from(canonical(body)), pem).toString('base64') };
  }
  const { db, provider } = makeProvider({ anchorSigner: { issuer_key_id: trust.keyId, async issue(binding) {
    return sign({ contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: `JHA-${crypto.randomBytes(8).toString('hex')}`,
      ...binding, authority_id: 'dynamodb-control-state', issuer_key_id: trust.keyId, recorded_at: new Date().toISOString() });
  } } });
  const deniedKinds = new Set();
  const verifier = { provider_id: 'controlled-managed-fixture', async verify({ kind, evidence }) {
    let valid = false;
    if (!deniedKinds.has(kind)) {
      if (kind === 'consumption') valid = [...(db.tables.get('aiw-test-consumptions')?.values() || [])].some((row) => canonical(row.record) === canonical(evidence));
      else {
        const { signature, ...body } = evidence;
        valid = evidence.issuer_key_id === trust.keyId && crypto.verify(null, Buffer.from(canonical(body)), publicPem, Buffer.from(signature, 'base64'));
      }
    }
    return { verified: valid, provider_id: 'controlled-managed-fixture', verification_id: 'controlled-local-proof', verified_at: new Date().toISOString() };
  } };
  const context = { provider, verifier, run_id: f.grant.run_id };
  const binding = { run_id: f.grant.run_id, task_id: f.grant.task_id, grant_id: f.grant.grant_id, route_id: 'aiw-run-opencode',
    adapter_id: 'managed-source-read', host_image_digest: hostImageDigest, runtime_instance_id: 'controlled-host-instance' };
  const issued_at = new Date(Date.now() - 1000).toISOString(); const expires_at = f.grant.expires_at;
  const common = { contract_version: '1.0.0', issuer_key_id: trust.keyId, run_id: f.grant.run_id, task_id: f.grant.task_id,
    execution_id: f.grant.agent_identity.execution_id, source_sha: sourceSha, issued_at, expires_at, nonce: crypto.randomBytes(16).toString('hex') };
  const hostEvidence = {
    launcher: sign({ ...common, contract_type: 'launcher-attestation', attestation_id: 'LAT-1111111111111111', issuer_id: 'controlled-launcher',
      agent_id: 'planner', agent_role: f.grant.agent_identity.role, workflow_hash: compileWorkflow(f.workflow).workflow_hash }),
    modelRuntime: sign({ ...common, contract_type: 'model-runtime-attestation', attestation_id: 'MRA-2222222222222222', issuer_id: 'controlled-host',
      model_id: model, provider_id: model.split('/')[0], runtime_id: runtime, runtime_instance_id: binding.runtime_instance_id,
      runtime_image_digest: hostImageDigest, capabilities: ['read'] }),
    adapter: sign({ contract_type: 'adapter-registration', contract_version: '1.0.0', registration_id: 'ADR-3333333333333333',
      adapter_id: binding.adapter_id, adapter_version: '0.1.0', publisher_id: 'controlled-fixture', image_digest: hostImageDigest,
      tools: ['read'], sandbox_profile: 'controlled-test-capsule', workspace_policy: 'immutable-source-only', issued_at, expires_at, issuer_key_id: trust.keyId }),
  };
  async function append(type, payload, actor = 'control-plane-dispatcher', extra = {}) {
    const state = reducer.replayEvents(f.journal);
    const event = reducer.createEvent({ run_id: f.grant.run_id, task_id: f.grant.task_id, grant_id: f.grant.grant_id,
      event_type: type, payload, actor_id: actor, sequence: state.events.length, previous_hash: state.events.at(-1)?.event_hash || null, ...extra });
    return reducer.appendEventProtected(f.journal, event, context);
  }
  await append('RUN_CREATED', { workflow: f.workflow }, undefined, { task_id: null, grant_id: null });
  await append('GRANT_ISSUED', { grant: f.grant }); await append('TASK_STARTED', {}, 'agent:planner');
  const options = { journalPath: f.journal, provider, verifier, repositoryRoot, outputRoot, gitBinary: GIT, gitSha256, binding, hostEvidence };
  return { ...f, db, context, options, deniedKinds, sign, git, sourceSha, outputRoot, repositoryRoot, append };
}

module.exports = { managedSourceContext, GIT, gitSha256 };
