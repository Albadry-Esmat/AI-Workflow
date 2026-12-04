# Tasks: Execution Control Plane Consolidation

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/control-plane.md](contracts/control-plane.md), [quickstart.md](quickstart.md), [security.md](security.md), and [verification-plan.md](verification-plan.md).

**Status**: Local implementation is partially consolidated in the canonical checkout. Checkboxes below are marked complete only where the specified code and evidence are present; see [verification.md](verification.md) and [the consolidation audit](../../docs/audits/FEATURE_001_CONSOLIDATION_PLAN.md).

**Tests**: Required. The feature specification defines deterministic independent tests and security deny-path evidence.

## Phase 1: Preservation and setup

**Purpose**: Preserve and reconcile the candidate before any further promotion. Candidate-derived code is already present uncommitted in the canonical checkout; this plan must not misstate or erase that history.

- [X] T001 Record the canonical and sibling worktrees, branches, base commit, dirty-path inventory, recoverable snapshot refs, and exclusions in `docs/audits/FEATURE_001_CONSOLIDATION_PLAN.md`.
- [X] T002 Create a clean, pinned candidate review worktree at `/private/tmp/aiw-candidate-review-20261017` without modifying either source worktree.
- [X] T003 [P] Reproduce the selected candidate contract suite and record the exact outcome, including the inherited forged-signature fixture defect, in `specs/001-execution-control-plane/verification.md`.
- [X] T004 [P] Inventory candidate-to-canonical module mappings and excluded provider/dispatcher paths in `docs/control-plane-migration.md`.

**Checkpoint**: A recoverable snapshot and clean review artifact exist before further promotion. The current canonical candidate-derived copy remains uncommitted and is explicitly compared, not silently treated as an approved merge.

## Phase 2: Foundational contracts and route inventory

**Purpose**: Define the single execution authority and block all unclassified runtime routes.

- [X] T005 Define `CompiledWorkflow`, `RunEvent`, `TaskLease`, `ExecutionGrant`, `CapabilityDecision`, `RuntimeReceipt`, `RecoveryDecision`, `EvidenceReference`, and `RouteDisposition` schemas in the canonical `config/execution-contracts/` registry.
- [X] T006 [P] Add valid/invalid contract fixtures and registry-wide schema tests in `tests/control-plane/contracts.test.js`.
- [X] T007 [P] Enumerate every configured runtime, agent adapter, CLI, legacy dispatcher, native OpenCode tool, and MCP server route with a governed/unmanaged-read-only/blocked disposition in `config/execution-contracts/control-plane/routes.json`; dynamic MCP tool names use a mandatory blocked catch-all.
- [X] T008 [P] Map policy gateway, model resolver, checkpoint, journal, trace, and evidence compatibility adapters in `docs/control-plane-migration.md`.
- [X] T009 Complete the feature STRIDE review and route-bypass review in `specs/001-execution-control-plane/security.md`.

**Checkpoint**: Every potential runtime route is named; an unclassified route is blocked for privileged work.

## Phase 3: User Story 1 - Governed Flow execution (Priority: P1) 🎯 MVP

**Goal**: Compile and reduce dependency-aware Flow Tasks through one durable transition authority.

**Independent Test**: A local fixture DAG with a dependency, gate, retryable failure, and resume produces an identical replay ledger and never starts a dependent node early.

- [X] T010 [P] [US1] Create compiler contract tests for valid DAG, cycle, unknown producer, missing gate, and unclassified/forbidden route cases in `tests/control-plane/workflow.test.js`.
- [X] T011 [P] [US1] Create reducer/replay tests for transition sequence, retry budget, resume, and early-dependent-node denial in `tests/control-plane/workflow.test.js`.
- [X] T012 [US1] Adopt or refactor the reviewed compiler into `scripts/control-plane/compiler.js` to emit only `CompiledWorkflow` instances defined in `config/execution-contracts/`.
- [X] T013 [US1] Adopt or refactor the reviewed event reducer into `scripts/control-plane/run-reducer.js` so append-only events precede projections and replay is deterministic.
- [X] T015 [US1] Add Flow submission and transition evidence formatting in `scripts/control-plane/projections.js`.

**Checkpoint**: Compiler/reducer foundations and credential-free replay fixtures pass; direct pre-compile dispatch is rejected. Scheduler integration is deliberately deferred until the host boundary and normalized runtime-event path are available.

## Phase 4: User Story 2 - Capability-bound agent work (Priority: P1)

**Goal**: Ensure every final runtime tool invocation is evaluated by one host-bound authorization interposer.

**Independent Test**: Allow, deny, expiry, replay, wrong SHA/runtime/model, tool/path scope, separation-of-duties, and each documented route-bypass fixture have deterministic outcomes.

- [X] T016 [P] [US2] Create broker contract tests for grant binding, expiry, one-time use, SHA/runtime/model, tool/path/network scope, and separation of duties in `tests/control-plane/capability.test.js` and `tests/control-plane/runtime.test.js`.
- [ ] T017 [P] [US2] Verify deny paths in the installed native runtime host (including plugin load and no-effect behavior) for native tools, MCP, agent adapter, `aiw run`, `live-dispatch`, and worker orchestration in `tests/control-plane/runtime-boundary.test.js`. The managed-host probe verifies pinned version, authenticated loopback health, and canary registration using GET-only requests; only the isolated test harness submits a prompt after a successful probe. This is not an authorization boundary or production dispatch path. Direct `opencode run` still executes after plugin initialization fails, and the probe is not registered in `agent-runtime`, so this task remains open.
- [X] T018 [US2] Adopt or refactor the reviewed grant evaluator in `scripts/control-plane/capability-broker.js` to enforce the `ExecutionGrant` contract with deny-by-default decisions.
- [ ] T019 [US2] Implement an allow-capable final tool-execution interposer with grant consumption, normalized capability decision, and receipt emission in `scripts/control-plane/agent-runtime.js` and the selected host adapter.
- [X] T020 [US2] Route `scripts/aiw-run.js` through the interposer or explicitly return a blocked/unmanaged-read-only disposition before privileged invocation.
- [X] T021 [US2] Route `scripts/live-dispatch.js`, `scripts/native-review.js`, and `scripts/orchestrate-workers.js` through the interposer or explicitly return a blocked disposition before privileged invocation.
- [X] T022 [US2] Install a deny-only native OpenCode tool hook that rejects configuration-only `allow` authority in `.opencode/plugins/feature-001-boundary.js`.
- [ ] T023 [US2] Record grant decisions, denied invocations, consumed grants, and receipts as normalized events in `scripts/control-plane/run-reducer.js`. The local runtime API persists blocked-route, caller-adapter, and caller-clock denial decisions before any tool call, retries bounded journal sequence conflicts, recognizes an exact already-appended event, rejects duplicate decision/receipt IDs, and fails closed if the journal is unavailable; actual registered-host invocation, atomic consumption-to-event linkage, and post-effect receipt reconciliation remain unverified.
- [ ] T014 [US1] Implement the sole dependency-aware Flow scheduler entrypoint in `scripts/control-plane/dispatcher.js` using `CompiledWorkflow` and `run-reducer.js`, after T017, T019, T023, and T027.

**Checkpoint**: A privileged call cannot reach a final tool execution path without a current, bound grant and a receipt/denial event; the Flow scheduler consumes only this verified boundary.

## Phase 5: User Story 3 - Recoverable evidence-backed operations (Priority: P2)

**Goal**: Reuse existing checkpoint, journal, recovery, and evidence mechanisms through one replayable authority.

**Independent Test**: Local fixtures classify timeout, policy denial, adapter failure, stale/malformed evidence, retry exhaustion, and checkpoint recovery without accepting a transcript or projection as authority.

- [X] T024 [P] [US3] Create recovery/evidence fixtures for timeout, policy denial, adapter failure, stale evidence, retry exhaustion, and checkpoint compatibility in `tests/control-plane/recovery-projection.test.js`.
- [X] T025 [P] [US3] Create projection reconstruction and evidence subject/freshness tests in `tests/control-plane/recovery-projection.test.js` and `tests/control-plane/evidence.test.js`.
- [X] T026 [US3] Adopt or refactor the reviewed recovery classifier in `scripts/control-plane/recovery.js` to preserve identity, attempt budget, and escalation state.
- [X] T027 [US3] Complete local checkpoint/journal compatibility in `scripts/control-plane/recovery.js` by checking attempt and token budgets against reducer-replayed receipt usage, and reject stale, replayed, mismatched, unverified, or budget-increasing proofs; extend runtime-event/recovery tests for token-budget preservation. Production usage-source trust remains gated by T019/T023.
- [X] T028 [US3] Refactor `scripts/control-plane/projections.js` so read models are derived and cannot advance authority.
- [X] T029 [US3] Link immutable evidence references and freshness/subject/content-hash validation to runtime receipts in `scripts/control-plane/agent-runtime.js`.

**Checkpoint**: Recovery is deterministic and projections/checkpoints/transcripts cannot mint authorization. T027 now proves local attempt/token budget monotonicity against replayed receipt usage and a journal head; acceptance remains blocked until T019/T023 authenticate the actual runtime usage source and event lineage.

## Phase 6: User Story 4 - Lightweight Normal Task routing (Priority: P2)

**Goal**: Preserve a single-task Normal route without creating a second engine or bypassing the authorization boundary.

**Independent Test**: A Normal Task records a route/receipt correlation, does not construct a `CompiledWorkflow`, and denies a privileged request lacking a bound grant.

- [X] T030 [P] [US4] Add Normal Task no-DAG and correlation fixtures in `tests/control-plane/normal-task.test.js`.
- [X] T031 [P] [US4] Add Normal Task privileged-denial fixtures at the OpenCode host-hook boundary in `tests/control-plane/normal-task.test.js`.
- [X] T032 [US4] Implement Normal Task classification and correlation without DAG scheduling in `scripts/control-plane/dispatcher.js`.
- [ ] T033 [US4] Route Normal Task runtime calls through `scripts/control-plane/agent-runtime.js` and persist their route disposition in `scripts/control-plane/run-reducer.js`. A local deny-only `invokeNormalTask` path now starts with `NORMAL_TASK_SUBMITTED`, derives correlation from that persisted submission, records the route and denial in replay state without constructing a DAG, rejects caller-supplied correlation IDs, and rejects Normal correlation fields in Flow events; the selected host remains blocked/unregistered, so successful invocation and receipt acceptance are still open.

**Checkpoint**: Normal routing stays lightweight while honoring the same final authorization boundary.

## Phase 7: Acceptance and cross-cutting gates

**Purpose**: Establish production-blocking evidence without activating production trust or external mutation.

- [ ] T034 Execute every local scenario in `specs/001-execution-control-plane/quickstart.md` and record results in `specs/001-execution-control-plane/verification.md`.
- [ ] T035 Obtain independent security review evidence against `specs/001-execution-control-plane/security.md` in `specs/001-execution-control-plane/verification.md`.
- [X] T036 Reconcile all Feature 001 acceptance gates, migration evidence, route dispositions, and known exclusions in `docs/audits/FEATURE_001_CONSOLIDATION_PLAN.md`.
- [X] T037 Require explicit external approval before any provider activation, permission change, deployment, merge, production trust, or external mutation in `specs/001-execution-control-plane/verification.md`.

## Dependencies and execution order

- T001–T004 preserve and review the candidate before further promotion; candidate-derived code already exists in the dirty canonical checkout. Snapshot refs and a clean sibling review worktree exist. The immutable candidate snapshot reruns 80/80, though an earlier run exposed a flaky forged-signature test that changes the final base64 character and can mutate only insignificant pad bits; canonical tests use a significant-bit mutation. The snapshot and sibling source remain unchanged.
- T005–T009 establish contracts/routes and block all story work. T006–T009 may run in parallel after T005.
- US1 compiler/reducer work (T010–T013, T015) and US2 contract/boundary work (T016–T023) begin after T005–T009. The cross-story scheduler T014 runs after T010–T013, T017, T019, T023, and T027; no scheduler may invoke a runtime before the host boundary and budget-preserving recovery path pass.
- T019 requires the grant/SoD contract tests (T016), live-host deny evidence (T017), and broker (T018). T020–T022 remain blocked routes until their boundary integration is verified; their deny-only status does not imply an allow path.
- T023 requires T019 and the reducer/event contract from T013. Recorder methods and reducer validation persist fixture decisions, route dispositions and receipts, but an actual registered host invocation and an explicit, atomic grant-consumption event lineage remain unverified.
- US3 (T024–T029) requires reducer event linkage (T023) and runtime receipts (T019) for end-to-end acceptance. T027 now locally replays token usage from signed runtime receipt events and rejects unverified usage or budget increases; tests cover the consumed-token case. The host/provider origin of reported usage is not independently authenticated because no adapter is registered, so T019/T023 and production trust remain blockers. T035/T037 remain independent gates.
- US4 (T030–T033) has a lightweight classifier, but runtime routing/persistence (T033) requires T019 and T023; it is not a Flow scheduler.
- T034 requires T001–T002 and all local boundary, Flow, Normal, recovery, and evidence scenarios. T035 follows a stable review snapshot containing the implementation and its T034 evidence; it is an independent-review gate, not parallel code work. T037 is the separate external-approval gate and does not authorize activation by itself.

## Parallel opportunities

- After T001–T002 are approved and complete, T003–T004 can be independently reproduced/reviewed. Boundary proof (T017), broker regression (T016/T018), and reducer event tests can be prepared in parallel; T019 must wait for a selected host and T017. T014 and T033 can be developed as one coordinated runtime slice after T019/T023; neither may add a second authorization path. T027 recovery-budget work may proceed alongside that slice once normalized usage events are defined. T034 follows implementation; T035 follows the stable snapshot and T034 evidence.

## Implementation strategy

1. Keep the sibling candidate and dirty canonical source untouched as recovery copies; their current Git-visible states are snapshotted and the sibling has a clean pinned review checkout. Because candidate-derived code was already canonical before that snapshot, SC-006 requires explicit owner disposition rather than a retroactive claim.
2. Deliver the Flow compiler/reducer and final authorization boundary as the MVP; neither alone is acceptance-complete.
3. Add recovery/evidence and Normal Task correlation only through the same contracts.
4. Stop at each checkpoint for deterministic, local evidence. Production activation remains outside this task list pending explicit approval.
