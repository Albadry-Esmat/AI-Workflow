'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { withLock } = require('../file-lock');
const { compileWorkflow, canonical, MUTATING_TOOLS } = require('./compiler');
const trust = require('./trust-store');
const invocation = require('./invocation-intent');
const { copyJson } = require('./task-data');

const ROOT = path.resolve(__dirname, '../..');
function loadSchema(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts', name), 'utf8'));
}
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validateEvent = ajv.compile(loadSchema('run-event.schema.json'));
const validateLegacyEvent = ajv.compile(loadSchema('run-event-v1.schema.json'));
const validateInvocationEvent = ajv.compile(loadSchema('run-event-v1.1.schema.json'));
const validateGrant = ajv.compile(loadSchema('execution-grant.schema.json'));
const validateCapabilityDecision = ajv.compile(loadSchema('capability-decision.schema.json'));
const validateRuntimeReceipt = ajv.compile(loadSchema('runtime-receipt.schema.json'));
const validateRouteDisposition = ajv.compile(loadSchema('route-disposition.schema.json'));
const GRANT_ISSUER_ID = 'control-plane-dispatcher';
const MAX_EVENT_CLOCK_SKEW_MS = 5 * 60 * 1000;
const NORMAL_CORRELATION_PATTERN = /^NORM-[0-9a-f]{16}$/;
const CONTROL_PLANE_EVENT_TYPES = new Set([
  'RUN_CREATED', 'NORMAL_TASK_SUBMITTED', 'GRANT_ISSUED', 'GRANT_REVOKED', 'TASK_QUEUED', 'GATE_REQUESTED',
  'RETRY_SCHEDULED', 'RECOVERY_DECIDED', 'CAPABILITY_DECIDED', 'RUNTIME_RECEIPT_RECORDED',
  'ROUTE_DISPOSITION_RECORDED', 'RUN_COMPLETED', 'RUN_FAILED', 'RUN_BLOCKED', 'RUN_CANCELLED',
  'INVOCATION_PREPARED', 'INVOCATION_DISPATCHED', 'INVOCATION_ABORTED', 'INVOCATION_UNCERTAIN', 'INVOCATION_OBSERVED',
  'INVOCATION_RECONCILED',
]);

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function hashEvent(event) {
  const { event_hash, ...body } = event;
  return crypto.createHash('sha256').update(canonical(body), 'utf8').digest('hex');
}

function eventSigningPayload(event) {
  const { event_hash, producer_signature, ...body } = event;
  return body;
}

function gateSubjectHash(runId, workflow, taskId, gateId) {
  return crypto.createHash('sha256').update(canonical({ run_id: runId, source_sha: workflow.source_sha, task_id: taskId, gate_id: gateId }), 'utf8').digest('hex');
}

function createEvent({ run_id, sequence, event_type, actor_id, task_id = null, grant_id = null, payload = {}, previous_hash = null, occurred_at = new Date().toISOString(), event_id = `EVT-${crypto.randomBytes(8).toString('hex')}` }) {
  payload = copyJson(payload);
  const event = {
    contract_type: 'run-event', contract_version: '1.2.0', event_id, run_id, sequence,
    event_type, occurred_at, actor_id, task_id, grant_id, payload, previous_hash,
    producer_key_id: process.env.AIW_CONTROL_PLANE_SIGNING_KEY_ID || '', producer_signature: '', event_hash: '',
  };
  const signature = trust.sign(eventSigningPayload(event), 'event', actor_id, event_type);
  if (signature.key_id !== event.producer_key_id) throw failure('EVENT_SIGNING_KEY_MISMATCH', 'event signing key does not match configured key id');
  event.producer_signature = signature.signature;
  event.event_hash = hashEvent(event);
  return event;
}

function emptyState() {
  return { run_id: null, status: 'created', mode: null, workflow: null, normal_task: null, tasks: {}, grants: {}, gates: {}, decisions: {}, receipts: {}, invocations: {}, route_dispositions: {}, events: [] };
}

function requireSettledInvocations(state, taskId) {
  if (Object.values(state.invocations || {}).some((entry) => entry.intent.task_id === taskId && !['aborted', 'settled'].includes(entry.status))) {
    throw failure('INVOCATION_RECONCILIATION_REQUIRED', 'task has an unresolved invocation; do not repeat a possible effect');
  }
}

function requireSuccessfulInvocation(state, task, taskId) {
  const enrolled = Object.values(state.invocations || {}).some((entry) => entry.intent.task_id === taskId);
  if (!enrolled) return; // Explicit historical component behavior, never a host allow path.
  const id = state.grants[task.grant_id]?.invocation_id;
  const record = id && state.invocations[id];
  if (!record || record.status !== 'settled' || record.observation?.outcome !== 'succeeded'
      || state.receipts[record.receipt_id]?.receipt.outcome !== 'succeeded') {
    throw failure('TASK_SUCCESS_RECEIPT_REQUIRED', 'protocol-enrolled task success requires its current grant and exact settled successful receipt');
  }
}

function requireInvocationPayload(payload, keys) {
  if (!payload || Object.keys(payload).length !== keys.length || keys.some((key) => !Object.hasOwn(payload, key))) {
    throw failure('INVOCATION_PAYLOAD_INVALID', 'invocation event has missing or unknown fields');
  }
}

function invocationFor(state, event) {
  const id = event.payload?.invocation_id;
  const record = typeof id === 'string' && Object.hasOwn(state.invocations, id) ? state.invocations[id] : null;
  if (!record || record.intent.task_id !== event.task_id || record.intent.grant_id !== event.grant_id) {
    throw failure('INVOCATION_BINDING_MISMATCH', 'invocation event must match its recorded task and grant');
  }
  return record;
}

function requireCurrentInvocationLease(grant, event, replay) {
  const eventTime = Date.parse(event.occurred_at);
  const acceptedAt = replay ? eventTime : Date.now();
  if (!Number.isFinite(eventTime) || Date.parse(grant.issued_at) > eventTime
      || [grant.expires_at, grant.lease.expires_at].some((time) => Date.parse(time) <= eventTime || Date.parse(time) <= acceptedAt)) {
    throw failure('INVOCATION_LEASE_EXPIRED', 'invocation preparation/dispatch requires a current grant and lease');
  }
}

function taskFor(state, event) {
  const task = state.tasks[event.task_id];
  if (!task) throw failure('TASK_UNKNOWN', `unknown task ${event.task_id || '(none)'}`);
  return task;
}

function eventCorrelationId(payload) {
  const correlationId = payload?.correlation_id ?? null;
  if (correlationId !== null && (typeof correlationId !== 'string' || !NORMAL_CORRELATION_PATTERN.test(correlationId))) {
    throw failure('NORMAL_CORRELATION_INVALID', 'event Normal Task correlation id is malformed');
  }
  return correlationId;
}

function requireTaskActor(event, task) {
  const assignedPrincipal = `agent:${task.spec.agent_id}`;
  if (event.actor_id !== assignedPrincipal) {
    throw failure('TASK_ACTOR_MISMATCH', `event actor ${event.actor_id} is not the assigned agent for task ${event.task_id}`);
  }
}

function requireControlPlaneActor(event) {
  if (CONTROL_PLANE_EVENT_TYPES.has(event.event_type) && event.actor_id !== GRANT_ISSUER_ID) {
    throw failure('EVENT_ACTOR_ROLE_DENIED', `${event.event_type} requires the trusted ${GRANT_ISSUER_ID} principal`);
  }
  if (event.event_type === 'GATE_DENIED' && !event.actor_id.startsWith('human:')) {
    throw failure('EVENT_ACTOR_ROLE_DENIED', 'GATE_DENIED requires an authenticated human principal');
  }
}

function requireGateActor(event, record) {
  if (record.principal?.type !== 'human' || record.principal.authenticated !== true
      || event.actor_id !== `human:${record.principal.id}`) {
    throw failure('GATE_AUTHORIZATION_DENIED', 'gate event actor must match its authenticated human decision principal');
  }
}

function validateGateApproval(event, workflow, task, subjectHash, { consume }) {
  const payload = copyJson(event.payload || {});
  const expectedAction = `execution-gate:${event.task_id}`;
  const sod = {
    producers: [{ principal: { type: 'agent', id: task.spec.agent_id } }],
    reviewer: payload.review, gateRole: 'gatekeeper',
  };
  if (consume) {
    const decisions = require('../gate-decisions');
    const candidate = decisions.resolve(payload.decision_id, { gate_id: payload.gate_id, execution_id: payload.execution_id, subject_hash: subjectHash });
    if (candidate.valid) requireGateActor(event, candidate.record);
    const authorized = require('../require-gate-decision').requireGateDecision({
      decisionId: payload.decision_id, gateId: payload.gate_id, gateClass: 'completeness',
      action: expectedAction, subjectHash, subjectKind: 'artifact', executionId: payload.execution_id, sod,
      allowExactReplay: true,
    });
    requireGateActor(event, authorized.record);
    return;
  }
  const gd = require('../gate-decisions');
  const resolved = gd.resolve(payload.decision_id, { gate_id: payload.gate_id, execution_id: payload.execution_id, subject_hash: subjectHash });
  if (!resolved.valid || resolved.record.decision !== 'approve' || resolved.record.gate_class !== 'completeness' || resolved.record.subject_kind !== 'artifact' || !gd.authorizeForGate(resolved.record, 'completeness').allowed) {
    throw failure('GATE_AUTHORIZATION_DENIED', `gate decision is not valid during replay: ${resolved.reason || 'class, kind, decision, or principal mismatch'}`);
  }
  requireGateActor(event, resolved.record);
  const sodResult = require('../separation-of-duties').evaluate({
    subjectHash, producers: sod.producers, reviewer: sod.reviewer,
    gatePrincipal: resolved.record.principal, gateRole: sod.gateRole,
  });
  if (!sodResult.allowed) throw failure('GATE_AUTHORIZATION_DENIED', `separation of duties failed during replay: ${sodResult.codes.join(', ')}`);
  const gate = require('../require-gate-decision');
  try {
    const rows = fs.existsSync(gate.consumptionsPath())
      ? fs.readFileSync(gate.consumptionsPath(), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
    if (!rows.some((row) => row.decision_id === payload.decision_id && row.action === expectedAction && row.gate_id === payload.gate_id && row.consumed_by_execution === payload.execution_id)) {
      throw failure('GATE_DECISION_UNCONSUMED', 'approved gate event has no matching single-use consumption record');
    }
  } catch (error) {
    if (error.code) throw error;
    throw failure('GATE_AUTHORIZATION_DENIED', `gate decision consumption evidence unreadable: ${error.message}`);
  }
}

function reduceEvent(state, event, { consumeGovernance = true, replay = false, historicalPrefix } = {}) {
  if (state.run_id && event.run_id !== state.run_id) throw failure('EVENT_RUN_MISMATCH', 'event run id differs from journal run id');
  requireControlPlaneActor(event);
  const next = structuredClone(state);
  const payload = copyJson(event.payload || {});

  if (event.event_type === 'NORMAL_TASK_SUBMITTED') {
    const correlationId = eventCorrelationId(payload);
    const { route_id: routeId, tool, source_sha: sourceSha = null } = payload;
    if (state.run_id || event.sequence !== 0 || !event.task_id || !correlationId
        || typeof routeId !== 'string' || !/^[a-z0-9][a-z0-9-]{1,120}$/.test(routeId)
        || typeof tool !== 'string' || !tool || tool.length > 120
        || (sourceSha !== null && (typeof sourceSha !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sourceSha)))) {
      throw failure('NORMAL_TASK_SUBMISSION_INVALID', 'Normal Task submission must be the first event with a valid task, route, tool, source SHA, and correlation');
    }
    const expectedCorrelation = `NORM-${crypto.createHash('sha256').update(canonical({
      run_id: event.run_id, task_id: event.task_id, route_id: routeId, tool, source_sha: sourceSha,
    }), 'utf8').digest('hex').slice(0, 16)}`;
    if (correlationId !== expectedCorrelation) throw failure('NORMAL_CORRELATION_MISMATCH', 'Normal Task correlation does not match its canonical submission fields');
    next.run_id = event.run_id;
    next.status = 'running';
    next.mode = 'normal';
    next.normal_task = { task_id: event.task_id, route_id: routeId, tool, source_sha: sourceSha, correlation_id: correlationId };
    next.tasks[event.task_id] = {
      status: 'submitted', attempts: 0, tokens_used: 0, usage_complete: true,
      spec: { task_id: event.task_id, route_id: routeId, tool, source_sha: sourceSha },
      normal_correlation_id: correlationId,
    };
    return next;
  }

  if (event.event_type === 'RUN_CREATED') {
    if (state.run_id || event.sequence !== 0 || !payload.workflow) throw failure('RUN_CREATE_INVALID', 'RUN_CREATED must be the first event and include a workflow');
    const compiled = compileWorkflow(payload.workflow);
    if (payload.workflow_hash && payload.workflow_hash !== compiled.workflow_hash) throw failure('WORKFLOW_HASH_MISMATCH', 'workflow hash does not match the compiled definition');
    next.run_id = event.run_id;
    next.status = 'running';
    next.mode = 'flow';
    next.workflow = compiled.workflow;
    for (const spec of compiled.workflow.tasks) {
      next.tasks[spec.task_id] = { status: 'queued', attempts: 0, tokens_used: 0, usage_complete: true, spec };
    }
    return next;
  }

  if (!state.run_id) throw failure('RUN_NOT_CREATED', 'journal must begin with RUN_CREATED');
  if (state.mode === 'normal' && !['ROUTE_DISPOSITION_RECORDED', 'CAPABILITY_DECIDED', 'RUNTIME_RECEIPT_RECORDED'].includes(event.event_type)) {
    throw failure('NORMAL_FLOW_TRANSITION_DENIED', 'Normal Task journals cannot accept Flow scheduler, grant, gate, or recovery transitions');
  }
  if (['RUN_COMPLETED', 'RUN_FAILED', 'RUN_BLOCKED', 'RUN_CANCELLED'].includes(event.event_type) && state.status !== 'running') {
    throw failure('RUN_TERMINAL', `cannot transition terminal run from ${state.status}`);
  }

  switch (event.event_type) {
    case 'GRANT_ISSUED': {
      requireSettledInvocations(next, event.task_id);
      const grant = payload.grant;
      if (!grant || !validateGrant(grant)) throw failure('GRANT_INVALID', 'grant schema invalid');
      if (grant.issuer_id !== GRANT_ISSUER_ID) throw failure('GRANT_ISSUER_UNTRUSTED', 'grant issuer is not an authorized broker principal');
      const { issuer_signature, ...grantBody } = grant;
      trust.verify(grantBody, grant.issuer_key_id, issuer_signature, 'grant', grant.issuer_id);
      if (grant.run_id !== state.run_id || grant.task_id !== event.task_id) throw failure('GRANT_BINDING_MISMATCH', 'grant must bind this run and task');
      const task = taskFor(next, event);
      if (task.spec.mutates || grant.tools.some((tool) => MUTATING_TOOLS.has(tool))) {
        throw failure('TASK_GRANT_AUTHENTICATION_UNAVAILABLE', 'mutating grants cannot be recorded until reducer-verifiable authenticated approval evidence is available');
      }
      let canonicalIdentity;
      try { canonicalIdentity = require('../execution-identity').validateAgentIdentity(grant.agent_identity); }
      catch (error) { throw failure('GRANT_IDENTITY_INVALID', error.message); }
      if (canonicalIdentity.agent !== task.spec.agent_id || grant.model_id !== task.spec.model_id || grant.runtime_id !== task.spec.runtime_id || grant.source_sha !== next.workflow.source_sha) {
        throw failure('GRANT_TASK_BINDING_MISMATCH', 'grant identity/model/runtime/source SHA does not match compiled task');
      }
      if (task.spec.tools.some((tool) => !grant.tools.includes(tool)) || task.spec.paths.some((requested) => !grant.paths.some((allowed) => requested === allowed || requested.startsWith(allowed.endsWith('/') ? allowed : `${allowed}/`)))) {
        throw failure('GRANT_SCOPE_MISMATCH', 'grant does not cover the compiled task tool/path scope');
      }
      if (next.grants[grant.grant_id]) throw failure('GRANT_DUPLICATE', 'grant id already exists in run');
      next.grants[grant.grant_id] = { grant, consumed: false, revoked: false };
      break;
    }
    case 'GRANT_REVOKED': {
      const granted = next.grants[event.grant_id];
      if (!granted || granted.consumed) throw failure('GRANT_REVOKE_INVALID', 'grant is missing or already consumed');
      granted.revoked = true;
      break;
    }
    case 'GATE_REQUESTED': {
      taskFor(next, event);
      if (!payload.gate_id) throw failure('GATE_ID_REQUIRED', 'gate request requires gate_id');
      const key = `${event.task_id}:${payload.gate_id}`;
      if (next.gates[key] && next.gates[key] !== 'denied') throw failure('GATE_ALREADY_PENDING', `gate ${key} already requested`);
      next.gates[key] = 'pending';
      break;
    }
    case 'GATE_APPROVED':
    case 'GATE_DENIED': {
      taskFor(next, event);
      if (!payload.gate_id) throw failure('GATE_ID_REQUIRED', 'gate decision requires gate_id');
      const key = `${event.task_id}:${payload.gate_id}`;
      if (next.gates[key] !== 'pending') throw failure('GATE_NOT_PENDING', `gate ${key} has no pending request`);
      if (event.event_type === 'GATE_APPROVED') {
        if (!payload.decision_id || !payload.execution_id || !payload.review) {
          throw failure('GATE_AUTHORIZATION_REQUIRED', 'gate approval requires a single-use decision id, execution binding, and review evidence');
        }
        const task = taskFor(next, event);
        try {
          validateGateApproval(event, next.workflow, task, gateSubjectHash(event.run_id, next.workflow, event.task_id, payload.gate_id), { consume: consumeGovernance });
        } catch (error) {
          throw failure('GATE_AUTHORIZATION_DENIED', error.message);
        }
      }
      next.gates[key] = event.event_type === 'GATE_APPROVED' ? 'approved' : 'denied';
      break;
    }
    case 'TASK_QUEUED': {
      requireSettledInvocations(next, event.task_id);
      const task = taskFor(next, event);
      if (task.status !== 'failed' || task.retryable !== true) throw failure('TASK_QUEUE_INVALID', 'only retryable failed tasks may be queued');
      if (task.attempts >= (task.spec.max_attempts || 3)) throw failure('RETRY_EXHAUSTED', 'task retry limit exhausted');
      task.status = 'queued';
      break;
    }
    case 'TASK_STARTED': {
      requireSettledInvocations(next, event.task_id);
      const task = taskFor(next, event);
      requireTaskActor(event, task);
      if (state.workflow?.contract_version === '2.0.0') throw failure('WORKFLOW_DATAFLOW_RUNTIME_NOT_READY', 'v2 typed dataflow must be connected to accepted host receipts before tasks can start');
      if (task.status !== 'queued') throw failure('TASK_START_INVALID', `cannot start task from ${task.status}`);
      if (task.attempts >= (task.spec.max_attempts || 3)) throw failure('RETRY_EXHAUSTED', 'task retry limit exhausted');
      if (Number.isInteger(task.spec.token_limit) && task.tokens_used >= task.spec.token_limit) throw failure('TOKEN_BUDGET_EXHAUSTED', 'task token budget is exhausted');
      for (const dependency of task.spec.depends_on) {
        if (next.tasks[dependency]?.status !== 'succeeded') throw failure('TASK_DEPENDENCY_BLOCKED', `dependency ${dependency} has not succeeded`);
      }
      for (const gateId of task.spec.gate_ids || []) {
        if (next.gates[`${event.task_id}:${gateId}`] !== 'approved') throw failure('TASK_GATE_BLOCKED', `gate ${gateId} has not been approved`);
      }
      const grantState = event.grant_id && next.grants[event.grant_id];
      if (!grantState || grantState.consumed || grantState.revoked) throw failure('TASK_GRANT_REQUIRED', 'task start requires an available, unconsumed grant');
      const grant = grantState.grant;
      if (grant.task_id !== event.task_id || grant.model_id !== task.spec.model_id || grant.runtime_id !== task.spec.runtime_id || grant.agent_identity.agent !== task.spec.agent_id) {
        throw failure('TASK_GRANT_BINDING_MISMATCH', 'grant identity/model/runtime/task does not match compiled task');
      }
      if (grant.source_sha !== next.workflow.source_sha) throw failure('TASK_GRANT_SHA_MISMATCH', 'grant source SHA does not match compiled workflow');
      // Live appends use wall-clock time. Replay uses the signed acceptance time,
      // so a grant that was valid when accepted remains replayable later.
      const eventTime = Date.parse(event.occurred_at);
      const acceptedAt = replay ? eventTime : Date.now();
      if (!Number.isFinite(acceptedAt) || Date.parse(grant.issued_at) > eventTime
          || Date.parse(grant.expires_at) <= eventTime || (!replay && Date.parse(grant.expires_at) <= acceptedAt)) {
        throw failure('TASK_GRANT_EXPIRED', 'task grant is not valid at the task-start acceptance time');
      }
      const requested = new Set(task.spec.tools);
      const granted = new Set(grant.tools);
      if ([...requested].some((tool) => !granted.has(tool))) throw failure('TASK_GRANT_TOOL_MISMATCH', 'grant does not cover every requested tool');
      if ([...task.spec.paths].some((requestedPath) => !grant.paths.some((grantedPath) => requestedPath === grantedPath || requestedPath.startsWith(grantedPath.endsWith('/') ? grantedPath : `${grantedPath}/`)))) {
        throw failure('TASK_GRANT_PATH_MISMATCH', 'grant does not cover every requested path');
      }
      if (task.spec.mutates && !grant.approval_ref) throw failure('TASK_GRANT_APPROVAL_REQUIRED', 'mutating task grant requires a scoped approval reference');
      grantState.consumed = true;
      task.status = 'running';
      task.attempts += 1;
      task.grant_id = event.grant_id;
      break;
    }
    case 'TASK_SUCCEEDED':
    case 'TASK_FAILED':
    case 'TASK_BLOCKED': {
      requireSettledInvocations(next, event.task_id);
      const task = taskFor(next, event);
      requireTaskActor(event, task);
      if (task.status !== 'running') throw failure('TASK_FINISH_INVALID', `cannot finish task from ${task.status}`);
      if (event.event_type === 'TASK_SUCCEEDED') requireSuccessfulInvocation(next, task, event.task_id);
      task.status = event.event_type === 'TASK_SUCCEEDED' ? 'succeeded' : event.event_type === 'TASK_FAILED' ? 'failed' : 'blocked';
      task.failure_code = payload.failure_code || null;
      task.retryable = payload.retryable === true;
      break;
    }
    case 'RETRY_SCHEDULED': {
      requireSettledInvocations(next, event.task_id);
      const task = taskFor(next, event);
      if (task.status !== 'failed' || task.retryable !== true) throw failure('RETRY_NOT_ALLOWED', 'only retryable failed tasks may be retried');
      if (task.attempts >= (task.spec.max_attempts || 3)) throw failure('RETRY_EXHAUSTED', 'task retry limit exhausted');
      task.status = 'queued';
      break;
    }
    case 'RECOVERY_DECIDED': {
      const task = taskFor(next, event);
      const action = payload.action;
      if (!['retry', 'resume', 'compensate', 'block', 'escalate', 'cancel'].includes(action)) throw failure('RECOVERY_ACTION_INVALID', 'unknown recovery action');
      if (payload.budget_preserved !== true) throw failure('RECOVERY_BUDGET_RESET', 'recovery may not reset the task budget');
      if (action === 'retry' || action === 'resume') {
        requireSettledInvocations(next, event.task_id);
        if (task.status !== 'failed') throw failure('RECOVERY_STATE_INVALID', `cannot ${action} from ${task.status}`);
        if (task.attempts >= (task.spec.max_attempts || 3)) throw failure('RETRY_EXHAUSTED', 'task retry limit exhausted');
        if (action === 'resume') throw failure('RECOVERY_CHECKPOINT_UNVERIFIED', 'resume requires a reducer-verifiable checkpoint proof; checkpoint references alone are not authoritative');
        task.status = 'queued';
      } else if (action === 'block' || action === 'escalate') {
        task.status = 'blocked';
        next.status = 'blocked';
      } else if (action === 'cancel') {
        task.status = 'cancelled';
        next.status = 'cancelled';
      }
      task.recovery_action = action;
      break;
    }
    case 'INVOCATION_PREPARED': {
      requireInvocationPayload(payload, ['intent']);
      const task = taskFor(next, event);
      const granted = next.grants[event.grant_id];
      const decision = next.decisions[payload.intent?.decision_id];
      if (next.status !== 'running' || task.status !== 'running' || !granted?.consumed || granted.revoked
          || task.grant_id !== event.grant_id || !decision || decision.task_id !== event.task_id) {
        throw failure('INVOCATION_AUTHORIZATION_REQUIRED', 'preparation requires a running task, its consumed grant and prior allowed decision');
      }
      const intent = invocation.validateInvocationIntent(payload.intent, { grant: granted.grant, decision: decision.decision });
      if (intent.run_id !== event.run_id || intent.task_id !== event.task_id || intent.grant_id !== event.grant_id) {
        throw failure('INVOCATION_BINDING_MISMATCH', 'prepared intent must bind its containing run event');
      }
      if (granted.invocation_id || Object.hasOwn(next.invocations, intent.invocation_id)) {
        throw failure('INVOCATION_GRANT_ALREADY_BOUND', 'single-use grant already has an invocation intent');
      }
      requireCurrentInvocationLease(granted.grant, event, replay);
      granted.invocation_id = intent.invocation_id;
      next.invocations[intent.invocation_id] = { intent, status: 'prepared', prepared_event_id: event.event_id };
      break;
    }
    case 'INVOCATION_DISPATCHED': {
      requireInvocationPayload(payload, ['invocation_id']);
      const record = invocationFor(next, event);
      if (next.status !== 'running' || record.status !== 'prepared') throw failure('INVOCATION_DISPATCH_INVALID', 'only a prepared invocation in a running run may be dispatched once');
      requireCurrentInvocationLease(next.grants[event.grant_id].grant, event, replay);
      record.status = 'dispatched';
      record.dispatched_event_id = event.event_id;
      break;
    }
    case 'INVOCATION_ABORTED':
    case 'INVOCATION_UNCERTAIN': {
      requireInvocationPayload(payload, ['invocation_id', 'failure_code']);
      const record = invocationFor(next, event);
      if (!/^[A-Z][A-Z0-9_.-]{1,79}$/.test(payload.failure_code || '')) throw failure('INVOCATION_FAILURE_INVALID', 'invocation failure requires a typed reason');
      const abort = event.event_type === 'INVOCATION_ABORTED';
      if (record.status !== (abort ? 'prepared' : 'dispatched')) throw failure('INVOCATION_RECOVERY_INVALID', 'abort is only before dispatch; a possible effect requires reconciliation');
      record.status = abort ? 'aborted' : 'uncertain';
      record.failure_code = payload.failure_code;
      record.recovery_event_id = event.event_id;
      break;
    }
    case 'INVOCATION_OBSERVED': {
      requireInvocationPayload(payload, ['invocation_id', 'outcome', 'output_sha256', 'evidence_refs']);
      const record = invocationFor(next, event);
      const refs = payload.evidence_refs;
      if (record.status !== 'dispatched' || !['succeeded', 'failed', 'timed_out', 'cancelled'].includes(payload.outcome)
          || !/^[a-f0-9]{64}$/.test(payload.output_sha256 || '') || !Array.isArray(refs) || !refs.length || refs.length > 100
          || refs.some((ref) => !ref || typeof ref !== 'object' || Object.keys(ref).length !== 2
            || !Object.hasOwn(ref, 'uri') || !Object.hasOwn(ref, 'sha256')
            || typeof ref.uri !== 'string' || !ref.uri || ref.uri.length > 4096 || !/^[a-f0-9]{64}$/.test(ref.sha256 || ''))
          || refs.filter((ref) => ref.uri.startsWith('urn:aiw:output:')).length !== 1
          || !refs.some((ref) => ref.uri === `urn:aiw:output:sha256:${payload.output_sha256}` && ref.sha256 === payload.output_sha256)) {
        throw failure('INVOCATION_OBSERVATION_INVALID', 'observation requires a dispatched invocation, outcome, output digest and bounded evidence');
      }
      record.status = 'observed';
      record.observation = { outcome: payload.outcome, output_sha256: payload.output_sha256, evidence_refs: structuredClone(refs) };
      record.observed_event_id = event.event_id;
      break;
    }
    case 'INVOCATION_RECONCILED': {
      requireInvocationPayload(payload, ['certificate', 'witness', 'receipt_witness', 'superseded_audits']);
      const proof = require('./invocation-reconciliation').verifyReconciliation(state, payload.certificate, payload.witness, payload.receipt_witness, event, { replay, historicalPrefix });
      const record = next.invocations[proof.certificate.invocation_id];
      record.reconciled_from = record.status;
      record.status = 'observed';
      record.observation = { outcome: proof.witness.payload.outcome, output_sha256: proof.witness.payload.output_sha256, evidence_refs: structuredClone(proof.witness.payload.evidence_refs) };
      record.reconciliation_evidence_refs = proof.evidence_refs;
      record.observed_event_id = event.event_id;
      record.reconciliation_event_id = event.event_id;
      delete record.failure_code;
      break;
    }
    case 'CAPABILITY_DECIDED': {
      const decision = payload.decision;
      const correlationId = eventCorrelationId(payload);
      if (!decision || !validateCapabilityDecision(decision)) {
        throw failure('CAPABILITY_DECISION_INVALID', `capability decision is invalid: ${(validateCapabilityDecision.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; ')}`);
      }
      if (decision.decision_id in next.decisions) throw failure('CAPABILITY_DECISION_DUPLICATE', 'capability decision id already exists in this run');
      if (decision.grant_id !== event.grant_id || !event.task_id || decision.route_id === '') {
        throw failure('CAPABILITY_DECISION_BINDING_MISMATCH', 'capability decision must bind the event task, grant, and route');
      }
      const task = taskFor(next, event);
      if (state.mode === 'normal') {
        if (!state.normal_task || event.task_id !== state.normal_task.task_id
            || decision.route_id !== state.normal_task.route_id || decision.tool !== state.normal_task.tool
            || correlationId !== state.normal_task.correlation_id) {
          throw failure('NORMAL_DECISION_BINDING_MISMATCH', 'Normal Task decision must bind its submitted task, route, tool, and correlation');
        }
        if (decision.allowed) throw failure('NORMAL_TASK_ALLOW_NOT_ENABLED', 'Normal Task allow decisions require the accepted host interposer and are not enabled');
        const routeKey = `${event.task_id}:${decision.route_id}`;
        const routeState = next.route_dispositions[routeKey];
        if (routeState && routeState.correlation_id !== correlationId) {
          throw failure('NORMAL_CORRELATION_ROUTE_MISMATCH', 'Normal Task decision correlation differs from its recorded route');
        }
        task.status = 'blocked';
        task.failure_code = decision.reason_code;
        next.status = 'blocked';
      } else if (correlationId) {
        throw failure('FLOW_CORRELATION_DENIED', 'Normal Task correlations are not valid in Flow journals');
      }
      if (decision.allowed) {
        const grantState = decision.grant_id && next.grants[decision.grant_id];
        if (!grantState || !grantState.consumed || grantState.revoked || task.status !== 'running' || task.grant_id !== decision.grant_id) {
          throw failure('CAPABILITY_GRANT_REQUIRED', 'an allowed capability decision requires the task’s consumed, active grant');
        }
        const routePolicy = require('./route-policy');
        const route = routePolicy.resolveRoute(decision.route_id);
        if (route.mode !== 'governed' || route.status !== 'verified' || !route.authorization_path.includes('feature-001-host-interposer')) {
          throw failure('CAPABILITY_ROUTE_NOT_GOVERNED', 'an allowed decision requires a verified governed route through the host interposer');
        }
        const grantedPath = grantState.grant.paths.some((allowed) => decision.path === allowed || decision.path.startsWith(allowed.endsWith('/') ? allowed : `${allowed}/`));
        if (!grantState.grant.tools.includes(decision.tool) || !grantedPath) {
          throw failure('CAPABILITY_SCOPE_MISMATCH', 'allowed decision exceeds the consumed grant tool/path scope');
        }
      }
      next.decisions[decision.decision_id] = { decision, task_id: event.task_id, correlation_id: correlationId };
      break;
    }
    case 'RUNTIME_RECEIPT_RECORDED': {
      const receipt = payload.receipt;
      const correlationId = eventCorrelationId(payload);
      if (!receipt || !validateRuntimeReceipt(receipt)) {
        throw failure('RUNTIME_RECEIPT_INVALID', `runtime receipt is invalid: ${(validateRuntimeReceipt.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; ')}`);
      }
      if (receipt.receipt_id in next.receipts) throw failure('RUNTIME_RECEIPT_DUPLICATE', 'runtime receipt id already exists in this run');
      if (receipt.run_id !== state.run_id || receipt.task_id !== event.task_id || receipt.grant_id !== event.grant_id) {
        throw failure('RUNTIME_RECEIPT_BINDING_MISMATCH', 'runtime receipt does not match the event run, task, and grant');
      }
      const decisionState = next.decisions[receipt.decision_id];
      if (state.mode !== 'normal' && correlationId) throw failure('FLOW_CORRELATION_DENIED', 'Normal Task correlations are not valid in Flow journals');
      if (!decisionState || decisionState.task_id !== receipt.task_id || decisionState.decision.grant_id !== receipt.grant_id
          || decisionState.decision.route_id !== receipt.route_id) {
        throw failure('RUNTIME_RECEIPT_DECISION_REQUIRED', 'runtime receipt requires a prior matching capability decision');
      }
      if (decisionState.correlation_id !== correlationId) {
        throw failure('RUNTIME_RECEIPT_CORRELATION_MISMATCH', 'runtime receipt correlation must match its capability decision');
      }
      if (receipt.outcome === 'succeeded' && decisionState.decision.allowed !== true) {
        throw failure('RUNTIME_RECEIPT_UNAUTHORIZED', 'a successful runtime receipt requires a prior allowed capability decision');
      }
      const task = taskFor(next, event);
      if (receipt.token_usage) {
        const usage = receipt.token_usage;
        if (usage.input_tokens + usage.output_tokens !== usage.total_tokens) {
          throw failure('RUNTIME_USAGE_TOTAL_MISMATCH', 'runtime token usage total must equal input plus output tokens');
        }
        task.tokens_used += usage.total_tokens;
        if (usage.provenance === 'estimated' || usage.provenance === 'unknown') task.usage_complete = false;
      } else {
        // Keep historical receipts replayable, but do not let unknown token
        // consumption authorize a recovery checkpoint.
        task.usage_complete = false;
      }
      const grantState = next.grants[receipt.grant_id];
      if (!grantState || !grantState.consumed || grantState.revoked) {
        throw failure('RUNTIME_RECEIPT_GRANT_REQUIRED', 'runtime receipt requires the matching consumed grant');
      }
      if (grantState.invocation_id) {
        const record = next.invocations[grantState.invocation_id];
        if (payload.invocation_id !== grantState.invocation_id || record.status !== 'observed'
            || receipt.input_sha256 !== record.intent.invocation_id.slice(4)
            || receipt.decision_id !== record.intent.decision_id || receipt.adapter_id !== record.intent.adapter_id
            || receipt.outcome !== record.observation.outcome || canonical(receipt.evidence_refs) !== canonical(record.observation.evidence_refs)) {
          throw failure('RUNTIME_RECEIPT_INVOCATION_MISMATCH', 'receipt must settle the exact observed invocation and evidence');
        }
        record.status = 'settled';
        record.receipt_id = receipt.receipt_id;
      } else if (Object.hasOwn(payload, 'invocation_id')) {
        throw failure('RUNTIME_RECEIPT_INVOCATION_MISMATCH', 'receipt names an invocation not bound to its grant');
      }
      if (receipt.tool_calls.length !== 1 || receipt.tool_calls[0].tool !== decisionState.decision.tool
          || receipt.tool_calls[0].path !== decisionState.decision.path
          || receipt.tool_calls[0].decision !== (decisionState.decision.allowed ? 'allow' : 'deny')) {
        throw failure('RUNTIME_RECEIPT_DECISION_MISMATCH', 'receipt tool call does not match its recorded capability decision');
      }
      next.receipts[receipt.receipt_id] = { receipt, decision_id: receipt.decision_id, correlation_id: correlationId };
      break;
    }
    case 'ROUTE_DISPOSITION_RECORDED': {
      const disposition = payload.route_disposition;
      const correlationId = eventCorrelationId(payload);
      if (!disposition || !validateRouteDisposition(disposition)) {
        throw failure('ROUTE_DISPOSITION_INVALID', `route disposition is invalid: ${(validateRouteDisposition.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; ')}`);
      }
      const task = event.task_id ? taskFor(next, event) : null;
      const route = require('./route-policy').resolveRoute(disposition.route_id);
      if (canonical(route) !== canonical(disposition)) throw failure('ROUTE_DISPOSITION_MISMATCH', 'recorded route disposition differs from the canonical route registry');
      if (state.mode === 'normal' && (!state.normal_task || event.task_id !== state.normal_task.task_id
          || disposition.route_id !== state.normal_task.route_id || correlationId !== state.normal_task.correlation_id)) {
        throw failure('NORMAL_ROUTE_BINDING_MISMATCH', 'Normal Task route disposition must match its submitted route and correlation');
      }
      if (state.mode !== 'normal' && correlationId) throw failure('FLOW_CORRELATION_DENIED', 'Normal Task correlations are not valid in Flow journals');
      if (state.mode === 'normal') task.status = 'routed';
      const key = `${event.task_id || 'run'}:${disposition.route_id}`;
      next.route_dispositions[key] = { route_disposition: disposition, task_id: event.task_id, correlation_id: correlationId };
      break;
    }
    case 'RUN_COMPLETED':
      if (Object.values(next.tasks).some((task) => task.status !== 'succeeded')) throw failure('RUN_INCOMPLETE', 'all tasks must succeed before run completion');
      next.status = 'completed';
      break;
    case 'RUN_FAILED': next.status = 'failed'; break;
    case 'RUN_BLOCKED': next.status = 'blocked'; break;
    case 'RUN_CANCELLED': next.status = 'cancelled'; break;
    default: throw failure('EVENT_TYPE_UNSUPPORTED', `unsupported event type ${event.event_type}`);
  }
  return next;
}

function validateRecord(event, index, priorHash, runId) {
  copyJson(event); // Reject objects whose in-memory and persisted JSON meanings differ.
  const validator = event?.contract_version === '1.0.0' ? validateLegacyEvent : event?.contract_version === '1.1.0' ? validateInvocationEvent : validateEvent;
  if (!validator(event)) throw failure('EVENT_SCHEMA_INVALID', `event schema invalid at sequence ${index}: ${(validator.errors || []).map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  trust.verify(eventSigningPayload(event), event.producer_key_id, event.producer_signature, 'event', event.actor_id, event.event_type);
  if (event.sequence !== index) throw failure('EVENT_SEQUENCE_INVALID', `expected event sequence ${index}, received ${event.sequence}`);
  if (event.previous_hash !== priorHash) throw failure('EVENT_CHAIN_INVALID', `previous hash mismatch at sequence ${index}`);
  if (runId && event.run_id !== runId) throw failure('EVENT_RUN_MISMATCH', 'event run id differs from journal run id');
  if (hashEvent(event) !== event.event_hash) throw failure('EVENT_HASH_MISMATCH', `event hash mismatch at sequence ${index}`);
}

function validateLiveEventTime(event) {
  const occurredAt = Date.parse(event.occurred_at);
  const now = Date.now();
  if (!Number.isFinite(occurredAt) || occurredAt > now || now - occurredAt > MAX_EVENT_CLOCK_SKEW_MS) {
    throw failure('EVENT_TIMESTAMP_UNTRUSTED', 'newly appended event time must be current and no more than five minutes old');
  }
}

function replayEvents(filePath) {
  if (!fs.existsSync(filePath)) return emptyState();
  const lines = fs.readFileSync(filePath, 'utf8').split('\n').filter(Boolean);
  const events = lines.map((line, index) => {
    try { return JSON.parse(line); } catch { throw failure('EVENT_JSON_INVALID', `invalid JSON at event sequence ${index}`); }
  });
  return replaySignedEvents(events);
}

// Pure historical admission, also used to verify a detached crash witness at
// its actual protected prefix. Header validity alone does not prove that the
// reducer would have admitted the event in that state.
function replaySignedEvents(events) {
  let state = emptyState();
  if (!Array.isArray(events)) throw failure('EVENT_STREAM_INVALID', 'signed replay requires an event array');
  // This context exists only for this verification pass. Every entry was
  // reduced here under the same current trust policy, and each immutable state
  // is keyed by the exact prefix sequence and hash. No cross-replay trust cache.
  const prefixes = new Map([[0, state]]);
  function historicalPrefix(sequence, hash) {
    const prefix = prefixes.get(sequence);
    if (!prefix || (prefix.events.at(-1)?.event_hash || null) !== hash) throw failure('EVENT_PREFIX_UNVERIFIED', 'historical event requires this replay pass\'s exact verified prefix');
    return prefix;
  }
  let priorHash = null;
  let runId = null;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    validateRecord(event, index, priorHash, runId);
    if (!runId) runId = event.run_id;
    const next = reduceEvent(state, event, { consumeGovernance: false, replay: true, historicalPrefix });
    next.events.push(event);
    state = next;
    // Share already verified event objects in saved prefix views, rather than
    // retaining reduceEvent's deep copies of the entire event log per prefix.
    prefixes.set(index + 1, { ...state, events: events.slice(0, index + 1) });
    priorHash = event.event_hash;
  }
  return state;
}

function validateSignedEvents(events, runId = null) {
  if (!Array.isArray(events)) throw failure('EVENT_STREAM_INVALID', 'signed replay requires an event array');
  let priorHash = null;
  let canonicalRunId = runId;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    validateRecord(event, index, priorHash, canonicalRunId);
    if (!canonicalRunId) canonicalRunId = event.run_id;
    priorHash = event.event_hash;
  }
  return { run_id: canonicalRunId, sequence: events.length - 1, event_hash: priorHash };
}

async function replayEventsProtected(filePath, { provider, verifier, run_id = null } = {}) {
  const state = replayEvents(filePath);
  if (!state.events.length) {
    if (!/^RUN-[a-f0-9]{12}$/.test(run_id || '')) throw failure('PROTECTED_REPLAY_RUN_REQUIRED', 'empty protected replay requires its independently known run id');
    const head = await require('./protected-state').readOptionalVerifiedHead({ provider, verifier, run_id });
    if (head) throw failure('JOURNAL_HEAD_MISMATCH', 'empty local journal cannot erase an existing protected run');
    return state; // Absence grants nothing; a new run still needs conditional creation.
  }
  if (run_id && run_id !== state.run_id) throw failure('EVENT_RUN_MISMATCH', 'protected replay does not match the requested run');
  await verifyProtectedState(state, { provider, verifier });
  return state;
}

async function verifyProtectedState(state, { provider, verifier }) {
  if (state.events.length === 0) return state;
  const protectedState = require('./protected-state');
  await protectedState.verifyJournalReplay({ provider, verifier, run_id: state.run_id, events: state.events });
  for (const record of Object.values(state.invocations)) {
    const event = state.events.find((entry) => entry.event_id === record.prepared_event_id);
    await protectedState.verifyInvocationConsumption({ provider, verifier, event,
      grant: state.grants[record.intent.grant_id].grant, decision: state.decisions[record.intent.decision_id].decision });
  }
}

async function appendEventProtected(filePath, event, { provider, verifier } = {}) {
  const protectedState = require('./protected-state');
  copyJson(event);
  const state = replayEvents(filePath);
  const existing = state.events.find((entry) => entry.event_id === event.event_id && entry.event_hash === event.event_hash);
  if (existing) {
    if (canonical(existing) !== canonical(event)) throw failure('EVENT_HASH_MISMATCH', 'exact-event retry differs from the stored event');
    return replayEventsProtected(filePath, { provider, verifier });
  }
  const index = state.events.length;
  const priorHash = index ? state.events[index - 1].event_hash : null;
  validateRecord(event, index, priorHash, state.run_id);
  let anchoredRetry = false;
  if (!index) {
    const head = await protectedState.readOptionalVerifiedHead({ provider, verifier, run_id: event.run_id });
    if (head) {
      if (head.evidence.sequence !== event.sequence || head.evidence.event_hash !== event.event_hash) {
        throw failure('JOURNAL_HEAD_MISMATCH', 'empty local journal cannot replace a different protected head');
      }
      anchoredRetry = true;
    }
  } else {
    try { await verifyProtectedState(state, { provider, verifier }); }
    catch (error) {
      if (error.code !== 'JOURNAL_HEAD_MISMATCH') throw error;
      // Only the exact next signed event may repair a lost acknowledgement.
      // A conflicting head or a missing suffix longer than one event still denies.
      await protectedState.assertJournalHead({ provider, verifier, run_id: event.run_id, sequence: event.sequence, event_hash: event.event_hash });
      anchoredRetry = true;
    }
  }
  if (!anchoredRetry) validateLiveEventTime(event);
  reduceEvent(state, event, { consumeGovernance: false, replay: anchoredRetry });
  const expected_head = index
    ? (await protectedState.readVerifiedHead({ provider, verifier, run_id: state.run_id })).evidence
    : null;
  if (event.event_type === 'INVOCATION_PREPARED') {
    const grant = state.grants[event.grant_id]?.grant;
    const decision = state.decisions[event.payload.intent.decision_id]?.decision;
    await protectedState.appendInvocation({ provider, verifier, event, expected_head, grant, decision });
  } else {
    await protectedState.appendAndAdvance({ provider, verifier, event, expected_head });
  }
  try {
    appendEventCore(filePath, event, { anchoredRetry });
  } catch (error) {
    const current = replayEvents(filePath);
    if (current.events.some((existing) => existing.event_id === event.event_id && existing.event_hash === event.event_hash)) {
      return replayEventsProtected(filePath, { provider, verifier });
    }
    const interrupted = failure('PROTECTED_APPEND_LOCAL_RECOVERY_REQUIRED', `protected head advanced but local journal append needs exact-event retry: ${error.message}`);
    interrupted.cause = error;
    throw interrupted;
  }
  return replayEventsProtected(filePath, { provider, verifier });
}

function appendEvent(filePath, event) {
  return appendEventCore(filePath, event);
}

// A stale timestamp is accepted only by the private repair path after the
// external verifier has bound the exact event to the protected current head.
function appendEventCore(filePath, event, { anchoredRetry = false } = {}) {
  return withLock(filePath, () => {
    const state = replayEvents(filePath);
    const index = state.events.length;
    const priorHash = index ? state.events[index - 1].event_hash : null;
    validateRecord(event, index, priorHash, state.run_id);
    if (!anchoredRetry) validateLiveEventTime(event);
    const next = reduceEvent(state, event, { consumeGovernance: true, replay: anchoredRetry });
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const fd = fs.openSync(filePath, 'a', 0o600);
    const originalSize = fs.fstatSync(fd).size;
    try {
      const record = Buffer.from(`${JSON.stringify(event)}\n`, 'utf8');
      let written = 0;
      while (written < record.length) {
        const count = fs.writeSync(fd, record, written, record.length - written, null);
        if (count <= 0) throw failure('EVENT_APPEND_INCOMPLETE', 'event journal append made no forward progress');
        written += count;
      }
      fs.fsyncSync(fd);
    } catch (error) {
      try {
        fs.ftruncateSync(fd, originalSize);
        fs.fsyncSync(fd);
      } catch (rollbackError) {
        throw failure('EVENT_APPEND_RECOVERY_REQUIRED', `journal append failed and rollback could not be confirmed: ${rollbackError.message}`);
      }
      throw error;
    } finally {
      fs.closeSync(fd);
    }
    next.events = [...state.events, event];
    return next;
  });
}

module.exports = { createEvent, appendEvent, appendEventProtected, replayEvents, replaySignedEvents, replayEventsProtected, validateSignedEvents, validateSignedEvent: validateRecord, reduceEvent, hashEvent, gateSubjectHash, MUTATING_TOOLS };
