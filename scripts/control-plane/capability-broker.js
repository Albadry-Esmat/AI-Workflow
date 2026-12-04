'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { withLock } = require('../file-lock');
const { compileWorkflow, canonical, MUTATING_TOOLS } = require('./compiler');
const identity = require('../execution-identity');
const trust = require('./trust-store');
const trustedExecution = require('./trusted-execution');

const ROOT = path.resolve(__dirname, '../..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/execution-grant.schema.json'), 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);
const DISPATCHER_PATH = path.join(__dirname, 'dispatcher.js');
const ISSUER_ID = 'control-plane-dispatcher';

function grantSigningPayload(grant) {
  const { issuer_signature, ...payload } = grant;
  return payload;
}

function deny(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function isSafeRelativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || path.isAbsolute(value) || /^[a-zA-Z]:/.test(value)) return false;
  if (/%(?:2e|2f|5c)/i.test(value)) return false;
  return !value.split('/').some((part) => part === '.' || part === '..');
}

function trustedIssuer(issuer) {
  const trusted = require.cache[DISPATCHER_PATH];
  if (!trusted || issuer !== trusted) deny('GRANT_ISSUER_UNTRUSTED', 'only the loaded control-plane dispatcher may issue grants');
}

function stateRoot() {
  return process.env.AIW_CONTROL_PLANE_STATE_ROOT || path.join(ROOT, '.opencode', 'state');
}

function consumptionPath() {
  return path.join(stateRoot(), 'control-plane', 'grant-consumptions.jsonl');
}

function approvalBinding(token) {
  return token ? crypto.createHash('sha256').update(String(token), 'utf8').digest('hex') : null;
}

function readConsumptions(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    const rows = fs.readFileSync(filePath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    const ids = new Set();
    for (const row of rows) {
      if (!row || typeof row.grant_id !== 'string' || typeof row.consumed_at !== 'string' || ids.has(row.grant_id)) {
        deny('GRANT_LEDGER_CORRUPT', 'grant consumption ledger has an invalid or duplicate record');
      }
      ids.add(row.grant_id);
    }
    return rows;
  } catch (error) {
    if (error.code === 'GRANT_LEDGER_CORRUPT') throw error;
    deny('GRANT_LEDGER_CORRUPT', `grant consumption ledger unreadable: ${error.message}`);
  }
}

// Private finalization step. It is reachable only after issueVerifiedGrant
// derives canonical facts from control state and verifies trusted evidence.
function issueCanonicalGrant(input) {
  if (Object.prototype.hasOwnProperty.call(input, 'now')) deny('GRANT_CLOCK_OVERRIDE_DENIED', 'grant issuance time is broker-controlled');
  const { issuer, runId, workflow, taskId, agentIdentity, modelResolution, runtimeStatus, approvalToken = null, approvalThreadId = null, ttlSeconds = 300 } = input;
  const now = Date.now();
  trustedIssuer(issuer);
  if (typeof runId !== 'string' || !/^RUN-[0-9a-f]{12}$/.test(runId)) deny('GRANT_RUN_INVALID', 'valid run id is required');
  const compiled = compileWorkflow(workflow);
  const task = compiled.workflow.tasks.find((entry) => entry.task_id === taskId);
  if (!task) deny('GRANT_TASK_UNKNOWN', `unknown task ${taskId}`);
  const delegationDepth = task.delegation_depth || 0;
  const maxDelegationDepth = task.max_delegation_depth ?? 3;
  if (delegationDepth > maxDelegationDepth || maxDelegationDepth > 3) deny('GRANT_DELEGATION_DEPTH_EXCEEDED', 'task delegation depth exceeds the enforced maximum of 3');
  let canonicalIdentity;
  try { canonicalIdentity = identity.validateAgentIdentity(agentIdentity); }
  catch (error) { deny('GRANT_IDENTITY_INVALID', error.message); }
  if (canonicalIdentity.agent !== task.agent_id) deny('GRANT_IDENTITY_MISMATCH', 'agent identity does not match the compiled task');
  if (!modelResolution || modelResolution.selected_model_id !== task.model_id || modelResolution.availability_verified !== true || !['resolved', 'fallback'].includes(modelResolution.resolution_result)) {
    deny('GRANT_MODEL_UNVERIFIED', 'exact task model must be selected and availability-verified before grant issuance');
  }
  if (!runtimeStatus || runtimeStatus.id !== task.runtime_id || runtimeStatus.installed !== true || runtimeStatus.authenticated !== true) {
    deny('GRANT_RUNTIME_UNAVAILABLE', 'task runtime must be installed and authenticated before grant issuance');
  }
  if (ttlSeconds < 1 || ttlSeconds > 600) deny('GRANT_TTL_INVALID', 'grant TTL must be between 1 and 600 seconds');

  const privileged = task.tools.filter((tool) => MUTATING_TOOLS.has(tool));
  if (!task.paths.every(isSafeRelativePath)) deny('GRANT_PATH_INVALID', 'grant paths must be safe relative workspace paths');
  let approvalRef = null;
  if (task.mutates || privileged.length > 0) {
    if (privileged.length !== 1 || task.tools.length !== 1 || task.paths.length !== 1) {
      deny('GRANT_MUTATION_SCOPE_TOO_BROAD', 'mutation grants require exactly one privileged tool and one exact path');
    }
    if (!approvalToken || !approvalThreadId) deny('GRANT_APPROVAL_REQUIRED', 'mutation grant requires a scoped single-use approval token');
    const approvals = require('../policy-approval');
    const result = approvals.validate(approvalThreadId, approvalToken, { tool: privileged[0], targetPath: task.paths[0] });
    if (!result.valid) deny('GRANT_APPROVAL_INVALID', result.reason);
    deny('GRANT_APPROVAL_UNAUTHENTICATED', 'claim-only policy approvals cannot authorize mutation grants; a trusted authenticated approval source is not configured');
  } else if (approvalToken || approvalThreadId) {
    deny('GRANT_UNEXPECTED_APPROVAL', 'read-only grants do not accept mutation approval tokens');
  }

  const grant = {
    contract_type: 'execution-grant',
    contract_version: '1.0.0',
    grant_id: `GRANT-${crypto.randomBytes(8).toString('hex')}`,
    run_id: runId,
    task_id: task.task_id,
    agent_identity: canonicalIdentity,
    source_sha: compiled.workflow.source_sha,
    model_id: task.model_id,
    runtime_id: task.runtime_id,
    tools: [...task.tools],
    paths: [...task.paths],
    approval_ref: approvalRef,
    issued_at: new Date(now).toISOString(),
    expires_at: new Date(now + ttlSeconds * 1000).toISOString(),
    lease: { expires_at: new Date(now + ttlSeconds * 1000).toISOString(), delegation_depth: delegationDepth, max_delegation_depth: maxDelegationDepth },
    single_use: true,
    issuer_id: ISSUER_ID,
    issuer_key_id: process.env.AIW_CONTROL_PLANE_SIGNING_KEY_ID || '',
    issuer_signature: '',
  };
  const signature = trust.sign(grantSigningPayload(grant), 'grant', ISSUER_ID);
  if (signature.key_id !== grant.issuer_key_id) deny('GRANT_SIGNING_KEY_MISMATCH', 'grant signing key does not match configured key id');
  grant.issuer_signature = signature.signature;
  if (!validate(grant)) deny('GRANT_SCHEMA_INVALID', `issued grant invalid: ${ajv.errors.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  return grant;
}

// R2 path: unlike the retained local-fixture compatibility helper above, this
// path derives workflow/task/identity from a control-plane state authority and
// accepts launcher/model/runtime facts only after external verification.
async function issueVerifiedGrant(input = {}) {
  const { issuer, runId, taskId, controlState, verifier, nonceStore, launcherAttestation, modelRuntimeAttestation, ttlSeconds } = input;
  trustedIssuer(issuer);
  if (!controlState || typeof controlState !== 'object' || typeof controlState.resolveRunTask !== 'function' || !controlState.provider_id) {
    deny('CONTROL_STATE_UNAVAILABLE', 'verified grant issuance requires a reducer-owned control-state provider');
  }
  let resolved;
  try { resolved = await controlState.resolveRunTask({ run_id: runId, task_id: taskId }); }
  catch (error) { if (error?.code) throw error; deny('CONTROL_STATE_UNAVAILABLE', 'control-state provider did not return task facts'); }
  if (!resolved || resolved.provider_id !== controlState.provider_id || !resolved.workflow || !resolved.agent_identity) {
    deny('CONTROL_STATE_UNAVAILABLE', 'control-state provider returned incomplete canonical task facts');
  }
  const compiled = compileWorkflow(resolved.workflow);
  const task = compiled.workflow.tasks.find((entry) => entry.task_id === taskId);
  if (!task) deny('GRANT_TASK_UNKNOWN', `unknown task ${taskId}`);
  let agentIdentity;
  try { agentIdentity = identity.validateAgentIdentity(resolved.agent_identity); }
  catch (error) { deny('GRANT_IDENTITY_INVALID', error.message); }
  await trustedExecution.verifyGrantProvenance({ verifier, nonceStore, launcher: launcherAttestation, modelRuntime: modelRuntimeAttestation,
    run_id: runId, task_id: taskId, task, workflow: compiled.workflow, agentIdentity });
  return issueCanonicalGrant({ issuer, runId, workflow: compiled.workflow, taskId, agentIdentity,
    modelResolution: { selected_model_id: task.model_id, availability_verified: true, resolution_result: 'resolved' },
    runtimeStatus: { id: task.runtime_id, installed: true, authenticated: true }, ttlSeconds });
}

function pathCovered(grantedPath, targetPath) {
  if (!isSafeRelativePath(grantedPath) || !isSafeRelativePath(targetPath)) return false;
  return targetPath === grantedPath || targetPath.startsWith(grantedPath.endsWith('/') ? grantedPath : `${grantedPath}/`);
}

function verifyGrant(grant, request, options = {}) {
  if (Object.prototype.hasOwnProperty.call(options, 'now')) deny('GRANT_CLOCK_OVERRIDE_DENIED', 'grant verification time is broker-controlled');
  const { approvalToken = null, approvalThreadId = null, checkConsumed = true } = options;
  const now = Date.now();
  if (!grant || !validate(grant)) deny('GRANT_SCHEMA_INVALID', `grant invalid: ${(ajv.errors || []).map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  if (grant.issuer_id !== ISSUER_ID) deny('GRANT_ISSUER_UNTRUSTED', 'grant issuer is not an authorized broker principal');
  trust.verify(grantSigningPayload(grant), grant.issuer_key_id, grant.issuer_signature, 'grant', grant.issuer_id);
  if (!request || typeof request !== 'object') deny('GRANT_REQUEST_INVALID', 'dispatch request is required');
  if (new Date(grant.expires_at).getTime() <= now) deny('GRANT_EXPIRED', 'grant expired');
  if (new Date(grant.lease.expires_at).getTime() <= now) deny('GRANT_LEASE_EXPIRED', 'task lease expired');
  if (new Date(grant.lease.expires_at).getTime() > new Date(grant.expires_at).getTime() || grant.lease.delegation_depth > grant.lease.max_delegation_depth || grant.lease.max_delegation_depth > 3) {
    deny('GRANT_LEASE_INVALID', 'task lease exceeds grant expiry or delegation-depth policy');
  }
  for (const field of ['run_id', 'task_id', 'source_sha', 'model_id', 'runtime_id']) {
    if (request[field] !== grant[field]) deny('GRANT_BINDING_MISMATCH', `${field} does not match grant`);
  }
  let requestIdentity;
  try { requestIdentity = identity.validateAgentIdentity(request.agentIdentity); }
  catch (error) { deny('GRANT_IDENTITY_MISMATCH', error.message); }
  if (canonical(requestIdentity) !== canonical(grant.agent_identity)) deny('GRANT_IDENTITY_MISMATCH', 'request identity does not exactly match the signed grant identity');
  if (!grant.tools.includes(request.tool)) deny('GRANT_TOOL_DENIED', `tool '${request.tool}' is outside grant`);
  if (!grant.paths.some((allowed) => pathCovered(allowed, request.path || ''))) deny('GRANT_PATH_DENIED', `path '${request.path || ''}' is outside grant`);
  if (grant.approval_ref) {
    deny('GRANT_APPROVAL_UNAUTHENTICATED', 'claim-only policy approvals cannot authorize mutation grants; a trusted authenticated approval source is not configured');
  } else if (MUTATING_TOOLS.has(request.tool)) {
    deny('GRANT_APPROVAL_REQUIRED', 'privileged tool requires an approval-bound grant');
  }
  if (checkConsumed && readConsumptions(consumptionPath()).some((entry) => entry.grant_id === grant.grant_id)) {
    deny('GRANT_ALREADY_CONSUMED', 'single-use grant has already been consumed');
  }
  return { allowed: true, grant_id: grant.grant_id, task_id: grant.task_id, tool: request.tool, path: request.path || '' };
}

function consumeGrant(grant, request, options = {}) {
  const filePath = consumptionPath();
  return withLock(filePath, () => {
    const existing = readConsumptions(filePath);
    verifyGrant(grant, request, { ...options, checkConsumed: false });
    if (existing.some((entry) => entry.grant_id === grant.grant_id)) deny('GRANT_ALREADY_CONSUMED', 'single-use grant has already been consumed');
    const record = { grant_id: grant.grant_id, run_id: grant.run_id, task_id: grant.task_id, consumed_at: new Date().toISOString() };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const fd = fs.openSync(filePath, 'a', 0o600);
    try { fs.writeSync(fd, `${JSON.stringify(record)}\n`, null, 'utf8'); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    return record;
  });
}

async function consumeGrantProtected(grant, request, { provider, verifier } = {}) {
  verifyGrant(grant, request, { checkConsumed: false });
  return require('./protected-state').consumeProtectedGrant({ provider, verifier, grant, request });
}

module.exports = { issueVerifiedGrant, verifyGrant, consumeGrant, consumeGrantProtected, consumptionPath, approvalBinding, pathCovered };
