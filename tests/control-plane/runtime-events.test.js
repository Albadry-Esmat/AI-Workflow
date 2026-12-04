'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('./trust-fixture');

const reducer = require('../../scripts/control-plane/run-reducer');
const compiler = require('../../scripts/control-plane/compiler');
const workflowFixture = require('./fixtures/compiled-workflow.valid.json');
const identity = require('../../scripts/execution-identity');
const trustFixture = require('./trust-fixture');
const projections = require('../../scripts/control-plane/projections');
const routePolicy = require('../../scripts/control-plane/route-policy');
const runtime = require('../../scripts/control-plane/agent-runtime');
const recovery = require('../../scripts/control-plane/recovery');

test('reducer persists normalized denial decisions, receipt usage, and refuses unauthorized recovery budget increases', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-runtime-events-'));
  const runId = 'RUN-0123456789ab';
  const workflow = compiler.compileWorkflow({ ...workflowFixture, tasks: [{ ...workflowFixture.tasks[0], token_limit: 100 }] }).workflow;
  const previousRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  const journal = runtime.runJournalPath(runId);
  const append = (eventType, taskId, grantId, payload, actorId = 'control-plane-dispatcher') => {
    const state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: runId, sequence: state.events.length, event_type: eventType,
      actor_id: actorId, task_id: taskId, grant_id: grantId,
      payload, previous_hash: state.events.at(-1)?.event_hash || null,
    }));
  };
  try {
    append('RUN_CREATED', null, null, { workflow });
    const grant = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/execution-grant.valid.json'), 'utf8'));
    grant.grant_id = 'GRANT-2222222222222222';
    grant.task_id = 'T001';
    grant.agent_identity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'runtime-event-fixture', source: 'control-plane-test' });
    grant.tools = ['read', 'plan'];
    grant.paths = ['specs/'];
    grant.approval_ref = null;
    grant.issued_at = new Date(Date.now() - 1000).toISOString();
    grant.expires_at = new Date(Date.now() + 60_000).toISOString();
    grant.lease.expires_at = grant.expires_at;
    trustFixture.signedGrant(grant);
    append('GRANT_ISSUED', 'T001', grant.grant_id, { grant });
    append('TASK_STARTED', 'T001', grant.grant_id, {}, 'agent:planner');

    await assert.rejects(runtime.invoke({
      grant, adapterId: 'opencode',
      request: {
        run_id: runId, task_id: 'T001', source_sha: workflow.source_sha,
        model_id: grant.model_id, runtime_id: grant.runtime_id, agentIdentity: grant.agent_identity,
        route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
      },
    }), { code: 'ROUTE_BLOCKED' });
    const afterDeniedInvocation = reducer.replayEvents(journal);
    const blockedDecision = Object.values(afterDeniedInvocation.decisions)
      .find(({ decision }) => decision.reason_code === 'ROUTE_BLOCKED')?.decision;
    assert.ok(blockedDecision, 'blocked runtime dispatch attempt must have a normalized denial event');
    assert.equal(afterDeniedInvocation.route_dispositions[`T001:${blockedDecision.route_id}`].route_disposition.status, 'blocked');

    let untrustedAdapterCalls = 0;
    await assert.rejects(runtime.invoke({
      grant,
      request: {
        run_id: runId, task_id: 'T001', source_sha: workflow.source_sha,
        model_id: grant.model_id, runtime_id: grant.runtime_id, agentIdentity: grant.agent_identity,
        route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
      },
      adapter: { id: 'caller-controlled', async execute() { untrustedAdapterCalls += 1; } },
    }), { code: 'RUNTIME_ADAPTER_UNTRUSTED' });
    assert.equal(untrustedAdapterCalls, 0);
    assert.ok(Object.values(reducer.replayEvents(journal).decisions)
      .some(({ decision }) => decision.reason_code === 'RUNTIME_ADAPTER_UNTRUSTED'));

    await assert.rejects(runtime.invoke({
      grant, adapterId: 'opencode', now: Date.now() + 60_000,
      request: {
        run_id: runId, task_id: 'T001', source_sha: workflow.source_sha,
        model_id: grant.model_id, runtime_id: grant.runtime_id, agentIdentity: grant.agent_identity,
        route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
      },
    }), { code: 'GRANT_CLOCK_OVERRIDE_DENIED' });
    assert.ok(Object.values(reducer.replayEvents(journal).decisions)
      .some(({ decision }) => decision.reason_code === 'GRANT_CLOCK_OVERRIDE_DENIED'));

    const eventCountBeforeForgedCorrelation = reducer.replayEvents(journal).events.length;
    await assert.rejects(runtime.invoke({
      grant, adapterId: 'opencode', correlationId: 'NORM-aaaaaaaaaaaaaaaa',
      request: {
        run_id: runId, task_id: 'T001', source_sha: workflow.source_sha,
        model_id: grant.model_id, runtime_id: grant.runtime_id, agentIdentity: grant.agent_identity,
        route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
      },
    }), { code: 'RUNTIME_CORRELATION_UNTRUSTED' });
    const afterForgedCorrelation = reducer.replayEvents(journal);
    assert.equal(afterForgedCorrelation.events.length, eventCountBeforeForgedCorrelation + 1);
    assert.equal(afterForgedCorrelation.events.at(-1).event_type, 'CAPABILITY_DECIDED');
    assert.equal(afterForgedCorrelation.events.at(-1).payload.correlation_id, undefined);
    assert.equal(Object.values(afterForgedCorrelation.decisions).at(-1).decision.reason_code, 'RUNTIME_CORRELATION_UNTRUSTED');

    const flowCorrelation = 'NORM-aaaaaaaaaaaaaaaa';
    const beforeForgedRouteCorrelation = afterForgedCorrelation.events.length;
    assert.throws(() => runtime.recordRouteDisposition({
      runId, taskId: 'T001', routeDisposition: routePolicy.resolveRoute('aiw-run-opencode'), correlationId: flowCorrelation,
    }), { code: 'FLOW_CORRELATION_DENIED' });
    assert.equal(reducer.replayEvents(journal).events.length, beforeForgedRouteCorrelation);
    const forgedFlowDecision = {
      contract_type: 'capability-decision', contract_version: '1.0.0',
      decision_id: 'DECISION-4444444444444444', grant_id: grant.grant_id, allowed: false,
      reason_code: 'POLICY_DENIED', evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
      route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
    };
    assert.throws(() => runtime.recordCapabilityDecision({
      runId, taskId: 'T001', decision: forgedFlowDecision, correlationId: flowCorrelation,
    }), { code: 'FLOW_CORRELATION_DENIED' });
    assert.equal(reducer.replayEvents(journal).events.length, beforeForgedRouteCorrelation);

    const ambiguousDecision = {
      contract_type: 'capability-decision', contract_version: '1.0.0',
      decision_id: 'DECISION-3333333333333333', grant_id: null, allowed: false,
      reason_code: 'RUNTIME_EVENT_WRITE_ACK_LOST', evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
      route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
    };
    const appendEvent = reducer.appendEvent;
    reducer.appendEvent = (filePath, event) => {
      const result = appendEvent(filePath, event);
      if (event.event_type === 'CAPABILITY_DECIDED' && event.payload.decision.decision_id === ambiguousDecision.decision_id) {
        throw Object.assign(new Error('simulated lost append acknowledgment'), { code: 'EVENT_SEQUENCE_INVALID' });
      }
      return result;
    };
    try {
      runtime.recordCapabilityDecision({ runId, taskId: 'T001', decision: ambiguousDecision });
    } finally {
      reducer.appendEvent = appendEvent;
    }
    const afterLostAcknowledgment = reducer.replayEvents(journal);
    assert.equal(Object.values(afterLostAcknowledgment.decisions)
      .filter(({ decision }) => decision.decision_id === ambiguousDecision.decision_id).length, 1);

    const decision = {
      contract_type: 'capability-decision', contract_version: '1.0.0',
      decision_id: 'DECISION-0123456789abcdef', grant_id: grant.grant_id, allowed: false,
      reason_code: 'ROUTE_BLOCKED', evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
      route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
    };
    runtime.recordCapabilityDecision({ runId, taskId: 'T001', decision });
    assert.throws(() => runtime.recordCapabilityDecision({ runId, taskId: 'T001', decision }), { code: 'CAPABILITY_DECISION_DUPLICATE' });
    const state = reducer.replayEvents(journal);
    assert.equal(state.decisions[decision.decision_id].decision.reason_code, 'ROUTE_BLOCKED');
    assert.equal(state.decisions[decision.decision_id].decision.allowed, false);

    const receipt = {
      contract_type: 'runtime-receipt', contract_version: '1.0.0',
      receipt_id: 'RCPT-0123456789abcdef', decision_id: decision.decision_id,
      route_id: decision.route_id, input_sha256: 'a'.repeat(64), grant_id: grant.grant_id,
      run_id: runId, task_id: 'T001', adapter_id: 'fixture-runtime', outcome: 'denied',
      started_at: new Date().toISOString(), completed_at: new Date().toISOString(),
      tool_calls: [{ tool: 'read', path: decision.path, decision: 'deny' }],
      evidence_refs: [{ uri: 'fixture://runtime', sha256: 'b'.repeat(64) }],
      token_usage: { input_tokens: 12, output_tokens: 8, total_tokens: 20, provenance: 'provider-reported', source_id: 'fixture-model-runtime' },
    };
    runtime.recordRuntimeReceipt(receipt);
    assert.throws(() => runtime.recordRuntimeReceipt({
      ...receipt, receipt_id: 'RCPT-1111111111111111',
    }, { correlationId: flowCorrelation }), { code: 'FLOW_CORRELATION_DENIED' });
    const eventCountBeforeDuplicateReceipt = reducer.replayEvents(journal).events.length;
    assert.throws(() => runtime.recordRuntimeReceipt(receipt), { code: 'RUNTIME_RECEIPT_DUPLICATE' });
    assert.equal(reducer.replayEvents(journal).events.length, eventCountBeforeDuplicateReceipt);
    const withReceipt = reducer.replayEvents(journal);
    assert.equal(withReceipt.receipts[receipt.receipt_id].decision_id, decision.decision_id);
    assert.equal(withReceipt.tasks.T001.tokens_used, 20);
    assert.equal(withReceipt.tasks.T001.usage_complete, true);
    assert.deepEqual(projections.projectEvidence(withReceipt), [{ uri: 'fixture://runtime', sha256: 'b'.repeat(64), event_id: withReceipt.events.at(-1).event_id, task_id: 'T001' }]);

    const disposition = routePolicy.resolveRoute(decision.route_id);
    runtime.recordRouteDisposition({ runId, taskId: 'T001', routeDisposition: disposition });
    const withRoute = reducer.replayEvents(journal);
    assert.equal(Object.values(withRoute.route_dispositions)[0].route_disposition.mode, 'blocked');
    assert.equal(projections.projectRun(withRoute).runtime_receipts[0].outcome, 'denied');

    const journalHead = recovery.inspectJournal(journal, { runId, taskId: 'T001', sourceSha: workflow.source_sha });
    assert.equal(journalHead.token_limit_remaining, 80);
    const checkpointRecord = { kind: 'run', phase: 'started', run_id: runId, task_id: 'T001', source_sha: workflow.source_sha };
    const signProof = (tokenRemaining) => trustFixture.signedCheckpointProof({
      contract_type: 'checkpoint-proof', contract_version: '1.0.0', checkpoint_id: `CKP-${tokenRemaining.toString(16).padStart(16, '0')}`,
      issuer_id: 'fixture-checkpoint-authority', issuer_key_id: trustFixture.keyId, run_id: runId, task_id: 'T001',
      source_sha: workflow.source_sha, journal_sequence: journalHead.sequence, journal_head_hash: journalHead.head_hash,
      remaining_budget: { attempts_remaining: journalHead.attempts_remaining, token_limit_remaining: tokenRemaining },
      evidence_sha256: recovery.checkpointEvidenceHash(checkpointRecord),
      issued_at: new Date(Date.now() - 1000).toISOString(), expires_at: new Date(Date.now() + 60_000).toISOString(),
      nonce: `fixture-runtime-checkpoint-${tokenRemaining}`, signature: '',
    });
    const overBudgetCandidate = { compatible: true, record: checkpointRecord, proof: signProof(81) };
    await assert.rejects(recovery.verifyCheckpoint(overBudgetCandidate, { journalPath: journal }), { code: 'RECOVERY_BUDGET_RESET' });
    const validCandidate = { compatible: true, record: checkpointRecord, proof: signProof(80) };
    const verifiedCheckpoint = await recovery.verifyCheckpoint(validCandidate, { journalPath: journal });
    assert.equal(verifiedCheckpoint.token_limit_remaining, 80);

    const forgedAllow = { ...decision, decision_id: 'DECISION-1111111111111111', grant_id: 'GRANT-1111111111111111', allowed: true, reason_code: 'CAPABILITY_ALLOWED' };
    const eventCountBeforeForgedAllow = reducer.replayEvents(journal).events.length;
    assert.throws(() => runtime.recordCapabilityDecision({ runId, taskId: 'T001', decision: forgedAllow }), { code: 'CAPABILITY_GRANT_REQUIRED' });
    assert.equal(reducer.replayEvents(journal).events.length, eventCountBeforeForgedAllow);
  } finally {
    if (previousRoot === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousRoot;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('concurrent runtime decision appends re-read the journal and preserve every denial event', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-runtime-event-race-'));
  const runId = 'RUN-abcdef012345';
  const workflow = compiler.compileWorkflow(workflowFixture).workflow;
  const previousRoot = process.env.AIW_CONTROL_PLANE_STATE_ROOT;
  process.env.AIW_CONTROL_PLANE_STATE_ROOT = dir;
  const journal = runtime.runJournalPath(runId);
  const barrier = path.join(dir, 'release-create-event');
  const count = 8;
  const children = [];
  try {
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: runId, sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher',
      task_id: null, grant_id: null, payload: { workflow }, previous_hash: null,
    }));

    const childScript = `
      const fs = require('node:fs');
      const reducer = require('./scripts/control-plane/run-reducer');
      const originalCreateEvent = reducer.createEvent;
      const barrier = process.env.AIW_RUNTIME_EVENT_BARRIER;
      reducer.createEvent = (input) => {
        process.stdout.write('READY!');
        const waitCell = new Int32Array(new SharedArrayBuffer(4));
        const deadline = Date.now() + 10000;
        while (!fs.existsSync(barrier)) {
          if (Date.now() >= deadline) throw new Error('test barrier timed out');
          Atomics.wait(waitCell, 0, 0, 5);
        }
        return originalCreateEvent(input);
      };
      const runtime = require('./scripts/control-plane/agent-runtime');
      try {
        runtime.recordCapabilityDecision({
          runId: process.env.AIW_RUNTIME_RUN_ID,
          taskId: 'T001',
          decision: {
            contract_type: 'capability-decision', contract_version: '1.0.0',
            decision_id: process.env.AIW_RUNTIME_DECISION_ID, grant_id: null, allowed: false,
            reason_code: 'ROUTE_BLOCKED', evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
            route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/001/spec.md',
          },
        });
        process.stdout.write('DONE!');
        process.exit(0);
      } catch (error) {
        process.stderr.write(error.stack || error.message);
        process.exit(1);
      }
    `;

    for (let index = 0; index < count; index += 1) {
      const child = spawn(process.execPath, ['-e', childScript], {
        cwd: path.resolve(__dirname, '../..'),
        env: {
          ...process.env,
          AIW_CONTROL_PLANE_STATE_ROOT: dir,
          AIW_RUNTIME_EVENT_BARRIER: barrier,
          AIW_RUNTIME_RUN_ID: runId,
          AIW_RUNTIME_DECISION_ID: `DECISION-${index.toString(16).padStart(16, '0')}`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const output = { stdout: '', stderr: '' };
      child.stdout.on('data', (chunk) => { output.stdout += chunk.toString(); });
      child.stderr.on('data', (chunk) => { output.stderr += chunk.toString(); });
      children.push({ child, output });
    }

    await Promise.all(children.map(({ child, output }) => new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('child did not reach the event-creation barrier')), 15000);
      const poll = setInterval(() => {
        if (output.stdout.includes('READY!')) {
          clearTimeout(deadline);
          clearInterval(poll);
          resolve();
        }
      }, 5);
      child.once('exit', (code) => {
        if (code !== 0 && !output.stdout.includes('READY!')) {
          clearTimeout(deadline);
          clearInterval(poll);
          reject(new Error(`child exited before barrier (${code}): ${output.stderr}`));
        }
      });
    })));
    const completions = children.map(({ child, output }) => new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => code === 0
        ? resolve()
        : reject(new Error(`concurrent event writer failed (${code}): ${output.stderr}`)));
    }));
    fs.writeFileSync(barrier, 'release');
    await Promise.all(completions);
    const state = reducer.replayEvents(journal);
    assert.equal(Object.keys(state.decisions).length, count);
    assert.deepEqual(state.events.map((event) => event.sequence), Array.from({ length: count + 1 }, (_, index) => index));
  } finally {
    for (const { child } of children) if (child.exitCode === null) child.kill();
    if (previousRoot === undefined) delete process.env.AIW_CONTROL_PLANE_STATE_ROOT;
    else process.env.AIW_CONTROL_PLANE_STATE_ROOT = previousRoot;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
