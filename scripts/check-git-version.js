'use strict';

const { spawnSync } = require('node:child_process');

const MINIMUM_GIT_VERSION = [2, 45, 0];

function parseGitVersion(text) {
  const match = /^git version (\d+)\.(\d+)(?:\.(\d+))?(?=[\s.+-]|$)/i.exec(String(text || '').trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3] || 0)] : null;
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

function validateGitVersion(text) {
  const parsed = parseGitVersion(text);
  const supported = parsed !== null && compareVersions(parsed, MINIMUM_GIT_VERSION) >= 0;
  return {
    supported,
    version: parsed ? parsed.join('.') : null,
    minimum: MINIMUM_GIT_VERSION.join('.'),
    message: supported
      ? `Git ${parsed.join('.')} is supported (minimum ${MINIMUM_GIT_VERSION.join('.')}).`
      : `Git ${parsed ? parsed.join('.') : 'version unknown'} is unsupported; Git >= ${MINIMUM_GIT_VERSION.join('.')} is required because managed source reads use --no-lazy-fetch.`,
  };
}

function main() {
  const result = spawnSync('git', ['--version'], { encoding: 'utf8', timeout: 5000 });
  if (result.error || result.status !== 0) {
    console.error(`ERROR: Git version check failed${result.error ? `: ${result.error.message}` : ''}. Install Git >= ${MINIMUM_GIT_VERSION.join('.')}.`);
    return 1;
  }
  const version = validateGitVersion(result.stdout || result.stderr);
  (version.supported ? console.log : console.error)(`${version.supported ? 'PASS' : 'ERROR'}: ${version.message}`);
  return version.supported ? 0 : 1;
}

if (require.main === module) process.exitCode = main();

module.exports = { MINIMUM_GIT_VERSION, compareVersions, parseGitVersion, validateGitVersion };
