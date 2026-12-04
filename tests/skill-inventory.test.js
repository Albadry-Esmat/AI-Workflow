'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { buildInventory } = require('../scripts/skill-inventory');
const { buildCatalog } = require('../scripts/operations/catalog-generator');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-inventory-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'skills'));
  fs.mkdirSync(path.join(root, '.agents/skills/example'), { recursive: true });
  fs.writeFileSync(path.join(root, '.agents/skills/example/SKILL.md'), 'portable fixture');
  fs.writeFileSync(path.join(root, 'skills/index.yaml'), 'skills:\n- id: SKL-001\n  name: example\n  version: 1.0.0\n  executable_skill: .agents/skills/example/SKILL.md\n');
  const name = 'speckit-plan';
  const relative = `.agents/skills/${name}/SKILL.md`;
  fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
  const text = '---\nname: speckit-plan\ndescription: Plan a feature\ncompatibility: Requires Spec Kit\nmetadata:\n  author: github-spec-kit\n  source: templates/commands/plan.md\n---\n\n## Workflow\nPlan without dispatch.\n';
  fs.writeFileSync(path.join(root, relative), text);
  const entry = {
    id: 'INT-SPECKIT-PLAN', name, path: relative, version: '1.1.0', format: 'spec-kit-command',
    sha256: crypto.createHash('sha256').update(text).digest('hex'), upstream_sha256: 'a'.repeat(64), dispatchable: false,
  };
  const manifest = { schema_version: 1, integration: 'spec-kit', entries: [entry] };
  const save = () => fs.writeFileSync(path.join(root, 'skills/integrations.json'), JSON.stringify(manifest));
  save();
  return { root, entry, manifest, save, relative };
}

test('portable skills and exact declared workflows have distinct validated identities', (t) => {
  const { root } = fixture(t);
  const inventory = buildInventory({ root });
  assert.equal(inventory.ready, true);
  assert.equal(inventory.portable_count, 1);
  assert.equal(inventory.integration_count, 1);
  assert.equal(inventory.discovered_count, 2);
  assert.equal(inventory.integrations[0].dispatchable, false);
});

test('an imported-looking directory cannot exempt itself from registration', (t) => {
  const { root } = fixture(t);
  fs.mkdirSync(path.join(root, '.agents/skills/speckit-unreviewed'));
  fs.writeFileSync(path.join(root, '.agents/skills/speckit-unreviewed/SKILL.md'), 'unregistered');
  const inventory = buildInventory({ root });
  assert.equal(inventory.ready, false);
  assert.ok(inventory.errors.some((item) => item.code === 'SKILL_UNREGISTERED'));
});

test('integration content changes, invalid format and attempted dispatch fail closed', (t) => {
  const { root, entry, save, relative } = fixture(t);
  fs.appendFileSync(path.join(root, relative), '\nChanged instruction\n');
  assert.ok(buildInventory({ root }).errors.some((item) => item.code === 'INTEGRATION_CONTENT_CHANGED'));
  entry.sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex');
  fs.writeFileSync(path.join(root, relative), '---\nname: wrong-name\n---\n');
  entry.sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex');
  save();
  assert.ok(buildInventory({ root }).errors.some((item) => item.code === 'INTEGRATION_FRONTMATTER_INVALID'));
  entry.dispatchable = true;
  save();
  assert.ok(buildInventory({ root }).errors.some((item) => item.code === 'INTEGRATION_MANIFEST_INVALID'));
});

test('integration paths cannot escape by traversal or symlink', (t) => {
  const { root, entry, save, relative } = fixture(t);
  const external = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-external-integration-'));
  t.after(() => fs.rmSync(external, { recursive: true, force: true }));
  fs.writeFileSync(path.join(external, 'SKILL.md'), fs.readFileSync(path.join(root, relative)));
  fs.rmSync(path.join(root, path.dirname(relative)), { recursive: true });
  fs.symlinkSync(external, path.join(root, path.dirname(relative)), 'dir');
  assert.ok(buildInventory({ root }).errors.some((item) => item.code === 'SKILL_PATH_ESCAPE'));
  entry.path = '../external/SKILL.md';
  save();
  assert.ok(buildInventory({ root }).errors.some((item) => item.code === 'INTEGRATION_MANIFEST_INVALID'));
});

test('a workflow cannot shadow an indexed portable skill', (t) => {
  const { root, relative } = fixture(t);
  fs.appendFileSync(path.join(root, 'skills/index.yaml'), `- id: SKL-002\n  executable_skill: ${relative}\n`);
  assert.ok(buildInventory({ root }).errors.some((item) => item.code === 'SKILL_IDENTITY_DUPLICATE'));
});

test('catalog exposes the workflow namespace and rejects changed integration content', (t) => {
  const { root, relative } = fixture(t);
  const catalog = buildCatalog({ root });
  assert.equal(catalog.ready, true);
  const Ajv = require('ajv');
  const validate = new Ajv({ strict: false }).compile(require('../config/operations-contracts/skill-catalog.schema.json'));
  assert.equal(catalog.contract_version, '2.0.0');
  assert.equal(validate(catalog), true);
  assert.equal(validate({ ...catalog, contract_version: '1.0.0' }), false);
  const withoutNamespace = structuredClone(catalog);
  delete withoutNamespace.entries[0].namespace;
  assert.equal(validate(withoutNamespace), false);
  assert.equal(catalog.entries.find((item) => item.name === 'example').namespace, 'portable-skill');
  assert.equal(catalog.entries.find((item) => item.name === 'speckit-plan').namespace, 'integration-workflow');
  fs.appendFileSync(path.join(root, relative), 'unreviewed change');
  const changed = buildCatalog({ root });
  assert.equal(changed.ready, false);
  assert.equal(changed.entries.some((item) => item.name === 'speckit-plan' && item.status === 'active'), false);
});

test('adapter sync retains contained canonical symlinks and rejects invalid inventory before mutation', (t) => {
  const { root } = fixture(t);
  const sourceRoot = path.resolve(__dirname, '..');
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.mkdirSync(path.join(root, 'config'));
  for (const file of ['scripts/sync-runtimes.sh', 'scripts/skill-inventory.js', 'config/skill-integrations.schema.json']) {
    fs.copyFileSync(path.join(sourceRoot, file), path.join(root, file));
  }
  fs.symlinkSync(fs.realpathSync(path.join(sourceRoot, 'node_modules')), path.join(root, 'node_modules'), 'dir');
  const container = path.join(root, '.agents/skills/container');
  fs.mkdirSync(container);
  fs.writeFileSync(path.join(container, 'SKILL.md'), 'container portable fixture');
  fs.renameSync(path.join(root, '.agents/skills/example'), path.join(container, 'inner'));
  fs.symlinkSync('container/inner', path.join(root, '.agents/skills/example'), 'dir');
  fs.appendFileSync(path.join(root, 'skills/index.yaml'), '- id: SKL-002\n  executable_skill: .agents/skills/container/SKILL.md\n');
  assert.equal(buildInventory({ root }).ready, true);
  fs.mkdirSync(path.join(root, '.claude/skills'), { recursive: true });
  const adapter = path.join(root, '.claude/skills/example');
  const target = '../../.agents/skills/example';
  fs.symlinkSync(target, adapter, 'dir');
  const temporary = path.join(root, 'temporary');
  fs.mkdirSync(temporary);
  const run = () => require('node:child_process').spawnSync('bash', [path.join(root, 'scripts/sync-runtimes.sh'), '--skills-only'], { cwd: root, encoding: 'utf8', env: { ...process.env, TMPDIR: temporary } });
  const valid = run();
  assert.equal(valid.status, 0, valid.stdout + valid.stderr);
  assert.equal(fs.readlinkSync(adapter), target);
  assert.equal(fs.readFileSync(path.join(adapter, 'SKILL.md'), 'utf8'), 'portable fixture');
  assert.deepEqual(fs.readdirSync(temporary), [], 'successful sync removes temporary inventories');
  const before = fs.readdirSync(path.join(root, '.claude/skills')).sort();
  fs.mkdirSync(path.join(root, '.agents/skills/speckit-unreviewed'));
  fs.mkdirSync(path.join(root, '.claude/skills/keep-on-preflight-error'));
  const invalid = run();
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /SKILL_UNREGISTERED/);
  assert.deepEqual(fs.readdirSync(path.join(root, '.claude/skills')).sort(), [...before, 'keep-on-preflight-error'].sort());
  assert.equal(fs.readlinkSync(adapter), target);
  assert.deepEqual(fs.readdirSync(temporary), [], 'failed sync removes temporary inventories');
});
