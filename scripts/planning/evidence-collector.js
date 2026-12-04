'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

function repositoryRevision(root) {
  try {
    const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^[0-9a-f]{40,64}$/.test(revision) ? revision : null;
  } catch { return null; }
}

function collectEvidence({ query, repoRoot = process.cwd(), maxResults = 20, ttlMs = 300000, observedAt = new Date(), searchRunner = spawnSync } = {}) {
  if (typeof query !== 'string' || !query.trim() || query.length > 2000) throw Object.assign(new Error('a non-empty bounded repository query is required'), { code: 'EVIDENCE_QUERY_INVALID' });
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100) throw Object.assign(new Error('maxResults must be between 1 and 100'), { code: 'EVIDENCE_RESULT_LIMIT_INVALID' });
  if (!Number.isInteger(ttlMs) || ttlMs < 1000 || ttlMs > 86400000) throw Object.assign(new Error('evidence freshness TTL must be between one second and one day'), { code: 'EVIDENCE_TTL_INVALID' });
  const root = fs.realpathSync(repoRoot);
  const observed = observedAt instanceof Date ? observedAt : new Date(observedAt);
  if (!Number.isFinite(observed.getTime())) throw Object.assign(new Error('evidence observation time is invalid'), { code: 'EVIDENCE_TIME_INVALID' });
  const queryHash = sha256(query.trim());
  const sourceRevision = repositoryRevision(root);
  const result = searchRunner('rg', [
    '--json', '--line-number', '--fixed-strings', '--max-count', '1', '--hidden',
    '--glob', '!.git/**', '--glob', '!node_modules/**', '--glob', '!graphify-out/**',
    '--glob', '!**/.DS_Store', '--', query.trim(), '.',
  ], { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (result.error) {
    const detail = result.error.code === 'ENOENT'
      ? 'missing prerequisite: ripgrep (rg) is not installed or not on PATH; run the toolchain check and install the declared prerequisite'
      : result.error.message;
    throw Object.assign(new Error(`repository search failed: ${detail}`), { code: 'EVIDENCE_SEARCH_FAILED' });
  }
  if (result.status !== 0 && result.status !== 1) throw Object.assign(new Error('repository search failed closed'), { code: 'EVIDENCE_SEARCH_FAILED' });

  const rows = [];
  for (const line of (result.stdout || '').split('\n').filter(Boolean)) {
    let record;
    try { record = JSON.parse(line); } catch { throw Object.assign(new Error('repository search returned malformed structured output'), { code: 'EVIDENCE_SEARCH_OUTPUT_INVALID' }); }
    if (record.type !== 'match') continue;
    const relative = record.data?.path?.text;
    const lineNumber = record.data?.line_number;
    if (typeof relative !== 'string' || !Number.isInteger(lineNumber) || lineNumber < 1) continue;
    const absolute = path.resolve(root, relative);
    if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) continue;
    let realPath;
    try { realPath = fs.realpathSync(absolute); } catch { continue; }
    if (realPath !== root && !realPath.startsWith(`${root}${path.sep}`)) continue;
    const normalized = path.relative(root, realPath).split(path.sep).join('/');
    const content = fs.readFileSync(realPath);
    const contentHash = sha256(content);
    const source = `repo://${normalized}#L${lineNumber}`;
    const evidenceId = `EVID-${sha256(`${source}\n${contentHash}\n${queryHash}`).slice(0, 16)}`;
    rows.push({
      contract_type: 'planning-evidence', contract_version: '1.0.0', evidence_id: evidenceId,
      source_type: 'repository', source, source_revision: sourceRevision, path: normalized,
      line_start: lineNumber, line_end: lineNumber, content_sha256: contentHash,
      observed_at: observed.toISOString(), fresh_until: new Date(observed.getTime() + ttlMs).toISOString(), query_sha256: queryHash,
    });
  }
  rows.sort((a, b) => a.path.localeCompare(b.path) || a.line_start - b.line_start || a.evidence_id.localeCompare(b.evidence_id));
  return { contract_type: 'planning-evidence-set', contract_version: '1.0.0', query_sha256: queryHash, source_revision: sourceRevision, evidence: rows.slice(0, maxResults) };
}

module.exports = { collectEvidence };
