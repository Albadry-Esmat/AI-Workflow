'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getIdentifierCollisionGroups, validateCompletionLedger } = require('../scripts/validate-completion-ledger');

const ledgerPath = path.join(__dirname, '..', 'specs', 'PROJECT-COMPLETION-LEDGER.json');
const sourceLedger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));

test('completion ledger count, qualified IDs and duplicate display-ID register are consistent', () => {
  const result = validateCompletionLedger(sourceLedger, { verifySources: true });
  assert.deepEqual(result.failures, []);
  assert.equal(result.summary.obligationCount, 555);
  assert.equal(result.summary.identifierCollisionGroups, 23);
  assert.equal(result.summary.unresolvedCount, sourceLedger.obligations.length);
  assert.equal(result.summary.deferredCount, 43);
  assert.equal(sourceLedger.supplemental_reconciliation.master_roadmap_mirror_links, 18);
});

test('repeated displayed IDs are allowed only as distinct source-qualified records and must be indexed', () => {
  const ledger = {
    obligation_counts: { root_task: 1, roadmap_task: 1 },
    obligations: [
      { id: 'root_task:root.md:TASK-1', kind: 'root_task', source: 'root.md', source_identifier: 'TASK-1', source_line: 1, description: 'root copy', closure_status: 'needs_verification', scope: 'current' },
      { id: 'roadmap_task:roadmap.md:TASK-1', kind: 'roadmap_task', source: 'roadmap.md', source_identifier: 'TASK-1', source_line: 2, description: 'roadmap copy', closure_status: 'needs_verification', scope: 'current' },
    ],
  };
  ledger.identifier_collision_groups = getIdentifierCollisionGroups(ledger.obligations)
    .map((group) => ({ ...group, resolution: 'Distinct source-qualified records.' }));
  assert.deepEqual(validateCompletionLedger(ledger, { enforceBaseline: false }).failures, []);
  ledger.identifier_collision_groups = [];
  assert.ok(validateCompletionLedger(ledger, { enforceBaseline: false }).failures.some((failure) => failure.includes('identifier_collision_groups')));
});

test('validator rejects count drift, unqualified collisions and malformed source references', () => {
  const ledger = {
    obligation_counts: { root_task: 2 },
    obligations: [
      { id: 'root_task:root.md:TASK-1', kind: 'root_task', source: 'root.md', source_identifier: 'TASK-1', source_line: 0, description: 'one', closure_status: 'needs_verification', scope: 'current' },
      { id: 'root_task:root.md:TASK-1', kind: 'root_task', source: 'root.md', source_identifier: 'TASK-1', source_line: 2, description: 'duplicate', closure_status: 'needs_verification', scope: 'current' },
    ],
    identifier_collision_groups: [],
  };
  const failures = validateCompletionLedger(ledger, { enforceBaseline: false }).failures.join('\n');
  assert.match(failures, /source_line must be a positive integer/);
  assert.match(failures, /duplicate qualified ID/);
  assert.match(failures, /duplicate record within the same source namespace/);
  assert.match(failures, /identifier_collision_groups/);
});

test('validator fails closed on omitted baseline rows and premature closure', () => {
  const omitted = structuredClone(sourceLedger);
  omitted.obligations.pop();
  omitted.obligation_counts[omitted.obligations.at(-1).kind] -= 1;
  const omissionFailures = validateCompletionLedger(omitted).failures.join('\n');
  assert.match(omissionFailures, /expected baseline/);
  assert.match(omissionFailures, /expected 555 source obligations/);

  const prematurelyClosed = structuredClone(sourceLedger);
  prematurelyClosed.obligations[0].closure_status = 'verified';
  const closureFailures = validateCompletionLedger(prematurelyClosed).failures.join('\n');
  assert.match(closureFailures, /closure_status must remain needs_verification/);
});

test('malformed records and collision entries produce findings rather than exceptions', () => {
  const malformed = {
    obligation_counts: { root_task: 1 },
    obligations: [{
      id: 'root_task:root.md:TASK-1',
      kind: 'root_task',
      source_identifier: 'TASK-1',
      source_line: 1,
      description: 'record',
      closure_status: 'needs_verification',
      scope: 'current',
    }],
    identifier_collision_groups: [null],
  };
  assert.doesNotThrow(() => validateCompletionLedger(malformed, { enforceBaseline: false }));
  const failures = validateCompletionLedger(malformed, { enforceBaseline: false }).failures.join('\n');
  assert.match(failures, /missing non-empty source/);
  assert.match(failures, /identifier_collision_groups\[0\] is malformed/);

  const malformedSource = structuredClone(sourceLedger);
  malformedSource.obligations[0].source_identifier = null;
  assert.doesNotThrow(() => validateCompletionLedger(malformedSource, { verifySources: true }));
  assert.ok(validateCompletionLedger(malformedSource, { verifySources: true }).failures
    .some((failure) => failure.includes('source_identifier must be a non-empty string')));
});

test('source verification rejects changed source lines and missing mirror links', () => {
  const changed = structuredClone(sourceLedger);
  const efficiencyRow = changed.obligations.find((item) => item.kind === 'efficiency_plan_task');
  efficiencyRow.source_line += 1;
  const mirrorRow = changed.obligations.find((item) => item.kind === 'roadmap_task' && item.source_mirrors);
  mirrorRow.source_mirrors = [];
  const failures = validateCompletionLedger(changed, { verifySources: true }).failures.join('\n');
  assert.match(failures, /source path\/line does not match/);
  assert.match(failures, /missing or incorrect master-roadmap mirror link/);

  const changedRequirementPointer = structuredClone(sourceLedger);
  const requirement = changedRequirementPointer.obligations.find((item) => item.kind === 'active_requirement');
  requirement.source_line += 1;
  assert.ok(validateCompletionLedger(changedRequirementPointer, { verifySources: true }).failures
    .some((failure) => failure.includes('source_line does not identify this record')));

  const changedOperationsPointer = structuredClone(sourceLedger);
  const finding = changedOperationsPointer.obligations.find((item) => item.kind === 'operations_security_finding');
  finding.source_line += 1;
  assert.ok(validateCompletionLedger(changedOperationsPointer, { verifySources: true }).failures
    .some((failure) => failure.includes('source_line does not identify this record')));

  const changedAuditPointer = structuredClone(sourceLedger);
  const auditFinding = changedAuditPointer.obligations.find((item) => item.kind === 'audit_finding');
  auditFinding.source_line += 1;
  assert.ok(validateCompletionLedger(changedAuditPointer, { verifySources: true }).failures
    .some((failure) => failure.includes('source_line does not identify this record')));
});
