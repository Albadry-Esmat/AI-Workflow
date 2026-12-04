#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const LEDGER_PATH = path.join(ROOT, 'specs', 'PROJECT-COMPLETION-LEDGER.json');
const EXPECTED_COUNTS = Object.freeze({
  active_requirement: 45,
  active_task: 64,
  legacy_root_task: 49,
  legacy_feature_task: 98,
  roadmap_task: 44,
  backlog_feature: 9,
  audit_finding: 14,
  operations_security_finding: 5,
  catalog_area: 22,
  research_subsystem: 34,
  plan_document: 48,
  local_branch: 7,
  remote_branch: 4,
  efficiency_plan_task: 43,
  historical_readiness_item: 53,
  reviewer_checklist_item: 16,
});
const EXPECTED_SUPPLEMENTAL = Object.freeze({
  efficiency_plan_task: 43,
  historical_readiness_item: 53,
  reviewer_checklist_item: 16,
});

function getIdentifierCollisionGroups(obligations) {
  const byIdentifier = new Map();
  for (const obligation of obligations) {
    if (!obligation || typeof obligation.source_identifier !== 'string') continue;
    if (!byIdentifier.has(obligation.source_identifier)) byIdentifier.set(obligation.source_identifier, []);
    byIdentifier.get(obligation.source_identifier).push(obligation.id);
  }
  return [...byIdentifier.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([source_identifier, ids]) => ({
      source_identifier,
      obligation_ids: ids.slice().sort(),
    }))
    .sort((a, b) => a.source_identifier.localeCompare(b.source_identifier));
}

function readLines(root, relativePath, failures) {
  try {
    return fs.readFileSync(path.join(root, relativePath), 'utf8').split(/\r?\n/);
  } catch (error) {
    failures.push(`cannot read source ${relativePath}: ${error.message}`);
    return [];
  }
}

function verifySourcePointers(ledger, root, failures) {
  for (const obligation of ledger.obligations) {
    if (!obligation || typeof obligation.source !== 'string'
        || obligation.source.startsWith('git:')
        || obligation.source.startsWith('https://')) continue;
    if (typeof obligation.source_identifier !== 'string' || obligation.source_identifier.length === 0) {
      failures.push(`${obligation.id || 'obligation'}: source_identifier must be a non-empty string for source verification`);
      continue;
    }
    const sourcePath = path.join(root, obligation.source);
    if (!fs.existsSync(sourcePath)) {
      // These historical originals are ignored by Git and are not available in clean clones.
      // Their extracted rows remain portable in the ledger; the inventory documents that boundary.
      if (obligation.source.startsWith('work-items/')) continue;
      failures.push(`${obligation.id}: source file is missing: ${obligation.source}`);
      continue;
    }
    let lines;
    try {
      lines = fs.readFileSync(sourcePath, 'utf8').split(/\r?\n/);
    } catch (error) {
      failures.push(`${obligation.id}: cannot read ${obligation.source}: ${error.message}`);
      continue;
    }
    if (!Number.isInteger(obligation.source_line) || obligation.source_line < 1
        || obligation.source_line > lines.length) {
      failures.push(`${obligation.id}: source_line is outside ${obligation.source}`);
      continue;
    }
    const searchableIdentifier = obligation.source_identifier.split(':').at(-1).replace(/^AREA-/, '');
    const identifierLocated = obligation.kind === 'plan_document'
      ? obligation.source === obligation.source_identifier
      : fs.readFileSync(sourcePath, 'utf8').includes(searchableIdentifier);
    if (!identifierLocated) {
      failures.push(`${obligation.id}: source identifier cannot be located in ${obligation.source}`);
    }
    const lineBoundKinds = new Set([
      'active_requirement',
      'active_task',
      'audit_finding',
      'operations_security_finding',
      'legacy_feature_task',
      'roadmap_task',
      'backlog_feature',
      'catalog_area',
      'research_subsystem',
      'efficiency_plan_task',
      'historical_readiness_item',
      'reviewer_checklist_item',
    ]);
    if (lineBoundKinds.has(obligation.kind)
        && !lines[obligation.source_line - 1].includes(searchableIdentifier)) {
      failures.push(`${obligation.id}: source_line does not identify this record in ${obligation.source}`);
    }
    if (obligation.kind === 'legacy_root_task'
        && !path.basename(obligation.source).startsWith(`${obligation.source_identifier}-`)) {
      failures.push(`${obligation.id}: source filename does not match its source identifier`);
    }
  }
}

function verifySupplementalSources(ledger, root, failures) {
  const obligations = ledger.obligations;
  const supplemental = obligations.filter((item) => item && Object.hasOwn(EXPECTED_SUPPLEMENTAL, item.kind));
  const byKind = new Map();
  for (const item of supplemental) {
    if (!byKind.has(item.kind)) byKind.set(item.kind, []);
    byKind.get(item.kind).push(item);
  }

  const definitions = [
    {
      kind: 'efficiency_plan_task',
      source: 'docs/token-context-memory-efficiency-implementation-plan.md',
      match: /^\| (T-\d{3}) \| (.*?) \| [NMF] \| (P\d+) \|/,
      descriptionIndex: 2,
      status: 'proposed',
    },
    {
      kind: 'historical_readiness_item',
      source: 'Production-Readiness-Checklist.md',
      match: /^\| ([A-Z]+-\d{3}) \| (.*?) \| ([^|]+) \|/,
      descriptionIndex: 2,
      statusIndex: 3,
    },
    {
      kind: 'reviewer_checklist_item',
      source: 'specs/001-execution-control-plane/checklists/security-readiness.md',
      match: /^- \[ \] (CHK\d{3}) (.+)$/,
      descriptionIndex: 2,
      status: 'unchecked',
    },
  ];

  for (const definition of definitions) {
    const lines = readLines(root, definition.source, failures);
    const sourceRecords = new Map();
    lines.forEach((line, index) => {
      const match = line.match(definition.match);
      if (!match) return;
      if (definition.kind === 'historical_readiness_item') {
        const status = match[definition.statusIndex].replace(/\*/g, '').trim();
        if (status !== 'Failed' && status !== 'Needs Review') return;
      }
      const identifier = match[1];
      const description = definition.kind === 'reviewer_checklist_item'
        ? match[definition.descriptionIndex].replace(/\s+\[[^\]]+\]\s*$/, '').trim()
        : match[definition.descriptionIndex].replace(/\*/g, '').trim();
      sourceRecords.set(identifier, {
        line: index + 1,
        description,
        status: definition.status || match[definition.statusIndex].replace(/\*/g, '').trim(),
      });
    });
    const records = byKind.get(definition.kind) || [];
    if (sourceRecords.size !== EXPECTED_SUPPLEMENTAL[definition.kind]) {
      failures.push(`${definition.source}: expected ${EXPECTED_SUPPLEMENTAL[definition.kind]} source rows, found ${sourceRecords.size}`);
    }
    if (records.length !== EXPECTED_SUPPLEMENTAL[definition.kind]) {
      failures.push(`${definition.kind}: expected ${EXPECTED_SUPPLEMENTAL[definition.kind]} ledger rows, found ${records.length}`);
    }
    const ledgerById = new Map(records.map((record) => [record.source_identifier, record]));
    for (const [identifier, sourceRecord] of sourceRecords) {
      const record = ledgerById.get(identifier);
      if (!record) {
        failures.push(`${definition.kind}: source row ${identifier} is missing from the ledger`);
        continue;
      }
      if (record.source !== definition.source || record.source_line !== sourceRecord.line) {
        failures.push(`${record.id}: source path/line does not match ${definition.source}:${sourceRecord.line}`);
      }
      if (record.description !== sourceRecord.description) {
        failures.push(`${record.id}: description differs from source row ${identifier}`);
      }
      if (record.source_recorded_status !== sourceRecord.status) {
        failures.push(`${record.id}: recorded status differs from source row ${identifier}`);
      }
    }
    for (const record of records) {
      if (!sourceRecords.has(record.source_identifier)) {
        failures.push(`${record.id}: no matching row exists in ${definition.source}`);
      }
    }
  }

  const masterRoadmap = 'docs/enhancements/master-roadmap-v2.1.0-to-v3.0.0.md';
  const masterLines = readLines(root, masterRoadmap, failures);
  const mirrorRows = new Map();
  masterLines.forEach((line, index) => {
    const match = line.match(/^\| (TASK-00(?:4[9]|5\d|6[0-6])) \|/);
    if (match) mirrorRows.set(match[1], index + 1);
  });
  if (mirrorRows.size !== 18) failures.push(`${masterRoadmap}: expected 18 TASK-0049–0066 mirror rows, found ${mirrorRows.size}`);
  const phaseRoadmapRecords = new Map(
    obligations
      .filter((item) => item && item.kind === 'roadmap_task')
      .map((item) => [item.source_identifier, item]),
  );
  const actualMirrorLinks = [];
  for (const [identifier, line] of mirrorRows) {
    const record = phaseRoadmapRecords.get(identifier);
    if (!record) {
      failures.push(`${masterRoadmap}:${line}: ${identifier} has no phase-roadmap ledger record`);
      continue;
    }
    const links = Array.isArray(record.source_mirrors) ? record.source_mirrors : [];
    const link = links.find((item) => item && item.source === masterRoadmap && item.source_identifier === identifier);
    if (!link || link.source_line !== line) {
      failures.push(`${record.id}: missing or incorrect master-roadmap mirror link for ${identifier}`);
    } else {
      actualMirrorLinks.push(identifier);
    }
  }
  if (ledger.supplemental_reconciliation?.master_roadmap_mirror_links !== 18 || actualMirrorLinks.length !== 18) {
    failures.push('supplemental_reconciliation must account for all 18 verified master-roadmap mirror links');
  }
}

function validateCompletionLedger(ledger, options = {}) {
  const failures = [];
  const root = options.root || ROOT;
  const enforceBaseline = options.enforceBaseline !== false;
  const verifySources = options.verifySources === true;
  if (!ledger || typeof ledger !== 'object' || !Array.isArray(ledger.obligations)
      || !ledger.obligation_counts || typeof ledger.obligation_counts !== 'object'
      || Array.isArray(ledger.obligation_counts)) {
    return { failures: ['ledger must contain obligations and obligation_counts'], summary: null };
  }

  const obligations = ledger.obligations;
  const ids = new Set();
  const sourceKeys = new Set();
  const actualCounts = Object.create(null);
  const requiredStatuses = new Set(['needs_verification']);
  for (const [index, obligation] of obligations.entries()) {
    const label = obligation && typeof obligation.id === 'string' ? obligation.id : `obligation[${index}]`;
    if (!obligation || typeof obligation !== 'object' || Array.isArray(obligation)) {
      failures.push(`${label}: expected an object`);
      continue;
    }
    for (const key of ['kind', 'source', 'source_identifier', 'description', 'closure_status', 'scope']) {
      if (typeof obligation[key] !== 'string' || obligation[key].length === 0) {
        failures.push(`${label}: missing non-empty ${key}`);
      }
    }
    if (['kind', 'source', 'source_identifier'].some((key) => typeof obligation[key] !== 'string' || !obligation[key])) {
      continue;
    }
    const isExternalSource = obligation.source.startsWith('git:') || obligation.source.startsWith('https://');
    if (!isExternalSource && (!Number.isInteger(obligation.source_line) || obligation.source_line < 1)) {
      failures.push(`${label}: source_line must be a positive integer`);
    }

    const expectedId = `${obligation.kind}:${obligation.source}:${obligation.source_identifier}`;
    if (obligation.id !== expectedId) failures.push(`${label}: qualified ID must be ${expectedId}`);
    if (ids.has(obligation.id)) failures.push(`${label}: duplicate qualified ID`);
    ids.add(obligation.id);

    const sourceKey = `${obligation.kind}\u0000${obligation.source}\u0000${obligation.source_identifier}`;
    if (sourceKeys.has(sourceKey)) failures.push(`${label}: duplicate record within the same source namespace`);
    sourceKeys.add(sourceKey);
    actualCounts[obligation.kind] = (actualCounts[obligation.kind] || 0) + 1;
    if (!requiredStatuses.has(obligation.closure_status)) {
      failures.push(`${label}: closure_status must remain needs_verification until evidence-backed disposition`);
    }
  }

  const countKinds = new Set([...Object.keys(actualCounts), ...Object.keys(ledger.obligation_counts)]);
  for (const kind of countKinds) {
    if (ledger.obligation_counts[kind] !== actualCounts[kind]) {
      failures.push(`obligation_counts.${kind}: expected ${actualCounts[kind] || 0}, got ${ledger.obligation_counts[kind] ?? 'missing'}`);
    }
  }
  if (enforceBaseline) {
    for (const [kind, expected] of Object.entries(EXPECTED_COUNTS)) {
      if (actualCounts[kind] !== expected) failures.push(`${kind}: expected baseline ${expected}, found ${actualCounts[kind] || 0}`);
    }
    for (const kind of Object.keys(actualCounts)) {
      if (!Object.hasOwn(EXPECTED_COUNTS, kind)) failures.push(`unexpected obligation kind ${kind}`);
    }
    if (obligations.length !== 555) failures.push(`expected 555 source obligations, found ${obligations.length}`);
    const deferredCount = obligations.filter((item) => item && item.scope === 'deferred_by_user_until_M0-M7_green').length;
    if (deferredCount !== 43) failures.push(`expected exactly 43 explicitly deferred R1–R5 records, found ${deferredCount}`);
  }

  const expectedGroups = getIdentifierCollisionGroups(obligations);
  const recordedGroups = ledger.identifier_collision_groups;
  if (!Array.isArray(recordedGroups)) {
    failures.push('identifier_collision_groups must be an array');
  } else {
    const normalized = [];
    for (const [index, group] of recordedGroups.entries()) {
      if (!group || typeof group !== 'object' || Array.isArray(group)
          || typeof group.source_identifier !== 'string'
          || !Array.isArray(group.obligation_ids)
          || group.obligation_ids.some((id) => typeof id !== 'string')
          || typeof group.resolution !== 'string' || group.resolution.trim().length === 0) {
        failures.push(`identifier_collision_groups[${index}] is malformed`);
        continue;
      }
      normalized.push({
        source_identifier: group.source_identifier,
        obligation_ids: group.obligation_ids.slice().sort(),
      });
    }
    normalized.sort((a, b) => a.source_identifier.localeCompare(b.source_identifier));
    if (JSON.stringify(normalized) !== JSON.stringify(expectedGroups)) {
      failures.push('identifier_collision_groups must exactly enumerate every repeated displayed source_identifier and its qualified obligation IDs');
    }
    if (enforceBaseline && recordedGroups.length !== 23) {
      failures.push(`expected 23 documented display-ID collision groups, found ${recordedGroups.length}`);
    }
  }

  if (enforceBaseline) {
    const declared = ledger.supplemental_reconciliation;
    if (!declared || declared.existing_obligation_count !== 443 || declared.total_obligation_count !== 555
        || !declared.added_record_counts
        || Object.entries(EXPECTED_SUPPLEMENTAL).some(([kind, count]) => declared.added_record_counts[kind] !== count)) {
      failures.push('supplemental_reconciliation must declare 443 existing rows plus the expected 43/53/16 supplemental rows');
    }
  }
  if (verifySources) {
    verifySourcePointers(ledger, root, failures);
    verifySupplementalSources(ledger, root, failures);
  }

  const summary = {
    obligationCount: obligations.length,
    kindCount: Object.keys(actualCounts).length,
    identifierCollisionGroups: expectedGroups.length,
    unresolvedCount: obligations.filter((item) => item && item.closure_status === 'needs_verification').length,
    deferredCount: obligations.filter((item) => item && item.scope === 'deferred_by_user_until_M0-M7_green').length,
    actualCounts,
  };
  return { failures, summary };
}

function main() {
  let ledger;
  try {
    ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
  } catch (error) {
    console.error(`FAIL: cannot read completion ledger: ${error.message}`);
    return 1;
  }
  const result = validateCompletionLedger(ledger, { verifySources: true });
  if (result.failures.length) {
    console.error('FAIL: completion ledger reconciliation is inconsistent:');
    for (const failure of result.failures) console.error(`  - ${failure}`);
    return 1;
  }
  const { obligationCount, kindCount, identifierCollisionGroups, unresolvedCount, deferredCount } = result.summary;
  console.log(`PASS: ${obligationCount} source-qualified obligations across ${kindCount} kinds; ${identifierCollisionGroups} repeated display-ID groups explicitly linked; ${unresolvedCount} unresolved and ${deferredCount} user-deferred records remain visibly non-closed.`);
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { EXPECTED_COUNTS, getIdentifierCollisionGroups, validateCompletionLedger };
