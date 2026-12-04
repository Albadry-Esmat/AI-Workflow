# What is keeping AI Workflow stuck? {#project-health}

AI Workflow has tested local components, but **successful governed execution is unfinished**. Stabilize the current work, fix validation, then complete the host boundary.

- Seven local branches exist, but newer implementation mostly lives in uncommitted files.[](source:report)
- Component tests pass while broader project checks fail.[](source:report)
- The pipeline compiler and reference validator use different resolution rules.[](source:report)
- Ten active tasks remain open; seven belong to the execution control plane.[](source:tasks)

@answer scope="Local audit · 2 Nov 2026 · host effect evidence dated 18 Oct"
@meta locale=en style=editorial
@source report title="Full Markdown health report" path=docs/audits/PROJECT_HEALTH_REPORT_2026-11-02.md
@source tasks title="Feature 001 task ledger" path=specs/001-execution-control-plane/tasks.md

## What does the evidence actually show? {#evidence}

| Check | Fresh result | Meaning |
| --- | --- | --- |
| Component tests | 127 passed, 2 skipped {good:Passing} | Host acceptance remains unproved. |
| Preserved sibling snapshot | 80 passed {good:Reproduced} | Historical candidate is recoverable. |
| Skill validation | 13 failures {bad:Blocked} | Spec Kit format/count, version and guidance drift. |
| Runtime parity | 2 failures {bad:Blocked} | Discovery and catalog counts differ. |
| Execution contracts | 1 failure {bad:Blocked} | Invalid task-graph fixture is missing. |
| Pipeline compilation | 23 of 25 pass {caution:Incomplete} | Role namespace and placeholder rules differ. |
| Local preflight | Stops at first check | Registry JSON format fails. |

## What must happen in order? {#critical-path}

@workflow id=recovery-path title="One path to accepted execution"
| preserve | Preserve current work | database |
| baseline | Repair local checks | backend |
| boundary | Finish host boundary | security |
| lifecycle | Finish runtime lifecycles | backend |
| verify | Reproduce exact candidate | backend |
| accept | Independent acceptance review | external |
| preserve > baseline | |
| baseline > boundary | |
| boundary > lifecycle | grants |
| lifecycle > verify | evidence |
| verify > accept | review | emphasis |

The existing dispatcher and reducer remain the sole execution authority. Reuse them rather than adding another engine.

## Which tasks are pending or blocked? {#pending}

| Work | Status | Closure condition |
| --- | --- | --- |
| 001 T017 | Open | Actual host fails closed, including plugin failure. |
| 001 T019 and T023 | Open | Scoped one-use grants, effects and durable outcomes connect. |
| 001 T014 and T033 | Dependency blocked | Flow scheduler and successful Normal lifecycle use that boundary. |
| 001 T034 and T035 | Dependency blocked | Exact-candidate end-to-end evidence, then independent review. |
| 003 T008 | Dependency blocked | Accepted runtime mediation hooks. |
| 004 T005 and T006 | Dependency blocked | Accepted projection and proposal integration. |

The historical adoption-order exception also needs owner disposition. Production providers and external activation remain separate decisions.

## Why do the plans disagree? {#state}

@facts
| Active tasks checked | 54 of 64; unequal task sizes |
| Legacy feature folders | 19, all indexed as draft |
| Legacy task rows | 97 pending and 1 open |
| Root task records | 27 complete and 22 open |
| Skill discovery | 133 folders versus 123 indexed entries |

Older status copies describe different milestones. An instruction file or a passing denial test does not establish successful runtime execution.

The old temporary review checkout has lost its Git metadata. Snapshot refs remain valid, but later canonical work needs a new exact review target.

## What should the next work package finish? {#next}

- [ ] Preserve current canonical and sibling work with a reviewed inclusion manifest.
- [ ] Resolve Spec Kit ownership, the missing fixture, version/format drift and changelog mirror.
- [ ] Share pipeline role/placeholder resolution and reject mismatched planning evidence.
- [ ] Include the new component suites in authoritative local verification.
- [ ] Complete the existing host boundary before enabling successful dispatch.
- [ ] Run Flow and Normal acceptance scenarios, then obtain independent review.
