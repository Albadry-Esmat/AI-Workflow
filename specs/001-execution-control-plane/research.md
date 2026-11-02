# Research: Execution Control Plane Consolidation

## Decisions

### One control plane, two submission modes

**Decision**: Flow Tasks compile to the sole dependency-aware DAG and scheduler; Normal Tasks remain a lightweight, one-task route and never create an alternative scheduler.

**Rationale**: This meets the repository architecture rule while avoiding an unnecessary DAG for ordinary task routing.

**Alternatives considered**: A second Normal Task orchestrator was rejected because it duplicates state, authorization, and recovery semantics.

### Host-bound authorization over configuration-bound permission

**Decision**: Verify the grant immediately at the final tool-execution interposer, then emit a receipt; policy configuration remains an input, not the enforcement point.

**Rationale**: Existing direct runtime, adapter, and CLI routes can otherwise bypass a planning-time or preflight policy decision.

**Alternatives considered**: Global runtime `allow`, agent prompts, and one-time pre-dispatch checks are insufficient because they do not govern final invocation.

### Preserve the candidate before adoption

**Decision**: Make an owner-approved, recoverable clean snapshot of the sibling candidate, reproduce selected local tests, then adopt compatible modules by review.

**Rationale**: The candidate contains useful tested primitives but is uncommitted and cannot be treated as canonical.

**Alternatives considered**: Reimplementation discards verified behavior; direct merge/copy risks losing work and imports unreviewed runtime/provider paths.

### Event journal is authoritative; projections and checkpoints are derived/compatible

**Decision**: Append normalized events before projections, preserve checkpoint compatibility through explicit adapters, and use evidence references with subject/freshness metadata.

**Rationale**: Deterministic replay and recovery require one source of transition truth.

**Alternatives considered**: Independent checkpoint, journal, and evidence authorities were rejected because they create conflicting recovery states.

### Production trust stays disabled

**Decision**: No provider activation, credential ownership, deployment/merge, or external mutation is in Feature 001 acceptance scope until independent review validates authenticated, one-time human approval and runtime enforcement.

**Rationale**: Candidate tests do not prove production authorization or the absence of bypasses.

**Alternatives considered**: Treating a passing local suite as activation evidence was rejected as insufficient.
