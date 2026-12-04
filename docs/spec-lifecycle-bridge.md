# Spec Kit to reusable planning bridge

The `specs/00N-*` folders are the authoritative feature-planning artifacts while a feature is being clarified, designed, implemented, and accepted. Their `spec.md`, `plan.md`, `tasks.md`, contracts, and verification evidence remain together; this bridge does not migrate or dual-write those artifacts into `specs/TEMPLATE`.

`specs/TEMPLATE` remains a reusable starter for teams that use the repository's older planning convention. It is not a second live copy of an active Spec Kit plan. A feature may be summarized there only after its owner explicitly chooses to publish a reusable template, and such a summary must link back to the exact accepted source plan.

The planning-intelligence contracts capture request, repository-evidence, requirement, plan, and dependency-graph records. The exported `task-graph` contract is registered by the execution contract index through a reference to the single schema at `config/planning-contracts/task-graph.schema.json`. A planning graph is not a `CompiledWorkflow`, does not contain runtime grants, and cannot be submitted directly to the run reducer. Feature 001's compiler remains the only bridge from an approved, fully bound workflow definition into execution state.

Task graphs use v2.0.0 and bind the exact repository revision, source-plan ID and canonical source-plan SHA-256. Their graph hash includes those bindings, so changing a requirement statement, task owner or file scope invalidates the exported identity. Existing v1 graphs must be regenerated against their original verified plan; never infer missing provenance or auto-upgrade an approval from a graph with a different identity.

Before a planning graph can become executable, a human-owned integration step must bind every task to the exact source SHA, agent, exact model, runtime, tool/path scope, mutation flag, gates, retry limit, and token budget required by `CompiledWorkflow`. Feature 001 then validates and compiles it. Neither the planning graph compiler nor a pipeline-definition compiler dispatches agents, evaluates conditional strings, issues grants, or invokes tools.

No cutover from legacy planning conventions is implicit. Promotion requires contract compatibility tests, traceability evidence, a reviewed migration decision, and an explicit owner decision; until then all existing templates and records remain readable in place.

The explicit integration step is now implemented by `scripts/planning/workflow-bridge.js`: planning-plan v2 plus an exact `workflow-bindings` artifact exports CompiledWorkflow v2 with typed producer/consumer data, constrained condition trees and complete evidence provenance. Legacy versions remain explicit read-only compatibility formats and cannot silently acquire those bindings. V2 task execution still rejects pending receipt/scheduler integration. See [typed workflow bridge](typed-workflow-bridge.md) for contracts and limits.
