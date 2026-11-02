'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const broker = require('./capability-broker');
const policyGateway = require('../policy-gateway');
const routePolicy = require('./route-policy');
const evidence = require('./evidence-reference');
const { canonical } = require('./compiler');

const ROOT = path.resolve(__dirname, '../..');
const MAX_EVENT_APPEND_ATTEMPTS = 16;
const receiptSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/runtime-receipt.schema.json'), 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validateReceipt = ajv.compile(receiptSchema);
// Only adapters compiled into this module may be added here after host-boundary
// review. Caller-supplied callbacks are never executable authority.
const HOST_ADAPTERS = Object.freeze({});
const recordedDenials = new WeakSet();

function errorWithCode(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function runJournalPath(runId) {
  if (typeof runId !== 'string' || !/^RUN-[0-9a-f]{12}$/.test(runId)) {
    throw errorWithCode('RUNTIME_RUN_ID_INVALID', 'runtime event persistence requires a canonical run id');
  }
  const stateRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT || path.join(ROOT, '.opencode', 'state');
  return path.join(stateRoot, 'control-plane', 'runs', runId, 'events.jsonl');
}

function appendControlPlaneEvent({ runId, eventType, taskId = null, grantId = null, payload = {} }) {
  const reducer = require('./run-reducer');
  const filePath = runJournalPath(runId);
  let lastConflict = null;
  for (let attempt = 0; attempt < MAX_EVENT_APPEND_ATTEMPTS; attempt += 1) {
    const state = reducer.replayEvents(filePath);
    const initialNormalSubmission = eventType === 'NORMAL_TASK_SUBMITTED' && state.run_id === null && state.events.length === 0;
    if (state.run_id !== runId && !initialNormalSubmission) throw errorWithCode('RUNTIME_RUN_STATE_UNAVAILABLE', 'runtime event journal is missing or belongs to another run');
    const event = reducer.createEvent({
      run_id: runId, sequence: state.events.length, event_type: eventType,
      actor_id: 'control-plane-dispatcher', task_id: taskId, grant_id: grantId,
      payload, previous_hash: state.events.at(-1)?.event_hash || null,
    });
    try {
      return reducer.appendEvent(filePath, event);
    } catch (error) {
      const current = reducer.replayEvents(filePath);
      if (current.events.some((entry) => entry.event_id === event.event_id && entry.event_hash === event.event_hash)) return current;
      if (!['EVENT_SEQUENCE_INVALID', 'EVENT_CHAIN_INVALID'].includes(error.code)) throw error;
      lastConflict = error;
    }
  }
  const contention = errorWithCode('RUNTIME_EVENT_APPEND_CONTENTION', `could not append ${eventType} after ${MAX_EVENT_APPEND_ATTEMPTS} sequence-conflict retries`);
  contention.cause = lastConflict;
  throw contention;
}

function normalCorrelation(correlationId) {
  if (correlationId === null || correlationId === undefined) return null;
  if (typeof correlationId !== 'string' || !/^NORM-[0-9a-f]{16}$/.test(correlationId)) {
    throw errorWithCode('RUNTIME_CORRELATION_INVALID', 'Normal Task correlation id is malformed');
  }
  return correlationId;
}

function eventPayload(payload, correlationId) {
  const correlation = normalCorrelation(correlationId);
  return correlation ? { ...payload, correlation_id: correlation } : payload;
}

function recordCapabilityDecision({ runId, taskId, decision, correlationId = null }) {
  if (!decision || typeof decision.decision_id !== 'string') throw errorWithCode('CAPABILITY_DECISION_INVALID', 'a normalized capability decision is required');
  return appendControlPlaneEvent({ runId, eventType: 'CAPABILITY_DECIDED', taskId, grantId: decision.grant_id || null, payload: eventPayload({ decision }, correlationId) });
}

function recordRuntimeReceipt(receipt, { correlationId = null } = {}) {
  if (!receipt || typeof receipt.run_id !== 'string') throw errorWithCode('RUNTIME_RECEIPT_INVALID', 'a normalized runtime receipt is required');
  return appendControlPlaneEvent({ runId: receipt.run_id, eventType: 'RUNTIME_RECEIPT_RECORDED', taskId: receipt.task_id, grantId: receipt.grant_id, payload: eventPayload({ receipt }, correlationId) });
}

function recordRouteDisposition({ runId, taskId = null, routeDisposition, correlationId = null }) {
  if (!routeDisposition || typeof routeDisposition.route_id !== 'string') throw errorWithCode('ROUTE_DISPOSITION_INVALID', 'a canonical route disposition is required');
  return appendControlPlaneEvent({ runId, eventType: 'ROUTE_DISPOSITION_RECORDED', taskId, payload: eventPayload({ route_disposition: routeDisposition }, correlationId) });
}

function recordNormalTaskSubmission({ runId, taskId, routeId, tool, sourceSha = null, correlationId }) {
  if (typeof runId !== 'string' || typeof taskId !== 'string' || typeof routeId !== 'string' || typeof tool !== 'string') {
    throw errorWithCode('NORMAL_TASK_SUBMISSION_INVALID', 'Normal Task submission requires run, task, route, and tool identity');
  }
  return appendControlPlaneEvent({
    runId,
    eventType: 'NORMAL_TASK_SUBMITTED',
    taskId,
    payload: eventPayload({ route_id: routeId, tool, source_sha: sourceSha }, correlationId),
  });
}

function resolveNormalTaskCorrelation({ runId, taskId, request }) {
  const reducer = require('./run-reducer');
  const state = reducer.replayEvents(runJournalPath(runId));
  if (state.run_id !== runId || state.mode !== 'normal') return null;
  const normalTask = state.normal_task;
  if (!normalTask || normalTask.task_id !== taskId || normalTask.route_id !== request?.route_id
      || normalTask.tool !== request?.tool || normalTask.source_sha !== (request?.source_sha ?? null)) {
    throw errorWithCode('RUNTIME_NORMAL_TASK_BINDING_MISMATCH', 'runtime request does not match the persisted Normal Task submission');
  }
  return normalTask.correlation_id;
}

function makeReceipt({ grant, decision, request, adapterId, outcome, startedAt, evidenceRefs = [], failureCode = null }) {
  if (!grant || !decision || !request) throw errorWithCode('RUNTIME_RECEIPT_CONTEXT_REQUIRED', 'receipt requires a grant, capability decision, and invocation request');
  if (outcome === 'succeeded' && decision.allowed !== true) throw errorWithCode('RUNTIME_RECEIPT_UNAUTHORIZED', 'a successful receipt requires a prior allowed capability decision');
  const normalizedRefs = evidenceRefs.map((item) => {
    const reference = item?.reference;
    const verified = evidence.verifyEvidenceReference(reference, {
      expectedSubject: { run_id: grant.run_id, task_id: grant.task_id, source_sha: grant.source_sha, route_id: request.route_id },
      content: item.content,
    });
    return { uri: reference.source, sha256: verified.sha256 };
  });
  const toolCalls = [{ tool: request.tool, path: request.path || '', decision: decision.allowed ? 'allow' : 'deny' }];
  const inputSha256 = crypto.createHash('sha256').update(canonical({ tool: request.tool, path: request.path || '', args: request.args || {} }), 'utf8').digest('hex');
  const evidenceBasis = { grant_id: grant.grant_id, run_id: grant.run_id, task_id: grant.task_id, adapter_id: adapterId, route_id: request.route_id, decision_id: decision.decision_id, input_sha256: inputSha256, outcome, tool: request.tool, path: request.path || '', failure_code: failureCode };
  const evidenceHash = crypto.createHash('sha256').update(JSON.stringify(evidenceBasis), 'utf8').digest('hex');
  const normalizedEvidence = [{ uri: `urn:aiw:runtime-receipt:sha256:${evidenceHash}`, sha256: evidenceHash }, ...normalizedRefs];
  const receipt = {
    contract_type: 'runtime-receipt', contract_version: '1.0.0',
    receipt_id: `RCPT-${crypto.randomBytes(8).toString('hex')}`,
    decision_id: decision.decision_id, route_id: request.route_id, input_sha256: inputSha256,
    grant_id: grant.grant_id, run_id: grant.run_id, task_id: grant.task_id,
    adapter_id: adapterId, outcome, started_at: startedAt,
    completed_at: new Date().toISOString(), tool_calls: toolCalls,
    evidence_refs: normalizedEvidence, failure_code: failureCode,
  };
  if (!validateReceipt(receipt)) {
    throw errorWithCode('RUNTIME_RECEIPT_INVALID', (validateReceipt.errors || []).map((error) => `${error.instancePath || '/'} ${error.message}`).join('; ') || 'receipt violates its runtime contract');
  }
  return receipt;
}

async function invoke(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw errorWithCode('RUNTIME_INPUT_INVALID', 'runtime invocation requires a structured request');
  const { grant, request, adapterId, approvalToken = null, approvalThreadId = null } = input;
  const runId = request?.run_id || grant?.run_id;
  const taskId = request?.task_id || grant?.task_id || null;
  let correlationId = null;
  const startedAt = new Date().toISOString();
  let grantConsumed = false;
  let decisionRecorded = false;
  let routeDispositionRecorded = false;
  let decision = {
    contract_type: 'capability-decision', contract_version: '1.0.0',
    decision_id: `DECISION-${crypto.randomBytes(8).toString('hex')}`,
    grant_id: grant?.grant_id || null, allowed: false, reason_code: 'CAPABILITY_DENIED',
    evaluated_at: new Date().toISOString(), policy_version: '1.0.0', route_id: request?.route_id,
    tool: request?.tool, path: request?.path || '',
  };
  try {
    correlationId = resolveNormalTaskCorrelation({ runId, taskId, request });
    if (Object.prototype.hasOwnProperty.call(input, 'correlationId')) {
      throw errorWithCode('RUNTIME_CORRELATION_UNTRUSTED', 'runtime correlation is derived from the persisted Normal Task submission');
    }
    if (Object.prototype.hasOwnProperty.call(input, 'now')) throw errorWithCode('GRANT_CLOCK_OVERRIDE_DENIED', 'runtime invocation time is broker-controlled');
    if (Object.prototype.hasOwnProperty.call(input, 'adapter')) {
      throw errorWithCode('RUNTIME_ADAPTER_UNTRUSTED', 'caller-supplied runtime adapters are not executable; use a reviewed host-bound adapter registration');
    }
    const routeDisposition = routePolicy.resolveRoute(request?.route_id);
    recordRouteDisposition({ runId, taskId, routeDisposition, correlationId });
    routeDispositionRecorded = true;
    routePolicy.assertRouteInvocable(request?.route_id, { tool: request?.tool });
    const adapter = HOST_ADAPTERS[adapterId];
    if (!adapter || !/^[a-z0-9][a-z0-9-]{1,80}$/.test(adapterId || '')) {
      throw errorWithCode('RUNTIME_ADAPTER_UNREGISTERED', `runtime adapter '${adapterId || '(missing)'}' has no reviewed host-bound registration`);
    }
    if (!Array.isArray(adapter.tools) || !adapter.tools.includes(request?.tool)) {
      throw errorWithCode('RUNTIME_ADAPTER_CAPABILITY_MISMATCH', 'adapter does not declare the requested tool');
    }
    broker.verifyGrant(grant, request, { approvalToken, approvalThreadId });
    broker.consumeGrant(grant, request, { approvalToken, approvalThreadId });
    grantConsumed = true;
    const policyDecision = policyGateway.check({ tool: request.tool, path: request.path, threadId: approvalThreadId, approval: approvalToken });
    decision = {
      ...decision,
      allowed: policyDecision.decision === 'allow',
      reason_code: policyDecision.decision === 'allow' ? 'CAPABILITY_ALLOWED' : 'POLICY_DENIED',
    };
    recordCapabilityDecision({ runId, taskId, decision, correlationId: routeDispositionRecorded ? correlationId : null });
    decisionRecorded = true;
    if (!decision.allowed) {
      const receipt = makeReceipt({ grant, decision, request, adapterId, outcome: 'denied', startedAt, failureCode: 'POLICY_DENIED' });
      recordRuntimeReceipt(receipt, { correlationId });
      return receipt;
    }
    const result = await adapter.execute({ grant, request });
    const refs = result && Array.isArray(result.evidence_refs) ? result.evidence_refs : [];
    const receipt = makeReceipt({ grant, decision, request, adapterId, outcome: 'succeeded', startedAt, evidenceRefs: refs });
    recordRuntimeReceipt(receipt, { correlationId });
    return receipt;
  } catch (error) {
    if (!decisionRecorded) {
      const reasonCode = /^[A-Z][A-Z0-9_.-]{1,79}$/.test(error.code || '') ? error.code : 'CAPABILITY_DENIED';
      decision = { ...decision, allowed: false, reason_code: reasonCode };
      try {
        recordCapabilityDecision({ runId, taskId, decision, correlationId });
        decisionRecorded = true;
      } catch (auditError) {
        const auditFailure = errorWithCode('RUNTIME_DENIAL_AUDIT_FAILED', `denied invocation could not be linked to the run journal: ${auditError.message}`);
        auditFailure.cause = error;
        throw auditFailure;
      }
    }
    if (grantConsumed) {
      const receipt = makeReceipt({ grant, decision, request, adapterId, outcome: 'failed', startedAt, failureCode: /^[A-Z0-9_.-]+$/.test(error.code || '') ? error.code : 'ADAPTER_FAILURE' });
      recordRuntimeReceipt(receipt, { correlationId });
      return receipt;
    }
    if (error && typeof error === 'object') recordedDenials.add(error);
    throw error;
  }
}

function isRecordedDenial(error) {
  return Boolean(error && typeof error === 'object' && recordedDenials.has(error));
}

module.exports = { invoke, makeReceipt, runJournalPath, recordCapabilityDecision, recordRuntimeReceipt, recordRouteDisposition, recordNormalTaskSubmission, isRecordedDenial };
