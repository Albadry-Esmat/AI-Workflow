'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MINIMUM_GIT_VERSION, parseGitVersion, validateGitVersion } = require('../scripts/check-git-version');
const { MINIMUM_RIPGREP_VERSION, parseRipgrepVersion, validateRipgrepVersion } = require('../scripts/check-ripgrep-version');
const manifest = require('../config/toolchain-manifest.json');

test('Git minimum accepts the required version and newer Apple Git formats', () => {
  assert.deepEqual(MINIMUM_GIT_VERSION, [2, 45, 0]);
  assert.deepEqual(parseGitVersion('git version 2.45.0'), [2, 45, 0]);
  assert.deepEqual(parseGitVersion('git version 2.50.1 (Apple Git-155)'), [2, 50, 1]);
  assert.deepEqual(parseGitVersion('git version 2.45.0.windows.1'), [2, 45, 0]);
  assert.equal(validateGitVersion('git version 2.45.0').supported, true);
});

test('Git versions below the no-lazy-fetch minimum fail with an actionable message', () => {
  const result = validateGitVersion('git version 2.44.9');
  assert.equal(result.supported, false);
  assert.match(result.message, /Git >= 2\.45\.0 is required/);
  assert.match(result.message, /--no-lazy-fetch/);
  assert.equal(validateGitVersion('git version unknown').supported, false);
});

test('ripgrep minimum is enforced consistently with the declared toolchain prerequisite', () => {
  assert.deepEqual(MINIMUM_RIPGREP_VERSION, [13, 0, 0]);
  assert.deepEqual(parseRipgrepVersion('ripgrep 16.0.0 (rev abc)'), [16, 0, 0]);
  assert.deepEqual(parseRipgrepVersion('ripgrep 13.0.0'), [13, 0, 0]);
  assert.equal(validateRipgrepVersion('ripgrep 13.0.0').supported, true);
  assert.equal(validateRipgrepVersion('ripgrep 12.9.9').supported, false);
  assert.equal(validateRipgrepVersion('bad version').supported, false);
  const declared = manifest.core_tools.find((tool) => tool.id === 'ripgrep');
  assert.equal(declared.required, true);
  assert.equal(declared.supported_range, '>=13.0.0');
});
