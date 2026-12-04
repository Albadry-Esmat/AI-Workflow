'use strict';

// Internal stateless MCP request handler. The trusted launcher owns the listener
// and passes a real broker handle. Creating a handler is not adapter activation.
const crypto = require('node:crypto');
const { TextDecoder } = require('node:util');
const { copyJson } = require('./task-data');
const { isManagedSourceBroker } = require('./managed-source-broker');

function createManagedSourceMcp({ broker, bearerToken } = {}) {
  if (!isManagedSourceBroker(broker) || !/^[a-f0-9]{64}$/.test(bearerToken || '')) throw new Error('managed MCP requires a broker handle and an explicit private session token');
  const authorization = Buffer.from(`Bearer ${bearerToken}`);
  const supported = ['2025-03-26', '2025-06-18', '2025-11-25'];
  let calls = 0; let serial = Promise.resolve();
  function json(res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
  }
  async function handle(req, res) {
    const supplied = typeof req.headers.authorization === 'string' ? Buffer.from(req.headers.authorization) : Buffer.alloc(0);
    if (supplied.length !== authorization.length || !crypto.timingSafeEqual(supplied, authorization)) { json(res, 401, { error: 'unauthorized' }); req.resume(); return; }
    if (req.headers.origin || req.headers.host !== `127.0.0.1:${req.socket.localPort}` || req.url !== '/mcp') { json(res, 403, { error: 'request origin denied' }); req.resume(); return; }
    if (req.headers['mcp-protocol-version'] && !supported.includes(req.headers['mcp-protocol-version'])) { json(res, 400, { error: 'unsupported MCP protocol version' }); req.resume(); return; }
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); res.end(); req.resume(); return; }
    if (!(req.headers.accept || '').includes('application/json') || !(req.headers.accept || '').includes('text/event-stream')) { json(res, 406, { error: 'JSON and event-stream acceptance required' }); req.resume(); return; }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) { json(res, 415, { error: 'JSON required' }); req.resume(); return; }
    const chunks = []; let size = 0; let ended = false;
    const timer = setTimeout(() => {
      if (!ended && !res.headersSent) { ended = true; json(res, 408, { error: 'request timeout' }); }
      req.destroy();
    }, 2000);
    try {
      await new Promise((resolve, reject) => {
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > 16384) {
            if (!ended) { ended = true; json(res, 413, { error: 'request too large' }); }
          } else if (!ended) chunks.push(chunk);
        });
        req.once('end', resolve); req.once('error', reject); req.once('aborted', () => reject(new Error('request aborted')));
      });
      clearTimeout(timer);
      if (ended) return;
      let message;
      try { message = copyJson(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))); }
      catch { json(res, 400, { error: 'invalid JSON' }); return; }
      if (!message || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string'
          || Object.keys(message).some((key) => !['jsonrpc', 'id', 'method', 'params'].includes(key))
          || Object.hasOwn(message, 'id') && !(typeof message.id === 'string' || Number.isSafeInteger(message.id))) {
        json(res, 400, { error: 'invalid RPC request' }); return;
      }
      if (!Object.hasOwn(message, 'id')) {
        if (message.method !== 'notifications/initialized') { json(res, 400, { error: 'unsupported notification' }); return; }
        res.writeHead(202); res.end(); return;
      }
      const reply = (result) => json(res, 200, { jsonrpc: '2.0', id: message.id, result });
      const error = (code, text) => json(res, 200, { jsonrpc: '2.0', id: message.id, error: { code, message: text } });
      if (message.method === 'initialize') {
        const requested = message.params?.protocolVersion;
        reply({ protocolVersion: supported.includes(requested) ? requested : '2025-06-18', capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'aiw-managed-source-broker', version: '0.1.0' } });
      } else if (message.method === 'ping') reply({});
      else if (message.method === 'tools/list') reply({ tools: [{ name: 'read_source',
        description: 'Read one granted file from the approved immutable source revision.',
        inputSchema: { type: 'object', additionalProperties: false, required: ['path'], properties: { path: { type: 'string', minLength: 1, maxLength: 2048 } } },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }] });
      else if (message.method === 'tools/call') {
        const params = message.params;
        if (!params || Object.keys(params).some((key) => !['name', 'arguments', '_meta'].includes(key)) || typeof params.name !== 'string'
            || params._meta && (typeof params._meta !== 'object' || Array.isArray(params._meta))) { error(-32602, 'Invalid tool parameters'); return; }
        if (++calls > 8) { error(-32000, 'Session call limit reached'); return; }
        const next = serial.then(() => broker.call({ tool: params.name, arguments: params.arguments || {} }));
        serial = next.catch(() => {});
        try {
          const result = await next;
          reply({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: result.receipt.outcome !== 'succeeded' });
        } catch (failure) {
          const code = /^[A-Z][A-Z0-9_.-]{1,79}$/.test(failure.code || '') ? failure.code : 'BROKER_REQUEST_DENIED';
          reply({ content: [{ type: 'text', text: code }], isError: true });
        }
      } else error(-32601, 'Method not found');
    } catch {
      if (!res.headersSent && !res.destroyed) json(res, 400, { error: 'request failed' });
    } finally { clearTimeout(timer); }
  }
  return Object.freeze({ handle });
}

module.exports = { createManagedSourceMcp };
