# Feature Specification: Execution Control Plane

**Feature Branch**: `001-execution-control-plane`\
**Created**: 2026-10-09\
**Status**: Canonical consolidation in progress — local implementation is uncommitted; runtime-bound acceptance and activation remain blocked

## User Scenarios & Testing

### User Story 1 - Governed Flow execution (Priority: P1)

An operator submits a compiled task DAG and receives durable, resumable execution state in which every transition, gate, retry, and blocked reason is recorded.

**Independent Test**: A fixture DAG with a gate, retryable failure, and resume is replayed deterministically and produces the same transition ledger.

### User Story 2 - Capability-bound agent work (Priority: P1)

An orchestrator assigns an agent only a lease, model, runtime, tools, and paths permitted for its task; an unapproved or expired action fails before dispatch.

**Independent Test**: Contract fixtures show allow, deny, expiry, and separation-of-duties outcomes.

### User Story 3 - Recoverable evidence-backed operations (Priority: P2)

An operator can inspect a run's immutable evidence and resume or compensate from a verified checkpoint without treating a prompt transcript as authority.

**Independent Test**: Recovery fixtures classify timeout, policy denial, adapter failure, and stale evidence deterministically.

### User Story 4 - Lightweight Normal Task routing (Priority: P2)

An operator can run a single, non-dependent Normal Task through the existing lightweight task route without creating a second orchestration engine; it receives a correlation record and cannot acquire a privileged capability outside the same authorization boundary.

**Independent Test**: A Normal Task fixture produces one route/receipt correlation record and a privileged-tool request is denied by the runtime boundary.

## Requirements

- **FR-001**: Compile a validated DAG into durable run/task state with conditions, dependencies, gates, bounded retries, compensation hooks, and resume points.
- **FR-002**: Make the control plane the sole dispatch path for governed work. Read-only live dispatch is conditional compatibility only and remains blocked until the selected installed host, effective tool permissions, runtime sandbox/effect limits, and no-effect behavior are independently verified and accepted. Read-only CLI flags alone do not satisfy this requirement.
- **FR-003**: Issue capability-scoped, single-use execution grants bound to run, task, identity, repository revision, model/runtime, tool and expiry.
- **FR-004**: Enforce delegation depth, leases, reviewer independence, and explicit failure taxonomy in executable policy rather than prompts.
- **FR-005**: Append normalized events and evidence references with provenance/freshness; derive read models without making them authoritative.
- **FR-006**: Deny mutation, secret, infrastructure, merge, and release operations unless an applicable explicit grant and existing mandatory gates authorize them.
- **FR-007**: Preserve flat-file compatibility and support deterministic replay/migration before any persistence change.
- **FR-008**: Treat the sibling Feature 001 worktree only as a preservation source until a clean, reviewed snapshot reproduces its claimed tests; reuse compatible modules rather than recreate equivalent orchestration engines.
- **FR-009**: Place capability verification at every actual runtime tool-execution boundary, including the native runtime, agent adapters, and direct CLI/dispatcher routes; configuration, prompts, or preflight checks alone are insufficient authorization.
- **FR-010**: Keep Normal Task routing lightweight and single-task; require Flow Task submissions to compile to a dependency-aware DAG whose scheduler observes declared dependencies and gates.
- **FR-011**: Keep legacy execution routes either outside governed scope with an explicit unmanaged marker or routed through the same control plane; no route may imply governed authorization without a grant and runtime receipt.
- **FR-012**: Bind external mutation authorization to an authenticated human decision with task/scope/expiry/one-time-use constraints; production trust remains disabled until that binding is independently verified.

## Success Criteria

- **SC-001**: Fixture DAG replay yields identical transition and authorization decisions.
- **SC-002**: Every dispatch fixture has a traceable grant, model/runtime binding, and evidence reference.
- **SC-003**: Unauthorized, stale, unavailable, or over-depth requests fail closed with a structured reason.
- **SC-004**: Each known runtime entry route has a documented authorization disposition and an automated deny-path test at its final tool-execution boundary.
- **SC-005**: A Flow fixture proves that a dependent task cannot start before its declared predecessor and gate satisfy, while a Normal Task fixture does not instantiate a DAG scheduler.
- **SC-006**: A clean, preserved candidate snapshot reproduces the selected local contract tests before its modules are adopted into the canonical workspace.

## Assumptions

- Existing policy gateway, checkpoints, identities, model resolver, trace envelopes, and gate records are reusable inputs, not final authorities.
- The sibling Feature 001 worktree remains an uncommitted recovery source; matching candidate files have been copied into the canonical checkout but are not a clean reviewed snapshot.
- This local implementation request does not authorize live provider access, production mutation, deployment, merge, or runtime permission changes.
- This specification is not an execution grant; any governed runtime activation remains blocked pending host-bound verification and independent review.
