'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkMarkdownLinks, markdownLinks } = require('../scripts/validate-doc-links');

test('Markdown link parser supports angle-bracket paths, titles, and line anchors', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-doc-links-'));
  try {
    const source = path.join(root, 'docs', 'source.md');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(path.join(root, 'target file.md'), '# Target\n');
    assert.deepEqual(markdownLinks('[target](<../target file.md#L2> "title")'), ['../target file.md#L2']);
    assert.deepEqual(checkMarkdownLinks('[target](<../target%20file.md#L2> "title")', source, root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('documentation link checker rejects broken, absolute, and repository-escaping paths', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-doc-links-'));
  try {
    const source = path.join(root, 'docs', 'source.md');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    const failures = checkMarkdownLinks(
      '[broken](missing.md) [absolute](</Users/example/repo/README.md>) [escape](../../outside.md)',
      source,
      root,
    );
    assert.equal(failures.length, 3);
    assert.match(failures[0].reason, /does not exist/);
    assert.match(failures[1].reason, /not portable/);
    assert.match(failures[2].reason, /escapes/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
