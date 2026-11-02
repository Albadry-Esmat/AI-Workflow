# Technical Plan: Execution Control Plane Consolidation

**Feature branch (logical)**: `001-execution-control-plane` | **Date**: 2026-10-17 | **Spec**: [spec.md](spec.md)

## Summary

Adopt one durable execution control plane around declarative Flow Tasks while retaining the existing Normal Task route as a light, single-task path. On 2026-10-17 the user authorized local implementation of all active Spec Kit plans. Before application changes, recoverable snapshot commits were created for the canonical and sibling dirty Git-visible states (`codex/001-snapshot-canonical-20261017` at `74ec11c1f6895751e47fc5ae011bd0a7a7b70584`; `codex/001-snapshot-sibling-20261017` at `f5dda3d42024be19fe4c7b24f8639bd5688f2ebd`), and the sibling snapshot is checked out cleanly at `/private/tmp/aiw-candidate-review-20261017`. This authorization does not permit changing installed-host permissions, enabling live routes, activating providers, establishing production trust, deployment, merge, or external mutation; those remain separately gated.

## Technical Context

**Language/Version**: Node.js 20; CommonJS-compatible incremental modules.

**Primary Dependencies**: Existing policy gateway, model resolver, trace/checkpoint/evidence primitives; no new package or provider dependency.

**Storage**: Existing flat files first; append-only JSONL events plus derived projections. No database introduction.

**Testing**: Node built-in test runner and existing shell fixture harnesses; deterministic, local, credential-free fixtures.

**Target Platform**: Local CLI/runtime adapters in the AI Workflow repository. Production providers remain out of scope.

**Project Type**: Internal CLI/control-plane library.

**Performance Goals**: Normal Task routing performs no DAG compilation; Flow scheduling begins only after deterministic validation and records a bounded transition ledger.

**Constraints**: One execution control plane; one runtime-enforced authorization boundary; no duplicate orchestrator; no direct provider, deployment, merge, secret, or production mutation path; no runtime permission-configuration changes during this locally authorized implementation.

**Scale/Scope**: Feature 001 covers local contract enforcement, one Normal Task correlation path, and compiled dependency-aware Flow execution. It excludes Feature 002 planning semantics and provider activation.

## Constitution Check

**Implementation authorization: USER-AUTHORIZED LOCAL IMPLEMENTATION.** The user authorized implementation of all active Spec Kit plans. Root and Spec Kit Constitution changes record the bounded task-tool execution scope and the transition out of planning-only mode. This authorizes local source/test/documentation changes and the preservation snapshot refs only; it does not authorize installed-host permission changes, live route activation, provider activation, production trust, deployment, merge, or external mutation. No DB without amendment; no secrets in files; the deployment gate remains non-bypassable; privileged calls remain denied until runtime enforcement is independently verified.

**Implementation gate: NOT ACCEPTANCE-READY.** The local implementation preserves a single control plane and makes runtime interposition, candidate preservation, and independent verification mandatory gates. The deny-only hook and entrypoint checks contain known paths, but installed-host behavior, an allow-capable interposer, and independent review remain unverified.

**Security and verification inputs:** `security.md` defines the feature-specific threat/capability baseline; `verification-plan.md` maps every acceptance gate to deterministic evidence. Both are required before a mutation-capable adapter is considered.

## Design

1. **Preserve before further promotion.** Candidate-derived code was already in the canonical dirty checkout, so the original “snapshot before adoption” order was not met and cannot be backdated. The current user authorized recoverable Git-visible snapshots before further changes; original source worktrees remain untouched. Reproduce tests in the clean sibling snapshot and review exact candidate-to-canonical deltas; record the SC-006 temporal exception rather than claiming retroactive compliance.
2. **Compile only Flow Tasks.** The compiler validates declarative Flow submissions into a typed DAG, rejecting cycles, unknown producers, missing gates, and unsupported mutation routes. The scheduler consumes only the compiled DAG and honors dependency/gate status.
3. **Keep Normal Tasks light.** The existing Normal Task route classifies and correlates one task without compiling a DAG or gaining a parallel scheduler. It reaches the same authorization interposer before any runtime tool use.
4. **Make the reducer authoritative.** The run reducer owns controlled state transitions; an event append precedes projections/checkpoints and replay reconstructs state. Existing checkpoints and journals are input adapters until their compatibility is proven.
5. **Make the host interposer authoritative.** `AgentRuntime` may prepare a call, but a host-level tool-execution interposer verifies an `ExecutionGrant` immediately before tool invocation and emits a normalized receipt immediately after. Adapters cannot self-authorize, and every known direct route must pass through it or be explicitly marked unmanaged and denied privileged authority.
6. **Verify grants narrowly.** The broker validates task identity, repository SHA, model/runtime, tool/path/network limits, scope, expiry, one-time use, delegation depth, and separation of duties. A human approval must be authenticated and bound to the same constraints; intent text and configuration are insufficient.
7. **Consolidate recovery and evidence.** The recovery classifier maps deterministic categories to retry, compensate, block, or human escalation. Evidence references are immutable/freshness-bound; projections remain non-authoritative.

## Interfaces to Plan

`CompiledWorkflow`, `RunEvent`, `TaskLease`, `ExecutionGrant`, `CapabilityDecision`, `RuntimeReceipt`, `RecoveryDecision`, and `EvidenceReference` are defined in [data-model.md](data-model.md) and [contracts/control-plane.md](contracts/control-plane.md). Feature 003 attaches pre/post invocation mediation at the same host boundary; Feature 002 supplies Flow planning input only; Feature 004 consumes read-only projections only.

## Delivery slices

1. Preservation and clean-snapshot review.
2. Contract/schema compatibility and pure compiler/reducer adoption.
3. Runtime interposer and grant verification for all known routes.
4. Normal Task correlation and dependency-aware Flow scheduler behavior.
5. Recovery/evidence/checkpoint compatibility, then projections.
6. Independent security review and acceptance evidence. A mutation-capable adapter is blocked until every gate passes.

## Candidate Reuse Decision

Retain the compiler, reducer, broker, recovery, projections, fixtures, and contract schemas already present in the canonical workspace; compare each divergent file against the sibling instead of replacing whole modules. Keep canonical-only route inventory, evidence-reference, protected-state/provider seams, and boundary tests. Refactor the existing dispatcher into the only Flow scheduler and use the same host interposer for Normal and Flow. Do not add a second dispatcher/orchestrator, activate provider templates, or treat configuration-level `allow`, a CLI sandbox flag, or a prompt as authorization.

## Project Structure

```text
scripts/
├── control-plane/                 # Candidate modules adopted only through review
├── aiw-run.js                     # Legacy route to interpose or explicitly mark unmanaged
├── live-dispatch.js               # Legacy read-only route to interpose or explicitly mark unmanaged
└── orchestrate-workers.js         # Legacy adapter route to interpose or explicitly mark unmanaged

config/
├── policy-gateway.yaml            # Existing deny-default policy input
└── execution-contracts/control-plane/

tests/
└── control-plane/                 # Deterministic contract, deny, and replay fixtures

specs/001-execution-control-plane/
├── research.md
├── data-model.md
├── contracts/control-plane.md
├── quickstart.md
└── tasks.md
```

**Structure Decision**: Extend the existing CLI/script layout. The control-plane library is the only new orchestration authority; legacy entrypoints are thin callers or explicitly unmanaged/blocked paths.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Host-level interposer plus broker | A preflight policy check cannot constrain the final tool call. | Configuration or prompt-only permission settings can be bypassed by native runtimes and direct adapters. |
