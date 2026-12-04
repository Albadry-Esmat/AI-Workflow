'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { countCatalog, validateDocumentedClaims, validateCatalogCounts } = require('../scripts/validate-catalog-counts');

test('documented catalog and agent counts match canonical sources', () => {
  const result = validateCatalogCounts();
  assert.deepEqual(result.failures, []);
  assert.equal(result.totalCatalogEntries, 133);
  assert.equal(result.counts.configuredAgentRoles, 25);
  assert.equal(result.counts.agentInstructionFiles, 21);
});

test('catalog count validation rejects a stale numeric statement even if correct counts appear elsewhere', () => {
  const counts = countCatalog();
  const readme = fs.readFileSync('README.md', 'utf8').replace(
    '20 repository-defined subagents',
    '23 specialized subagents',
  );
  const agents = fs.readFileSync('docs/agents.md', 'utf8');
  const failures = validateDocumentedClaims(counts, readme, agents);
  assert.ok(failures.some((failure) => failure.includes('23 specialized subagents')));
});
