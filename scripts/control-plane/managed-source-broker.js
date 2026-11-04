'use strict';

// Internal managed-host seam. No route or adapter is registered by this module.
// Its configured providers and filesystem roots belong to the trusted launcher;
// the host receives only call(), never these objects or signing/journal access.
const crypto = require('node:crypto');
const { TextDecoder } = require('node:util');
const reducer = require('./run-reducer');
const grants = require('./capability-broker');
const contracts = require('./trust-provider-contracts');
const routes = require('./route-policy');
const policy = require('../policy-gateway');
const { copyJson, isSafeRelativePath } = require('./task-data');
const { compileWorkflow } = require('./compiler');
const { createInvocationIntent, digest } = require('./invocation-intent');
const { createGitSourceReader } = require('./git-source-reader');
const { createBrokerArtifactStore } = require('./broker-artifact-store');
const managedSourceBrokers = new WeakSet();
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function live(evidence) {
  const now = Date.now();
  if (Date.parse(evidence.issued_at) > now || Date.parse(evidence.expires_at) <= now) fail('BROKER_ATTESTATION_EXPIRED', 'managed-host evidence is not current');
}

/** @req TASK-1031 TASK-1034 001:FR-002 001:FR-009 */
async function openManagedSourceBroker({ journalPath, provider, verifier, repositoryRoot, outputRoot,
  gitBinary, gitSha256, binding, hostEvidence } = {}) {
  binding = copyJson(binding); hostEvidence = copyJson(hostEvidence);
  if (!binding || !/^RUN-[a-f0-9]{12}$/.test(binding.run_id || '') || !/^[A-Z][A-Z0-9_-]{1,99}$/.test(binding.task_id || '')
      || !/^GRANT-[a-f0-9]{16}$/.test(binding.grant_id || '') || !/^[a-z0-9][a-z0-9-]{1,80}$/.test(binding.adapter_id || '')
      || !/^[a-z0-9][a-z0-9-]{1,120}$/.test(binding.route_id || '') || !/^sha256:[a-f0-9]{64}$/.test(binding.host_image_digest || '')
      || typeof binding.runtime_instance_id !== 'string' || !binding.runtime_instance_id || binding.runtime_instance_id.length > 200) {
    fail('BROKER_BINDING_INVALID', 'broker session requires exact run/task/grant/adapter/host bindings');
  }
  const context = { provider, verifier, run_id: binding.run_id };
  async function state() {
    const current = await reducer.replayEventsProtected(journalPath, context);
    const task = current.tasks[binding.task_id];
    const granted = current.grants[binding.grant_id];
    if (current.mode !== 'flow' || !task || !granted || granted.revoked || !granted.consumed || task.grant_id !== binding.grant_id) {
      fail('BROKER_RUN_BINDING_INVALID', 'managed source operation requires its persisted active Flow task and grant');
    }
    return { current, task, grant: granted.grant, granted };
  }
  async function verifyHost(snapshot) {
    const { current, grant } = snapshot;
    const route = routes.resolveRoute(binding.route_id);
    if (route.mode !== 'governed' || route.status !== 'verified' || !route.authorization_path.includes('feature-001-host-interposer')
        || route.adapter_id && route.adapter_id !== binding.adapter_id) fail('BROKER_ROUTE_UNVERIFIED', 'managed source operation requires a verified matching route');
    const execution = grant.agent_identity;
    const expected = { run_id: binding.run_id, task_id: binding.task_id, execution_id: execution.execution_id, source_sha: grant.source_sha };
    const launcher = await contracts.verifyEvidence({ verifier, kind: 'launcher', evidence: hostEvidence.launcher, expected: {
      ...expected, agent_id: execution.agent, agent_role: execution.role, workflow_hash: compileWorkflow(current.workflow).workflow_hash,
    } });
    const runtime = await contracts.verifyEvidence({ verifier, kind: 'modelRuntime', evidence: hostEvidence.modelRuntime, expected: {
      ...expected, model_id: grant.model_id, provider_id: grant.model_id.split('/')[0], runtime_id: grant.runtime_id,
      runtime_instance_id: binding.runtime_instance_id, runtime_image_digest: binding.host_image_digest,
    } });
    const adapter = await contracts.verifyEvidence({ verifier, kind: 'adapter', evidence: hostEvidence.adapter, expected: {
      adapter_id: binding.adapter_id, image_digest: binding.host_image_digest,
    } });
    for (const record of [launcher.evidence, runtime.evidence, adapter.evidence]) live(record);
    if (!runtime.evidence.capabilities.includes('read') || !adapter.evidence.tools.includes('read')) fail('BROKER_TOOL_UNREGISTERED', 'verified host and adapter must both declare the read capability');
    return runtime.evidence;
  }
  async function authorize(target) {
    const snapshot = await state();
    const runtime = await verifyHost(snapshot);
    grants.verifyGrant(snapshot.grant, { run_id: binding.run_id, task_id: binding.task_id, source_sha: runtime.source_sha,
      model_id: runtime.model_id, runtime_id: runtime.runtime_id, agentIdentity: snapshot.grant.agent_identity, tool: 'read', path: target });
    if (policy.check({ tool: 'read', path: target }).decision !== 'allow') fail('BROKER_POLICY_DENIED', 'source operation is denied by current policy');
    if (snapshot.current.status !== 'running' || snapshot.task.status !== 'running') fail('BROKER_TASK_NOT_RUNNING', 'broker operation requires a running task');
    return snapshot;
  }
  await verifyHost(await state());
  const source = createGitSourceReader({ repositoryRoot, gitBinary, gitSha256 });
  const outputs = createBrokerArtifactStore(outputRoot);

  async function append(type, payload) {
    const current = await reducer.replayEventsProtected(journalPath, context);
    const event = reducer.createEvent({ run_id: binding.run_id, task_id: binding.task_id, grant_id: binding.grant_id,
      sequence: current.events.length, previous_hash: current.events.at(-1)?.event_hash || null,
      event_type: type, actor_id: 'control-plane-dispatcher', payload });
    try { return await reducer.appendEventProtected(journalPath, event, context); }
    catch {
      // Retain this exact signed event for one bounded lost-acknowledgement
      // repair. Never reconstruct another event or repeat the source read.
      return reducer.appendEventProtected(journalPath, event, context);
    }
  }
  function decision(allowed, reason, tool, target) {
    return { contract_type: 'capability-decision', contract_version: '1.0.0', decision_id: `DECISION-${crypto.randomBytes(8).toString('hex')}`,
      grant_id: binding.grant_id, allowed, reason_code: reason, evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
      route_id: binding.route_id, tool, path: target };
  }
  async function auditDenial(error, tool, target) {
    const reason = /^[A-Z][A-Z0-9_.-]{1,79}$/.test(error.code || '') ? error.code : 'BROKER_REQUEST_DENIED';
    try { await append('CAPABILITY_DECIDED', { decision: decision(false, reason, tool, target) }); }
    catch { fail('BROKER_DENIAL_AUDIT_FAILED', 'broker denial could not be persisted; no operation was performed'); }
  }
  async function settle(intent, observed, startedAt) {
    const receipt = { contract_type: 'runtime-receipt', contract_version: '1.0.0', receipt_id: `RCPT-${crypto.randomBytes(8).toString('hex')}`,
      run_id: binding.run_id, task_id: binding.task_id, grant_id: binding.grant_id, decision_id: intent.decision_id,
      route_id: binding.route_id, adapter_id: binding.adapter_id, input_sha256: intent.invocation_id.slice(4),
      outcome: observed.outcome, started_at: startedAt, completed_at: new Date().toISOString(),
      tool_calls: [{ tool: 'read', path: intent.path, decision: 'allow' }], evidence_refs: observed.evidence_refs };
    // This is a tool operation receipt. Unknown model usage stays unknown; it
    // cannot authorize a recovery checkpoint or become a zero-cost model claim.
    await append('RUNTIME_RECEIPT_RECORDED', { receipt, invocation_id: intent.invocation_id });
    return receipt;
  }
  async function call(input) {
    let tool = 'unknown'; let target = ''; let args; let snapshot;
    const startedAt = new Date().toISOString();
    try {
      input = copyJson(input);
      if (!input || Object.keys(input).length !== 2 || !Object.hasOwn(input, 'tool') || !Object.hasOwn(input, 'arguments')) fail('BROKER_REQUEST_INVALID', 'broker accepts an exact tool and argument object');
      if (typeof input.tool === 'string' && /^[a-z][a-z0-9_-]{0,119}$/.test(input.tool)) tool = input.tool;
      if (tool !== 'read_source') fail('BROKER_TOOL_UNKNOWN', 'unregistered broker operation');
      args = input.arguments;
      if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== 1 || !Object.hasOwn(args, 'path')
          || !isSafeRelativePath(args.path) || args.path.endsWith('/') || args.path.length > 2048) fail('BROKER_ARGUMENTS_INVALID', 'source read accepts one safe relative file path');
      target = args.path; tool = 'read';
      snapshot = await authorize(target);
    } catch (error) { await auditDenial(error, tool, target); throw error; }

    const previous = snapshot.granted.invocation_id && snapshot.current.invocations[snapshot.granted.invocation_id];
    if (previous) {
      if (previous.intent.tool !== 'read' || previous.intent.path !== target || previous.intent.adapter_id !== binding.adapter_id
          || previous.intent.argument_sha256 !== digest(args)) {
        const error = Object.assign(new Error('grant is already bound to another exact operation'), { code: 'BROKER_GRANT_ALREADY_BOUND' });
        await auditDenial(error, tool, target); throw error;
      }
      if (previous.status === 'settled') return { output: outputs.read(previous.observation.output_sha256),
        receipt: snapshot.current.receipts[previous.receipt_id].receipt, replayed: true };
      // A duplicate request can read verified results, but can never repeat a
      // prepared/dispatched/uncertain operation after a restart or lost reply.
      fail('BROKER_RECONCILIATION_REQUIRED', 'unfinished invocation requires independent reconciliation before execution');
    }

    const allowed = decision(true, 'CAPABILITY_ALLOWED', tool, target);
    await append('CAPABILITY_DECIDED', { decision: allowed });
    const intent = createInvocationIntent({ grant: snapshot.grant, decision: allowed, adapterId: binding.adapter_id, toolArguments: args });
    await append('INVOCATION_PREPARED', { intent });
    await append('INVOCATION_DISPATCHED', { invocation_id: intent.invocation_id });
    let output; let outcome = 'succeeded';
    try {
      // Journal writes yield to other actors. Recheck all authority at the read
      // boundary; a grant alone cannot preserve a revoked runtime attestation.
      snapshot = await authorize(target);
      const result = source.read({ sourceSha: snapshot.grant.source_sha, relativePath: target });
      let content; let encoding;
      try { content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(result.content); encoding = 'utf8'; }
      catch { content = result.content.toString('base64'); encoding = 'base64'; }
      output = { source_sha: result.source_sha, path: result.path, blob_id: result.blob_id, content_sha256: result.content_sha256,
        byte_length: result.byte_length, encoding, content };
    } catch (error) {
      outcome = 'failed';
      output = { failure_code: /^[A-Z][A-Z0-9_.-]{1,79}$/.test(error.code || '') ? error.code : 'BROKER_READ_FAILED' };
    }
    let receipt;
    try {
      const stored = outputs.persist(output);
      const observation = { invocation_id: intent.invocation_id, outcome, output_sha256: stored.sha256, evidence_refs: [stored.reference] };
      await append('INVOCATION_OBSERVED', observation);
      receipt = await settle(intent, observation, startedAt);
    } catch {
      // A read may already have happened. Never return unreceipted content or
      // turn persistence failure into permission to repeat an external effect.
      fail('BROKER_OUTCOME_UNCONFIRMED', 'broker output/receipt persistence needs reconciliation');
    }
    // Saving an observation is not authority to release source bytes after a
    // revocation or expiry during the asynchronous persistence operations.
    try { await authorize(target); }
    catch (error) { await auditDenial(error, tool, target); throw error; }
    return { output, receipt, replayed: false };
  }
  const handle = Object.freeze({ call, registered: false });
  managedSourceBrokers.add(handle);
  return handle;
}

function isManagedSourceBroker(value) { return Boolean(value && managedSourceBrokers.has(value)); }
module.exports = { openManagedSourceBroker, isManagedSourceBroker };
