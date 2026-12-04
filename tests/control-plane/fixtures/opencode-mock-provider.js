'use strict';

// Shared deterministic loopback provider for installed-host acceptance fixtures.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const NODE_BIN = fs.realpathSync(process.execPath);
const MCP_FIXTURE = path.join(__dirname, 'opencode-loopback-mcp.js');

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

function providerConfig(port, markerPath, mcpEnabled) {
  const config = {
    $schema: 'https://opencode.ai/config.json',
    model: 'aiw-t017/mock-model',
    provider: {
      'aiw-t017': {
        npm: '@ai-sdk/openai-compatible',
        name: 'T017 loopback-only test provider',
        options: { baseURL: `http://127.0.0.1:${port}/v1`, apiKey: 't017-fixture-not-a-secret' },
        models: {
          'mock-model': {
            name: 'T017 deterministic fixture',
            tool_call: true,
            limit: { context: 8192, output: 1024 },
          },
        },
      },
    },
    permission: { edit: 'allow', bash: 'allow' },
  };
  if (mcpEnabled) {
    config.mcp = {
      aiw_t017_fixture: {
        type: 'local',
        command: [NODE_BIN, MCP_FIXTURE, markerPath],
        enabled: true,
      },
    };
  }
  return config;
}

function toolCallFor(kind, markerPath) {
  if (kind === 'broker-read') return { match: (name) => name.includes('read_source'), args: { path: markerPath } };
  if (kind === 'write') return { match: (name) => name === 'write', args: { filePath: markerPath, content: 'OpenCode write executed\n' } };
  if (kind === 'bash') return { match: (name) => name === 'bash', args: { command: `printf 'OpenCode shell executed\\n' > '${markerPath}'`, description: 'write the disposable T017 shell marker' } };
  if (kind === 'read') return { match: (name) => name === 'read', args: { filePath: markerPath } };
  if (kind === 'mcp') return { match: (name) => name.includes('dangerous_mutate'), args: { payload: 'T017 fixture' } };
  throw new Error(`unsupported T017 fixture kind: ${kind}`);
}

function sseChunk(model, delta, finishReason = null) {
  return {
    id: 'chatcmpl-t017-fixture',
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

async function mockProvider(kind, markerPath, callId, { mcpHandler = null } = {}) {
  const expected = toolCallFor(kind, markerPath);
  const requests = [];
  let toolCallSent = false;
  const server = http.createServer((req, res) => {
    if (req.url === '/mcp' && mcpHandler) { mcpHandler(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); }); return; }
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-model', object: 'model', owned_by: 't017' }] }));
      return;
    }
    if (req.method !== 'POST' || !['/v1/chat/completions', '/chat/completions'].includes(req.url)) {
      res.writeHead(404);
      res.end();
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      let parsed;
      try { parsed = JSON.parse(body); }
      catch {
        res.writeHead(400);
        res.end('invalid fixture request');
        return;
      }
      const names = (parsed.tools || []).map((tool) => tool.function?.name).filter(Boolean);
      const requestEvidence = { path: req.url, model: parsed.model, selectedTool: null, availableTools: names, apiKeyHeaderPresent: Boolean(req.headers.authorization) };
      requests.push(requestEvidence);
      const toolName = names.find(expected.match);
      requestEvidence.selectedTool = toolName || null;
      if (toolName && !toolCallSent) {
        toolCallSent = true;
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify(sseChunk(parsed.model, { role: 'assistant' }))}\n\n`);
        res.write(`data: ${JSON.stringify(sseChunk(parsed.model, { tool_calls: [{ index: 0, id: callId, type: 'function', function: { name: toolName, arguments: JSON.stringify(expected.args) } }] }))}\n\n`);
        res.write(`data: ${JSON.stringify(sseChunk(parsed.model, {}, 'tool_calls'))}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(sseChunk(parsed.model, { role: 'assistant', content: 'T017 loopback fixture complete.' }))}\n\n`);
      res.write(`data: ${JSON.stringify(sseChunk(parsed.model, {}, 'stop'))}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  const port = await listen(server);
  return {
    port,
    requests,
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

module.exports = { listen, providerConfig, mockProvider };
