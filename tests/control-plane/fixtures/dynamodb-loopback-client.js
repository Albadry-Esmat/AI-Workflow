'use strict';

// Test-only DynamoDB JSON transport. It cannot address AWS, discover credentials,
// follow redirects or use an ambient endpoint. Production still injects its SDK.
const http = require('node:http');
const { copyJson } = require('../../../scripts/control-plane/task-data');

class GetCommand { constructor(input) { this.input = input; } }
class PutCommand { constructor(input) { this.input = input; } }
class TransactWriteCommand { constructor(input) { this.input = input; } }
const commands = { GetCommand, PutCommand, TransactWriteCommand };

function encode(value) {
  if (value === null) return { NULL: true };
  if (typeof value === 'string') return { S: value };
  if (typeof value === 'number') return { N: String(value) };
  if (typeof value === 'boolean') return { BOOL: value };
  if (Array.isArray(value)) return { L: value.map(encode) };
  return { M: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) };
}
function decode(value) {
  if (Object.hasOwn(value, 'NULL')) return null;
  if (Object.hasOwn(value, 'S')) return value.S;
  if (Object.hasOwn(value, 'N')) return Number(value.N);
  if (Object.hasOwn(value, 'BOOL')) return value.BOOL;
  if (Object.hasOwn(value, 'L')) return value.L.map(decode);
  if (Object.hasOwn(value, 'M')) return Object.fromEntries(Object.entries(value.M).map(([key, item]) => [key, decode(item)]));
  throw new Error('unsupported fixture attribute');
}
function wireInput(input) {
  const result = copyJson(input);
  for (const key of ['Key', 'Item', 'ExpressionAttributeValues']) {
    if (result[key]) result[key] = Object.fromEntries(Object.entries(result[key]).map(([name, value]) => [name, encode(value)]));
  }
  if (result.TransactItems) result.TransactItems = result.TransactItems.map((entry) => Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, wireInput(value)])));
  return result;
}

function createLoopbackDynamoClient(endpoint) {
  const url = new URL(endpoint);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) throw new Error('fixture requires an explicit loopback endpoint');
  const allowed = new Set(['GetItem', 'PutItem', 'TransactWriteItems', 'CreateTable', 'DescribeTable', 'ListTables']);
  async function request(operation, input) {
    if (!allowed.has(operation)) throw new Error('unsupported fixture operation');
    const body = JSON.stringify(wireInput(input));
    if (Buffer.byteLength(body) > 1024 * 1024) throw new Error('fixture request too large');
    return new Promise((resolve, reject) => {
      const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
      const req = http.request(url, { method: 'POST', headers: { 'Content-Type': 'application/x-amz-json-1.0',
        'X-Amz-Target': `DynamoDB_20120810.${operation}`, 'X-Amz-Date': date,
        Authorization: `AWS4-HMAC-SHA256 Credential=LOCALFIXTURE/${date.slice(0, 8)}/us-east-1/dynamodb/aws4_request, SignedHeaders=host;x-amz-date, Signature=${'0'.repeat(64)}`,
      } }, (res) => {
        const chunks = []; let size = 0;
        res.on('data', (chunk) => { size += chunk.length; if (size > 1024 * 1024) res.destroy(new Error('fixture response too large')); else chunks.push(chunk); });
        res.on('error', reject);
        res.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (res.statusCode !== 200) throw Object.assign(new Error(data.message || data.Message || 'local API error'), { name: (data.__type || 'LocalApiError').split('#').at(-1) });
            if (data.Item) data.Item = Object.fromEntries(Object.entries(data.Item).map(([key, item]) => [key, decode(item)]));
            resolve({ ...copyJson(data), $metadata: { httpStatusCode: res.statusCode } });
          } catch (error) { reject(error); }
        });
      });
      req.setTimeout(5000, () => req.destroy(new Error('fixture request timeout')));
      req.on('error', reject);
      req.end(body);
    });
  }
  return { request, async send(command) {
    const operation = command instanceof GetCommand ? 'GetItem' : command instanceof PutCommand ? 'PutItem'
      : command instanceof TransactWriteCommand ? 'TransactWriteItems' : null;
    if (!operation) throw new Error('unsupported fixture command');
    return request(operation, command.input);
  } };
}

module.exports = { createLoopbackDynamoClient, commands };
