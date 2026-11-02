'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const trustFixture = require('./trust-fixture');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/compiled-workflow.valid.json'), 'utf8'));
const compiler = require('../../scripts/control-plane/compiler');
const reducer = require('../../scripts/control-plane/run-reducer');
const identity = require('../../scripts/execution-identity');
const gateDecisions = require('../../scripts/gate-decisions');
const { hashScope } = require('../../scripts/control-plane/trusted-execution');

function approvalAdapters() {
  const used = new Set();
  return {
    verifier: { provider_id: 'fixture-cognito', verify: async () => ({ verified: true, provider_id: 'fixture-cognito', verification_id: 'fixture-verify', verified_at: '2030-01-01T00:00:01.000Z' }) },
    nonceStore: { provider_id: 'fixture-replay-state', consume: async ({ nonce }) => ({ consumed: !used.has(nonce) && (used.add(nonce), true), provider_id: 'fixture-replay-state' }) },
  };
}
async function recordVerifiedDecision({ gate_id, gate_class, subject_hash, subject_hash_algorithm = 'sha256', execution_id, reason }) {
  const { verifier, nonceStore } = approvalAdapters();
  return gateDecisions.recordVerified({ gate_id, gate_class, decision: 'approve', subject_kind: 'artifact', subject_hash_algorithm, subject_hash, execution_id,
    principal: { type: 'human', id: 'fixture-approver' }, reason, approvalVerifier: verifier, nonceStore,
    approvalEvidence: { contract_type: 'verified-approval', contract_version: '1.0.0', approval_id: 'APR-0123456789abcdef', provider_id: 'fixture-cognito', issuer: 'https://fixture.example', subject: 'fixture-approver', groups: ['aiw-approvers'], authentication_context: ['webauthn'], assertion_id: `assertion-${execution_id}`, gate_id, gate_class, execution_id, subject_kind: 'artifact', subject_hash_algorithm, subject_hash, scope_hash: hashScope({}), decision: 'approve', issued_at: '2030-01-01T00:00:00.000Z', expires_at: '2030-01-01T00:05:00.000Z', signature: 'c2lnbmF0dXJl' },
  });
}

test('compiler returns a deterministic topological order and workflow hash', () => {
  const first = compiler.compileWorkflow(fixture);
  const second = compiler.compileWorkflow(fixture);
  assert.deepEqual(first.topological_order, ['T001', 'T002']);
  assert.equal(first.workflow_hash, second.workflow_hash);
  assert.match(first.workflow_hash, /^[0-9a-f]{64}$/);
});

test('compiler rejects cycles, unknown dependencies, and ungated mutations', () => {
  const cycle = structuredClone(fixture);
  cycle.tasks[0].depends_on = ['T002'];
  assert.throws(() => compiler.compileWorkflow(cycle), { code: 'WORKFLOW_CYCLE' });

  const missing = structuredClone(fixture);
  missing.tasks[1].depends_on = ['T999'];
  assert.throws(() => compiler.compileWorkflow(missing), { code: 'WORKFLOW_DEPENDENCY_UNKNOWN' });

  const forbiddenRoute = structuredClone(fixture);
  forbiddenRoute.tasks[1].runtime_id = 'unregistered-runner';
  assert.throws(() => compiler.compileWorkflow(forbiddenRoute), { code: 'WORKFLOW_ROUTE_UNCLASSIFIED' });

  const ungated = structuredClone(fixture);
  ungated.tasks[1].gate_ids = [];
  assert.throws(() => compiler.compileWorkflow(ungated), { code: 'WORKFLOW_MUTATION_UNGATED' });

  const overDelegated = structuredClone(fixture);
  overDelegated.tasks[0].delegation_depth = 4;
  assert.throws(() => compiler.compileWorkflow(overDelegated), { code: 'WORKFLOW_SCHEMA_INVALID' });
});

test('event journal replays task transitions and rejects tampered history', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-control-plane-'));
  const journal = path.join(dir, 'events.jsonl');
  const previousRegistry = process.env.AIW_GATE_REGISTRY;
  process.env.AIW_GATE_REGISTRY = path.join(dir, 'decisions.jsonl');
  try {
    const safeFixture = structuredClone(fixture);
    safeFixture.tasks[1] = { ...safeFixture.tasks[1], tools: ['read'], paths: ['specs/'], mutates: false };
    const workflow = compiler.compileWorkflow(safeFixture).workflow;
    const append = (type, taskId = null, payload = {}, grantId = null) => {
      const state = reducer.replayEvents(journal);
      const event = reducer.createEvent({
        run_id: 'RUN-0123456789ab',
        sequence: state.events.length,
        event_type: type,
        actor_id: ['TASK_STARTED', 'TASK_SUCCEEDED', 'TASK_FAILED', 'TASK_BLOCKED'].includes(type) ? `agent:${workflow.tasks.find((task) => task.task_id === taskId).agent_id}` : type === 'GATE_APPROVED' ? 'human:fixture-approver' : 'control-plane-dispatcher',
        task_id: taskId,
        grant_id: grantId,
        payload,
        previous_hash: state.events.length ? state.events.at(-1).event_hash : null,
      });
      reducer.appendEvent(journal, event);
    };

    append('RUN_CREATED', null, { workflow });
    const readGrant = JSON.parse(JSON.stringify(require('./fixtures/execution-grant.valid.json')));
    readGrant.grant_id = 'GRANT-aaaaaaaaaaaaaaaa';
    readGrant.task_id = 'T001';
    readGrant.agent_identity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'fixture-read', source: 'control-plane-test' });
    readGrant.tools = ['read', 'plan'];
    readGrant.paths = ['specs/'];
    readGrant.approval_ref = null;
    readGrant.issued_at = new Date(Date.now() - 1000).toISOString();
    readGrant.expires_at = new Date(Date.now() + 60_000).toISOString();
    trustFixture.signedGrant(readGrant);
    append('GRANT_ISSUED', 'T001', { grant: readGrant }, readGrant.grant_id);
    append('TASK_STARTED', 'T001', {}, readGrant.grant_id);
    append('TASK_SUCCEEDED', 'T001');
    append('GATE_REQUESTED', 'T002', { gate_id: 'implementation' });
    const gateSubject = reducer.gateSubjectHash('RUN-0123456789ab', workflow, 'T002', 'implementation');
    const gateExecution = 'fixture-gate';
    const decision = await recordVerifiedDecision({ gate_id: 'implementation', gate_class: 'completeness', subject_hash: gateSubject, execution_id: gateExecution, reason: 'Isolated fixture approves this exact test subject.' });
    append('GATE_APPROVED', 'T002', {
      gate_id: 'implementation', decision_id: decision.decision_id, execution_id: gateExecution,
      review: { reviewer_identity: identity.createLauncherIdentity({ agent: 'reviewer', executionId: 'review-gate-fixture', source: 'control-plane-test' }), subject_hash: gateSubject, execution_id: 'review-gate-fixture', outcome: 'approve' },
    });
    const secondGrant = JSON.parse(JSON.stringify(require('./fixtures/execution-grant.valid.json')));
    secondGrant.grant_id = 'GRANT-eeeeeeeeeeeeeeee';
    secondGrant.agent_identity = identity.createLauncherIdentity({ agent: 'builder', executionId: 'fixture-read-2', source: 'control-plane-test' });
    secondGrant.tools = ['read'];
    secondGrant.paths = ['specs/'];
    secondGrant.approval_ref = null;
    secondGrant.issued_at = new Date(Date.now() - 1000).toISOString();
    secondGrant.expires_at = new Date(Date.now() + 60_000).toISOString();
    trustFixture.signedGrant(secondGrant);
    append('GRANT_ISSUED', 'T002', { grant: secondGrant }, secondGrant.grant_id);
    append('TASK_STARTED', 'T002', {}, secondGrant.grant_id);
    append('TASK_SUCCEEDED', 'T002');
    append('RUN_COMPLETED');

    const replayed = reducer.replayEvents(journal);
    assert.equal(replayed.status, 'completed');
    assert.equal(replayed.tasks.T002.status, 'succeeded');
    assert.equal(replayed.events.length, 10);

    const lines = fs.readFileSync(journal, 'utf8').trimEnd().split('\n');
    const changed = JSON.parse(lines[2]);
    changed.actor_id = 'agent:forged';
    lines[2] = JSON.stringify(changed);
    fs.writeFileSync(journal, `${lines.join('\n')}\n`);
    assert.throws(() => reducer.replayEvents(journal), { code: 'SIGNATURE_INVALID' });
  } finally {
    if (previousRegistry === undefined) delete process.env.AIW_GATE_REGISTRY;
    else process.env.AIW_GATE_REGISTRY = previousRegistry;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('event authorship rejects an unauthorized producer and replayed sequence', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-event-authorship-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    assert.throws(() => reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_FAILED', actor_id: 'untrusted:producer' }), { code: 'SIGNING_KEY_UNTRUSTED' });
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    const event = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 1, event_type: 'RUN_FAILED', actor_id: 'control-plane-dispatcher', previous_hash: created.event_hash });
    reducer.appendEvent(journal, event);
    fs.appendFileSync(journal, `${JSON.stringify(event)}\n`);
    assert.throws(() => reducer.replayEvents(journal), { code: 'EVENT_SEQUENCE_INVALID' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('control transitions reject a validly signed event from a non-dispatcher role', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-control-event-role-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    const state = reducer.replayEvents(journal);
    const unauthorized = reducer.createEvent({
      run_id: state.run_id, sequence: state.events.length, event_type: 'RUN_CANCELLED', actor_id: 'agent:planner',
      previous_hash: state.events.at(-1).event_hash,
    });
    assert.throws(() => reducer.appendEvent(journal, unauthorized), { code: 'EVENT_ACTOR_ROLE_DENIED' });
    const unauthorizedDenial = reducer.createEvent({
      run_id: state.run_id, sequence: state.events.length, event_type: 'GATE_DENIED', actor_id: 'agent:planner',
      task_id: 'T001', payload: { gate_id: 'implementation' }, previous_hash: state.events.at(-1).event_hash,
    });
    assert.throws(() => reducer.appendEvent(journal, unauthorizedDenial), { code: 'EVENT_ACTOR_ROLE_DENIED' });
    assert.equal(reducer.replayEvents(journal).status, 'running');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('gate decision consumption can recover the exact approval when journal append is retried', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-gate-append-recovery-'));
  const journal = path.join(dir, 'events.jsonl');
  const previousRegistry = process.env.AIW_GATE_REGISTRY;
  process.env.AIW_GATE_REGISTRY = path.join(dir, 'decisions.jsonl');
  try {
    const workflow = compiler.compileWorkflow(fixture).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    let state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: state.run_id, sequence: state.events.length, event_type: 'GATE_REQUESTED', actor_id: 'control-plane-dispatcher',
      task_id: 'T002', payload: { gate_id: 'implementation' }, previous_hash: state.events.at(-1).event_hash,
    }));
    state = reducer.replayEvents(journal);
    const subjectHash = reducer.gateSubjectHash(state.run_id, workflow, 'T002', 'implementation');
    const executionId = 'gate-recovery-execution';
    const decision = await recordVerifiedDecision({ gate_id: 'implementation', gate_class: 'completeness', subject_hash: subjectHash, execution_id: executionId, reason: 'Approve only this test gate subject.' });
    const event = reducer.createEvent({
      run_id: state.run_id, sequence: state.events.length, event_type: 'GATE_APPROVED', actor_id: 'human:fixture-approver',
      task_id: 'T002', payload: {
        gate_id: 'implementation', decision_id: decision.decision_id, execution_id: executionId,
        review: { reviewer_identity: identity.createLauncherIdentity({ agent: 'reviewer', executionId: 'recovery-review', source: 'control-plane-test' }), subject_hash: subjectHash, execution_id: 'recovery-review', outcome: 'approve' },
      }, previous_hash: state.events.at(-1).event_hash,
    });
    assert.equal(reducer.reduceEvent(state, event).gates['T002:implementation'], 'approved');
    // Simulate interruption after the decision was consumed but before the journal row landed.
    reducer.appendEvent(journal, event);
    assert.equal(reducer.replayEvents(journal).gates['T002:implementation'], 'approved');
  } finally {
    if (previousRegistry === undefined) delete process.env.AIW_GATE_REGISTRY;
    else process.env.AIW_GATE_REGISTRY = previousRegistry;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('task lifecycle events must be signed by the agent assigned in the compiled workflow', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-task-actor-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    const grant = JSON.parse(JSON.stringify(require('./fixtures/execution-grant.valid.json')));
    grant.grant_id = 'GRANT-a11ce00000000001';
    grant.task_id = 'T001';
    grant.agent_identity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'actor-binding', source: 'control-plane-test' });
    grant.tools = ['read', 'plan'];
    grant.paths = ['specs/'];
    grant.approval_ref = null;
    grant.issued_at = new Date(Date.now() - 1000).toISOString();
    grant.expires_at = new Date(Date.now() + 60_000).toISOString();
    trustFixture.signedGrant(grant);
    const issued = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: issued.run_id, sequence: issued.events.length, event_type: 'GRANT_ISSUED', actor_id: 'control-plane-dispatcher',
      task_id: 'T001', grant_id: grant.grant_id, payload: { grant }, previous_hash: issued.events.at(-1).event_hash,
    }));
    const state = reducer.replayEvents(journal);
    const forgedActor = reducer.createEvent({
      run_id: state.run_id, sequence: state.events.length, event_type: 'TASK_STARTED', actor_id: 'system:test',
      task_id: 'T001', grant_id: grant.grant_id, previous_hash: state.events.at(-1).event_hash,
    });
    assert.throws(() => reducer.appendEvent(journal, forgedActor), { code: 'TASK_ACTOR_MISMATCH' });
    assert.equal(reducer.replayEvents(journal).tasks.T001.status, 'queued');
    const queued = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: queued.run_id, sequence: queued.events.length, event_type: 'TASK_STARTED', actor_id: 'agent:planner',
      task_id: 'T001', grant_id: grant.grant_id, previous_hash: queued.events.at(-1).event_hash,
    }));
    const running = reducer.replayEvents(journal);
    const forgedOutcome = reducer.createEvent({
      run_id: running.run_id, sequence: running.events.length, event_type: 'TASK_SUCCEEDED', actor_id: 'system:test',
      task_id: 'T001', previous_hash: running.events.at(-1).event_hash,
    });
    assert.throws(() => reducer.appendEvent(journal, forgedOutcome), { code: 'TASK_ACTOR_MISMATCH' });
    assert.equal(reducer.replayEvents(journal).tasks.T001.status, 'running');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('historical replay validates grants at signed task-start time after expiry', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-grant-expiry-replay-'));
  const journal = path.join(dir, 'events.jsonl');
  const actualNow = Date.now;
  try {
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    const issuedAt = new Date(Date.now() - 1000).toISOString();
    const expiresAt = new Date(Date.now() + 1000).toISOString();
    const grant = trustFixture.signedGrant({
      ...require('./fixtures/execution-grant.valid.json'), grant_id: 'GRANT-e0f17a0000000001', run_id: 'RUN-0123456789ab', task_id: 'T001',
      agent_identity: identity.createLauncherIdentity({ agent: 'planner', executionId: 'expiry-replay', source: 'control-plane-test' }),
      source_sha: workflow.source_sha, tools: ['read', 'plan'], paths: ['specs/'], approval_ref: null,
      issued_at: issuedAt, expires_at: expiresAt, lease: { expires_at: expiresAt, delegation_depth: 0, max_delegation_depth: 3 },
    });
    let state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({ run_id: state.run_id, sequence: state.events.length, event_type: 'GRANT_ISSUED', actor_id: 'control-plane-dispatcher', task_id: 'T001', grant_id: grant.grant_id, payload: { grant }, previous_hash: state.events.at(-1).event_hash }));
    state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({ run_id: state.run_id, sequence: state.events.length, event_type: 'TASK_STARTED', actor_id: 'agent:planner', task_id: 'T001', grant_id: grant.grant_id, previous_hash: state.events.at(-1).event_hash }));
    Date.now = () => actualNow() + 5000;
    assert.equal(reducer.replayEvents(journal).tasks.T001.status, 'running');
  } finally { Date.now = actualNow; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('live append rejects caller-controlled backdated and future event acceptance times', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-event-time-bound-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    for (const occurred_at of [new Date(Date.now() - 10 * 60_000).toISOString(), new Date(Date.now() + 60_000).toISOString()]) {
      const state = reducer.replayEvents(journal);
      const event = reducer.createEvent({
        run_id: state.run_id, sequence: state.events.length, event_type: 'RUN_FAILED', actor_id: 'control-plane-dispatcher',
        previous_hash: state.events.at(-1).event_hash, occurred_at,
      });
      assert.throws(() => reducer.appendEvent(journal, event), { code: 'EVENT_TIMESTAMP_UNTRUSTED' });
    }
    assert.equal(reducer.replayEvents(journal).status, 'running');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('local reducer cannot detect deletion of a valid journal suffix without a protected head anchor', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-journal-prefix-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    const state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({ run_id: state.run_id, sequence: 1, event_type: 'RUN_FAILED', actor_id: 'control-plane-dispatcher', previous_hash: created.event_hash }));
    const fullHistory = reducer.replayEvents(journal);
    assert.equal(fullHistory.status, 'failed');
    fs.writeFileSync(journal, `${JSON.stringify(created)}\n`);
    assert.equal(reducer.replayEvents(journal).status, 'running');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('replay fails closed on a torn trailing event record', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-torn-journal-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    fs.appendFileSync(journal, '{"contract_type":"run-event"');
    assert.throws(() => reducer.replayEvents(journal), { code: 'EVENT_JSON_INVALID' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('event signing fails closed without trust and enforces the producer event-type allowlist', () => {
  const original = fs.readFileSync(trustFixture.trustPath, 'utf8');
  try {
    delete process.env.AIW_CONTROL_PLANE_TRUST_STORE;
    assert.throws(() => reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'system:test', payload: { workflow: fixture } }), { code: 'TRUST_STORE_UNAVAILABLE' });
    process.env.AIW_CONTROL_PLANE_TRUST_STORE = trustFixture.trustPath;
    const restricted = JSON.parse(original);
    restricted.keys[trustFixture.keyId].event_types = ['RUN_CREATED'];
    fs.writeFileSync(trustFixture.trustPath, JSON.stringify(restricted));
    assert.throws(() => reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_FAILED', actor_id: 'system:test' }), { code: 'SIGNING_KEY_UNTRUSTED' });
  } finally {
    fs.writeFileSync(trustFixture.trustPath, original);
    process.env.AIW_CONTROL_PLANE_TRUST_STORE = trustFixture.trustPath;
  }
});

test('reducer refuses caller-supplied mutation grant approval references', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-control-plane-mutating-grant-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow(fixture).workflow;
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow },
    }));
    const grant = JSON.parse(JSON.stringify(require('./fixtures/execution-grant.valid.json')));
    grant.issued_at = new Date(Date.now() - 1000).toISOString();
    grant.expires_at = new Date(Date.now() + 60_000).toISOString();
    grant.lease.expires_at = grant.expires_at;
    trustFixture.signedGrant(grant);
    const state = reducer.replayEvents(journal);
    assert.throws(() => reducer.appendEvent(journal, reducer.createEvent({
      run_id: state.run_id, sequence: state.events.length, event_type: 'GRANT_ISSUED', actor_id: 'control-plane-dispatcher',
      task_id: 'T002', grant_id: grant.grant_id, payload: { grant }, previous_hash: state.events.at(-1).event_hash,
    })), { code: 'TASK_GRANT_AUTHENTICATION_UNAVAILABLE' });
    assert.equal(reducer.replayEvents(journal).grants[grant.grant_id], undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reducer rejects signed grants from a non-broker issuer even if the key registry trusts it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-grant-issuer-'));
  const journal = path.join(dir, 'events.jsonl');
  const originalTrust = fs.readFileSync(trustFixture.trustPath, 'utf8');
  try {
    const trust = JSON.parse(originalTrust);
    trust.keys[trustFixture.keyId].principals.push('other-issuer');
    fs.writeFileSync(trustFixture.trustPath, JSON.stringify(trust));
    const workflow = compiler.compileWorkflow({ ...fixture, tasks: [fixture.tasks[0]] }).workflow;
    const created = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow } });
    reducer.appendEvent(journal, created);
    const grant = JSON.parse(JSON.stringify(require('./fixtures/execution-grant.valid.json')));
    grant.task_id = 'T001';
    grant.agent_identity = identity.createLauncherIdentity({ agent: 'planner', executionId: 'other-issuer-fixture', source: 'control-plane-test' });
    grant.tools = ['read', 'plan'];
    grant.paths = ['specs/'];
    grant.approval_ref = null;
    trustFixture.signedGrant(grant, 'other-issuer');
    const event = reducer.createEvent({ run_id: 'RUN-0123456789ab', sequence: 1, event_type: 'GRANT_ISSUED', actor_id: 'control-plane-dispatcher', task_id: 'T001', grant_id: grant.grant_id, payload: { grant }, previous_hash: created.event_hash });
    assert.throws(() => reducer.appendEvent(journal, event), { code: 'GRANT_ISSUER_UNTRUSTED' });
  } finally {
    fs.writeFileSync(trustFixture.trustPath, originalTrust);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('task execution blocks until dependencies and required gates pass', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-control-plane-gate-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow(fixture).workflow;
    const state = reducer.replayEvents(journal);
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: 'RUN-0123456789ab', sequence: 0, event_type: 'RUN_CREATED', actor_id: 'control-plane-dispatcher', payload: { workflow },
    }));
    const next = reducer.replayEvents(journal);
    const blockedStart = reducer.createEvent({
      run_id: 'RUN-0123456789ab', sequence: 1, event_type: 'TASK_STARTED', actor_id: 'agent:builder', task_id: 'T002', previous_hash: next.events[0].event_hash,
    });
    assert.throws(() => reducer.appendEvent(journal, blockedStart), { code: 'TASK_DEPENDENCY_BLOCKED' });
    reducer.appendEvent(journal, reducer.createEvent({
      run_id: 'RUN-0123456789ab', sequence: 1, event_type: 'GATE_REQUESTED', actor_id: 'control-plane-dispatcher', task_id: 'T002',
      payload: { gate_id: 'implementation' }, previous_hash: next.events[0].event_hash,
    }));
    const gateState = reducer.replayEvents(journal);
    const unauthenticatedApproval = reducer.createEvent({
      run_id: 'RUN-0123456789ab', sequence: 2, event_type: 'GATE_APPROVED', actor_id: 'human:fixture-approver', task_id: 'T002',
      payload: { gate_id: 'implementation' }, previous_hash: gateState.events.at(-1).event_hash,
    });
    assert.throws(() => reducer.appendEvent(journal, unauthenticatedApproval), { code: 'GATE_AUTHORIZATION_REQUIRED' });
    assert.equal(state.events.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('retryable failures requeue within the attempt limit and preserve run scope', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-control-plane-retry-'));
  const journal = path.join(dir, 'events.jsonl');
  try {
    const workflow = compiler.compileWorkflow({
      ...fixture,
      tasks: [fixture.tasks[0]],
    }).workflow;
    let state = reducer.replayEvents(journal);
    const append = (type, taskId = null, payload = {}, grantId = null) => {
      state = reducer.replayEvents(journal);
      return reducer.appendEvent(journal, reducer.createEvent({
        run_id: 'RUN-aaaaaaaaaaaa', sequence: state.events.length, event_type: type,
        actor_id: ['TASK_STARTED', 'TASK_SUCCEEDED', 'TASK_FAILED', 'TASK_BLOCKED'].includes(type) ? `agent:${workflow.tasks.find((task) => task.task_id === taskId).agent_id}` : type === 'GATE_APPROVED' ? 'human:fixture-approver' : 'control-plane-dispatcher', task_id: taskId, grant_id: grantId,
        payload, previous_hash: state.events.at(-1)?.event_hash || null,
      }));
    };
    append('RUN_CREATED', null, { workflow });
    const grant = (id) => trustFixture.signedGrant({
      contract_type: 'execution-grant', contract_version: '1.0.0', grant_id: id,
      run_id: 'RUN-aaaaaaaaaaaa', task_id: 'T001',
      agent_identity: identity.createLauncherIdentity({ agent: 'planner', executionId: `fixture-${id}`, source: 'control-plane-test' }),
      source_sha: workflow.source_sha, model_id: 'provider/model', runtime_id: 'codex',
      tools: ['read', 'plan'], paths: ['specs/'], approval_ref: null,
      issued_at: new Date(Date.now() - 1000).toISOString(),
      expires_at: new Date(Date.now() + 60_000).toISOString(), single_use: true,
      lease: { expires_at: new Date(Date.now() + 60_000).toISOString(), delegation_depth: 0, max_delegation_depth: 3 },
    });
    const first = grant('GRANT-bbbbbbbbbbbbbbbb');
    append('GRANT_ISSUED', 'T001', { grant: first }, first.grant_id);
    append('TASK_STARTED', 'T001', {}, first.grant_id);
    append('TASK_FAILED', 'T001', { failure_code: 'ADAPTER_TIMEOUT', retryable: true });
    append('RETRY_SCHEDULED', 'T001');
    const second = grant('GRANT-cccccccccccccccc');
    append('GRANT_ISSUED', 'T001', { grant: second }, second.grant_id);
    append('TASK_STARTED', 'T001', {}, second.grant_id);
    append('TASK_SUCCEEDED', 'T001');
    assert.equal(reducer.replayEvents(journal).tasks.T001.attempts, 2);
    assert.equal(reducer.replayEvents(journal).tasks.T001.status, 'succeeded');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reducer rejects direct non-retryable requeue, exhausted starts, and unverified resume', () => {
  const runId = 'RUN-0123456789ab';
  const task = {
    status: 'failed', attempts: 1, retryable: false,
    spec: { task_id: 'T001', agent_id: 'planner', max_attempts: 1, depends_on: [], gate_ids: [] },
  };
  const state = { run_id: runId, status: 'running', workflow: { source_sha: 'a'.repeat(40) }, tasks: { T001: task }, grants: {}, gates: {}, events: [] };
  const makeEvent = (event_type, payload = {}) => reducer.createEvent({
    run_id: runId, sequence: 0, event_type, actor_id: ['TASK_STARTED', 'TASK_SUCCEEDED', 'TASK_FAILED', 'TASK_BLOCKED'].includes(event_type) ? 'agent:planner' : 'control-plane-dispatcher', task_id: 'T001', payload,
  });

  assert.throws(() => reducer.reduceEvent(state, makeEvent('TASK_QUEUED')), { code: 'TASK_QUEUE_INVALID' });
  assert.throws(() => reducer.reduceEvent({
    ...state,
    tasks: { T001: { ...task, status: 'queued', retryable: true } },
  }, makeEvent('TASK_STARTED')), { code: 'RETRY_EXHAUSTED' });
  const recoveryState = {
    ...state,
    tasks: { T001: { ...task, spec: { ...task.spec, max_attempts: 3 } } },
  };
  assert.throws(() => reducer.reduceEvent(recoveryState, makeEvent('RECOVERY_DECIDED', {
    action: 'resume', budget_preserved: true, checkpoint_ref: `sha256:${'b'.repeat(64)}`,
  })), { code: 'RECOVERY_CHECKPOINT_UNVERIFIED' });
});
