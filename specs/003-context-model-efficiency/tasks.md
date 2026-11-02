# Tasks: Context, Model and Efficiency Mediation

**Status:** Local contracts and mediation components, including hard/soft budget decisions, are implemented and tested. Control-plane hooks remain blocked until Feature 001's runtime boundary is independently verified.

- [X] T001 Define mediation/budget/context/usage contracts in `config/execution-contracts/efficiency/` (FR-001–FR-006).
- [X] T002 [P] Add usage provenance and protected-context fixtures in `tests/efficiency/` (SC-001, SC-003).
- [X] T003 Implement provenance-labelled meter in `scripts/efficiency/usage-meter.js` after T001 (FR-005).
- [X] T004 Implement atomic reserve/reconcile/release with hard-limit enforcement in `scripts/efficiency/budget-manager.js` after T001 (FR-003).
- [X] T005 Implement deterministic candidate ranking/package hash builder in `scripts/efficiency/context-builder.js` after T001 (FR-002).
- [X] T006 Implement purpose-split cache eligibility layer around existing cache assets in `scripts/efficiency/cache-policy.js` after T001 (FR-006).
- [X] T007 Add exact-model precedence compatibility tests in `tests/efficiency/efficiency.test.js` after T001 (FR-004).
- [ ] T008 Attach mediated pre/post hooks to 001's approved runtime contract after T003–T007 (FR-001).
- [X] T009 Add a deterministic local component-composition fixture and reporting assertions. Runtime-integrated E2E remains separately blocked on T008 and Feature 001 acceptance (SC-001–SC-003).
- [X] T010 Add validated per-dimension soft limits, advisory warning/compression recommendations, and structured hard-limit escalation decisions to the budget manager/schema with deterministic tests (FR-003).

**Order:** T001 blocks implementation; T002–T007 can largely parallelize. T010 depends on T004. T008 requires the accepted 001 host boundary. T009 is complete only for local component composition; runtime-integrated E2E remains gated on T008 and Feature 001 acceptance.
