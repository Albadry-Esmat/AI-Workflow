'use strict';

// Ephemeral component state only; no project registry or actual host changes.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const trust = require('../trust-fixture');
const reducer = require('../../../scripts/control-plane/run-reducer');
const routePolicy = require('../../../scripts/control-plane/route-policy');
const identity = require('../../../scripts/execution-identity');
const { createInvocationIntent } = require('../../../scripts/control-plane/invocation-intent');
const RUN = 'RUN-0123456789ab';
const ROUTE = { mode: 'governed', status: 'verified', authorization_path: ['feature-001-host-interposer'] };

function fixture(t, { initialize = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-invocation-journal-'));
  const journal = path.join(root, 'events.jsonl');
  const resolve = routePolicy.resolveRoute;
  routePolicy.resolveRoute = (id) => id === 'aiw-run-opencode' ? ROUTE : resolve(id);
  t.after(() => { routePolicy.resolveRoute = resolve; fs.rmSync(root, { recursive: true, force: true }); });
  const workflow = structuredClone(require('../fixtures/compiled-workflow.valid.json'));
  workflow.tasks = [workflow.tasks[0]];
  const grant = structuredClone(require('../fixtures/execution-grant.valid.json'));
  Object.assign(grant, { run_id: RUN, task_id: 'T001', tools: ['read', 'plan'], paths: ['specs/'], approval_ref: null,
    agent_identity: identity.createLauncherIdentity({ agent: 'planner', executionId: 'invocation-fixture', source: 'control-plane-test' }),
    issued_at: new Date(Date.now() - 1000).toISOString(), expires_at: new Date(Date.now() + 120000).toISOString() });
  grant.lease.expires_at = grant.expires_at;
  trust.signedGrant(grant);
  const decision = { contract_type: 'capability-decision', contract_version: '1.0.0',
    decision_id: 'DECISION-0123456789abcdef', grant_id: grant.grant_id, allowed: true,
    reason_code: 'CAPABILITY_ALLOWED', evaluated_at: new Date().toISOString(), policy_version: '1.0.0',
    route_id: 'aiw-run-opencode', tool: 'read', path: 'specs/spec.md' };
  function append(event_type, payload, actor_id = 'control-plane-dispatcher', overrides = {}) {
    const state = reducer.replayEvents(journal);
    return reducer.appendEvent(journal, reducer.createEvent({ run_id: RUN, sequence: state.events.length,
      event_type, actor_id, task_id: 'T001', grant_id: grant.grant_id, payload,
      previous_hash: state.events.at(-1)?.event_hash || null, ...overrides }));
  }
  if (initialize) {
    append('RUN_CREATED', { workflow }, undefined, { task_id: null, grant_id: null });
    append('GRANT_ISSUED', { grant });
    append('TASK_STARTED', {}, 'agent:planner');
    append('CAPABILITY_DECIDED', { decision });
  }
  const intent = createInvocationIntent({ grant, decision, adapterId: 'fixture-only', toolArguments: { path: decision.path } });
  return { root, journal, workflow, grant, decision, intent, append };
}

module.exports = { fixture, RUN, ROUTE };
