# Control-Plane Contract

## Submission contract

| Mode | Required input | Result | Prohibited behavior |
|---|---|---|---|
| Normal Task | Task identity, route metadata, requested capability | Persisted `NORMAL_TASK_SUBMITTED` event, single-task correlation, route disposition, and decision/denial event; optional grant evaluation | DAG compilation, dependency scheduling, implicit privilege |
| Flow Task | Declarative nodes, dependencies, gates, retry/compensation policy | `CompiledWorkflow` or structured compilation rejection | Direct adapter dispatch before compilation |

## Authorization contract

`authorizeAndInvoke(route, grant, requestedCapability, invocation)` returns either:

```text
{ allowed: true, capabilityDecision, runtimeReceipt }
{ allowed: false, capabilityDecision, denialEvent }
```

The invocation occurs only after an allowed decision is evaluated immediately at the host tool-execution boundary. The input is rejected when route disposition is absent/blocked, the grant is expired or consumed, identity/SHA/runtime/model differs, capability scope differs, separation of duties fails, or evidence/approval binding is invalid.

## Receipt and evidence contract

A successful invocation emits a `RuntimeReceipt` referencing its route, grant, decision, normalized outcome, and immutable evidence. A failed invocation emits a structured denial/failure event and must not emit a success receipt. Read models are derived from `RunEvent` and evidence references only.

`NORMAL_TASK_SUBMITTED` must be the first event for a Normal run. Its deterministic correlation is bound by reducer replay to the task, route, tool, and source hash. Normal runs cannot accept Flow scheduler/gate/recovery transitions; until the host interposer is accepted, the only implemented completion is a correlated denial.

## Compatibility contract

Existing policy gateway, model resolver, checkpoint, journal, trace, and evidence producers are adapters. Their legacy records must map to the entities in [data-model.md](../data-model.md), or the route is explicitly marked unmanaged/blocked. No legacy API supplies final authorization by itself.
