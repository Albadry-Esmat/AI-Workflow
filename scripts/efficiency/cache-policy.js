'use strict';

const invocationCache = require('../invocation-cache');

const PURPOSES = new Set(['context', 'analysis', 'planning', 'pipeline-step', 'gate-evidence', 'runtime']);

function createCachePolicy() {
  function key(input = {}) {
    const { purpose, source_sha: sourceSha, model_id: modelId, context_hash: contextHash, policy_version: policyVersion, input_hash: inputHash = null } = input;
    if (!PURPOSES.has(purpose) || !/^[0-9a-f]{40,64}$/.test(sourceSha || '') || !modelId || !/^[0-9a-f]{64}$/.test(contextHash || '') || !policyVersion) {
      throw Object.assign(new Error('cache key must bind a known purpose, exact source revision, model, context and policy'), { code: 'CACHE_BINDING_INVALID' });
    }
    if (inputHash !== null && !/^[0-9a-f]{64}$/.test(inputHash)) throw Object.assign(new Error('cache input hash must be SHA-256'), { code: 'CACHE_BINDING_INVALID' });
    const binding = { purpose, source_sha: sourceSha, model_id: modelId, context_hash: contextHash, policy_version: policyVersion, input_hash: inputHash };
    return invocationCache.key(`aiw-${purpose}`, binding, sourceSha);
  }

  function eligibility(entry = {}, { purpose = entry.purpose, currentSourceSha = null, gateEvidence = false } = {}) {
    if (!PURPOSES.has(purpose)) return { eligible: false, reason: 'cache purpose is unknown' };
    if (purpose === 'runtime' || purpose === 'gate-evidence' || gateEvidence) return { eligible: false, reason: 'runtime and gate-evidence outputs must come from a fresh execution' };
    if (!entry.source_sha) return { eligible: false, reason: 'cache entry is not source-revision bound' };
    if (!entry.model_id || !entry.context_hash || !entry.policy_version) return { eligible: false, reason: 'cache entry lacks exact model, context, or policy binding' };
    if (currentSourceSha && entry.source_sha !== currentSourceSha) return { eligible: false, reason: 'source revision changed' };
    if (entry.stale === true || entry.protected_context_changed === true || entry.gate_evidence_changed === true) return { eligible: false, reason: 'cache entry is stale or bound context changed' };
    return { eligible: true, reason: entry.cache_hit ? 'eligible for reuse only; never sole gate evidence' : 'eligible for purpose-scoped reuse' };
  }

  function gateEvidenceEligibility(entry, currentSourceSha) {
    if (entry?.cache_hit) return { eligible: false, reason: 'cache-hit outputs are never sole gate evidence' };
    return invocationCache.eligibleAsGateEvidence(entry, currentSourceSha);
  }

  return Object.freeze({ key, eligibility, gateEvidenceEligibility });
}

module.exports = { createCachePolicy, PURPOSES };
