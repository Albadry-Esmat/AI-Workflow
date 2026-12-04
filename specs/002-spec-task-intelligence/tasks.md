# Tasks: Specification and Task Intelligence

**Status (2026-11-03 completion branch):** Local components and planning-integrity fixes are implemented. All 25 pipeline definitions now resolve declared skill/role namespaces and installed versions. No pipeline dispatch or condition evaluation is introduced; runtime handoff acceptance remains separate.

- [X] T001 Define request/evidence/requirement/plan/task-graph schemas in `config/planning-contracts/` (FR-001, FR-003).
- [X] T002 [P] Create grounded-intake and planning-validation fixtures in `tests/planning-intelligence/` (FR-001–FR-004).
- [X] T003 Document the Spec Kit-to-`specs/TEMPLATE` bridge and no-cutover criteria in `docs/spec-lifecycle-bridge.md` (FR-005).
- [X] T004 Implement repository evidence collector using existing deterministic retrieval in `scripts/planning/evidence-collector.js` after T001 (FR-001, FR-002).
- [X] T005 Implement requirement and traceability validator in `scripts/planning/requirement-validator.js` after T001 (FR-003, FR-004).
- [X] T006 Implement dependency graph compiler in `scripts/planning/task-graph.js` after T001, T005 (FR-003, FR-004).
- [X] T007 Add non-dispatching pipeline-definition compatibility validator in `scripts/planning/pipeline-compiler.js` after T001 (FR-006).
- [X] T008 Add fixture tests for stale/duplicate/cycle/missing-acceptance diagnostics after T004–T007 (SC-001–SC-003).
- [X] T009 Export the single validated task-graph schema to the Feature 001 contract registry and run cross-artifact analysis after T008.

**Current compatibility:** All 25 definitions compile as non-dispatching plans. The existing pipeline-role documents resolve explicitly; `ml-specialist` is a declared future placeholder and remains skipped/non-executable with its condition and reason preserved. Existing real skills cannot be converted into placeholders. Requested exact/caret versions are enforced; 47 stale declarations were reconciled to already-installed source versions, with an audit at `docs/audits/PIPELINE_VERSION_RECONCILIATION.json`.

**Provenance contract:** `task-graph` is now v2.0.0 because source revision, source-plan identity and complete plan digest are required and affect graph identity. Older v1 graphs require deliberate regeneration, not implicit acceptance or runtime authorization. The nine historical task checkboxes describe local implementation; they do not replace final exact-revision acceptance under the project completion plan.

**Order:** T001 is foundational. T002–T003 may parallelize. T004, T005 and T007 may parallelize after T001; T006 follows T005; T008 and T009 close the feature.
