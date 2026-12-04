'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const ROOT = path.resolve(__dirname, '../..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/operations-contracts/improvement-proposal.schema.json'), 'utf8'));
const projectionSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/operations-contracts/operations-projection.schema.json'), 'utf8'));
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validateSchema = ajv.compile(schema);
const validateProjection = ajv.compile(projectionSchema);
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}

function createProposal(input = {}) {
  const now = input.now === undefined ? new Date() : new Date(input.now);
  const expiresAt = new Date(input.expires_at);
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(expiresAt.getTime()) || expiresAt <= now || expiresAt.getTime() - now.getTime() > 90 * 86400000) {
    fail('PROPOSAL_EXPIRY_INVALID', 'proposal expiry must be in the future and within 90 days');
  }
  if (!input.metrics || typeof input.metrics !== 'object' || Array.isArray(input.metrics)
      || Object.values(input.metrics).some((value) => (typeof value !== 'number' && typeof value !== 'boolean') || (typeof value === 'number' && !Number.isFinite(value)))) {
    fail('PROPOSAL_METRICS_INVALID', 'proposal metrics must be aggregate numeric or boolean values, not raw telemetry');
  }
  const body = {
    contract_type: 'improvement-proposal', contract_version: '2.0.0', title: input.title, rationale: input.rationale,
    proposed_change: input.proposed_change, expected_benefit: input.expected_benefit,
    risk: input.risk, stop_condition: input.stop_condition,
    owner: input.owner, metrics: input.metrics, evidence_refs: input.evidence_refs || [], constraints: input.constraints || [],
    rollback: input.rollback, expires_at: expiresAt.toISOString(), status: 'recommendation', approval_required: true,
    ...(input.source_run_id !== undefined ? { source_run_id: input.source_run_id } : {}),
    ...(input.source_projection_sha256 !== undefined ? { source_projection_sha256: input.source_projection_sha256 } : {}),
  };
  body.proposal_id = `PROP-${crypto.createHash('sha256').update(JSON.stringify(canonical(body)), 'utf8').digest('hex').slice(0, 16)}`;
  if (!validateSchema(body)) fail('PROPOSAL_SCHEMA_INVALID', (validateSchema.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; '));
  return body;
}

function createProposalFromProjection(projection, input = {}) {
  if (!projection || !validateProjection(projection)) {
    fail('PROPOSAL_PROJECTION_INVALID', (validateProjection.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; ') || 'a valid operations projection is required');
  }
  const evidenceRefs = [...new Map(projection.evidence.map(({ uri, sha256 }) => [`${uri}\0${sha256}`, { uri, sha256 }])).values()]
    .sort((a, b) => `${a.uri}:${a.sha256}`.localeCompare(`${b.uri}:${b.sha256}`));
  if (!evidenceRefs.length) fail('PROPOSAL_EVIDENCE_REQUIRED', 'projection-backed proposals require at least one immutable evidence reference');

  const count = (items, predicate) => items.filter(predicate).length;
  const metrics = {
    task_total: projection.tasks.length,
    task_succeeded: count(projection.tasks, (task) => task.status === 'succeeded'),
    task_failed: count(projection.tasks, (task) => task.status === 'failed'),
    task_blocked: count(projection.tasks, (task) => task.status === 'blocked'),
    grant_consumed: count(projection.grants, (grant) => grant.consumed),
    decision_allowed: count(projection.decisions, (decision) => decision.allowed),
    decision_denied: count(projection.decisions, (decision) => !decision.allowed),
    receipt_succeeded: count(projection.receipts, (receipt) => receipt.outcome === 'succeeded'),
    receipt_failed: count(projection.receipts, (receipt) => ['failed', 'timed_out', 'cancelled'].includes(receipt.outcome)),
    receipt_denied: count(projection.receipts, (receipt) => receipt.outcome === 'denied'),
    recovery_actions: projection.recovery_outcomes.length,
  };
  if (projection.budget) {
    for (const dimension of ['input_tokens', 'output_tokens', 'tool_calls', 'estimated_cost_usd']) {
      metrics[`budget_consumed_${dimension}`] = projection.budget.consumed[dimension];
    }
  }
  const projectionHash = crypto.createHash('sha256').update(JSON.stringify(canonical(projection)), 'utf8').digest('hex');
  return createProposal({
    ...input,
    metrics,
    evidence_refs: evidenceRefs,
    source_run_id: projection.run_id,
    source_projection_sha256: projectionHash,
  });
}

function validateProposal(proposal, now = new Date()) {
  if (!validateSchema(proposal)) return { valid: false, reason: 'proposal-schema-invalid' };
  if (Date.parse(proposal.expires_at) <= new Date(now).getTime()) return { valid: false, reason: 'proposal-expired' };
  if (proposal.status !== 'recommendation' || proposal.approval_required !== true) return { valid: false, reason: 'proposal-not-recommendation-only' };
  return { valid: true, reason: 'recommendation-only; separate approval required before any change' };
}

module.exports = { createProposal, createProposalFromProjection, validateProposal };
