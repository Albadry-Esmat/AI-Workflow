#!/usr/bin/env node
'use strict';
// aiw run --template quick-fix|feature-delivery|release-review --adapter opencode|codex
//   --thread <id> [--tool <tool>] [--path <path>] [--approval <token>] [--retrieval deterministic|vector-trial] "request"
// Phase 2: dual adapters (OpenCode default, Codex opt-in), scoped approvals, retrieval A/B flag.
const opencode = require('./runtime-adapter');
const codex = require('./codex-adapter');
const checkpointer = require('./checkpointer');
const { retrieve } = require('./retrieve');

const ADAPTERS = {
  'opencode': () => require('./runtime-adapter'),
  'codex': () => require('./codex-adapter'),
  'claude-code': () => require('./claude-adapter'),
  'copilot-cli': () => require('./copilot-adapter'),
  'antigravity': () => require('./antigravity-adapter'),
  'cursor': () => require('./cursor-adapter'),
  'gemini-cli': () => require('./gemini-adapter'),
  'aider': () => require('./aider-adapter'),
};
const ADAPTER_IDS = Object.freeze(Object.keys(ADAPTERS));
function loadAdapter(id) {
  const name = id || 'opencode';
  const loader = ADAPTERS[name];
  if (!loader) throw new Error(`unknown adapter: ${name} (expected one of ${Object.keys(ADAPTERS).join(', ')})`);
  return { adapter: loader(), name };
}

function usage() {
  console.error('Usage: aiw run --template <quick-fix|feature-delivery|release-review> [--adapter opencode|codex|claude-code|copilot-cli|antigravity|cursor|gemini-cli|aider] [--thread <id>] [--tool <tool>] [--path <path>] [--approval <token>] [--retrieval deterministic|vector-trial] "request"');
  process.exit(2);
}
function parseArgs(argv) {
  const out = { template: 'feature-delivery', adapter: 'opencode', thread: 'thread-' + Date.now(), tool: 'read', path: '', approval: null, retrieval: 'deterministic', request: '' };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--template') out.template = argv[++i];
    else if (argv[i] === '--adapter') out.adapter = argv[++i];
    else if (argv[i] === '--thread') out.thread = argv[++i];
    else if (argv[i] === '--tool') out.tool = argv[++i];
    else if (argv[i] === '--path') out.path = argv[++i];
    else if (argv[i] === '--approval') out.approval = argv[++i];
    else if (argv[i] === '--retrieval') out.retrieval = argv[++i];
    else rest.push(argv[i]);
  }
  out.request = rest.join(' ');
  return out;
}

function writeProducerEvidence(producers, agentIdentity, result, sourceRef) {
  return producers.recordDispatch({ agentIdentity, result, sourceRef });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.request) usage();
  try { require('./control-plane/route-policy').assertRouteInvocable(`aiw-run-${args.adapter}`, { tool: args.tool }); }
  catch (error) { console.error(`${error.code || 'ROUTE_BLOCKED'}: ${error.message}`); process.exitCode = 1; return; }
  // Enforcement: Declare → Discover → Verify → Resolve BEFORE any adapter
  // contact. Fail-closed with one concise actionable failure; no partial work
  // (no checkpoint/trace exists yet at this point).
  const gate = require('./require-model-availability');
  let r;
  let model_id;
  let model_resolution;
  try {
    ({ route: r, model_id, model_resolution } = gate.verifyTemplate(args.template));
  } catch (err) {
    if (err.code === 'NO_AVAILABLE_MODEL') {
      console.error(String(err.message));
      process.exit(1);
    }
    throw err;
  }
  const { adapter } = loadAdapter(args.adapter);
  // Phase A: launcher assigns the canonical execution identity (fail-closed
  // when the route names no agent — unattributable execution is refused).
  const identity = require('./execution-identity');
  if (!r.agent) {
    console.error(`execution identity failed: template '${args.template}' routes to no agent; refusing unattributable execution.`);
    process.exit(1);
  }
  const agent_identity = identity.createLauncherDispatchIdentity({ agent: r.agent, executionId: args.thread, source: 'launcher:aiw-run', issuer: module });
  adapter.start(args.thread, { model_id, tier_hint: r.tier_hint, pipeline: r.pipeline, model_resolution, agent_identity });
  const ctx = retrieve(args.request.split(' ').slice(0, 5).join(' '), args.retrieval);
  checkpointer.appendCheckpoint(args.thread, { kind: 'retrieval', method: ctx.method, strategy: args.retrieval });
  let res = adapter.send(args.thread, { prompt: args.request, model_id, tier_hint: r.tier_hint, agent_identity, tool: args.tool, targetPath: args.path, approval: args.approval, model_resolution });
  // Phase D: producer evidence for completed producer-role dispatches —
  // launcher-owned identity + derived HEAD subject (denied turns produced
  // nothing and are skipped; recording never alters dispatch outcome).
  let evidenceError = null;
  if (!res.denied) {
    try {
      writeProducerEvidence(require('./producer-evidence'), agent_identity, res, args.thread);
    } catch (err) {
      evidenceError = err;
      console.error(`producer evidence write failed: ${err.message}`);
    }
  }
  if (evidenceError) {
    // Do not emit a successful producer result when the authoritative evidence
    // write failed. The dispatch is considered failed and the process is
    // non-zero so callers cannot advance on an unverifiable execution.
    res = { ...res, failed: true, reason: `producer-evidence-write-failed: ${evidenceError.message}` };
  }
  console.log(JSON.stringify({ template: r, adapter: args.adapter, thread: args.thread, retrieval: ctx, result: res, evidence: adapter.evidence(args.thread) }, null, 2));
  if (evidenceError || res.failed) process.exitCode = 1;
}
if (require.main === module) main();
module.exports = { ADAPTER_IDS, retrieve, writeProducerEvidence };
