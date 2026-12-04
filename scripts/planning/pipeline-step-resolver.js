'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const yaml = require('js-yaml');

function fail(code, message) { throw Object.assign(new Error(message), { code }); }

function satisfiesVersion(actual, selector) {
  if (selector === undefined) return true;
  const requested = /^(\^?)(\d+)\.(\d+)\.(\d+)$/.exec(selector);
  const found = /^(\d+)\.(\d+)\.(\d+)$/.exec(actual);
  if (!requested || !found) return false;
  const minimum = requested.slice(2).map(Number);
  const current = found.slice(1).map(Number);
  const compare = (left, right) => left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
  if (!requested[1]) return compare(current, minimum) === 0;
  const maximum = minimum[0] > 0 ? [minimum[0] + 1, 0, 0]
    : minimum[1] > 0 ? [0, minimum[1] + 1, 0] : [0, 0, minimum[2] + 1];
  return compare(current, minimum) >= 0 && compare(current, maximum) < 0;
}

function createStepResolver({ root = path.resolve(__dirname, '../..') } = {}) {
  const realRoot = fs.realpathSync(root);
  let portablePaths;
  const indexedPaths = () => {
    if (!portablePaths) {
      const file = path.join(root, 'skills/index.yaml');
      const index = fs.existsSync(file) ? yaml.load(fs.readFileSync(file, 'utf8')) : null;
      portablePaths = new Set((index?.skills || []).map((entry) => entry.executable_skill));
    }
    return portablePaths;
  };
  const inspect = (relative, namespace, expectedName, requestedVersion) => {
    const file = path.join(root, relative);
    const realFile = fs.realpathSync(file);
    const boundary = namespace === 'portable-skill' ? '.agents/skills' : 'skills/pipelines';
    if (!realFile.startsWith(`${realRoot}${path.sep}${boundary.split('/').join(path.sep)}${path.sep}`)) {
      fail('PIPELINE_SKILL_PATH_ESCAPE', `pipeline reference resolves outside its ${namespace} boundary: ${expectedName}`);
    }
    if (namespace === 'portable-skill' && !indexedPaths().has(relative)) {
      fail('PIPELINE_SKILL_UNKNOWN', `pipeline reference is not a registered portable skill: ${expectedName}`);
    }
    const bytes = fs.readFileSync(realFile);
    if (bytes.length > 512 * 1024) fail('PIPELINE_SKILL_TOO_LARGE', `pipeline reference exceeds the metadata inspection limit: ${expectedName}`);
    const frontmatter = bytes.toString('utf8').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    let meta;
    try { meta = frontmatter ? yaml.load(frontmatter[1]) : null; }
    catch { fail('PIPELINE_SKILL_METADATA_INVALID', `invalid frontmatter: ${expectedName}`); }
    if (meta?.name !== expectedName || !/^\d+\.\d+\.\d+$/.test(String(meta.version || ''))) {
      fail('PIPELINE_SKILL_METADATA_INVALID', `reference needs matching name and version: ${expectedName}`);
    }
    if (!satisfiesVersion(meta.version, requestedVersion)) {
      fail('PIPELINE_SKILL_VERSION_MISMATCH', `${expectedName} requires ${requestedVersion}, local source is ${meta.version}`);
    }
    return {
      kind: namespace, path: relative, source_version: meta.version,
      content_sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      // Resolution is planning data. Host authorization remains a separate step.
      dispatchable: false,
    };
  };
  return (step, { condition = null } = {}) => {
    if (!step || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(step.name || '')) fail('PIPELINE_SKILL_NAME_INVALID', 'pipeline reference needs a safe canonical name');
    const portable = `.agents/skills/${step.name}/SKILL.md`;
    const role = `skills/pipelines/${step.name}.md`;
    if (step.config?.placeholder === true) {
      if (indexedPaths().has(portable) || fs.existsSync(path.join(root, portable)) || fs.existsSync(path.join(root, role))) {
        fail('PIPELINE_PLACEHOLDER_INVALID', `only an unavailable future capability may be a placeholder: ${step.name}`);
      }
      if (typeof step.config.reason !== 'string' || !step.config.reason.trim() || typeof condition !== 'string' || !condition.trim()) {
        fail('PIPELINE_PLACEHOLDER_INVALID', `placeholder needs a reason and a conditional phase: ${step.name}`);
      }
      return { kind: 'placeholder', path: null, reason: step.config.reason, dispatchable: false };
    }
    if (fs.existsSync(path.join(root, portable))) return inspect(portable, 'portable-skill', step.name, step.version);
    if (fs.existsSync(path.join(root, role))) return inspect(role, 'pipeline-role', step.name, step.version);
    fail('PIPELINE_SKILL_UNKNOWN', `pipeline references an unavailable portable skill or pipeline role: ${step.name}`);
  };
}

module.exports = { createStepResolver, satisfiesVersion };
