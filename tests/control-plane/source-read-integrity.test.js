'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const { createGitSourceReader } = require('../../scripts/control-plane/git-source-reader');
const { createBrokerArtifactStore } = require('../../scripts/control-plane/broker-artifact-store');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const GIT = process.platform === 'win32' ? null : fs.realpathSync('/usr/bin/git');
const sourceTest = (name, fn) => test(name, { skip: process.platform === 'win32' ? 'POSIX broker backend' : false }, fn);
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-source-object-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' };
  const git = (...args) => execFileSync(GIT, ['-C', root, ...args], { env, encoding: 'utf8', timeout: 5000,
    killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '--quiet'); fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(path.join(root, 'docs/input.txt'), 'exact source bytes\n');
  fs.symlinkSync('../../outside.txt', path.join(root, 'docs/link'));
  git('add', '.'); git('-c', 'user.name=AIW Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'source object fixture');
  const sourceSha = git('rev-parse', 'HEAD');
  const options = { repositoryRoot: root, gitBinary: GIT, gitSha256: crypto.createHash('sha256').update(fs.readFileSync(GIT)).digest('hex') };
  return { root, git, env, sourceSha, options, reader: createGitSourceReader(options) };
}

sourceTest('immutable source ignores working-tree changes and replacement refs, and rejects traversal/symlinks', (t) => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, 'docs/input.txt'), 'changed tree\n');
  f.git('add', '.'); f.git('-c', 'user.name=AIW Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'replacement fixture');
  const replacement = f.git('rev-parse', 'HEAD'); f.git('replace', f.sourceSha, replacement);
  assert.equal(f.reader.read({ sourceSha: f.sourceSha, relativePath: 'docs/input.txt' }).content.toString(), 'exact source bytes\n');
  for (const relativePath of ['../outside.txt', '/etc/passwd', 'docs/../outside.txt', 'docs/%2e%2e/file', 'docs\\input.txt']) {
    assert.throws(() => f.reader.read({ sourceSha: f.sourceSha, relativePath }), { code: 'SOURCE_PATH_INVALID' });
  }
  for (const relativePath of ['docs/link', 'docs/link/file']) assert.throws(() => f.reader.read({ sourceSha: f.sourceSha, relativePath }), { code: 'SOURCE_PATH_TYPE_DENIED' });
  assert.throws(() => createGitSourceReader({ ...f.options, gitSha256: '0'.repeat(64) }), { code: 'SOURCE_GIT_UNVERIFIED' });
});

sourceTest('source reader verifies actual Git object bytes and enforces the blob bound', (t) => {
  const f = fixture(t);
  const blob = f.git('rev-parse', `${f.sourceSha}:docs/input.txt`);
  const file = path.join(f.root, '.git/objects', blob.slice(0, 2), blob.slice(2));
  const forged = Buffer.from('other bytes\n');
  fs.chmodSync(file, 0o600); fs.writeFileSync(file, zlib.deflateSync(Buffer.concat([Buffer.from(`blob ${forged.length}\0`), forged])));
  assert.throws(() => f.reader.read({ sourceSha: f.sourceSha, relativePath: 'docs/input.txt' }), (error) => ['SOURCE_OBJECT_HASH_MISMATCH', 'SOURCE_OBJECT_UNAVAILABLE'].includes(error.code));
  fs.writeFileSync(path.join(f.root, 'docs/large.txt'), 'x'.repeat(256 * 1024 + 1));
  f.git('add', 'docs/large.txt'); f.git('-c', 'user.name=AIW Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'large fixture');
  assert.throws(() => f.reader.read({ sourceSha: f.git('rev-parse', 'HEAD'), relativePath: 'docs/large.txt' }), { code: 'SOURCE_LIMIT_EXCEEDED' });
});

sourceTest('malformed high-bit commit headers and tree modes cannot normalize into authorized Git syntax', (t) => {
  const f = fixture(t);
  function object(type, bytes) {
    const raw = Buffer.concat([Buffer.from(`${type} ${bytes.length}\0`), bytes]);
    const oid = crypto.createHash('sha1').update(raw).digest('hex');
    const directory = path.join(f.root, '.git/objects', oid.slice(0, 2));
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, oid.slice(2)), zlib.deflateSync(raw));
    return oid;
  }
  const commit = Buffer.from(f.git('cat-file', 'commit', f.sourceSha));
  const malformed = Buffer.from(commit); malformed[2] |= 0x80;
  assert.throws(() => f.reader.read({ sourceSha: object('commit', malformed), relativePath: 'docs/input.txt' }), { code: 'SOURCE_COMMIT_INVALID' });
  const blob = f.git('rev-parse', `${f.sourceSha}:docs/input.txt`);
  const badMode = Buffer.from('100644 input.txt\0'); badMode[0] |= 0x80;
  const docs = object('tree', Buffer.concat([badMode, Buffer.from(blob, 'hex')]));
  const root = object('tree', Buffer.concat([Buffer.from('40000 docs\0'), Buffer.from(docs, 'hex')]));
  const badTreeCommit = object('commit', Buffer.from(commit.toString().replace(/^tree [a-f0-9]{40}/, `tree ${root}`)));
  assert.throws(() => f.reader.read({ sourceSha: badTreeCommit, relativePath: 'docs/input.txt' }), { code: 'SOURCE_PATH_TYPE_DENIED' });
});

sourceTest('missing promisor objects do not trigger network fetch, with an actual fetch positive control', async (t) => {
  const f = fixture(t); let hits = 0;
  const server = http.createServer((_req, res) => { hits++; res.writeHead(404); res.end(); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const blob = f.git('rev-parse', `${f.sourceSha}:docs/input.txt`);
    fs.unlinkSync(path.join(f.root, '.git/objects', blob.slice(0, 2), blob.slice(2)));
    f.git('config', 'remote.fixture.url', `http://127.0.0.1:${server.address().port}/unused`);
    f.git('config', 'remote.fixture.promisor', 'true'); f.git('config', 'extensions.partialClone', 'fixture');
    const positive = await runBoundedProcess(GIT, ['-C', f.root, 'cat-file', 'blob', blob], { env: f.env, timeoutMs: 5000 });
    assert.notEqual(positive.code, 0);
    assert.ok(hits > 0, 'positive control must attempt the disposable loopback promisor fetch');
    const before = hits;
    assert.throws(() => f.reader.read({ sourceSha: f.sourceSha, relativePath: 'docs/input.txt' }), { code: 'SOURCE_OBJECT_UNAVAILABLE' });
    await new Promise(setImmediate);
    assert.equal(hits, before, 'offline broker read must not contact even the disposable promisor');
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

sourceTest('broker artifacts are private, content-addressed, reusable and reject symlinks/corruption', (t) => {
  const f = fixture(t); const directory = path.join(f.root, 'outputs'); fs.mkdirSync(directory, { mode: 0o700 });
  const store = createBrokerArtifactStore(directory); const value = { content: 'known output', number: 1 };
  const saved = store.persist(value);
  assert.deepEqual(store.read(saved.sha256), value); assert.deepEqual(store.persist(value), saved);
  assert.deepEqual(fs.readdirSync(directory), [`${saved.sha256}.json`]);
  const target = path.join(directory, `${saved.sha256}.json`);
  fs.writeFileSync(target, '{}'); assert.throws(() => store.read(saved.sha256), { code: 'BROKER_OUTPUT_HASH_MISMATCH' });
  fs.unlinkSync(target); fs.symlinkSync(path.join(f.root, 'docs/input.txt'), target);
  assert.throws(() => store.read(saved.sha256));
  fs.chmodSync(directory, 0o755); assert.throws(() => createBrokerArtifactStore(directory), { code: 'BROKER_STORE_INVALID' });
});
