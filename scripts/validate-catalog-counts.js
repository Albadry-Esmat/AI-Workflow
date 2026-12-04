#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function countCatalog(root = ROOT) {
  const index = fs.readFileSync(path.join(root, 'skills/index.yaml'), 'utf8');
  const integrations = JSON.parse(fs.readFileSync(path.join(root, 'skills/integrations.json'), 'utf8'));
  const config = JSON.parse(fs.readFileSync(path.join(root, 'opencode.json'), 'utf8'));
  return {
    portableSkills: (index.match(/^- id:/gm) || []).length,
    integrations: Array.isArray(integrations.entries) ? integrations.entries.length : 0,
    configuredAgentRoles: Object.keys(config.agent || {}).length,
    agentInstructionFiles: fs.readdirSync(path.join(root, '.opencode/agent')).filter((name) => name.endsWith('.md')).length,
    pipelineTemplates: fs.readdirSync(path.join(root, 'skills/pipelines')).filter((name) => name.endsWith('.json')).length,
  };
}

function validateCatalogCounts(root = ROOT) {
  const counts = countCatalog(root);
  const totalCatalogEntries = counts.portableSkills + counts.integrations;
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const agentsDoc = fs.readFileSync(path.join(root, 'docs/agents.md'), 'utf8');
  const failures = validateDocumentedClaims(counts, readme, agentsDoc);
  return { counts, totalCatalogEntries, failures };
}

function validateDocumentedClaims(counts, readme, agentsDoc) {
  const totalCatalogEntries = counts.portableSkills + counts.integrations;
  const expected = [
    [`${totalCatalogEntries} catalog entries`, readme],
    [`${counts.portableSkills} portable skills`, readme],
    [`${counts.integrations} integrations`, readme],
    [`${counts.configuredAgentRoles} configured agent roles`, readme],
    [`${counts.agentInstructionFiles} repository instruction files`, readme],
    [`${counts.pipelineTemplates} pipeline templates`, readme],
    [`${counts.configuredAgentRoles} agent roles`, readme],
    [`${counts.agentInstructionFiles - 1} repository-defined subagents`, readme],
    [`${counts.configuredAgentRoles - counts.agentInstructionFiles} runtime-provided roles`, readme],
    [`${counts.configuredAgentRoles} agent roles are configured`, agentsDoc],
    [`${counts.agentInstructionFiles} repository agent instruction files`, agentsDoc],
  ];
  const failures = expected.filter(([claim, text]) => !text.includes(claim)).map(([claim]) => `missing ${claim}`);
  const documentedCountPattern = /\b(\d+)\s+(canonical SKILL\.md files|repository agent instruction files|repository instruction files|repository-defined subagents|runtime-provided roles|configured agent roles|catalog entries|portable skills|pipeline templates|integrations|agent roles|specialized subagents|subagents?|agents?|skills?)\b/gi;
  const countExpectations = new Map([
    ['catalog entries', totalCatalogEntries],
    ['portable skills', counts.portableSkills],
    ['skills', counts.portableSkills],
    ['integrations', counts.integrations],
    ['configured agent roles', counts.configuredAgentRoles],
    ['agent roles', counts.configuredAgentRoles],
    ['repository instruction files', counts.agentInstructionFiles],
    ['repository agent instruction files', counts.agentInstructionFiles],
    ['pipeline templates', counts.pipelineTemplates],
    ['repository-defined subagents', counts.agentInstructionFiles - 1],
    ['runtime-provided roles', counts.configuredAgentRoles - counts.agentInstructionFiles],
    ['canonical skill.md files', counts.portableSkills],
  ]);
  for (const match of [...readme.matchAll(documentedCountPattern), ...agentsDoc.matchAll(documentedCountPattern)]) {
    const value = Number(match[1]);
    const claim = match[2].trim().replace(/\s+/g, ' ').toLowerCase();
    const expectedValue = countExpectations.get(claim);
    if (expectedValue === undefined) failures.push(`unsupported numeric catalog claim "${match[0]}"`);
    else if (value !== expectedValue) failures.push(`stale claim "${match[0]}" (expected ${expectedValue})`);
  }
  return failures;
}

function main() {
  const { counts, totalCatalogEntries, failures } = validateCatalogCounts();
  if (failures.length) {
    console.error('FAIL: catalog counts do not match their documented claims:');
    for (const failure of failures) console.error(`  - expected claim: ${failure}`);
    console.error('Update README.md and docs/agents.md from the authoritative catalog sources.');
    return 1;
  }
  console.log(`PASS: ${counts.portableSkills} portable skills + ${counts.integrations} integrations = ${totalCatalogEntries} catalog entries; ${counts.configuredAgentRoles} configured agent roles; ${counts.agentInstructionFiles} instruction files; ${counts.pipelineTemplates} pipelines.`);
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { countCatalog, validateCatalogCounts, validateDocumentedClaims };
