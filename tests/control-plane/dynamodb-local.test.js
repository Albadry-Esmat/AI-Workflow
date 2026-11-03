'use strict';

// Opt-in protocol validation against the official local process, not AWS or a
// production trust deployment. Owns only its random test container and tables.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const reducer = require('../../scripts/control-plane/run-reducer');
const { createDynamoDbProtectedState } = require('../../scripts/control-plane/providers/dynamodb-protected-state');
const { fixture } = require('./fixtures/invocation-journal');
const { runBoundedProcess } = require('./fixtures/bounded-process');
const { createLoopbackDynamoClient, commands } = require('./fixtures/dynamodb-loopback-client');
const image = require('./fixtures/dynamodb-local-image.json');

test('official DynamoDB Local validates transactions, racing workers, exact recovery and persisted restart', {
  skip: process.env.AIW_DYNAMODB_LOCAL_INTEGRATION !== '1' ? 'opt-in: requires local Docker and the pinned cached official image' : false,
  timeout: 120000,
}, async (t) => {
  for (const cidMode of ['missing', 'empty']) await t.test(`${cidMode} CID acknowledgement cleanup`, async (t) => {
    await runScenario(t, cidMode);
  });
});

async function runScenario(t, cidMode) {
  const f = fixture(t, { initialize: false });
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-dynamo-docker-config-'));
  const cidfile = path.join(config, 'container-id');
  const owner = crypto.randomBytes(16).toString('hex');
  let ownedName = null;
  let creationAttempted = false;
  fs.writeFileSync(path.join(config, 'config.json'), JSON.stringify({ auths: {} }), { mode: 0o600 });
  t.after(async () => {
    try {
      // The daemon may create a container before the CLI writes a complete CID.
      // Cleanup never depends on that acknowledgement file or trusts its bytes.
      const target = creationAttempted ? ownedName : null;
      if (target) {
        const inspected = await runBoundedProcess('docker', [...prefix, 'inspect', '--type', 'container', '--format',
          '{{index .Config.Labels "ai-workflow.fixture"}} {{index .Config.Labels "ai-workflow.fixture-owner"}} {{.Name}} {{.Id}}', target], { env });
        if (inspected.code === 0) {
          const [label, token, name, id] = inspected.stdout.trim().split(/\s+/);
          assert.equal(label, 'dynamodb-local', 'cleanup refuses an unrelated container');
          assert.equal(token, owner, 'cleanup refuses a container owned by another test');
          assert.equal(name, `/${ownedName}`);
          assert.match(id, /^[a-f0-9]{64}$/);
          await docker(['rm', '--force', id]);
        } else if (!inspected.stderr.includes(`No such object: ${target}`) && !inspected.stderr.includes(`No such container: ${target}`)) {
          throw new Error(`fixture cleanup could not inspect ${target}: ${inspected.stderr}`);
        }
      }
    } finally { fs.rmSync(config, { recursive: true, force: true }); }
  });
  const env = { ...process.env };
  for (const key of ['DOCKER_CONTEXT', 'DOCKER_CONFIG', 'DOCKER_HOST']) delete env[key];
  const context = await runBoundedProcess('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { env });
  assert.equal(context.code, 0, context.stderr);
  const host = context.stdout.trim();
  assert.match(host, /^unix:\/\/\//, 'test refuses remote Docker endpoints');
  const prefix = ['--config', config, '--host', host];
  async function docker(args) {
    const result = await runBoundedProcess('docker', [...prefix, ...args], { env, timeoutMs: 30000, maxOutputBytes: 65536 });
    assert.equal(result.code, 0, `${args[0]} failed: ${result.stderr}`);
    return result.stdout.trim();
  }
  const arch = await docker(['version', '--format', '{{.Server.Arch}}']);
  assert.ok(Object.hasOwn(image.digests, arch), `unsupported local engine architecture ${arch}`);
  const pinned = `${image.repository}@${image.digests[arch]}`;
  await docker(['image', 'inspect', pinned, '--format', '{{.Id}}']);
  ownedName = `aiw-dynamo-fixture-${owner}`;
  creationAttempted = true;
  const container = await docker(['run', '--detach', '--pull=never', '--name', ownedName, '--cidfile', cidfile,
    '--label', 'ai-workflow.fixture=dynamodb-local', '--label', `ai-workflow.fixture-owner=${owner}`, '--publish', '127.0.0.1::8000',
    '--memory', '512m', '--cpus', '1', '--pids-limit', '128', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    pinned, '-jar', 'DynamoDBLocal.jar', '-sharedDb', '-disableTelemetry']);
  assert.match(container, /^[a-f0-9]{64}$/);
  const portText = await docker(['port', container, '8000/tcp']);
  assert.match(portText, /^127\.0\.0\.1:\d+$/);
  const endpoint = `http://${portText}/`;
  let transport = createLoopbackDynamoClient(endpoint);
  const client = { request: (...args) => transport.request(...args), send: (...args) => transport.send(...args) };
  async function ready() {
    const deadline = Date.now() + 30000;
    let last;
    while (Date.now() < deadline) {
      try { await client.request('ListTables', {}); return; }
      catch (error) { last = error; await delay(200); }
    }
    throw new Error(`official local process did not become ready: ${last?.message}`);
  }
  await ready();
  const binaryVersion = await docker(['exec', container, 'java', '-jar', 'DynamoDBLocal.jar', '-version']);
  assert.equal(binaryVersion, image.version, 'cached image must reproduce the pinned database version');
  const suffix = crypto.randomBytes(6).toString('hex');
  const heads = `aiw-heads-${suffix}`; const consumptions = `aiw-consumptions-${suffix}`;
  for (const TableName of [heads, consumptions]) await client.request('CreateTable', { TableName,
    KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
    AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
    BillingMode: 'PAY_PER_REQUEST' });
  await assert.rejects(client.request('PutItem', { TableName: heads, Item: { pk: 'FIXTURE#unused-alias', sk: 'CONTROL' },
    ConditionExpression: 'attribute_not_exists(#pk)', ExpressionAttributeNames: { '#pk': 'pk', '#unused': 'unused' } }), { name: 'ValidationException' });
  assert.equal((await client.send(new commands.GetCommand({ TableName: heads, Key: { pk: 'FIXTURE#unused-alias', sk: 'CONTROL' }, ConsistentRead: true }))).Item, undefined);
  const provider = createDynamoDbProtectedState({ enabled: true, provider_id: 'fixture-local-transport', authority_id: 'fixture-local-authority',
    head_table: heads, consumption_table: consumptions, client, commands,
    anchorSigner: { issuer_key_id: 'fixture-only-key', async issue(binding) { return {
      contract_type: 'journal-head-anchor', contract_version: '1.0.0', anchor_id: `JHA-${crypto.randomBytes(8).toString('hex')}`,
      ...binding, authority_id: 'fixture-local-authority', issuer_key_id: 'fixture-only-key', recorded_at: new Date().toISOString(), signature: 'c2lnbmF0dXJl',
    }; } } });
  const verifier = { provider_id: 'fixture-only-verifier', async verify() { return { provider_id: 'fixture-only-verifier', verified: true,
    verification_id: 'local-api-fixture', verified_at: new Date().toISOString() }; } };
  const protectedContext = { provider, verifier };
  function event(event_type, payload, actor_id = 'control-plane-dispatcher', extra = {}) {
    const state = reducer.replayEvents(f.journal);
    return reducer.createEvent({ run_id: f.grant.run_id, task_id: f.grant.task_id, grant_id: f.grant.grant_id,
      sequence: state.events.length, previous_hash: state.events.at(-1)?.event_hash || null, event_type, payload, actor_id, ...extra });
  }
  for (const [type, payload, actor, extra] of [
    ['RUN_CREATED', { workflow: f.workflow }, undefined, { task_id: null, grant_id: null }],
    ['GRANT_ISSUED', { grant: f.grant }], ['TASK_STARTED', {}, 'agent:planner'], ['CAPABILITY_DECIDED', { decision: f.decision }],
  ]) await reducer.appendEventProtected(f.journal, event(type, payload, actor, extra), protectedContext);
  const prepared = event('INVOCATION_PREPARED', { intent: f.intent });
  let lost = true;
  const lossyProvider = { ...provider, async appendInvocation(input) {
    const result = await provider.appendInvocation(input);
    if (lost) { lost = false; throw new Error('fixture drops acknowledgement after actual local API commit'); }
    return result;
  } };
  await assert.rejects(reducer.appendEventProtected(f.journal, prepared, { provider: lossyProvider, verifier }), { code: 'PROTECTED_APPEND_UNAVAILABLE' });
  assert.equal(reducer.replayEvents(f.journal).events.length, 4);
  assert.equal((await provider.readHead({ run_id: f.grant.run_id })).sequence, 4);
  await reducer.appendEventProtected(f.journal, prepared, protectedContext);
  assert.equal((await reducer.replayEventsProtected(f.journal, protectedContext)).invocations[f.intent.invocation_id].status, 'prepared');
  const resource = { resource_type: 'execution-grant', resource_id: 'GRANT-ffffffffffffffff', run_id: f.grant.run_id,
    execution_id: 'separate-worker-fixture', scope_hash: 'f'.repeat(64) };
  const worker = `
    const {createDynamoDbProtectedState}=require('./scripts/control-plane/providers/dynamodb-protected-state');
    const {createLoopbackDynamoClient,commands}=require('./tests/control-plane/fixtures/dynamodb-loopback-client');
    const [endpoint,heads,consumptions,resource]=process.argv.slice(1);
    const provider=createDynamoDbProtectedState({enabled:true,provider_id:'fixture-local-transport',authority_id:'fixture-local-authority',
      head_table:heads,consumption_table:consumptions,client:createLoopbackDynamoClient(endpoint),commands,
      anchorSigner:{issuer_key_id:'fixture-only-key',async issue(){throw new Error('not used by consumption fixture');}}});
    provider.consumeResource(JSON.parse(resource)).then(result=>process.stdout.write(result.outcome)).catch(error=>{process.stderr.write(error.stack);process.exitCode=1;});
  `;
  const raced = await Promise.all([0, 1].map(() => runBoundedProcess(process.execPath,
    ['-e', worker, endpoint, heads, consumptions, JSON.stringify(resource)], { cwd: path.resolve(__dirname, '../..'), env })));
  assert.ok(raced.every((result) => result.code === 0), raced.map((result) => result.stderr).join('\n'));
  assert.deepEqual(raced.map((result) => result.stdout).sort(), ['consumed', 'replayed']);
  await docker(['restart', '--time', '3', container]);
  const restartedPort = await docker(['port', container, '8000/tcp']);
  assert.match(restartedPort, /^127\.0\.0\.1:\d+$/);
  transport = createLoopbackDynamoClient(`http://${restartedPort}/`);
  await ready();
  assert.equal((await reducer.replayEventsProtected(f.journal, protectedContext)).events.at(-1).event_hash, prepared.event_hash);
  assert.equal((await provider.consumeResource(resource)).outcome, 'replayed');
  if (cidMode === 'missing') fs.unlinkSync(cidfile);
  else fs.writeFileSync(cidfile, ''); // Simulate a partial creation acknowledgement.
  t.diagnostic(`official local version=${binaryVersion}; image=${pinned}; persisted restart and exact reservation proof passed; no AWS endpoint/credentials or production trust used`);
}
