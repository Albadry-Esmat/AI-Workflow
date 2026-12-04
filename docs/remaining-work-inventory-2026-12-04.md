# Remaining-work source inventory

**Date:** 2026-12-04  
**Baseline:** `929ab8d69842016cdeaf5e375cbe93b3475984a4`  
**Purpose:** complete navigation register for the phased [delivery plan](remaining-work-plan-2026-12-04.md).

## Counting and status rules

Preserve source-qualified IDs. `specs/001:T001`, legacy `FEATURE-001`, and similarly numbered roadmap
tasks are different records. Do not total overlapping tables as unique missing work.
An unchecked acceptance criterion is not automatically a new task. A skill specification is not
proof its advertised runtime behavior executes. Conversely, a stale pending row is not proof code
is missing. This inventory changes no original status or reviewer-owned checklist.

The existing [master ledger](../specs/PROJECT-COMPLETION-LEDGER.json) contains the complete individual
records with descriptions, source paths, source identifiers, recorded status and delivery links:

| Kind | Records |
|---|---:|
| Active requirements/success criteria | 45 |
| Active feature tasks | 64 |
| Legacy root tasks | 49 |
| Legacy feature task rows | 98 |
| Enhancement roadmap task rows | 44 |
| Backlog features | 9 |
| Historical project-health findings | 14 |
| Operations security findings | 5 |
| Catalog areas | 22 |
| Architecture research subsystems | 34 |
| Efficiency-plan tasks | 43 |
| Historical readiness rows | 53 |
| Reviewer-owned security checklist criteria | 16 |
| Plan documents | 48 |
| Historical local branch records | 7 |
| Historical remote branch records | 4 |
| **Total source records** | **555** |

All 555 records still say `needs_verification`; that describes the closure bookkeeping, not 555
confirmed current defects. The ledger explicitly registers the previously omitted 43 efficiency-plan
rows, 53 historical readiness rows and 16 reviewer-owned checklist criteria. The 43 R1–R5 records are
deferred by the user's scope decision until M0–M7 are green; the historical and reviewer records remain
unresolved and must not be inferred complete. The 18 master-roadmap rows TASK-0049–0066 are linked to
their phase-specific roadmap records rather than counted as additional implementation obligations.
TASK-1003 remains `in_progress`, not accepted: importing and validating the rows does not satisfy its
remaining evidence-backed dispositions or its acceptance gate.
The phase plan lists all 36 unfinished delivery tasks individually.
The twelve locally verified delivery tasks still require final acceptance:
TASK-1001, TASK-1004, TASK-1010, TASK-1011, TASK-1012, TASK-1013, TASK-1014, TASK-1015,
TASK-1020, TASK-1021, TASK-1022, TASK-1024.

The master [enhancement roadmap](enhancements/master-roadmap-v2.1.0-to-v3.0.0.md) repeats 18
TASK-0049–0066 rows already represented by the phase-specific roadmap obligations. The ledger links
each row to its phase-specific source and preserves the displayed-ID collision register; these are
source mirrors, not 18 additional implementations. The sample TASK-0001 in
[spec-artifact documentation](spec-artifact.md) is an example, not backlog work.

## 1. Active feature work

Ten unchecked tasks:

| Source | IDs and work |
|---|---|
| [Execution control plane](../specs/001-execution-control-plane/tasks.md) | T017 host boundary proof; T019 final interposer; T023 event/consumption/receipt integration; T014 Flow scheduler; T033 Normal lifecycle; T034 quickstart/E2E; T035 independent review |
| [Specification/task intelligence](../specs/002-spec-task-intelligence/tasks.md) | No unchecked rows; integrated acceptance remains open |
| [Context/model efficiency](../specs/003-context-model-efficiency/tasks.md) | T008 accepted-runtime mediation hooks |
| [Catalog/operations](../specs/004-catalog-operations-improvement/tasks.md) | T005 projection integration; T006 proposal integration |

The [reviewer-owned security requirements checklist](../specs/001-execution-control-plane/checklists/security-readiness.md)
has CHK001–CHK016 unchecked. All 16 criteria are now separately imported as reviewer-owned ledger
records. Their subjects are route inventory, grant attributes, denied/expired/
consumed grants, authenticated approval, final-boundary clarity, finite bypass coverage, Normal/Flow
separation, candidate reproduction, single authority, no self-authorizing adapters, legacy disposition,
failure taxonomy, recovery invariants, evidence freshness, external-activation exclusions and preservation.
Only the responsible reviewer may disposition them; they evaluate requirements quality.

## 2. All 22 open root tasks

Source: [master completion ledger](../specs/PROJECT-COMPLETION-LEDGER.json). The historical
`work-items/` directory is gitignored and may not exist in a clean checkout; the exact filename for each
ID remains retained in the ledger. Twenty-seven other root task files say complete and need evidence reconciliation,
not automatic reimplementation.

| ID | Recorded unfinished work | Owning phase |
|---|---|---|
| TASK-0005 | `consumes_from` version pinning for 15 skills | M2/M6 |
| TASK-0006 | `context_ttl` for eight session-scoped skills | M5/M6 |
| TASK-0007 | HITL timeout model documentation | M4/M6 |
| TASK-0008 | Event-router failed/blocked/expired event map | M4/M6 |
| TASK-0012 | Dark-mode compliance checks | M6 applicability/website decision |
| TASK-0013 | Orchestrator circuit breaker | M4 |
| TASK-0014 | GitHub Actions skill validation/build workflows | M0 policy retirement/redesign; local checks only |
| TASK-0015 | Session-state persistence | M4 |
| TASK-0016 | Live event-bus wiring | M4 |
| TASK-0017 | Dependency vulnerability-scan specification | M1/M6; distinguish declaration from actual advisory scan |
| TASK-0022 | Snapshot/property-based test generation | M4/M6 |
| TASK-0023 | SEO hreflang support | M6 applicability/website decision |
| TASK-0027 | Quality-scoring at skill registration | M5 |
| TASK-0028 | Skill-lifecycle stage enforcement | M5 |
| TASK-0029 | API-versioning strategy in architecture design | M2/M6 |
| TASK-0030 | Impact-analysis effort estimation | M2/M6 |
| TASK-0031 | Requirements stakeholder-conflict detection | M2/M6 |
| TASK-0032 | Cross-session analytics | M5/research |
| TASK-0033 | Context-aware pipeline routing | M2; research authority changes require approval |
| TASK-0034 | Complete companion website skills page | M6 applicability; no website app source in this checkout |
| TASK-0035 | Prometheus/OpenTelemetry specification | M5/M6; no production monitoring activation implied |
| TASK-0037 | Performance-regression baseline | M6 and approved research benchmarks |

Some changes already exist in skill prose. Validate their acceptance criteria before deciding whether
implementation, tests or only status reconciliation remains. TASK-0049 root is complete, but its notes
identify a separate runtime reviewer-role-dispatch follow-up; include that under M2/M4.

## 3. All 98 pending/open legacy feature rows

The linked task tables enumerate each row's exact original title. The ranges below are inclusive
and preserve every ID; do not confuse legacy feature numbers with active Spec Kit feature numbers.

| Legacy feature / exact source task table | All task IDs | Work covered / disposition target |
|---|---|---|
| [001 Step 7c fixes](../work-items/features/FEATURE-001-step7c-correctness-fixes/tasks.md) | TASK-0038–0041 (4) | Artifact path, index idempotency, version pin, changelog; root mirrors already say complete |
| [002 CI hardening](../work-items/features/FEATURE-002-ci-pipeline-hardening/tasks.md) | TASK-0042, TASK-0046 (2) | Version/link gates; retain local behavior, retire hosted dependency |
| [003 Planning UX](../work-items/features/FEATURE-003-planning-ux-improvements/tasks.md) | TASK-0043–0044 (2) | Feature-folder approval display, enhancement example |
| [004 Work-item export](../work-items/features/FEATURE-004-work-item-export-evolution/tasks.md) | TASK-0045, TASK-0047 (2) | Jira Epic mapping and import |
| [005 Skill governance](../work-items/features/FEATURE-005-skill-governance-strengthening/tasks.md) | TASK-0027, TASK-0048 (2) | Registration quality gate and origin-metadata backfill |
| [006 Constitution](../work-items/features/FEATURE-006-project-constitution/tasks.md) | TASK-0071–0076 (6) | Template/schema/example, analyzer read, context injection, constitution validation |
| [007 Spec artifact](../work-items/features/FEATURE-007-spec-artifact-on-disk/tasks.md) | TASK-0077–0082 (6) | Artifact skeleton/ignore/schema, success/partial output, latest pointer |
| [008 Converge mode](../work-items/features/FEATURE-008-converge-mode/tasks.md) | TASK-0088–0092 (5) | Flag, stability computation, bounded loop, report, threshold config |
| [009 Research artifact](../work-items/features/FEATURE-009-research-artifact/tasks.md) | TASK-0093–0097 (5) | Skill/registration, pipeline placement, artifact schema, architect input |
| [010 Consistency guard](../work-items/features/FEATURE-010-cross-artifact-consistency-guard/tasks.md) | TASK-0098–0103 (6) | Guard/registration, placement, requirement-test/module-task links, explicit override policy |
| [011 GitHub export](../work-items/features/FEATURE-011-github-issues-export/tasks.md) | TASK-0130–0135 (6) | Export API/mapping/manifest/preview/token docs; conflicts with current product constitution |
| [012 Clarify](../work-items/features/FEATURE-012-clarify-skill/tasks.md) | TASK-0083–0087 (5) | Skill, registration, placement, registry docs, clarification schema |
| [013 Spec debate](../work-items/features/FEATURE-013-multi-agent-spec-debate/tasks.md) | TASK-0104–0109 (6) | Flag, advocate/skeptic protocol, synthesizer, registration, pipeline branch, transcript |
| [014 RTM](../work-items/features/FEATURE-014-requirements-traceability-matrix/tasks.md) | TASK-0110–0116 (7) | Skill/registration/placement, linkage extraction, output, completeness consumer, schema docs |
| [015 Drift detection](../work-items/features/FEATURE-015-living-spec-drift-detection/tasks.md) | TASK-0117–0122 (6) | Skill/registration, comparison/report/score; redesign hosted schedule as local execution |
| [016 Task DAG](../work-items/features/FEATURE-016-auto-parallel-task-dag/tasks.md) | TASK-0123–0129 (7) | Skill/registration/placement, graph, critical path/groups, output, schema docs |
| [017 Compliance](../work-items/features/FEATURE-017-compliance-first-pipeline/tasks.md) | TASK-0136–0142 (7) | Profiler/gate/pipeline/registration/report/docs; declarations already exist, verify behavior |
| [018 Cost estimator](../work-items/features/FEATURE-018-token-cost-estimator/tasks.md) | TASK-0143–0149 (7) | Skill/registration/placement, estimate/history/report, bounded skip policy |
| [019 Community registry](../work-items/features/FEATURE-019-community-skill-registry/tasks.md) | TASK-0150–0156 (7) | Package/manifest, client, registration, registry structure/hash/docs; GitHub client requires retirement/redesign |

The root/feature/roadmap meanings of TASK-0071 onward differ. Never join them by numeric ID alone.
Legacy checkboxes saying pending do not reopen completed source changes without acceptance analysis.

## 4. All 16 unfinished enhancement-roadmap rows

Source-specific phase task tables are individually indexed in the master ledger.

| Source namespace | ID | Work |
|---|---|---|
| Enhancement phase 1 | TASK-0042 | Version-consistency validation gate |
| Enhancement phase 2 | TASK-0045 | FEATURE-to-Jira-Epic mapping |
| Enhancement phase 2 | TASK-0027 | Skill registration quality-scoring gate |
| Enhancement phase 2 | TASK-0046 | Documentation-link gate |
| Enhancement phase 3 | TASK-0047 | Bidirectional Jira import |
| Enhancement phase 3 | TASK-0048 | Origin-metadata backfill |
| Root phase 9 | TASK-0071 | Single planner and specialist reviewer dispatch |
| Root phase 9 | TASK-0072 | Reviewer schema; no competing plan generation |
| Root phase 9 | TASK-0073 | Objective validation checklist |
| Root phase 9 | TASK-0074 | Conditional debate triggers |
| Root phase 9 | TASK-0075 | Research-before-review ordering |
| Root phase 9 | TASK-0076 | Implementation contract freeze |
| Root phase 9 | TASK-0077 | Change-request workflow |
| Root phase 9 | TASK-0078 | Proposed HITL gate-count reduction; retain mandatory gates |
| Root phase 9 | TASK-0079 | Section-level confidence reporting |
| Root phase 9 | TASK-0080 | Decision-log schema/storage |

Sources: [phase 1](enhancements/phase-1-v1.1.0-correctness-and-quick-wins.md),
[phase 2](enhancements/phase-2-v1.2.0-export-and-governance.md),
[phase 3](enhancements/phase-3-v2.0.0-bidirectional-sync.md),
[root phase 9](../phase-9-v3.9.0-review-pipeline-optimization.md).
These are reconcile-first M2/M4/M5/M6 obligations, not automatically sixteen new builds.

## 5. All five unresolved operations-security findings

Source: [Feature 004 verification](../specs/004-catalog-operations-improvement/verification.md).

| Finding | Remaining remediation | Delivery mapping |
|---|---|---|
| F004-SR-01 | Verified exact-proposal/scope/execution/expiry/one-use approval at write boundary | TASK-1055 |
| F004-SR-02 | Typed target identifiers and immediate resolved-path/symlink containment | TASK-1055 |
| F004-SR-03 | Stage/restore complete multi-file write set; prove failure recovery | TASK-1055 |
| F004-SR-04 | Explicit deny-default policy for every supported tool surface | TASK-1055 |
| F004-SR-05 | Trusted persisted lifecycle/history and reverified activation decision | TASK-1054/1056 |

No current external activation was demonstrated by the original pure-function probe. Findings remain
conditional blockers before those write/load surfaces become reachable.

The 14 historical health findings F01–F14 are individually in the master ledger:
execution boundary; namespace/placeholder semantics; integration inventory; verification consistency;
wrong-revision evidence; malformed-plan crash; receipt TypeError; missing governance protection;
component-suite omission; stale preservation; misleading status/IDs; unsafe adaptation;
routing divergence; unavailable website source. Several have locally verified fixes. Revalidate those,
do not report every historical finding as an unresolved present-day bug.

## 6. All 43 efficiency-plan tasks (now imported)

Source: [efficiency implementation plan](token-context-memory-efficiency-implementation-plan.md).
These rows are individually imported as `efficiency_plan_task` records in the master ledger. The source
is a draft; partial overlap with implemented Feature 003 does not prove either wholesale completion or
absence. All 43 are explicitly deferred by the user's current-product-first decision until M0–M7 are
green, not deleted or accepted as completed.

| ID | Proposed work | Expansion phase |
|---|---|---|
| T-001 | Freeze mediation hooks and non-bypass rules | R1 |
| T-002 | Freeze usage-provenance labels | R1 |
| T-003 | Freeze protected-context classes | R1 |
| T-004 | Record G0/gate blockers | R1 |
| T-010 | Provider-usage normalization | R1 |
| T-011 | Fallback tokenizer and calibration | R1 |
| T-012 | Agent/task/phase/round/advisor/delegation/retry/waste aggregation | R1 |
| T-013 | Provenance labels in all outputs | R1 |
| T-020 | Budget scopes, inheritance and child caps | R1 |
| T-021 | Soft/hard thresholds, exhaustion, escalation, compression/pause triggers | R1 |
| T-022 | Connect existing budget profiles; preserve deterministic zero-call semantics | R1 |
| T-023 | Pause/resume hooks | R1 |
| T-030 | Model capability table with explicit unknowns | R1 |
| T-031 | Schema projection and bounded file/graph/state/memory inputs | R1 |
| T-032 | Ranking, deduplication, priorities, protected pins and packing | R1 |
| T-033 | On-demand hydration API | R1 |
| T-034 | Stale/insufficient graph fallback | R1 |
| T-040 | Per-tool output policies | R2 |
| T-041 | Gate/security evidence pinning | R2 |
| T-042 | Raw-output retrievability and redaction report | R2 |
| T-050 | Wire invocation memoization eligibility | R2 |
| T-051 | Purpose-separated package/content/graph/tool/advisor/summary caches | R2 |
| T-052 | Cache telemetry | R2 |
| T-053 | Strong-key cache readiness gate | R2 |
| T-060 | Artifact registry and hydration policy | R2 |
| T-061 | Dual-read refs/hash snapshot migration | R2 |
| T-062 | Reference/summary/section delivery defaults | R2 |
| T-063 | Requirement-map and graph reuse by hash | R2 |
| T-070 | Incremental debate protocol | R3 |
| T-071 | Independent A/B roles and models | R3 |
| T-072 | Advisor reuse by evidence hash | R3 |
| T-073 | Delegation packages, result summaries and separation of duties | R3 |
| T-080 | Working/session/project memory execution | R3 |
| T-081 | Flag-gated semantic retrieval trial | R4; future |
| T-082 | Provenance-aware failure/resolution recall | R3 |
| T-083 | Repository/state truth-override guard | R3 |
| T-090 | Advisory difficulty-aware routing signals | R4; future |
| T-091 | Proposed role candidate sets | R4; future |
| T-092 | No-install/no-auth enforcement tests for that trial | R4; future |
| T-100 | DIRECT/STANDARD/GOVERNED benchmark fixtures | R5 |
| T-101 | Local token/cost/latency regression gates | R5 |
| T-102 | Provenance-correct efficiency views | R5 |
| T-103 | Efficiency-regression runbook | R5 |

Map accepted overlapping work to TASK-1050–1053 before adding requirements. Model-tier policy and
semantic-default retrieval are not silently enabled by planning these tasks.

## 7. All 34 architecture research subsystems

Source: [architecture gap analysis](autonomous-multi-model-architecture-gap-analysis.md).
Every row needs an explicit covered-by, accepted-gap, superseded or future-scope decision in M0/M6.

| # | Subsystem | First mapping / possible expansion |
|---|---|---|
| 1 | AI Engineering Control Plane | M3/M4 |
| 2 | Task Intelligence | M2 |
| 3 | Direct/standard/governed routing | M2; additional modes require scope approval |
| 4 | Workflow Engine | M4 |
| 5 | Project/workflow state | M3/M4 |
| 6 | Planning Engine | M2/M4; further executable service scope decision |
| 7 | Planner A / Planner B protocol | Phase-9 reconciliation; R3 |
| 8 | Deterministic plan convergence | M2; R3 |
| 9 | Advisor service | R3/R4 |
| 10 | Delegation Engine | M4 |
| 11 | Delegation-depth control | M4 |
| 12 | Budget Manager | M5 |
| 13 | ContextMemoryManager | M5/R1–R3 |
| 14 | Recovery Engine | M3/M4 |
| 15 | Model capability resolution | M3/M5 |
| 16 | Provider/model diversity | R4; human scope/policy decision |
| 17 | ImplementationExecutionProfile | R4; human scope/policy decision |
| 18 | Runtime-neutral AgentRuntime | M3 |
| 19 | DeepSeek Harness adapter | R4; optional candidate |
| 20 | OpenCode adapter | M3 |
| 21 | Codex adapter | R4 after first accepted host |
| 22 | Claude Code adapter | R4 after first accepted host |
| 23 | Skill Resolver | M2/M5 |
| 24 | External skill security | M5 |
| 25 | Specification lifecycle | M2/M4/M6 |
| 26 | Phase/task decomposition | M2/M4 |
| 27 | Implementation authorization | M3/M4 |
| 28 | Testing | M1–M6 |
| 29 | Security | M3/M5/M6 |
| 30 | Evidence | M3/M4/M6 |
| 31 | Git/repository management service | M0/M7 existing delivery; runtime service R4 decision |
| 32 | CI/CD | Local validation/release tests M1/M6/M7; no hosted product dependency |
| 33 | Review and separation of duties | M3/M4/M6 |
| 34 | Release readiness | M6/M7 |

## 8. All nine deferred/future backlog entries

Source: [backlog](../work-items/backlog/backlog.md).

| Legacy feature | Proposal | Planning disposition |
|---|---|---|
| FEATURE-011 | GitHub Issues export | Explicit retirement/redesign decision under current constitution |
| FEATURE-017 | Compliance-first pipeline | Existing declarations; verify accepted behavior before rebuilding |
| FEATURE-018 | Token cost estimation | Existing declarations; map to M5 and evidence/provenance requirements |
| FEATURE-019 | GitHub-hosted community skill registry | Explicit retirement/redesign; local trusted lifecycle remains M5 |
| FEATURE-020 | Skill A/B testing | Optional R4 after isolation/evaluation requirements |
| FEATURE-021 | Pipeline replay | Map durable execution replay to M4; decide scope of product replay UX |
| FEATURE-022 | Interactive pipeline debugger | Optional R4 after accepted execution/read projections |
| FEATURE-023 | Natural-language pipeline builder | Optional R4; generated plans cannot self-authorize |
| FEATURE-024 | Skill recommendation engine | Optional R4; recommend only, no automatic activation |

## 9. All 53 historical failed/needs-review readiness rows (now imported)

Source: [July readiness checklist](../Production-Readiness-Checklist.md). Its headline says 12 failed
and 22 needing review, but the actual identified rows contain **53** failed/needs-review entries.
Treat these as historical review obligations, not current findings. They are individually imported as
`historical_readiness_item` records with their original status preserved and a follow-up phase. Retire
contradictory GitHub prerequisites explicitly and verify applicable local behavior.

| ID | Historical unresolved check | Disposition phase |
|---|---|---|
| ARCH-002 | Concurrent flat-file state reliability | M3/M4 |
| ARCH-004 | Orchestrator routing coverage | M2 |
| ARCH-007 | End-to-end user/orchestrator/agent/artifact flow | M4/M6 |
| SKILL-010 | Skill input/output contracts | M2/M6 |
| SKILL-011 | Skill failure/recovery sections | M4/M6 |
| SKILL-013 | Ambiguous trigger behavior | M2 |
| SKILL-014 | Minimum skill quality scores | M5/M6 |
| PIPE-004 | Pipeline routing coverage | M2 |
| PIPE-006 | Per-phase output-schema validation | M2/M4 |
| PIPE-008 | Dry-run each supported pipeline | M2/M6 |
| CFG-007 | Current schema coverage | M1/M2 |
| CFG-008 | Node version enforcement | M1/M6 |
| SEC-003 | GitHub token scopes | Retire product prerequisite |
| SEC-007 | Dependency vulnerabilities | M6 real advisory scan |
| SEC-008 | GitHub Actions pinning | Retire hosted-product check |
| SEC-009 | Browser MCP destination restrictions | M3 |
| SEC-010 | State corruption protection | M3/M4 |
| SEC-012 | Malicious skill content | M5 |
| CI-003 | Documentation link check | M1/M6 locally |
| CI-004 | Website data mirror check | M1/M6 locally |
| CI-007 | Main branch protection | M7 source-publication applicability |
| CI-009 | Verification performance | M1/M6 locally; no hosted runner dependency |
| CI-010 | Dependabot setup | Retire/redesign as applicable dependency-maintenance process |
| TEST-002 | Environment health / old token requirement | M1/M6; remove retired token prerequisite |
| DOC-001 | Accurate README | M1/M6 |
| DOC-004 | Current architecture docs | M2/M6 |
| DOC-005 | Actionable contributing guide | M6 |
| DOC-007 | Portable internal links | M1/M6 |
| INT-001 | GitHub MCP connection | Retire product prerequisite |
| INT-002 | Enabled MCP startup behavior | M3/M6 within supported scope |
| INT-004 | Memory integration persistence | M5/research; applicability decision |
| INT-005 | Browser MCP boundaries | M3 |
| INT-006 | Context7 integration | M3/M6 optional-service applicability |
| INT-008 | Search rate limits | M3/M6 optional-service applicability |
| INT-009 | MCP failure degradation | M3/M4 |
| INT-010 | MCP timeout handling | M3/M4 |
| STATE-002 | Backup/recovery mechanism | M3/M4 |
| STATE-003 | Atomic state writes | M3 |
| STATE-004 | State/schema agreement | M1/M4 |
| CLI-001 | Clean-environment setup | M1/M6 |
| CLI-006 | Local mirror correctness | M1/M6 |
| CLI-007 | Graph rebuild | M1/M6; optional-tool applicability |
| PERF-006 | MCP startup time | M6 supported-service scope |
| PERF-007 | Graph query performance | M6/research benchmark |
| DEPLOY-002 | Companion website deployment | Optional external activation; separate authorization |
| DEPLOY-004 | Disaster recovery plan | M4/M6 |
| DEPLOY-005 | Monitoring/alerting | M5/M6; production integration decision |
| DEPLOY-006 | Feature flags | M2/M5/M6 |
| DEPLOY-007 | Environment promotion | M6/M7 applicability; no infrastructure deployment implied |
| DEPLOY-008 | Graceful shutdown | M3/M4/M6 |
| DEPLOY-009 | Operational runbooks | M6 |
| DX-001 | Fresh checkout to first supported run | M6 |
| DX-004 | IDE integration support | M6 supported-runtime applicability |

## 10. Closure rule

For every record use one justified result: verified complete with exact-revision evidence;
duplicate/superseded with replacement and scope comparison; explicitly retired; or owner-approved
future/outside scope. Current accepted obligations may not disappear through a vague deferral.
Requirements, catalog areas and plan documents remain linked through the expanded 555-record
register. TASK-1003 has imported the efficiency/readiness/checklist rows and added a deterministic
validator for expected per-kind totals, source pointers, the 43/53/16 imported source rows, mirror
links, collision accounting and non-closure. Ignored legacy work-item originals may be unavailable in
clean checkouts; their source-qualified extracted rows remain in the ledger. Record-by-record
evidence-backed dispositions remain open, so TASK-1003 remains in progress and is not accepted.

No claims are made about uninspected ignored/private state or external companion repositories.
New genuine gaps discovered during reconciliation extend the register before any completion claim.
