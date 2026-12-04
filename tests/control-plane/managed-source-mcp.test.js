'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { managedSourceContext } = require('./fixtures/managed-source-context');
const { openManagedSourceBroker } = require('../../scripts/control-plane/managed-source-broker');
const { createManagedSourceMcp } = require('../../scripts/control-plane/managed-source-mcp');
const reducer = require('../../scripts/control-plane/run-reducer');

test('managed MCP accepts only a real broker, authenticated loopback JSON requests and the declared tool', { skip: process.platform === 'win32' && 'managed source prototype requires POSIX private storage' }, async (t) => {
  assert.throws(() => createManagedSourceMcp({ broker: { call: () => { throw new Error('must never run'); } }, bearerToken: 'a'.repeat(64) }));
  const f = await managedSourceContext(t); const broker = await openManagedSourceBroker(f.options);
  const bearerToken = crypto.randomBytes(32).toString('hex'); const mcp = createManagedSourceMcp({ broker, bearerToken });
  const server = http.createServer((req, res) => { mcp.handle(req, res).catch(() => { res.destroy(); }); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/mcp`;
    const headers = { Authorization: `Bearer ${bearerToken}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
    const message = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    const send = (value, extra = {}) => fetch(url, { method: 'POST', redirect: 'error', headers, body: JSON.stringify(value), ...extra });
    assert.equal((await send(message, { headers: { ...headers, Authorization: 'Bearer invalid' } })).status, 401);
    assert.equal((await send(message, { headers: { ...headers, Origin: 'https://untrusted.invalid' } })).status, 403);
    assert.equal((await send(message, { headers: { ...headers, 'MCP-Protocol-Version': 'unknown' } })).status, 400);
    assert.equal((await send([message])).status, 400);
    assert.equal((await send(message, { body: Buffer.from([0xff]) })).status, 400);
    assert.equal((await send(message, { body: 'x'.repeat(16385) })).status, 413);
    const init = await (await send({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
    assert.equal(init.result.protocolVersion, '2025-06-18');
    const listed = await (await send(message)).json(); assert.deepEqual(listed.result.tools.map((tool) => tool.name), ['read_source']);
    const unknown = await (await send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shell', arguments: {} } })).json();
    assert.equal(unknown.result.isError, true); assert.equal(unknown.result.content[0].text, 'BROKER_TOOL_UNKNOWN');
    const request = { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'read_source', arguments: { path: 'docs/input.txt' }, _meta: { progressToken: 1 } } };
    const raced = await Promise.all([send(request), send({ ...request, id: 5 })]);
    const results = await Promise.all(raced.map((res) => res.json()));
    const values = results.map((result) => JSON.parse(result.result.content[0].text));
    assert.deepEqual(values.map((value) => value.replayed).sort(), [false, true]);
    assert.ok(values.every((value) => value.output.content === 'approved immutable source fact\n'));
    const state = await reducer.replayEventsProtected(f.journal, f.context);
    assert.equal(Object.values(state.receipts).length, 1); assert.equal(f.db.tables.get('aiw-test-consumptions').size, 1);
  } finally { await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }); }
});
