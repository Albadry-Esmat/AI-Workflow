# Tasks: Catalog, Operations and Controlled Improvement

**Status:** Local catalog, gated lifecycle, schema-validated projection, and deterministic projection-to-proposal components are implemented. T008's static self-review is recorded; its findings block mutation/activation. Accepted projection/proposal integration remains gated by accepted Feature 001/003 contracts, and this review is not independent runtime verification.

- [X] T001 Define catalog, lifecycle, projection and recommendation schemas in `config/operations-contracts/` (FR-001–FR-005).
- [X] T002 [P] Create resolver/quarantine/projection fixtures in `tests/operations/` (SC-001–SC-003).
- [X] T003 Implement catalog generator and divergence validator in `scripts/operations/catalog-generator.js` after T001 (FR-001).
- [X] T004 Implement quarantine/approval/revocation state machine in `scripts/operations/skill-lifecycle.js` after T001 (FR-002, FR-004).
- [ ] T005 Promote/integrate the read-only projection API in `scripts/operations/run-projections.js` after accepted 001/003 contracts (FR-003). The local v2 projection validates its schema, binds budget snapshots to the projected run, and includes reducer recovery outcomes/evidence references; the acceptance dependency is still open.
- [ ] T006 Promote the deterministic projection-to-proposal integration in `scripts/operations/improvement-proposals.js` after accepted T001/T005 contracts (FR-005, FR-006). Local output uses numeric/boolean metrics only as observed baseline, requires explicit operator-supplied proposed change, expected benefit, risk, and stop condition, carries run/projection hashes and immutable evidence refs, expires, and always requires approval; the contract acceptance dependency is still open.
- [X] T007 Add activation-denial, projection fidelity and proposal-expiry unit tests after local T003–T006 components (SC-001–SC-003).
- [X] T008 Conduct security review of external skill intake and UI/config mutation paths; record results in `specs/004-catalog-operations-improvement/verification.md` after T007. Static self-review completed; findings remain blockers to mutation/activation and are not independent runtime verification.

**Order:** T001 blocks all implementation. T002–T004 may parallelize. T005 waits for 001/003. T006 waits for T005. T007–T008 complete the feature.
