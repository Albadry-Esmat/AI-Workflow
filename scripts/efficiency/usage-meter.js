'use strict';

const crypto = require('node:crypto');

const PROVENANCE = new Set(['estimated', 'measured-local', 'provider-reported', 'billed']);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}

function normalizeUsage(input = {}) {
  const { input_tokens: inputTokens, output_tokens: outputTokens, provenance, source_id: sourceId, observed_at: observedAt, cost = null } = input;
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0
      || !Number.isSafeInteger(inputTokens + outputTokens) || !PROVENANCE.has(provenance) || typeof sourceId !== 'string' || !sourceId.trim()) {
    throw Object.assign(new Error('usage requires non-negative token counts, declared provenance, and a source identifier'), { code: 'USAGE_RECORD_INVALID' });
  }
  if (cost !== null && (!cost || typeof cost !== 'object' || !Number.isFinite(cost.amount) || cost.amount < 0
      || !/^[A-Z]{3}$/.test(cost.currency || '') || !['estimated', 'provider-reported', 'billed'].includes(cost.provenance)
      || typeof cost.source_id !== 'string' || !cost.source_id.trim())) {
    throw Object.assign(new Error('cost must carry amount, currency, provenance, and an independent source identifier'), { code: 'USAGE_COST_INVALID' });
  }
  const timestamp = observedAt === undefined ? new Date().toISOString() : new Date(observedAt).toISOString();
  const body = {
    contract_type: 'usage-record', contract_version: '1.0.0',
    input_tokens: inputTokens, output_tokens: outputTokens, total_tokens: inputTokens + outputTokens,
    provenance, source_id: sourceId.trim(), observed_at: timestamp, cost: cost ? { ...cost } : null,
  };
  body.usage_id = `USAGE-${crypto.createHash('sha256').update(JSON.stringify(canonical(body)), 'utf8').digest('hex').slice(0, 16)}`;
  return body;
}

module.exports = { normalizeUsage };
