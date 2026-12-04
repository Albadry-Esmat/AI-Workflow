# Data Model: Execution Control Plane

## Entities

| Entity | Required fields | Validation and relationships |
|---|---|---|
| `NormalTaskSubmission` | `runId`, `taskId`, `routeId`, `tool`, optional `sourceHash`, `correlationId` | First event in a Normal run; reducer binds the deterministic correlation to the submission, route, and denial. It never creates a workflow or dependency state. |
| `CompiledWorkflow` | `workflowId`, `revision`, `nodes`, `edges`, `gates`, `sourceHash` | Exists only for Flow Tasks; DAG is acyclic; every dependency, gate, producer, and mutation route is recognized. |
| `RunEvent` | `eventId`, `runId`, `taskId`, `sequence`, `type`, `at`, `subjectHash`, `payloadRef` | Append-only; sequence is monotonic per run; transitions are reduced before projections. |
| `TaskLease` | `leaseId`, `runId`, `taskId`, `principal`, `delegationDepth`, `expiresAt` | Bounded to one identity/task; delegation cannot exceed policy depth. |
| `ExecutionGrant` | `grantId`, `runId`, `taskId`, `leaseId`, `principal`, `repoSha`, `runtime`, `model`, `capabilities`, `expiresAt`, `singleUse` | Capability set is explicit and least-privilege; expiry, repo SHA, runtime/model, and one-time use are mandatory. |
| `CapabilityDecision` | `decisionId`, `grantId`, `allowed`, `reasonCode`, `evaluatedAt`, `policyVersion` | Deny is the default; each evaluation is retained whether allowed or denied. |
| `RuntimeReceipt` | `receiptId`, `grantId`, `routeId`, `tool`, `inputsHash`, `outcome`, `evidenceRefs`, `at` | Created by the host interposer after final invocation; no receipt may claim authorization without a prior allowed decision. |
| `RecoveryDecision` | `runId`, `taskId`, `category`, `action`, `attempt`, `budgetRemaining`, `checkpointRef` | Categories include timeout, policy denial, adapter failure, stale evidence, and retry exhaustion. |
| `EvidenceReference` | `evidenceId`, `kind`, `subject`, `hash`, `createdAt`, `freshUntil`, `source` | Immutable reference with subject and freshness checks; projections may read it but cannot replace it. |
| `RouteDisposition` | `routeId`, `entrypoint`, `mode`, `authorizationPath`, `status` | Every known runtime entrypoint is `governed`, `unmanaged-read-only`, or `blocked`; only `governed` can obtain a privileged receipt. |

## State Transitions

```text
Flow: submitted -> compiled -> ready -> leased -> authorized -> running
      -> succeeded | retryable_failed -> ready | blocked | compensating -> compensated

Normal: NORMAL_TASK_SUBMITTED -> ROUTE_DISPOSITION_RECORDED -> CAPABILITY_DECIDED(blocked)
       (allow/success remains disabled until the accepted host interposer exists)
```

Only the reducer transitions a governed run. A Flow node may enter `ready` only after all predecessor states and declared gates satisfy. A Normal Task has no dependency state, does not compile a DAG, and cannot call a Flow scheduler. The current Normal lifecycle is deny-only; no success/receipt path is accepted yet.

## Invariants

1. A final tool invocation requires a currently valid, single-use `ExecutionGrant` and an allowed `CapabilityDecision` at the host boundary.
2. Any denial, expired grant, unavailable runtime, or evidence validation failure produces a structured `RunEvent` and no external mutation receipt.
3. A projection, checkpoint, or transcript cannot mint authority or advance state.
4. A producer cannot satisfy its own independent review/gate requirement.
5. No route is silently considered governed; routes missing a disposition are blocked for privileged operations.
