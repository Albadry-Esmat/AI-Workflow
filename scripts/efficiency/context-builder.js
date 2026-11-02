'use strict';

const crypto = require('node:crypto');

function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}
function fail(code, message) { throw Object.assign(new Error(message), { code }); }

function buildContextPackage({ candidates = [], max_tokens: maxTokens } = {}) {
  if (!Array.isArray(candidates) || !Number.isSafeInteger(maxTokens) || maxTokens < 0) fail('CONTEXT_INPUT_INVALID', 'context candidates and a non-negative integer token ceiling are required');
  const excluded = [];
  const grouped = new Map();
  for (const candidate of candidates) {
    if (!candidate || typeof candidate.id !== 'string' || !candidate.id || typeof candidate.text !== 'string') fail('CONTEXT_CANDIDATE_INVALID', 'each context candidate requires an id and text');
    if (candidate.fresh === false) {
      if (candidate.protected === true) fail('PROTECTED_CONTEXT_STALE', `protected context ${candidate.id} is stale`);
      excluded.push({ id: candidate.id, reason: 'stale-evidence' });
      continue;
    }
    const contentHash = sha256(candidate.text);
    const tokenCount = candidate.token_count === undefined ? Math.ceil(Buffer.byteLength(candidate.text, 'utf8') / 4) : candidate.token_count;
    if (!Number.isSafeInteger(tokenCount) || tokenCount < 0) fail('CONTEXT_TOKEN_COUNT_INVALID', `candidate ${candidate.id} has an invalid token count`);
    if (candidate.score !== undefined && (!Number.isFinite(candidate.score) || candidate.score < 0 || candidate.score > 1)) fail('CONTEXT_SCORE_INVALID', `candidate ${candidate.id} score must be between 0 and 1`);
    const existing = grouped.get(contentHash);
    if (existing) {
      existing.aliases.push(candidate.id);
      if (candidate.id.localeCompare(existing.id) < 0) existing.id = candidate.id;
      existing.protected ||= candidate.protected === true;
      existing.score = Math.max(existing.score, candidate.score || 0);
      existing.token_count = Math.max(existing.token_count, tokenCount);
      if (candidate.token_count !== undefined) existing.token_count_provenance = 'provided';
      if (candidate.evidence_id) existing.evidence_ids.push(candidate.evidence_id);
    } else {
      grouped.set(contentHash, {
        id: candidate.id, aliases: [candidate.id], text: candidate.text, content_sha256: contentHash,
        evidence_ids: candidate.evidence_id ? [candidate.evidence_id] : [],
        token_count: tokenCount, token_count_provenance: candidate.token_count === undefined ? 'estimated' : 'provided',
        protected: candidate.protected === true, score: candidate.score || 0,
      });
    }
  }
  const entries = [...grouped.values()].map((entry) => ({ ...entry, aliases: [...new Set(entry.aliases)].sort(), evidence_ids: [...new Set(entry.evidence_ids)].sort() }));
  entries.sort((a, b) => Number(b.protected) - Number(a.protected) || b.score - a.score || a.id.localeCompare(b.id));
  const protectedTotal = entries.filter((item) => item.protected).reduce((sum, item) => sum + item.token_count, 0);
  if (protectedTotal > maxTokens) fail('PROTECTED_CONTEXT_OVER_BUDGET', 'protected context exceeds the available token budget; no protected material was truncated or dropped');
  let used = 0;
  const items = [];
  for (const entry of entries) {
    if (items.some((item) => item.content_sha256 === entry.content_sha256)) {
      for (const alias of entry.aliases) excluded.push({ id: alias, reason: 'duplicate-content' });
      continue;
    }
    if (used + entry.token_count > maxTokens) {
      if (entry.protected) fail('PROTECTED_CONTEXT_OVER_BUDGET', `protected context ${entry.id} cannot fit without exceeding the budget`);
      for (const alias of entry.aliases) excluded.push({ id: alias, reason: 'budget-limit' });
      continue;
    }
    used += entry.token_count;
    items.push({
      id: entry.id, text: entry.text, content_sha256: entry.content_sha256,
      evidence_id: entry.evidence_ids[0] || null, evidence_ids: entry.evidence_ids,
      token_count: entry.token_count, token_count_provenance: entry.token_count_provenance,
      protected: entry.protected,
    });
    for (const alias of entry.aliases.slice(1)) excluded.push({ id: alias, reason: 'duplicate-content' });
  }
  const body = { contract_type: 'context-package', contract_version: '1.0.0', max_tokens: maxTokens, estimated_tokens: used, items, excluded: excluded.sort((a, b) => a.id.localeCompare(b.id) || a.reason.localeCompare(b.reason)) };
  const packageHash = sha256(JSON.stringify(canonical(body)));
  return { ...body, package_id: `CTX-${packageHash.slice(0, 16)}`, package_hash: packageHash };
}

module.exports = { buildContextPackage };
