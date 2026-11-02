'use strict';

function projectRun(state) {
  if (!state || typeof state.run_id !== 'string' || !Array.isArray(state.events)) {
    const error = new Error('replayed run state is required');
    error.code = 'PROJECTION_STATE_INVALID';
    throw error;
  }
  return {
    run_id: state.run_id,
    status: state.status,
    mode: state.mode || 'flow',
    workflow: state.workflow ? {
      workflow_id: state.workflow.workflow_id,
      workflow_version: state.workflow.workflow_version,
      source_sha: state.workflow.source_sha,
      tasks: state.workflow.tasks.map((task) => ({
        task_id: task.task_id, depends_on: [...task.depends_on], agent_id: task.agent_id,
        model_id: task.model_id, runtime_id: task.runtime_id, tools: [...task.tools],
        paths: [...task.paths], mutates: task.mutates, gate_ids: [...(task.gate_ids || [])],
      })),
    } : null,
    normal_task: state.normal_task ? {
      task_id: state.normal_task.task_id, route_id: state.normal_task.route_id,
      tool: state.normal_task.tool, source_sha: state.normal_task.source_sha,
      correlation_id: state.normal_task.correlation_id,
    } : null,
    tasks: Object.fromEntries(Object.entries(state.tasks || {}).map(([id, task]) => [id, {
      status: task.status, attempts: task.attempts, failure_code: task.failure_code || null,
      retryable: task.retryable === true, recovery_action: task.recovery_action || null,
    }])),
    capability_decisions: Object.values(state.decisions || {}).map(({ decision, task_id, correlation_id }) => ({
      decision_id: decision.decision_id, task_id, grant_id: decision.grant_id,
      route_id: decision.route_id, allowed: decision.allowed, reason_code: decision.reason_code, correlation_id: correlation_id || null,
    })),
    runtime_receipts: Object.values(state.receipts || {}).map(({ receipt, correlation_id }) => ({
      receipt_id: receipt.receipt_id, decision_id: receipt.decision_id, task_id: receipt.task_id,
      grant_id: receipt.grant_id, outcome: receipt.outcome, correlation_id: correlation_id || null,
    })),
    route_dispositions: Object.values(state.route_dispositions || {}).map(({ route_disposition, task_id, correlation_id }) => ({
      route_id: route_disposition.route_id, mode: route_disposition.mode, status: route_disposition.status, task_id, correlation_id: correlation_id || null,
    })),
    events: state.events.map((event) => ({
      event_id: event.event_id, sequence: event.sequence, event_type: event.event_type,
      occurred_at: event.occurred_at, actor_id: event.actor_id,
      task_id: event.task_id, grant_id: event.grant_id, event_hash: event.event_hash,
    })),
  };
}

function projectEvidence(state) {
  const refs = [];
  for (const event of state?.events || []) {
    const candidates = [
      ...(Array.isArray(event.payload?.evidence_refs) ? event.payload.evidence_refs : []),
      ...(Array.isArray(event.payload?.receipt?.evidence_refs) ? event.payload.receipt.evidence_refs : []),
    ];
    if (!Array.isArray(candidates)) continue;
    for (const ref of candidates) {
      if (ref && typeof ref.uri === 'string' && /^[a-f0-9]{64}$/.test(ref.sha256 || '')) {
        refs.push({ uri: ref.uri, sha256: ref.sha256, event_id: event.event_id, task_id: event.task_id });
      }
    }
  }
  return refs;
}

module.exports = { projectRun, projectEvidence };
