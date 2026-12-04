# Feature Specification: Catalog, Operations and Controlled Improvement

**Feature Branch**: `004-catalog-operations-improvement`\
**Created**: 2026-10-09\
**Status**: Implementation authorized under the user's 2026-10-17 direction; activation, configuration writes, and external mutation remain approval-gated.

## User Scenarios & Testing

### User Story 1 - One safe skill catalog (Priority: P1)
An operator resolves a skill from a canonical catalog and can inspect its version, provenance, capabilities, compatibility and lifecycle state.

### User Story 2 - Read-only operations view (Priority: P2)
An operator sees runs, evidence, budgets, grants, blockers and model decisions from projections without the UI becoming a second execution authority.

### User Story 3 - Controlled improvement proposal (Priority: P3)
The system can synthesize telemetry into a bounded recommendation or experiment proposal; it cannot self-activate skills, change policy, or deploy changes.

## Requirements

- **FR-001**: Generate one canonical skill/pipeline catalog from approved local metadata and detect divergent registries.
- **FR-002**: Define a safe external-skill lifecycle: discover → quarantine → inspect/scan → human approve → immutable activate → revoke; automatic activation is prohibited.
- **FR-003**: Provide read-only projections for runs, task state, evidence, grants, budgets, model decisions and recovery outcomes from 001/003.
- **FR-004**: Keep configuration writes behind the same authorization and evidence model as any other mutation.
- **FR-005**: Convert telemetry into recommendation-only proposals with metrics, constraints, rollback, owner, expiry and approval requirement.
- **FR-006**: Defer autonomous continuous improvement until P0/P1 controls and evaluation evidence are accepted.

## Success Criteria

- **SC-001**: A catalog fixture detects duplicate/conflicting definitions and returns one deterministic resolution or denial.
- **SC-002**: A quarantined skill cannot be selected, loaded or activated by any fixture.
- **SC-003**: Operations views reproduce ledger state without issuing grants or mutating policy.

## Assumptions

- Local skills/indexes and current dashboards are reusable source inputs. No external registry or UI framework is selected in this plan.
