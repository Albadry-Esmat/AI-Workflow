'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { OpenCodeHostReadiness, READY_TOOL_ID } = require('../../scripts/control-plane/opencode-host-readiness');

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

function mockHost({ version = '1.18.34', toolIds = [READY_TOOL_ID], health = true } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization || null });
    if (req.headers.authorization !== `Basic ${Buffer.from('opencode:test-boundary-password-012345').toString('base64')}`) {
      res.writeHead(401);
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url === '/global/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ healthy: health, version }));
      return;
    }
    if (req.method === 'GET' && req.url === '/experimental/tool/ids') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(toolIds));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return { server, requests };
}

function probe(port, overrides = {}) {
  return new OpenCodeHostReadiness({
    baseUrl: `http://127.0.0.1:${port}`,
    password: 'test-boundary-password-012345',
    expectedVersion: '1.18.34',
    ...overrides,
  });
}

test('managed OpenCode readiness requires the exact version and registered AIW boundary canary', async (t) => {
  const host = mockHost();
  const port = await listen(host.server);
  t.after(() => new Promise((resolve) => host.server.close(resolve)));
  const readiness = probe(port);

  assert.deepEqual(await readiness.assertBoundaryReady(), { host_version: '1.18.34', readiness_tool_id: READY_TOOL_ID });
  assert.deepEqual(host.requests.map(({ method, url }) => ({ method, url })), [
    { method: 'GET', url: '/global/health' },
    { method: 'GET', url: '/experimental/tool/ids' },
  ]);
  assert.ok(host.requests.every((request) => request.authorization?.startsWith('Basic ')));
});

test('missing canary, unhealthy host, or mismatched version fails readiness using only GET requests', async (t) => {
  for (const fixture of [
    { config: { toolIds: ['read', 'write'] }, expectedCode: 'OPENCODE_BOUNDARY_NOT_READY' },
    { config: { version: '1.18.35' }, expectedCode: 'OPENCODE_HOST_VERSION_MISMATCH' },
    { config: { health: false }, expectedCode: 'OPENCODE_HOST_VERSION_MISMATCH' },
  ]) {
    const host = mockHost(fixture.config);
    const port = await listen(host.server);
    t.after(() => new Promise((resolve) => host.server.close(resolve)));
    await assert.rejects(probe(port).assertBoundaryReady(), { code: fixture.expectedCode });
    assert.ok(host.requests.every(({ method }) => method === 'GET'));
  }
});

test('readiness probe rejects non-loopback endpoints and missing credentials before network access', () => {
  assert.throws(() => new OpenCodeHostReadiness({ baseUrl: 'http://example.com', password: 'test-boundary-password-012345', expectedVersion: '1.18.34' }), { code: 'OPENCODE_HOST_URL_INVALID' });
  assert.throws(() => new OpenCodeHostReadiness({ baseUrl: 'http://127.0.0.1:4000', password: 'short', expectedVersion: '1.18.34' }), { code: 'OPENCODE_HOST_CREDENTIAL_REQUIRED' });
});
