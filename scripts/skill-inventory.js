#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');
const Ajv = require('ajv');

const ROOT = path.resolve(__dirname, '..');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/skill-integrations.schema.json'), 'utf8'));
const validateIntegrations = new Ajv({ allErrors: true, strict: false }).compile(schema);

function buildInventory({ root = ROOT } = {}) {
  const errors = [];
  const fail = (code, name, message) => errors.push({ code, name, message });
  const realRoot = fs.realpathSync(root);
  const skillRoot = path.join(root, '.agents/skills');
  const portable = [];
  const integrations = [];
  const names = new Set();
  const ids = new Set();
  const portableIndex = yaml.load(fs.readFileSync(path.join(root, 'skills/index.yaml'), 'utf8'));
  if (!Array.isArray(portableIndex?.skills)) throw new Error('skills/index.yaml must contain a skills array');
  const register = (entry, kind) => {
    const relative = entry.path;
    if (typeof relative !== 'string' || !/^\.agents\/skills\/[a-z0-9]+(?:-[a-z0-9]+)*\/SKILL\.md$/.test(relative)) {
      fail('SKILL_PATH_INVALID', entry.name || 'unknown', 'expected one canonical .agents/skills/<name>/SKILL.md path');
      return false;
    }
    const name = relative.split('/')[2];
    if (names.has(name) || ids.has(entry.id)) {
      fail('SKILL_IDENTITY_DUPLICATE', name, 'name and identifier must be unique across both namespaces');
      return false;
    }
    names.add(name);
    ids.add(entry.id);
    const file = path.join(root, relative);
    try {
      const realFile = fs.realpathSync(file);
      if (!realFile.startsWith(`${realRoot}${path.sep}.agents${path.sep}skills${path.sep}`)) {
        fail('SKILL_PATH_ESCAPE', name, 'canonical skill must resolve inside the project skill root');
        return false;
      }
      if (!fs.statSync(realFile).isFile()) throw new Error('not a regular file');
    } catch (error) {
      fail('SKILL_FILE_UNAVAILABLE', name, error.message);
      return false;
    }
    if (kind === 'portable') portable.push({ id: entry.id, name, path: relative });
    return true;
  };
  for (const entry of portableIndex.skills) register({ ...entry, path: entry.executable_skill }, 'portable');

  const manifestPath = path.join(root, 'skills/integrations.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!validateIntegrations(manifest)) {
      fail('INTEGRATION_MANIFEST_INVALID', 'spec-kit', (validateIntegrations.errors || []).map((item) => `${item.instancePath} ${item.message}`).join('; '));
    } else for (const entry of manifest.entries) {
      if (entry.path !== `.agents/skills/${entry.name}/SKILL.md`) {
        fail('INTEGRATION_NAME_MISMATCH', entry.name, 'declared name must match its canonical path');
        continue;
      }
      if (!register(entry, 'integration')) continue;
      const bytes = fs.readFileSync(path.join(root, entry.path));
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
        fail('INTEGRATION_CONTENT_CHANGED', entry.name, 'review content and update its integration digest explicitly');
        continue;
      }
      const content = bytes.toString('utf8');
      const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
      let meta;
      try { meta = match ? yaml.load(match[1]) : null; } catch (error) {
        fail('INTEGRATION_FRONTMATTER_INVALID', entry.name, error.message);
        continue;
      }
      if (meta?.name !== entry.name || typeof meta.description !== 'string' || !meta.description.trim()) {
        fail('INTEGRATION_FRONTMATTER_INVALID', entry.name, 'frontmatter needs its exact name and non-empty description');
        continue;
      }
      if (entry.format === 'spec-kit-command' &&
          (typeof meta.compatibility !== 'string' || !meta.metadata?.author || !meta.metadata?.source || !/^## /m.test(content))) {
        fail('INTEGRATION_COMMAND_INVALID', entry.name, 'upstream command needs compatibility, author, source and workflow sections');
        continue;
      }
      if (entry.format === 'retired-command' &&
          (meta.version !== entry.version || !/^Retired\b/i.test(meta.description) || !/intentionally disabled/i.test(content))) {
        fail('INTEGRATION_RETIREMENT_INVALID', entry.name, 'retired command must declare its version and explicit disabled behavior');
        continue;
      }
      integrations.push({ ...entry });
    }
  }

  const discovered = fs.readdirSync(skillRoot, { withFileTypes: true })
    .filter((item) => item.isDirectory() || item.isSymbolicLink()).map((item) => item.name).sort();
  for (const name of discovered) {
    if (!names.has(name)) fail('SKILL_UNREGISTERED', name, 'declare a portable skill or an explicitly validated integration');
  }
  for (const name of names) {
    if (!discovered.includes(name)) fail('SKILL_NOT_DISCOVERABLE', name, 'declared skill directory is missing');
  }
  return {
    portable_count: portable.length, integration_count: integrations.length,
    discovered_count: discovered.length, portable, integrations, errors, ready: errors.length === 0,
  };
}

module.exports = { buildInventory };
if (require.main === module) {
  try {
    const inventory = buildInventory();
    if (process.argv[2] === '--names') {
      if (inventory.ready) console.log([...inventory.portable, ...inventory.integrations].map((entry) => entry.name).sort().join('\n'));
    } else if (process.argv[2] === '--integration-names') {
      if (inventory.ready) console.log(inventory.integrations.map((entry) => entry.name).join(' '));
    } else if (process.argv[2] === '--integration-count') {
      if (inventory.ready) console.log(inventory.integration_count);
    } else console.log(JSON.stringify(inventory, null, 2));
    if (!inventory.ready) {
      for (const error of inventory.errors) console.error(`${error.code}: ${error.name}: ${error.message}`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`SKILL_INVENTORY_INVALID: ${error.message}`);
    process.exitCode = 1;
  }
}
