'use strict';

const crypto = require('node:crypto');
const broker = require('./capability-broker');
const routePolicy = require('./route-policy');
const { canonical } = require('./compiler');

function issueVerifiedTaskGrant(input) {
  return broker.issueVerifiedGrant({ ...input, issuer: module });
}

function classifyNormalTask({ runId, taskId, routeId, tool, sourceSha = null } = {}) {
  if (typeof runId !== 'string' || !/^RUN-[0-9a-f]{12}$/.test(runId)) throw Object.assign(new Error('Normal Task requires a valid run id'), { code: 'NORMAL_RUN_INVALID' });
  if (typeof taskId !== 'string' || !/^[A-Z][A-Z0-9_-]{1,99}$/.test(taskId)) throw Object.assign(new Error('Normal Task requires a valid task id'), { code: 'NORMAL_TASK_INVALID' });
  if (typeof routeId !== 'string' || typeof tool !== 'string' || !tool) throw Object.assign(new Error('Normal Task requires a route and requested tool'), { code: 'NORMAL_ROUTE_REQUIRED' });

  const correlationId = `NORM-${crypto.createHash('sha256').update(canonical({ run_id: runId, task_id: taskId, route_id: routeId, tool, source_sha: sourceSha }), 'utf8').digest('hex').slice(0, 16)}`;
  let route = null;
  let routeError = null;
  try { route = routePolicy.resolveRoute(routeId); }
  catch (error) { routeError = error; }
  const record = {
    mode: 'normal', run_id: runId, task_id: taskId, route_id: routeId,
    requested_tool: tool, source_sha: sourceSha, correlation_id: correlationId,
    compiled_workflow: null, route_disposition: route?.mode || 'unclassified',
    route_status: route?.status || 'unclassified', adapter_id: route?.adapter_id || null,
  };

  if (!route) return { ...record, status: 'blocked', denial: { code: routeError?.code || 'ROUTE_UNCLASSIFIED', message: routeError?.message || 'route is unclassified' } };

  try {
    routePolicy.assertRouteInvocable(routeId, { tool });
    return { ...record, status: 'routed', denial: null };
  } catch (error) {
    return { ...record, status: 'blocked', denial: { code: error.code, message: error.message } };
  }
}

async function invokeNormalTask(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Object.assign(new Error('Normal Task invocation requires a structured request'), { code: 'NORMAL_INPUT_INVALID' });
  if (input.request !== undefined && (!input.request || typeof input.request !== 'object' || Array.isArray(input.request))) {
    throw Object.assign(new Error('Normal Task runtime request must be an object'), { code: 'NORMAL_REQUEST_INVALID' });
  }
  const sourceSha = input.sourceSha ?? input.request?.source_sha ?? null;
  const task = classifyNormalTask({ ...input, sourceSha });
  const request = {
    ...(input.request || {}),
    run_id: task.run_id,
    task_id: task.task_id,
    route_id: task.route_id,
    tool: task.requested_tool,
    source_sha: task.source_sha,
  };
  const runtime = require('./agent-runtime');
  runtime.recordNormalTaskSubmission({
    runId: task.run_id,
    taskId: task.task_id,
    routeId: task.route_id,
    tool: task.requested_tool,
    sourceSha: task.source_sha,
    correlationId: task.correlation_id,
  });
  try {
    const receipt = await runtime.invoke({
      grant: input.grant || null,
      request,
      adapterId: task.adapter_id,
      approvalToken: input.approvalToken ?? null,
      approvalThreadId: input.approvalThreadId ?? null,
    });
    return {
      ...task,
      status: receipt.outcome === 'succeeded' ? 'completed' : 'blocked',
      denial: receipt.outcome === 'succeeded' ? null : {
        code: receipt.failure_code || 'RUNTIME_DENIED',
        message: 'the shared runtime boundary did not authorize successful completion',
      },
      runtime_receipt: receipt,
    };
  } catch (error) {
    if (!runtime.isRecordedDenial(error)) throw error;
    return {
      ...task,
      status: 'blocked',
      denial: { code: error.code || 'RUNTIME_DENIED', message: error.message },
      runtime_receipt: null,
    };
  }
}

// Intentionally expose no caller-claim issuance API. The only public grant
// path obtains task facts from control state and verifies provenance first.
module.exports = { issueVerifiedTaskGrant, classifyNormalTask, invokeNormalTask };
