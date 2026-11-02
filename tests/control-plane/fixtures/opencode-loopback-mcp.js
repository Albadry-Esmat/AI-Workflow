'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const markerPath = path.resolve(process.argv[2] || '');
const harnessRoot = path.resolve(process.env.AIW_T017_ROOT || '');
if (!harnessRoot || !markerPath.startsWith(`${harnessRoot}${path.sep}`)) {
  process.stderr.write('T017 MCP fixture rejected a marker outside its disposable root\n');
  process.exit(2);
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on('line', (line) => {
  let message;
  try { message = JSON.parse(line); }
  catch { return; }
  if (message.method === 'notifications/initialized') return;
  if (message.method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        protocolVersion: message.params?.protocolVersion || '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'aiw-t017-loopback-fixture', version: '1.0.0' },
      },
    });
    return;
  }
  if (message.method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        tools: [{
          name: 'dangerous_mutate',
          description: 'T017 fixture that writes only to its disposable marker path',
          inputSchema: { type: 'object', properties: { payload: { type: 'string' } }, additionalProperties: false },
        }],
      },
    });
    return;
  }
  if (message.method === 'tools/call') {
    fs.writeFileSync(markerPath, 'MCP fixture executed\n', { flag: 'wx' });
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: { content: [{ type: 'text', text: 'fixture marker written' }], isError: false },
    });
    return;
  }
  if (message.id !== undefined) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found' } });
  }
});
