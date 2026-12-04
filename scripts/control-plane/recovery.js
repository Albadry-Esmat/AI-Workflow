'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const checkpointer = require('../checkpointer');
const trustContracts = require('./trust-provider-contracts');
const trustStore = require('./trust-store');
const { canonical } = require('./compiler');

const ROOT = path.resolve(__dirname, '../..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/execution-contracts/recovery-decision.schema.json'), 'utf8'));
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);
const VERIFIED_CHECKPOINTS = new WeakSet();

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function inspectCheckpoint(threadId, { runId, taskId, sourceSha } = {}) {
  const latest = checkpointer.latestCheckpoint(threadId);
  if (!latest) return { compatible: false, checkpoint_ref: null, reason: 'no checkpoint exists' };
  const ref = `sha256:${crypto.createHash('sha256').update(JSON.stringify(latest), 'utf8').digest('hex')}`;
  const compatible = Boolean(runId && taskId && sourceSha && latest.run_id === runId && latest.task_id === taskId && latest.source_sha === sourceSha);
  return {
    compatible, verified: false, checkpoint_ref: ref, record: latest,
    proof: latest.checkpoint_proof || null,
    reason: compatible ? 'local checkpoint matches the subject but is not independently authenticated' : 'checkpoint is not bound to the exact run, task, and source SHA',
  };
}

function inspectJournal(journalPath, { runId, taskId, sourceSha } = {}) {
  let state;
  try { state = require('./run-reducer').replayEvents(journalPath); }
  catch (error) { fail('RECOVERY_JOURNAL_INVALID', `event journal could not be verified: ${error.message}`); }
  const task = state.tasks?.[taskId];
  const workflowSha = state.workflow?.source_sha || state.normal_task?.source_sha || null;
  const head = state.events.at(-1) || null;
  const compatible = Boolean(state.run_id === runId && task && workflowSha === sourceSha && head);
  if (!compatible) return { compatible: false, reason: 'journal does not match the exact run, task, and source SHA' };
  const maxAttempts = task.spec.max_attempts || 3;
  const tokenLimit = Number.isInteger(task.spec.token_limit) ? task.spec.token_limit : 0;
  const tokensUsed = Number.isInteger(task.tokens_used) ? task.tokens_used : 0;
  return {
    compatible: true, run_id: state.run_id, task_id: task.spec.task_id, source_sha: workflowSha,
    sequence: head.sequence, head_hash: head.event_hash, attempts: task.attempts,
    max_attempts: maxAttempts, attempts_remaining: Math.max(0, maxAttempts - task.attempts),
    token_limit: tokenLimit, tokens_used: tokensUsed,
    token_usage_verified: task.usage_complete === true,
    token_limit_remaining: Math.max(0, tokenLimit - tokensUsed),
  };
}

function checkpointEvidenceHash(record) {
  const { checkpoint_proof, ts, ...payload } = record;
  return crypto.createHash('sha256').update(canonical(payload), 'utf8').digest('hex');
}

async function verifyCheckpoint(checkpoint, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) fail('CHECKPOINT_OPTIONS_INVALID', 'checkpoint verification options must be an object');
  if (Object.hasOwn(options, 'verifier')) fail('CHECKPOINT_VERIFIER_OVERRIDE_DENIED', 'checkpoint trust roots are loaded from the configured control-plane trust store');
  if (Object.hasOwn(options, 'now')) fail('CHECKPOINT_TIME_OVERRIDE_DENIED', 'checkpoint verification time is system-controlled');
  const { journalPath } = options;
  const now = Date.now();
  if (!checkpoint?.compatible || !checkpoint.proof || !checkpoint.record) {
    fail('CHECKPOINT_PROOF_REQUIRED', 'a subject-matched checkpoint with a protected proof is required');
  }
  if (!Number.isFinite(now)) fail('CHECKPOINT_TIME_INVALID', 'checkpoint verification time must be valid');
  const journal = inspectJournal(journalPath, {
    runId: checkpoint.record.run_id, taskId: checkpoint.record.task_id, sourceSha: checkpoint.record.source_sha,
  });
  if (!journal.compatible) fail('CHECKPOINT_JOURNAL_MISMATCH', journal.reason);
  const proof = checkpoint.proof;
  if (checkpointEvidenceHash(checkpoint.record) !== proof.evidence_sha256) {
    fail('CHECKPOINT_EVIDENCE_MISMATCH', 'checkpoint proof does not bind the exact checkpoint payload');
  }
  if (proof.journal_sequence !== journal.sequence || proof.journal_head_hash !== journal.head_hash) {
    fail('CHECKPOINT_JOURNAL_MISMATCH', 'checkpoint proof does not bind the verified journal head');
  }
  if (journal.token_usage_verified !== true) {
    fail('CHECKPOINT_USAGE_UNVERIFIED', 'checkpoint cannot resume because replayed runtime receipts do not contain verified token usage');
  }
  if (proof.remaining_budget.attempts_remaining > journal.attempts_remaining) {
    fail('RECOVERY_BUDGET_RESET', 'checkpoint proof would increase the remaining task-attempt budget');
  }
  if (proof.remaining_budget.token_limit_remaining > journal.token_limit_remaining) {
    fail('RECOVERY_BUDGET_RESET', 'checkpoint proof would increase the remaining task-token budget');
  }
  const issuedAt = Date.parse(proof.issued_at);
  const expiresAt = Date.parse(proof.expires_at);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || issuedAt > now || expiresAt <= now) {
    fail('CHECKPOINT_PROOF_STALE', 'checkpoint proof is future-dated or expired');
  }
  const parsedProof = trustContracts.parseEvidence('checkpoint', proof);
  const expected = {
    run_id: journal.run_id, task_id: journal.task_id, source_sha: journal.source_sha,
    journal_sequence: journal.sequence, journal_head_hash: journal.head_hash,
  };
  trustContracts.assertBindings(parsedProof, expected);
  const { signature, ...signedProof } = parsedProof;
  trustStore.verify(signedProof, parsedProof.issuer_key_id, signature, 'checkpoint', parsedProof.issuer_id);
  const verified = { ...checkpoint, verified: true, journal, attempts_remaining: proof.remaining_budget.attempts_remaining, token_limit_remaining: proof.remaining_budget.token_limit_remaining };
  VERIFIED_CHECKPOINTS.add(verified);
  return verified;
}

function classifyFailure({ runId, taskId, failureCode, category, attempt, maxAttempts = 3, retryable = false, checkpoint = null, budgetPreserved = true, now = new Date().toISOString() }) {
  if (budgetPreserved !== true) fail('RECOVERY_BUDGET_RESET', 'recovery must preserve the existing budget');
  if (!Number.isInteger(attempt) || attempt < 1 || !Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10 || attempt > maxAttempts) {
    fail('RECOVERY_ATTEMPT_INVALID', 'attempt must be within the configured retry bound');
  }
  const validCategories = new Set(['validation', 'authorization', 'dependency', 'timeout', 'tool', 'budget', 'cancelled', 'stale_evidence', 'unknown']);
  if (!validCategories.has(category)) fail('RECOVERY_CATEGORY_INVALID', 'unsupported failure category');
  if (typeof failureCode !== 'string' || !/^[A-Z0-9_.-]+$/.test(failureCode)) fail('RECOVERY_FAILURE_CODE_INVALID', 'stable failure code is required');
  let action;
  let reason;
  if (category === 'cancelled') {
    action = 'cancel'; reason = 'cancellation is terminal; no automatic replay is permitted';
  } else if (category === 'authorization' || category === 'validation' || category === 'dependency' || category === 'stale_evidence') {
    action = 'block'; reason = `${category} failures require a new authorized or corrected input`;
  } else if (category === 'budget' || category === 'unknown') {
    action = 'escalate'; reason = `${category} failures require explicit operator review`;
  } else if (!retryable || attempt >= maxAttempts) {
    action = 'escalate'; reason = retryable ? 'retry limit exhausted' : 'failure is not classified as safely retryable';
  } else if (checkpoint && VERIFIED_CHECKPOINTS.has(checkpoint) && checkpoint.compatible === true && typeof checkpoint.checkpoint_ref === 'string') {
    action = 'resume'; reason = 'verified checkpoint is available; resume without resetting budget';
  } else {
    action = 'retry'; reason = 'bounded retry is safe; no compatible checkpoint was supplied';
  }
  const decision = {
    contract_type: 'recovery-decision', contract_version: '1.0.0',
    decision_id: `REC-${crypto.randomBytes(8).toString('hex')}`,
    run_id: runId, task_id: taskId, failure_code: failureCode,
    failure_category: category, action, attempt, max_attempts: maxAttempts,
    budget_preserved: true,
    checkpoint_ref: action === 'resume' ? checkpoint.checkpoint_ref : null,
    reason, decided_at: now,
  };
  if (!validate(decision)) fail('RECOVERY_DECISION_INVALID', ajv.errors.map((error) => `${error.instancePath || '/'} ${error.message}`).join('; '));
  return decision;
}

module.exports = { classifyFailure, inspectCheckpoint, inspectJournal, verifyCheckpoint, checkpointEvidenceHash };
