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

async function readOptionalVerifiedHead({ provider, verifier, run_id }) {
  const state = requireProvider(provider, 'readHead');
  let evidence;
  try { evidence = await state.readHead({ run_id }); } catch (error) { if (error?.code) throw error; fail('PROTECTED_STATE_UNAVAILABLE', 'protected head could not be read'); }
  if (evidence === null) return null; // Absence grants nothing; conditional creation still decides.
  return contracts.verifyEvidence({ verifier, kind: 'journalHead', evidence, expected: {
    run_id, authority_id: state.authority_id || state.provider_id,
    ...(state.issuer_key_id ? { issuer_key_id: state.issuer_key_id } : {}),
  } });
}

async function readVerifiedHead(input) {
  const result = await readOptionalVerifiedHead(input);
  if (!result) fail('PROTECTED_HEAD_MISSING', 'protected journal head does not exist');
  return result;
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

async function appendProtected({ provider, verifier, event, expected_head = null, consumption = null, operation }) {
  const state = requireProvider(provider, operation);
  const canonicalEvent = requireEvent(event);
  let result;
  try {
    result = await state[operation]({
      run_id: canonicalEvent.run_id,
      event: canonicalEvent,
      expected_head,
      ...(consumption ? { consumption } : {}),
    });
  } catch (error) {
    if (error?.code) throw error;
    fail('PROTECTED_APPEND_UNAVAILABLE', 'protected journal append could not be confirmed');
  }
  requireOutcome(result, state, operation);
  if (!['appended', 'idempotent'].includes(result.outcome)) {
    fail('PROTECTED_JOURNAL_CONFLICT', 'protected journal append was not accepted atomically');
  }
  const verified = await contracts.verifyEvidence({ verifier, kind: 'journalHead', evidence: result.anchor, expected: {
    run_id: canonicalEvent.run_id,
    sequence: canonicalEvent.sequence,
    event_hash: canonicalEvent.event_hash,
    authority_id: state.authority_id || state.provider_id,
    ...(state.issuer_key_id ? { issuer_key_id: state.issuer_key_id } : {}),
  } });
  if (expected_head && result.anchor.revision !== expected_head.revision + 1 && result.outcome === 'appended') {
    fail('PROTECTED_JOURNAL_REVISION_INVALID', 'protected journal anchor did not advance exactly once');
  }
  let consumed = null;
  if (consumption) consumed = await contracts.verifyEvidence({ verifier, kind: 'consumption', evidence: result.record, expected: {
    ...consumption, authority_id: state.authority_id || state.provider_id,
  } });
  return { outcome: result.outcome, anchor: verified.evidence, verification: verified.verification,
    ...(consumed ? { consumption: consumed.evidence, consumption_verification: consumed.verification } : {}) };
}

async function appendAndAdvance(input) {
  if (input?.event?.event_type === 'INVOCATION_PREPARED') fail('PROTECTED_INVOCATION_ATOMIC_REQUIRED', 'invocation reservation cannot use an unpaired head append');
  return appendProtected({ ...input, operation: 'appendAndAdvance', consumption: null });
}

function invocationConsumption({ event, grant, decision }) {
  const intent = require('./invocation-intent').validateInvocationIntent(event?.payload?.intent, { grant, decision });
  if (!grant || !decision || event.event_type !== 'INVOCATION_PREPARED'
      || event.run_id !== intent.run_id || event.task_id !== intent.task_id || event.grant_id !== intent.grant_id
      || typeof grant.agent_identity?.execution_id !== 'string' || !grant.agent_identity.execution_id) {
    fail('PROTECTED_INVOCATION_BINDING_INVALID', 'protected invocation must bind the exact reducer-owned grant, decision and execution');
  }
  return { resource_type: 'execution-grant', resource_id: intent.grant_id,
    run_id: intent.run_id, execution_id: grant.agent_identity.execution_id, scope_hash: intent.invocation_id.slice(4) };
}

async function appendInvocation({ provider, verifier, event, expected_head = null, grant, decision }) {
  const consumption = invocationConsumption({ event, grant, decision });
  return appendProtected({ provider, verifier, event, expected_head, consumption, operation: 'appendInvocation' });
}

async function verifyInvocationConsumption({ provider, verifier, event, grant, decision }) {
  const consumption = invocationConsumption({ event, grant, decision });
  const state = requireProvider(provider, 'readInvocation');
  let result;
  try { result = await state.readInvocation({ run_id: event.run_id, event, consumption }); }
  catch (error) { if (error?.code) throw error; fail('PROTECTED_STATE_UNAVAILABLE', 'invocation consumption proof could not be read'); }
  requireOutcome(result, state, 'readInvocation');
  if (result.event_hash !== event.event_hash || result.invocation_id !== event.payload.intent.invocation_id) {
    fail('PROTECTED_INVOCATION_BINDING_INVALID', 'protected consumption proof does not bind the prepared signed event');
  }
  return contracts.verifyEvidence({ verifier, kind: 'consumption', evidence: result.record,
    expected: { ...consumption, authority_id: state.authority_id || state.provider_id } });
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
    resource_type, resource_id, run_id, execution_id, scope_hash, authority_id: state.authority_id || state.provider_id,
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

module.exports = { readOptionalVerifiedHead, readVerifiedHead, assertJournalHead, consumeOnce, appendAndAdvance, appendInvocation, verifyInvocationConsumption, verifyJournalReplay,
  consumeProtectedResource, consumeProtectedGrant, consumeProtectedDecision, scopeHash };
