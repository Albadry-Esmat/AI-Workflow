'use strict';

// R4 provider-neutral protected control-state boundary. It deliberately has
// no file fallback: a missing provider blocks protected operations.
const crypto = require('node:crypto');
const contracts = require('./trust-provider-contracts');

function fail(code, message) { const error = new Error(message); error.code = code; throw error; }
function requireProvider(provider, method) {
  if (!provider || typeof provider !== 'object' || !provider.provider_id || typeof provider[method] !== 'function') fail('PROTECTED_STATE_UNAVAILABLE', `protected-state ${method} provider is unavailable`);
  return provider;
}

async function readVerifiedHead({ provider, verifier, run_id }) {
  const state = requireProvider(provider, 'readHead');
  let evidence;
  try { evidence = await state.readHead({ run_id }); } catch (error) { if (error?.code) throw error; fail('PROTECTED_STATE_UNAVAILABLE', 'protected head could not be read'); }
  return contracts.verifyEvidence({ verifier, kind: 'journalHead', evidence, expected: { run_id } });
}

async function assertJournalHead({ provider, verifier, run_id, sequence, event_hash }) {
  const verified = await readVerifiedHead({ provider, verifier, run_id });
  if (verified.evidence.sequence !== sequence || verified.evidence.event_hash !== event_hash) fail('JOURNAL_HEAD_MISMATCH', 'journal does not match the independently protected monotonic head');
  return verified;
}

async function consumeOnce({ provider, verifier, evidence, expected }) {
  const state = requireProvider(provider, 'consume');
  const verified = await contracts.verifyEvidence({ verifier, kind: 'consumption', evidence, expected });
  let result;
  try { result = await state.consume({ evidence: verified.evidence }); } catch (error) { if (error?.code) throw error; fail('PROTECTED_STATE_UNAVAILABLE', 'protected consumption provider did not respond'); }
  if (!result || result.consumed !== true || result.provider_id !== state.provider_id) fail('PROTECTED_CONSUMPTION_DENIED', 'protected consumption was not atomically accepted');
  return { evidence: verified.evidence, result };
}

// R4 operations use provider-created evidence.  Callers must not be able to
// mint a consumption record, choose its revision, or turn a local ledger into
// an authority.  Production adapters must implement these methods with a
// transactional protected-state service; test adapters are injected by tests.
function requireEvent(event) {
  if (!event || typeof event.run_id !== 'string' || !event.run_id
      || !Number.isInteger(event.sequence) || event.sequence < 0
      || typeof event.event_hash !== 'string' || !/^[a-f0-9]{64}$/.test(event.event_hash)) {
    fail('PROTECTED_JOURNAL_EVENT_INVALID', 'protected journal append requires a canonical run, sequence, and event hash');
  }
  return event;
}

function requireOutcome(result, state, operation) {
  if (!result || result.provider_id !== state.provider_id) {
    fail('PROTECTED_STATE_UNAVAILABLE', `protected-state ${operation} provider returned an untrusted response`);
  }
  return result;
}

async function appendAndAdvance({ provider, verifier, event, expected_head = null }) {
  const state = requireProvider(provider, 'appendAndAdvance');
  const canonicalEvent = requireEvent(event);
  let result;
  try {
    result = await state.appendAndAdvance({
      run_id: canonicalEvent.run_id,
      event: canonicalEvent,
      expected_head,
    });
  } catch (error) {
    if (error?.code) throw error;
    fail('PROTECTED_APPEND_UNAVAILABLE', 'protected journal append could not be confirmed');
  }
  requireOutcome(result, state, 'appendAndAdvance');
  if (!['appended', 'idempotent'].includes(result.outcome)) {
    fail('PROTECTED_JOURNAL_CONFLICT', 'protected journal append was not accepted atomically');
  }
  const verified = await contracts.verifyEvidence({ verifier, kind: 'journalHead', evidence: result.anchor, expected: {
    run_id: canonicalEvent.run_id,
    sequence: canonicalEvent.sequence,
    event_hash: canonicalEvent.event_hash,
  } });
  if (expected_head && result.anchor.revision !== expected_head.revision + 1 && result.outcome === 'appended') {
    fail('PROTECTED_JOURNAL_REVISION_INVALID', 'protected journal anchor did not advance exactly once');
  }
  return { outcome: result.outcome, anchor: verified.evidence, verification: verified.verification };
}

async function verifyJournalReplay({ provider, verifier, run_id, events }) {
  if (!Array.isArray(events) || events.length === 0) fail('PROTECTED_JOURNAL_REPLAY_INVALID', 'protected replay requires a non-empty canonical event stream');
  let summary;
  try { summary = require('./run-reducer').validateSignedEvents(events, run_id); }
  catch (error) { if (error?.code) throw error; fail('PROTECTED_JOURNAL_REPLAY_INVALID', 'signed journal replay could not be verified'); }
  if (summary.run_id !== run_id) fail('PROTECTED_JOURNAL_REPLAY_INVALID', 'journal replay run id does not match requested run');
  return assertJournalHead({ provider, verifier, run_id, sequence: summary.sequence, event_hash: summary.event_hash });
}

function scopeHash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function consumeProtectedResource({ provider, verifier, resource_type, resource_id, run_id, execution_id, scope_hash }) {
  if (!['execution-grant', 'verified-approval'].includes(resource_type)
      || ![resource_id, run_id, execution_id, scope_hash].every((value) => typeof value === 'string' && value)) {
    fail('PROTECTED_CONSUMPTION_INVALID', 'protected consumption requires a complete resource binding');
  }
  const state = requireProvider(provider, 'consumeResource');
  let result;
  try {
    result = await state.consumeResource({ resource_type, resource_id, run_id, execution_id, scope_hash });
  } catch (error) {
    if (error?.code) throw error;
    fail('PROTECTED_STATE_UNAVAILABLE', 'protected consumption provider did not respond');
  }
  requireOutcome(result, state, 'consumeResource');
  if (result.outcome === 'replayed') fail('PROTECTED_CONSUMPTION_REPLAYED', 'protected resource has already been consumed');
  if (result.outcome !== 'consumed') fail('PROTECTED_CONSUMPTION_DENIED', 'protected consumption was not atomically accepted');
  const verified = await contracts.verifyEvidence({ verifier, kind: 'consumption', evidence: result.record, expected: {
    resource_type, resource_id, run_id, execution_id, scope_hash, authority_id: state.provider_id,
  } });
  return { evidence: verified.evidence, verification: verified.verification };
}

async function consumeProtectedGrant({ provider, verifier, grant, request }) {
  if (!grant || !request || !grant.grant_id || !grant.run_id || !grant.agent_identity?.execution_id) {
    fail('PROTECTED_CONSUMPTION_INVALID', 'grant consumption requires a canonical execution grant and request');
  }
  const binding = scopeHash({ task_id: grant.task_id, source_sha: grant.source_sha, model_id: grant.model_id,
    runtime_id: grant.runtime_id, tool: request.tool, path: request.path || '' });
  return consumeProtectedResource({ provider, verifier, resource_type: 'execution-grant', resource_id: grant.grant_id,
    run_id: grant.run_id, execution_id: grant.agent_identity.execution_id, scope_hash: binding });
}

async function consumeProtectedDecision({ provider, verifier, decision, run_id, action, gate_id }) {
  if (!decision || !decision.decision_id || !decision.execution_id || !decision.subject_hash || !run_id || !action || !gate_id) {
    fail('PROTECTED_CONSUMPTION_INVALID', 'decision consumption requires a canonical decision, run, action, and gate');
  }
  const binding = scopeHash({ gate_id, action, subject_hash: decision.subject_hash, gate_class: decision.gate_class || null });
  return consumeProtectedResource({ provider, verifier, resource_type: 'verified-approval', resource_id: decision.decision_id,
    run_id, execution_id: decision.execution_id, scope_hash: binding });
}

module.exports = { readVerifiedHead, assertJournalHead, consumeOnce, appendAndAdvance, verifyJournalReplay,
  consumeProtectedResource, consumeProtectedGrant, consumeProtectedDecision, scopeHash };
