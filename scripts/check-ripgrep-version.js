'use strict';

const { spawnSync } = require('node:child_process');

const MINIMUM_RIPGREP_VERSION = [13, 0, 0];

function parseRipgrepVersion(text) {
  const match = /^ripgrep\s+(\d+)\.(\d+)(?:\.(\d+))?(?=[\s.+-]|$)/i.exec(String(text || '').trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3] || 0)] : null;
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

function validateRipgrepVersion(text) {
  const parsed = parseRipgrepVersion(text);
  const supported = parsed !== null && compareVersions(parsed, MINIMUM_RIPGREP_VERSION) >= 0;
  return {
    supported,
    version: parsed ? parsed.join('.') : null,
    minimum: MINIMUM_RIPGREP_VERSION.join('.'),
    message: supported
      ? `ripgrep ${parsed.join('.')} is supported (minimum ${MINIMUM_RIPGREP_VERSION.join('.')}).`
      : `ripgrep ${parsed ? parsed.join('.') : 'version unknown'} is unsupported; rg >= ${MINIMUM_RIPGREP_VERSION.join('.')} is required for repository evidence collection.`,
  };
}

function main() {
  const result = spawnSync('rg', ['--version'], { encoding: 'utf8', timeout: 5000 });
  if (result.error || result.status !== 0) {
    console.error(`ERROR: ripgrep version check failed${result.error ? `: ${result.error.message}` : ''}. Install ripgrep >= ${MINIMUM_RIPGREP_VERSION.join('.')}.`);
    return 1;
  }
  const version = validateRipgrepVersion(result.stdout || result.stderr);
  (version.supported ? console.log : console.error)(`${version.supported ? 'PASS' : 'ERROR'}: ${version.message}`);
  return version.supported ? 0 : 1;
}

if (require.main === module) process.exitCode = main();
module.exports = { MINIMUM_RIPGREP_VERSION, parseRipgrepVersion, validateRipgrepVersion };
