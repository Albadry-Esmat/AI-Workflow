# Control Plane Migration Map

**Version:** 1.1.0 | **Last updated:** 2026-10-17

| Existing capability | Existing owner | Feature 001 contract/owner | Compatibility rule |
|---|---|---|---|
| Declarative pipeline definitions | `skills/pipelines/*.json` | `CompiledWorkflow` + compiler | Compile read-only first; reject unsupported nodes before dispatch. |
| Run/checkpoint state | `scripts/checkpointer.js`, `scripts/workflow-state.js`, `.opencode/state/` | `RunEvent` journal + deterministic reducer | Keep existing formats readable during migration; never infer grants from legacy checkpoints. |
| Policy gateway and approvals | `scripts/policy-gateway.js`, `scripts/policy-approval.js` | Capability broker + `ExecutionGrant` | Gateway remains lower-level enforcement; approval tokens remain scoped and single-use. |
| Agent identity and separation of duties | `scripts/execution-identity.js`, `scripts/separation-of-duties.js` | Grant identity binding + SoD check | Canonical principal identity required; attribution-only/legacy identity grants no authority. |
| Model selection and availability | `scripts/resolve-model.js`, `config/model-requirements.yml` | Grant-bound exact model/runtime | Preserve current exact precedence and fail-closed availability checks. |
| Runtime output and trace | `scripts/runtime-adapter.js`, `scripts/live-dispatch.js`, `scripts/trace-envelope.js` | `RuntimeReceipt` | The legacy read-only runner code is retained, but route policy blocks launch pending a verified host interposer; no adapter obtains authority from prompt content. |
| Evidence and release gates | evidence stores, `scripts/require-gate-decision.js`, `scripts/release-review.js` | Event evidence references and projections | No merge/deploy authority is introduced; mandatory release approval remains separate. |

## Candidate-to-canonical implementation mapping

The selected Feature 001 candidate uses the following canonical paths. These are copied/refactored modules, not a second engine:

| Candidate responsibility | Canonical path | Decision |
|---|---|---|
| Workflow validation and deterministic DAG compilation | `scripts/control-plane/compiler.js`; `config/execution-contracts/compiled-workflow.schema.json` | Keep as the sole compiler; extend only through the registered contract. |
| Append-only event reduction, transition validation, replay | `scripts/control-plane/run-reducer.js`; `config/execution-contracts/run-event.schema.json` | Keep as the sole new-run state authority. |
| Grant construction, binding, expiry and one-time use | `scripts/control-plane/capability-broker.js`; `execution-grant.schema.json` | Keep; only verified dispatcher issuance is accepted and mutation grants fail closed without authenticated approval. |
| Runtime seam and normalized receipt | `scripts/control-plane/agent-runtime.js`; `runtime-receipt.schema.json` | Keep as the only future adapter seam; caller-supplied callbacks are rejected and the reviewed host-adapter registry is intentionally empty. |
| Retry/recovery classification | `scripts/control-plane/recovery.js`; `recovery-decision.schema.json`, `checkpoint-proof.schema.json` | Keep classifier and journal-bound checkpoint verifier. Proof signatures use the configured control-plane trust store and system time; attempt and token budgets are compared against reducer-replayed state. Missing/estimated/unknown usage blocks resume. The ephemeral test key does not establish production trust, and host/provider usage authenticity remains unverified. |
| Read-only run/evidence projections | `scripts/control-plane/projections.js` | Keep; projections cannot advance run authority. |
| Protected state and trust-provider interfaces | `protected-state.js`, `trust-provider-contracts.js`, `trusted-execution.js`, `providers/` | Keep interfaces/tests; provider templates remain inactive and no live trust is asserted. |
| Contract and route registry | `config/execution-contracts/index.json`, `config/execution-contracts/control-plane/routes.json` | Keep as the canonical versioned contracts and deny-by-default route inventory. |
| Contract, boundary and regression tests | `tests/control-plane/` | Keep; add host-runtime integration evidence before acceptance. |

The runtime module records normalized capability decisions, receipts, and route dispositions; the deny-only Normal Task entrypoint starts with `NORMAL_TASK_SUBMITTED` and persists its deterministic correlation with the route and decision in the same reducer journal. The runtime derives that correlation from the replayed Normal submission, rejects caller-supplied correlation IDs, and the reducer rejects Normal correlations in Flow journals. Replay retains this linkage without constructing a Flow workflow. No approved host adapter reaches a live allow path; atomic grant-consumption event linkage remains incomplete, and the Normal Task lifecycle is only locally verified for denial.

Explicitly excluded from adoption as competing authorities: legacy `scripts/workflow-state.js` for new governed Flow transitions; `scripts/orchestrate-workers.js` fan-out as a scheduler; direct native CLI launches from `aiw start`; `scripts/aiw-run.js`, `scripts/live-dispatch.js`, and `scripts/native-review.js` as authorization sources; transcript/checkpoint/projection-derived grants; and candidate cloud/provider activation templates. The first four execution routes now fail closed in canonical entrypoints. Existing checkpoint, trace, identity, policy gateway, evidence, and release-gate stores remain compatibility sources only.

The route registry enumerates catalog adapters, `aiw run` adapters, live/native reviewers, CLI entrypoints, and every configured MCP server. MCP tools are runtime-discovered, so the `mcp-default-route` catch-all is mandatory and blocked; an MCP tool absent from a server-specific route cannot run under the deny-only OpenCode hook. Do not describe this inventory as individually verified MCP tool discovery.

Migration is additive. No database, credential store, new provider auth, or external write path is introduced by the contract layer.

## Completion-branch contract update — 3 November 2026

Planning-plan and CompiledWorkflow v2 preserve typed dataflow and full source/evidence/binding provenance. The declared v1 schemas remain readable separately and cannot carry v2 fields. The shared compiler validates both explicit versions; the reducer currently refuses v2 task start until receipt integration is complete. The [typed bridge](typed-workflow-bridge.md) exports data only. The [confinement prototype](audits/FEATURE_001_CONFINEMENT_FEASIBILITY_2026-11-03.md) is unregistered and adds no runtime authority.

For security-boundary status and exact remaining acceptance blockers, see the [security policy](security.md) and [Feature 001 consolidation audit](audits/FEATURE_001_CONSOLIDATION_PLAN.md).
