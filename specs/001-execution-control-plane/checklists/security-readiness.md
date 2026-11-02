# Security Readiness Checklist: Execution Control Plane

**Purpose**: Reviewer-owned requirements-quality review for runtime-bound authorization, consolidation, recovery, and production-trust exclusions.
**Created**: 2026-10-17
**Feature**: [Execution Control Plane specification](../spec.md)

**Review Ownership**: Mark an item `[x]` only when a reviewer determines the requirements-quality criterion is satisfied. `[x]` does not mean implementation work is complete.

## Requirement completeness

- [ ] CHK001 Are all known native runtime, adapter, CLI, dispatcher, and MCP tool entry routes required to have a documented disposition? [Completeness, Spec §FR-009–FR-011]
- [ ] CHK002 Does the specification define which exact authorization attributes must bind an execution grant, including identity, task, SHA, runtime/model, scope, expiry, and one-time use? [Completeness, Spec §FR-003]
- [ ] CHK003 Are requirements defined for an absent, unclassified, unavailable, expired, or already-consumed grant? [Coverage, Spec §FR-003, §FR-009]
- [ ] CHK004 Are requirements defined for authenticated human approval and its relationship to external mutation, rather than treating intent/configuration as approval? [Completeness, Spec §FR-012]

## Clarity and measurability

- [ ] CHK005 Is “final runtime tool-execution boundary” defined tightly enough to distinguish it from configuration, prompts, and preflight checks? [Clarity, Spec §FR-009]
- [ ] CHK006 Can the no-bypass requirement be evaluated using a finite route inventory and route-specific deny-path criterion? [Measurability, Spec §SC-004]
- [ ] CHK007 Are the conditions separating a Normal Task from a Flow Task explicit, including the absence of DAG scheduling for Normal Tasks? [Clarity, Spec §FR-010, §SC-005]
- [ ] CHK008 Is the candidate acceptance criterion explicit about clean snapshot reproduction versus unreviewed claims or local dirty state? [Clarity, Spec §FR-008, §SC-006]

## Consistency and authority

- [ ] CHK009 Do the specification, plan, and contract consistently identify one reducer/control plane as authoritative and projections/checkpoints/transcripts as non-authoritative? [Consistency, Spec §FR-001, §FR-005]
- [ ] CHK010 Are the requirements consistent in prohibiting both a duplicate orchestration engine and self-authorizing adapters? [Consistency, Spec §FR-002, §FR-009–FR-010]
- [ ] CHK011 Are legacy routes required to be either governed through the same boundary or clearly marked unmanaged/blocked, without ambiguous “partly governed” status? [Consistency, Spec §FR-011]

## Failure, recovery, and evidence coverage

- [ ] CHK012 Are structured failure requirements complete for policy denial, runtime unavailability, over-depth delegation, stale/malformed evidence, adapter failure, timeout, and retry exhaustion? [Coverage, Spec §FR-004–FR-005, §SC-003]
- [ ] CHK013 Do recovery requirements specify which identity, budget, evidence, and checkpoint constraints must survive a retry/resume? [Completeness, Spec §FR-001, §FR-004, §FR-007]
- [ ] CHK014 Are evidence freshness and subject-binding requirements stated so a reviewer can determine when a reference must block advancement? [Measurability, Spec §FR-005]

## Scope and external gates

- [ ] CHK015 Are provider activation, production trust, deployment, merge, permission change, and external mutation explicitly excluded until independent verification and external approval? [Completeness, Spec §FR-012, Assumptions]
- [ ] CHK016 Are preservation, migration, and compatibility requirements sufficient to prevent loss of the sibling candidate while avoiding an unreviewed merge? [Coverage, Spec §FR-007–FR-008]

## Notes

- Leave an item unchecked when requirements need clarification or correction.
- This checklist evaluates the wording and coverage of requirements; it is not a runtime test plan.
- Implementation checklists and evidence are governed separately by [verification-plan.md](../verification-plan.md).
