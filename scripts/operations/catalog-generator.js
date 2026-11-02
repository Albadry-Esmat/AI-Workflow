'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');
const Ajv = require('ajv');
const { buildInventory } = require('../skill-inventory');

function readJson(filePath, optional = false) {
  if (optional && !fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function canonicalSkillName(skill) {
  const skillPath = skill.executable_skill || skill.reference_path || '';
  const parts = skillPath.split(/[\\/]/).filter(Boolean);
  return parts.length >= 2 && parts.at(-1).toLowerCase() === 'skill.md'
    ? parts.at(-2)
    : String(skill.name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildCatalog({ root = path.resolve(__dirname, '../..') } = {}) {
  const rootPath = path.resolve(root);
  const realRoot = fs.realpathSync(rootPath);
  const indexPath = path.join(root, 'skills/index.yaml');
  const indexText = fs.readFileSync(indexPath, 'utf8');
  const index = yaml.load(indexText);
  const entries = Array.isArray(index) ? index : index?.skills;
  if (!Array.isArray(entries)) throw Object.assign(new Error('skills/index.yaml must contain a skills array'), { code: 'SKILL_INDEX_INVALID' });
  const registry = readJson(path.join(root, 'skills/registry.json'), true);
  const capabilities = readJson(path.join(root, 'skills/capability-index.json'), true);
  const divergences = [];
  const inventory = buildInventory({ root: rootPath });
  for (const error of inventory.errors) {
    divergences.push({ code: error.code, source: 'skills/integrations.json', name: error.name, actual: error.message });
  }
  const byName = new Map();
  const byId = new Map();

  for (const skill of entries) {
    if (!skill || typeof skill.name !== 'string' || typeof skill.id !== 'string') {
      divergences.push({ code: 'SKILL_INDEX_ENTRY_INVALID', source: 'skills/index.yaml', name: String(skill?.name || skill?.id || 'unknown') });
      continue;
    }
    const name = canonicalSkillName(skill);
    if (byName.has(name)) divergences.push({ code: 'SKILL_NAME_DUPLICATE', source: 'skills/index.yaml', name, expected: byName.get(name).id, actual: skill.id });
    if (byId.has(skill.id)) divergences.push({ code: 'SKILL_ID_DUPLICATE', source: 'skills/index.yaml', name: skill.name, expected: byId.get(skill.id).name, actual: skill.name });
    byName.set(name, skill);
    byId.set(skill.id, skill);
  }

  const compareRegistry = (items, source, key = 'name') => {
    for (const item of items || []) {
      const canonical = key === 'id' ? byId.get(item.id) : byName.get(item.name);
      const name = item.name || item.id || 'unknown';
      if (!canonical) {
        divergences.push({ code: 'REGISTRY_SKILL_UNKNOWN', source, name });
        continue;
      }
      if (item.version && canonical.version && item.version !== canonical.version) divergences.push({ code: 'REGISTRY_VERSION_DIVERGENCE', source, name, expected: canonical.version, actual: item.version });
      const localPath = canonical.executable_skill || canonical.reference_path || null;
      const registryPath = item.path || item.executable_skill || null;
      if (registryPath && localPath && registryPath !== localPath) divergences.push({ code: 'REGISTRY_PATH_DIVERGENCE', source, name, expected: localPath, actual: registryPath });
    }
  };
  compareRegistry(registry?.skills, 'skills/registry.json');
  compareRegistry(capabilities?.skills, 'skills/capability-index.json', 'id');
  if (capabilities?.skills) for (const canonical of entries) {
    if (canonical?.id && !capabilities.skills.some((item) => item.id === canonical.id)) divergences.push({ code: 'CAPABILITY_ENTRY_MISSING', source: 'skills/capability-index.json', name: canonical.name });
  }

  const catalogEntries = entries.filter((item) => item && item.name && item.id).map((skill) => {
    const skillPath = skill.executable_skill || skill.reference_path || null;
    const lexicallySafe = typeof skillPath === 'string' && !path.isAbsolute(skillPath) && !skillPath.split(/[\\/]/).includes('..');
    const safePath = lexicallySafe ? path.resolve(rootPath, skillPath) : null;
    let status = 'missing';
    if (!lexicallySafe) {
      divergences.push({ code: 'SKILL_PATH_INVALID', source: 'skills/index.yaml', name: canonicalSkillName(skill), actual: skillPath });
    } else if (!safePath.startsWith(`${rootPath}${path.sep}`)) {
      divergences.push({ code: 'SKILL_PATH_ESCAPE', source: 'skills/index.yaml', name: canonicalSkillName(skill), actual: skillPath });
    } else if (fs.existsSync(safePath)) {
      const realPath = fs.realpathSync(safePath);
      if (realPath.startsWith(`${realRoot}${path.sep}`)) status = 'active';
      else divergences.push({ code: 'SKILL_PATH_ESCAPE', source: 'skills/index.yaml', name: canonicalSkillName(skill), actual: skillPath });
    }
    if (status === 'active' && ['deprecated', 'quarantined'].includes(skill.status)) status = skill.status;
    if (skill.status && !['active', 'deprecated', 'quarantined', 'missing'].includes(skill.status)) {
      divergences.push({ code: 'SKILL_STATUS_INVALID', source: 'skills/index.yaml', name: canonicalSkillName(skill), actual: skill.status });
      status = 'missing';
    }
    return { id: skill.id, name: canonicalSkillName(skill), display_name: skill.name, version: String(skill.version || 'unknown'), path: skillPath, tags: [...(Array.isArray(skill.tags) ? skill.tags : [])].sort(), status, namespace: 'portable-skill' };
  });
  for (const entry of inventory.integrations) {
    catalogEntries.push({
      id: entry.id, name: entry.name, display_name: entry.name, version: entry.version,
      path: entry.path, tags: ['integration', 'manual-workflow', 'spec-kit'],
      status: entry.format === 'retired-command' ? 'deprecated' : 'active', namespace: 'integration-workflow',
    });
  }
  catalogEntries.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  divergences.sort((a, b) => a.code.localeCompare(b.code) || a.source.localeCompare(b.source) || a.name.localeCompare(b.name));
  const catalog = {
    contract_type: 'skill-catalog', contract_version: '2.0.0', catalog_version: String(index.meta?.version || index.version || 'unknown'),
    source_sha256: crypto.createHash('sha256').update(indexText + '\n' + (fs.existsSync(path.join(rootPath, 'skills/integrations.json')) ? fs.readFileSync(path.join(rootPath, 'skills/integrations.json'), 'utf8') : ''), 'utf8').digest('hex'), entries: catalogEntries, divergences,
    ready: divergences.length === 0,
  };
  const schema = readJson(path.resolve(__dirname, '../../config/operations-contracts/skill-catalog.schema.json'));
  const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
  if (!validate(catalog)) throw Object.assign(new Error(`generated catalog violates its contract: ${(validate.errors || []).map((item) => `${item.instancePath || '/'} ${item.message}`).join('; ')}`), { code: 'SKILL_CATALOG_CONTRACT_INVALID' });
  return catalog;
}

module.exports = { buildCatalog };
