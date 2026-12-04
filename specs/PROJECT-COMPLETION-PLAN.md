# AI Workflow — completion and main integration plan

**Date:** 2 November 2026, Africa/Cairo.\
**Goal:** finish the project's accepted scope, account for every existing plan and branch delta, resolve defects, verify the complete result, and publish it to `main`.\
**State:** isolated implementation underway; destination confirmed; local baseline/planning fixes verified with further regressions in progress; research-scope expansion and final acceptance remain open.\
**Basis:** [project health report](../docs/audits/PROJECT_HEALTH_REPORT_2026-11-02.md).\
**Tracker:** [completion ledger](PROJECT-COMPLETION-LEDGER.json). This tracks delivery; it grants no runtime authority.\
**Visual overview:** [completion milestones](../.archify/explainer-project-completion-20261102-235000/project-completion.html).

**Live progress:** [completed fixes, evidence and next steps](../docs/audits/PROJECT_COMPLETION_PROGRESS.md). Continue code work in the `AI-Workflow-completion` sibling checkout on `codex/project-completion-20261102`; the original dirty checkouts remain recovery sources.

**4 November verification state:** exact journal recovery passes 13 focused checks, and the separately keyed immutable-source reconciliation profile passes 20 focused reported tests. Current full validation and subsequent preflight pass **228 component tests, seven opt-in skips and four Python tests**. Installed-host five reported tests and actual local database three reported tests also pass separately. [Current evidence](../docs/audits/completion-evidence/2026-11-04-invocation-reconciliation/verification.json) retains review corrections, source identity and limits. Earlier long timing failures remain preserved with an unconfirmed cause. General-effect recovery, the full host matrix, Normal/Flow integration and final acceptance/publication remain open.

## 1. What “finished” means

The goal is complete only when all of these conditions hold:

1. Every accepted requirement and success criterion has implementation, meaningful verification, and review evidence linked to the final source revision.
2. Every active task, audit finding, legacy task/feature, catalog area, research proposal and branch delta is accounted for. Missing work becomes an executable task; duplicate or obsolete work has a justified disposition. A status word alone is not evidence.
3. The supported product runs a successful Normal Task and dependency-aware Flow through one verified authorization boundary, with durable decisions, effects, receipts, recovery and budget enforcement.
4. Planning, efficiency and operations features work through the accepted execution path. External-skill/configuration mutation findings are resolved or their unsupported surfaces are demonstrably unreachable and explicitly dispositioned.
5. Required local checks and meaningful installed-host acceptance tests pass on the exact release candidate. No test is skipped, deleted, weakened or rewritten merely to conceal an applicable failure.
6. Installation, commands, permissions, routing, documentation, generated data and supported-operation claims agree. A fresh checkout can reconstruct the result without this chat or ignored runtime files.
7. Required independent review and historical acceptance exceptions have explicit dispositions. No unresolved blocking defect, unexplained file exclusion, or pending in-scope item remains.
8. The reviewed result is integrated into `main`, checks pass on that exact main revision, the intended remote accepts the push, and remote readback confirms the published SHA.

“No missing work” means complete coverage of the agreed product, including cross-cutting integration and old backlog reconciliation. It cannot honestly mean proving an unlimited set of future ideas complete. Scope decisions are recorded rather than silently assumed.

## 2. Authorization, scope and the two open inputs

The user's latest instruction authorizes completing and fixing the project, preparing commits, integrating the finished result into `main`, and pushing it. Older audit text saying that ordinary source commits or integration have not been authorized is historical; it does not override this request. There will be no repeated generic request to approve already-authorized repository work.

The current constitution still governs the product: local operation, flat-file persistence, one execution control plane, scoped tool execution, and mandatory non-bypassable gates. Pushing source to a Git host does not make the product depend on hosted APIs or CI.

The publishing destination is confirmed. One scope-expansion question remains open:

| Input | Current planning assumption | Dependent work |
|---|---|---|
| Push destination | Confirmed by the user: `Albadry-Esmat/AI-Workflow`. `origin` is now configured and fetched. Remote main at `f7548a8…` is the integration base; four remote branches are inventoried. | Refresh destination SHA and protection before publication; finish all branch-content dispositions. |
| Meaning of everything | Finish all accepted current requirements and pending work, reconcile every plan, and explicitly disposition future/retired concepts. The user may instead include every research concept. | Final scope lock. If research expansion is selected, add requirements and tasks before calling scope complete. |

Production deployment, cloud/provider provisioning, credential changes and arbitrary host-wide permission changes are not implied by a source-main publishing request. Necessary repository implementation and isolated acceptance work remain in scope. If a specific external activation is necessary, prepare the exact change and identify the applicable requirement before requesting a decision.

The current independent acceptance, SC-006 historical ordering, frozen-window migration and product runtime grants must be resolved on their merits. General enthusiasm or a successful unit test cannot stand in for those facts.

## 3. Baseline and preservation

Use the current canonical workspace as the latest implementation source. Preserve the sibling as the older candidate. Compare files and behavior individually; do not replace whole modules or blindly merge historical branches.

- Canonical base: `0333081e8437ae23d5dd33e746034fcce61e1ee5`; active branch `governance/w0-witness-chain-fix-20261001`.
- Sibling branch `codex/001-execution-control-plane` points to the same commit, with different uncommitted files.
- Snapshot refs `74ec11c…` and `f5dda3d…` are recovery points, not the current finished candidate.
- Both registered temporary worktree entries are prunable; recreate review workspaces from valid objects when needed.
- Confirmed remote main: `f7548a8bd4034499bb8919f910750881b8c280bd`; extra remote branch `codex/standalone-without-github-automation`: `6f3edef6e3587aa5754cb5535dd4e048d23f1b9a`. Remote protection enforces admins, prohibits force pushes, requires conversation resolution and has a PR-review rule; required approval count and required status-check list are currently zero. Independent local acceptance still applies.
- A full preservation manifest covers tracked modifications/deletions, untracked files and symlinks. Inventory ignored state separately and avoid putting credentials/runtime data into source commits.
- Inventory all seven branch deltas, classify each as retained, already represented, superseded or rejected with rationale, and preserve source refs. Do not delete branches as a prerequisite to completion.
- Once a remote is confirmed, fetch without overwriting local work, examine remote-only commits/branches, and extend the inventory. The seven-branch audit cannot establish the contents of an unseen remote.

Create a dedicated `codex/` integration branch in an isolated workspace after preservation. The exact base depends on current remote main if it exists. Original dirty workspaces stay available as recovery sources; isolate execution tests from shared runtime state.

### Confirmed remote-history findings

Read-only repository inspection after the user confirmed the destination found four remote branches. Compared with local active base `0333081…`, remote `main` has three commits on its side and one local-only commit. The remote commits are the merged W0 predecessor fix, removal of GitHub automation, and removal of the optional GitHub verifier adapter. The extra standalone branch has one unique commit and is two commits behind remote main by ancestry.

These histories include merged/squashed equivalents, so commit counts do not prove missing behavior. M0 must compare content and patch equivalence. In particular, retain remote main's optional-verifier removal and do not reintroduce hosted dependencies from an older local file. The current main/standalone comparisons reported 99 and 95 changed-file entries respectively using merge-base comparison; those are review inventories, not counts of changes to blindly adopt.

The previous audit intentionally covered only local refs because no remote was configured. This newly confirmed remote inventory extends that baseline; it does not invalidate the preserved local findings.

## 4. Work inventory and evidence rules

The accompanying ledger currently contains **443 source obligation/review records**, plus **48 delivery tasks**. It imports records directly from source documents, preserving source path, line, original identifier and recorded status. Identifiers are namespaced by source so duplicated `TASK-0049`, `FEATURE-001`, or phase-9 IDs cannot silently overwrite one another.

It includes:

- All 45 functional requirements/success criteria across active Features 001–004.
- All 64 current active task rows, including the ten unchecked tasks.
- All 49 numbered legacy root tasks and all 98 task rows in 19 legacy feature folders.
- Enhancement phase task tables and root phase-9 task table, plus the backlog's future ideas 020–024.
- All 14 health-report findings and five Feature 004 security findings.
- The 22 feature-catalog areas, plan documents, and all seven locally available branches.
- Delivery requirements and the completion tasks below.

Records start as **needs verification**, even where a source checkbox says complete. Each must finish with one of these dispositions:

| Disposition | Required evidence |
|---|---|
| Verified complete | Source revision, implementing files, acceptance result, review and task linkage. |
| Duplicate/superseded | Replacement record, scope comparison and proof that no obligation disappeared. |
| Retired | Explicit policy/scope reason and accepted decision; remove contradictory current-product claims. |
| Approved outside scope | Owner decision and future-work destination. Never use this to hide accepted unfinished work. |

Pending, blocked, unknown, claimed-complete, or deferred records cannot satisfy final closure of accepted scope. Historical records are retained; current task files and documentation receive exact supersession links. Newly discovered gaps extend the ledger before implementation, not after a premature completion claim.

## 5. Delivery milestones

| Milestone | Outcome | Exit check |
|---|---|---|
| M0 — Scope and recovery | One lossless baseline, reconciled branch inventory and complete work register | Scope inputs settled; reconstructable candidate and inclusion manifest exist. |
| M1 — Green local baseline | Catalog, contracts, metadata and verification entrypoints agree | Relevant structural/parity/contract/mirror checks pass; new suites run through normal local verification. |
| M2 — Correct planning and contracts | Pipeline definitions, evidence and diagnostics are trustworthy | All supported definitions compile; stale/malformed/cyclic inputs reject with actionable diagnostics. |
| M3 — Verified execution boundary | One actual host path enforces grants and records durable outcomes | Installed-host deny/no-effect and allow/receipt matrix passes; crash windows have recovery rules. |
| M4 — Complete execution | Normal and Flow work end to end through the same authority | Dependency/gate/lease/retry/cancel/restart/replay scenarios pass; no bypass scheduler. |
| M5 — Complete integrations | Efficiency, catalog lifecycle, operations and controlled proposals consume real accepted state | Runtime budgets/context/usage and projection/proposal/lifecycle adversarial tests pass. |
| M6 — No omissions and acceptance | Legacy gaps closed, docs honest, full clean-candidate verification and review complete | No untriaged/in-scope open items; exact-SHA coverage and independent review accepted. |
| M7 — Publish main | The reviewed result is on local and intended remote `main` | Final main checks and remote SHA readback pass; evidence saved. |

Milestones are evidence gates, not calendar promises. The host boundary is the largest technical uncertainty; resolve its feasibility early before promising a finish date.

## 6. Task plan

Task IDs `TASK-1000` onward belong to delivery feature `FEATURE-025` and avoid legacy ID reuse. Each ledger task has requirements, dependencies, acceptance criteria, definition of done, relative effort and review ownership. Effort points indicate relative size, not elapsed days.

| Task | Milestone | Work | Depends on | Acceptance / closure |
|---|---|---|---|---|
| TASK-1000 | M0 | Lock current-product versus research scope and publishing outcome | — | User scope response is recorded; accepted scope and explicitly excluded concepts are enumerated. |
| TASK-1001 | M0 | Preserve both dirty workspaces and separate ignored state | — | Tracked/untracked/symlink inventory, hashes and lossless recovery copy reproduce both source workspaces without publishing secrets. |
| TASK-1002 | M0 | Reconcile every local and remote branch delta | TASK-1001 | Each branch delta has retained/represented/superseded disposition with source hashes; remote main and standalone branch are included. |
| TASK-1003 | M0 | Complete namespaced obligation ledger and defect links | TASK-1000, TASK-1002 | All active, legacy, roadmap, research, catalog and audit records resolve without ID collision or unexplained omissions. |
| TASK-1004 | M0 | Create current isolated integration and review targets | TASK-1001, TASK-1002 | A new codex integration target is reconstructable from reviewed sources and latest remote main; original dirty work is preserved. |
| TASK-1005 | M0 | Record SC-006, routing freeze and integration-policy dispositions | TASK-1000, TASK-1003 | Owners disposition historical temporal/freeze conflicts; latest source publishing authorization and protected merge path are recorded without fabricating past acceptance. |
| TASK-1010 | M1 | Resolve Spec Kit catalog/discovery ownership | TASK-1003, TASK-1004 | All imported workflows have one correct namespace and applicable manifest/format validation; registry/discovery counts agree. |
| TASK-1011 | M1 | Repair version and credential-guidance validator mismatches | TASK-1004 | Skill/index versions and safe-guidance assertions agree without reintroducing retired token requirements. |
| TASK-1012 | M1 | Complete registered contract fixture coverage | TASK-1004 | Every registered contract has valid and invalid fixtures at expected paths and contract validation passes. |
| TASK-1013 | M1 | Canonicalize reviewed metadata and synchronize generated mirrors | TASK-1010, TASK-1011 | JSON formatting, catalog projections, runtime/MCP adapters and changelog mirror checks are clean and deterministic. |
| TASK-1014 | M1 | Wire new component suites into authoritative local verification | TASK-1004 | Normal local validation executes all four new suites, distinguishes opt-in host tests and propagates failures. |
| TASK-1015 | M1 | Reproduce full isolated local validation baseline | TASK-1012, TASK-1013, TASK-1014 | Every applicable local constituent runs, including formerly unreachable later checks; failures are fixed or linked to owning implementation tasks. |
| TASK-1020 | M2 | Unify skill, pipeline-role and placeholder resolution | TASK-1015 | All 25 definitions resolve supported namespaces consistently; unknown paths/escapes reject; intentional placeholders cannot dispatch. |
| TASK-1021 | M2 | Harden planning evidence binding and malformed readiness input | TASK-1015 | Wrong-revision evidence, null/malformed records, duplicates, missing acceptance and cyclic/unowned plans return actionable rejection. |
| TASK-1022 | M2 | Repair receipt diagnostics and protect new authority files | TASK-1015 | Invalid receipts yield typed errors; governance matcher covers runtime/broker/contracts/hook and rejects protection regressions. |
| TASK-1023 | M2 | Establish one catalog/routing authority and validated projections | TASK-1005, TASK-1020 | Approved routing migration preserves known intent/risk behavior; source/index/roles/host/docs projections agree without stale frozen-window claims. |
| TASK-1024 | M2 | Bind planning graphs and safe workflow conditions to execution contracts | TASK-1020, TASK-1021 | Typed inputs, producers, owners, gates/effects and deterministic restricted conditions compile; data-only plans cannot dispatch. |
| TASK-1030 | M3 | Prove and document the selected installed-host enforcement design | TASK-1004, TASK-1022, TASK-1024 | Bounded prototype proves mandatory final-tool mediation or records host change; plugin absence/init failure cannot authorize governed effects. |
| TASK-1031 | M3 | Register one authenticated scoped host adapter | TASK-1030 | Host identity, exact model/runtime/revision, lease, tool and approval bindings verify at actual invocation; unsupported host calls deny. |
| TASK-1032 | M3 | Enforce filesystem, process, network and dynamic-tool effect limits | TASK-1031 | Real no-effect assertions cover path/symlink escapes, subprocess/network/MCP/unknown tools and alternate config. |
| TASK-1033 | M3 | Make grant consumption durable and replay-resistant across processes | TASK-1031 | Concurrent workers and restart cannot consume one grant twice; journal/head/consumption evidence stays bound and recoverable. |
| TASK-1034 | M3 | Connect actual effects, decisions, receipts and uncertain-outcome recovery | TASK-1032, TASK-1033 | Injected failure before/after effect or event append yields exact denial/receipt or explicit reconciliation, never blind duplicate effect. |
| TASK-1035 | M3 | Run the complete installed-host boundary acceptance matrix | TASK-1034 | Required host allow/deny/expiry/replay/wrong-scope/no-effect cases execute against a pinned host with independent effect observation. |
| TASK-1036 | M3 | Route all supported AIW entrypoints through the same verified seam | TASK-1035 | Start/run/review/live/worker/MCP routes share the boundary or have enforced blocked/unmanaged status; no implied governed bypass remains. |
| TASK-1040 | M4 | Finish the sole dependency-aware Flow scheduler | TASK-1024, TASK-1036 | Flow executes compiled dependencies/gates without early starts and records every transition through the existing reducer. |
| TASK-1041 | M4 | Complete successful persisted lightweight Normal lifecycle | TASK-1036 | Normal records submission/invocation/receipt and restart correlation through the shared boundary without compiling a DAG. |
| TASK-1042 | M4 | Complete worker leases, bounded delegation and independent identities | TASK-1040 | Depth/lease/expiry/SoD limits are executable; parent/child identity and effects remain bounded through restart. |
| TASK-1043 | M4 | Complete durable gates, cancellation, bounded retries and compensation hooks | TASK-1040 | Gate deny/timeout/revoke, cancel, retry exhaustion and compensation paths persist and cannot silently skip required decisions. |
| TASK-1044 | M4 | Prove restart, checkpoint and replay across runtime lifecycles | TASK-1041, TASK-1042, TASK-1043 | Interrupted Normal/Flow reconstruct identical decisions/evidence and cannot reset attempts, usage, grants or review binding. |
| TASK-1045 | M4 | Prove request/evidence/planning-to-execution handoff end to end | TASK-1044, TASK-1021, TASK-1023 | A bounded grounded request yields linked spec/plan/graph and authorized execution evidence without chat-only state or bypass. |
| TASK-1050 | M5 | Attach context and budget mediation to actual invocations | TASK-1045 | Reserve/retrieve/package/cache/enforce/execute/usage/reconcile runs on all accepted invocation paths. |
| TASK-1051 | M5 | Persist reservations and authenticated usage through concurrency/recovery | TASK-1050 | Concurrent processes/restart cannot overspend/reset reservations; unknown usage fails safely and is never presented as billed. |
| TASK-1052 | M5 | Verify deterministic protected context, cache eligibility and exact model policy | TASK-1050 | Protected/stale/over-budget/unavailable-model cases fail correctly; hashes/keys are reproducible and actual savings are labelled honestly. |
| TASK-1053 | M5 | Integrate real run/budget/evidence projections and controlled proposals | TASK-1051, TASK-1052 | Views reproduce accepted run state; proposals bind evidence/owner/expiry/rollback and cannot self-apply. |
| TASK-1054 | M5 | Authenticate persisted lifecycle history and one-time activation decisions | TASK-1036, TASK-1023 | Forged prior state/history, replay or digest mismatch cannot load/activate a skill; revoked/quarantined content stays unavailable. |
| TASK-1055 | M5 | Close adaptation approval, path, rollback and permission findings | TASK-1054 | Exact-proposal decisions, resolved target containment, complete staged-write recovery and deny-default tool policies pass failure injection. |
| TASK-1056 | M5 | Connect trusted catalog resolution to supported runtime loading | TASK-1054, TASK-1055 | Only compatible active approved content is resolved/loaded; source/catalog/projection divergence denies selection. |
| TASK-1060 | M6 | Close genuine remaining legacy and research-scope obligations | TASK-1003, TASK-1045, TASK-1053, TASK-1056 | Every source obligation has implementation evidence or accepted duplicate/retired/outside-scope decision; any real gap becomes a task before closure. |
| TASK-1061 | M6 | Reconcile planning history, identifiers, supersession and verification records | TASK-1060 | Current records reconstruct requirements/tasks/decisions/evidence independently of chat; old statuses and reused IDs have exact links. |
| TASK-1062 | M6 | Verify fresh-checkout setup, CLI docs, mirrors and website applicability | TASK-1013, TASK-1036, TASK-1056 | Documented install/commands work; GitHub credentials are not a core prerequisite; optional website scope is explicitly resolved. |
| TASK-1063 | M6 | Run complete candidate verification, security and regression checks | TASK-1061, TASK-1062, TASK-1044, TASK-1053 | All applicable local/host/legacy/onboarding/eval checks pass on pinned candidate; no applicable skips, ignored failures or leaked data remain. |
| TASK-1064 | M6 | Obtain independent exact-candidate review and remediate findings | TASK-1063, TASK-1005 | Independent reviewer attributes findings/decisions to the exact candidate and all blocking findings are fixed and reverified. |
| TASK-1065 | M6 | Audit final requirement coverage and publish completion evidence | TASK-1064 | Every accepted obligation has final-SHA implementation/test/review links; no unresolved in-scope rows or unreviewed exclusions remain. |
| TASK-1070 | M7 | Refresh remote main and satisfy protected integration requirements | TASK-1065, TASK-1002 | Remote changes and protections are reread; divergence is integrated/revalidated; no force push or protection bypass is used. |
| TASK-1071 | M7 | Prepare traceable commits and integrate the reviewed candidate | TASK-1070 | Reviewed staging set and source history are integrated via the required protected branch path; review matches resulting content. |
| TASK-1072 | M7 | Verify the exact resulting main revision | TASK-1071 | Required post-integration main checks and smoke tests pass; any merge difference receives affected revalidation. |
| TASK-1073 | M7 | Publish main to the confirmed repository | TASK-1072 | Ordinary push or protected reviewed merge succeeds to Albadry-Esmat/AI-Workflow main with no bypass. |
| TASK-1074 | M7 | Verify remote readback and close the active goal | TASK-1073 | Remote main SHA equals accepted validated revision; final manifests and worktree state are recorded before completion. |

### Dependency and execution rules

The main dependency sequence is:

`preservation/scope → green local baseline → compatible planning → verified host boundary → Normal/Flow execution → runtime integrations → complete review → main validation → push/readback`.

Within each milestone, independent investigations/tests may proceed alongside one another, with separate file ownership and serialized shared updates if delegation is later used. No parallel agent work is assumed by this plan. Security-sensitive runtime/grant/event changes have one integration owner, followed by a separate review pass.

Real gaps found while reconciling old work are added under the owning milestone. The milestone cannot close while a reconciliation item merely points to “do later.” No cycle is broken by dropping a real dependency; revise the design and regenerate the task graph instead.

The generated task graph has **48 tasks**, no unresolved task references and no cycles. Its requirement map covers **12 delivery requirements plus all 45 active feature requirements/success criteria**. The effort-weighted dependency path is recorded in the ledger; its points are not a calendar estimate.

## 7. How the hardest parts will be solved

### Actual host authorization

First make a bounded technical decision for one supported host. The existing OpenCode plugin is deny-only, and the historical direct-CLI initialization failure permitted a write. A canary or launch preflight alone cannot repair that.

The host-boundary slice must prove that every AIW-governed final tool call requires a current scoped grant and that missing/failed enforcement prevents effects. Evaluate a managed host with mandatory final-tool mediation and operating-system effect confinement. If its loader cannot fail closed, use a host/runtime change or a different verified interposition strategy; do not mark the existing unsafe behavior as passing.

Unmanaged standalone CLIs outside AIW must be clearly identified and unable to claim AIW-governed status. This is permitted by FR-011, but it does not excuse a bypass inside the supported execution path. Any narrower acceptance profile must explicitly satisfy the existing requirements or receive an owner-reviewed specification change.

Use local disposable hosts, fixture providers and temporary signing material for acceptance engineering. Production identity/provider activation is a distinct operation. Test file, command, network, subprocess, MCP, dynamic tool, symlink and alternate-configuration routes against real effects, not only returned denial strings.

### One-time authorization and uncertain effects

Use the existing reducer, broker and protected-state contracts. Persist a bound intent/consumption record before effect, derive a normalized capability decision, and append a receipt linked to immutable evidence. A crash after an external effect must enter an explicit uncertain/reconciliation state; it must not silently retry and duplicate the effect.

Prove cross-process one-time consumption, journal concurrency, integrity, replay and crash-window recovery. Never describe separate ledger and event writes as an atomic external transaction without evidence of the actual guarantees.

### Pipeline/compiler compatibility and planning readiness

Share resolution rules for portable skill folders, pipeline role documents and declared placeholders. A placeholder may remain non-executable only with its declared reason and a valid scope disposition. Validate every supported definition and every role resolution; retain path/symlink containment. Conditions remain non-executing data in planning, while execution uses a deterministic constrained interpreter with typed bindings and no arbitrary code evaluation.

Bind repository evidence to the exact plan revision and subject. Reject structural errors before traversing invalid nested values. Include dependency/ownership/producer/acceptance/policy checks in the public plan readiness result, or expose an explicitly partial result that cannot be mistaken for final readiness.

### Efficiency, skills and controlled changes

Attach reserve/package/cache/enforce/reconcile to the same actual invocation path. Make reservations survive relevant interruptions and prevent cross-process overspend; keep estimated, measured and provider-reported usage distinct.

Use one canonical catalog with validated generated projections. Resolve Spec Kit namespace ownership explicitly rather than hiding ten extra directories. Trust lifecycle history and verify exact one-time decisions at actual loading/activation boundaries. Fix proposal target containment, complete write-set staging/rollback, and explicit tool permissions before an adaptation writer is reachable. Recommendations remain recommendations; unattended activation is not required by the current specifications.

### Old roadmap and product-policy reconciliation

Read old task acceptance criteria, not just titles. Some open records already have implemented declarations; others promise behavior the runtime never executed. Map each to current code and tests, and implement any remaining accepted obligation. Hosted-GitHub-specific product tasks conflict with the current constitution and need explicit retirement/redesign decisions rather than reactivation by an old branch merge.

Routing and token-budget freeze claims also require a current evidence decision. Preserve old observations; do not invent a successful historical gate. Record a new approved migration/baseline when changing the authority, then prove parity and update projections. The source distribution destination remains independent from product runtime authority.

## 8. Verification and acceptance

### Every meaningful change

Run targeted behavioral/regression checks for its actual risk. For boundary, concurrency, replay, recovery and mutation changes, use adversarial and fault-injection cases. Documentation-only updates need link/content checks, not tests that merely mirror wording. Refresh Graphify after code changes.

### Each milestone

Capture exact command, source/tree identity, environment/prerequisites, pass/fail/skip counts and evidence location. Component tests, host effect tests, integration acceptance and independent review remain separate evidence types. Track unexpected changes to source/runtime state.

### Final candidate

- Required skill/schema/version/catalog/runtime/MCP/projection checks all pass.
- Compiler coverage accounts for all 25 current pipeline definitions and any newly accepted definitions.
- Full local validation and preflight run to completion from an isolated reproducible workspace.
- Full active Feature 001–004 suites pass; mandatory installed-host scenarios actually execute.
- Normal and Flow perform successful bounded work, then restart/replay with the same ledger, grants, receipts, budgets and evidence.
- Denial, invalid approval, wrong identity/revision/scope/model, expiry, replay, concurrency and failure injection behave correctly before effects or reconcile uncertain outcomes.
- Applicable legacy kernel/governance/onboarding/evaluation suites pass, with any changed expectations justified by supported behavior.
- Secret and dependency/security checks cover the exact files/dependencies to publish. No unreviewed ignored data enters source history.
- Fresh-checkout setup and documented CLI smoke tests pass without a GitHub account/token as a product prerequisite.
- Documentation/mirrors agree with actual permissions, supported routes, counts and limitations.
- Every accepted requirement/task/finding has closure evidence; independent review is bound to the final candidate SHA.

Unsupported production deployment/monitoring checks receive a documented applicability decision consistent with the source-only goal. An applicable runtime test cannot be relabeled irrelevant merely because it fails or needs setup.

## 9. Integration and push protocol

1. Confirm the destination, inspect remote refs/protection and compare remote main with the preserved local base. Add remote-only work to the register.
2. Prepare traceable commits from the curated integration workspace; retain meaningful history and recovery refs. Review the exact staging set, including deletions and generated projections.
3. Reconcile stale merge/development policy with the current GitHub-independent constitution and this user-authorized main publishing goal. Keep local independent-review, no-blocking-defect and exact-SHA checks. Use a reviewed merge path if branch protection requires it; do not disable protection or force-push to avoid a failure.
4. If main changed, integrate its changes and rerun affected validation/review. Approval for an older SHA does not cover new code.
5. Integrate the accepted candidate into local `main`; run the final applicable main checks on that exact revision.
6. Push the ordinary main update to the confirmed destination. This is already the requested outcome; a generic repeated permission question is unnecessary. A real protection/authorization failure is reported with its exact cause and supported remedy.
7. Read back the remote main ref, compare its SHA with the validated local revision, inspect the final worktree state and record the release/completion manifest.

Completion is not claimed after a local commit alone, after a push command without readback, or while required review/verification remains open. Deploying the product is not automatically triggered by this source publishing plan.

## 10. Progress and resumption

The main goal is saved as active in this chat. Durable progress lives in this plan, the completion ledger and the existing feature verification/task records. Chat memory is not required to reconstruct scope, current task, blockers or evidence.

For every work session, report the milestone, tasks closed with evidence, newly found gaps, genuine blocker and next concrete action. Maintain a decision log; avoid repeated status messages that convey no change. The goal remains active until all section-1 conditions are met.

The first execution package is **M0 preservation/scope and M1 validation repairs**, with the host feasibility investigation prepared early. It produces a stable base for the harder runtime work and avoids another cycle of implementation on an unreviewable moving workspace.

## 11. Current risks and decisions

| Risk / decision | Treatment | Owner |
|---|---|---|
| Remote main is newer and an extra remote branch exists | Destination confirmed. Reconcile both remote deltas before integrating; refresh protected-branch rules and refs at publication. | Assistant. |
| Everything could include unlimited research | Inventory all concepts, then explicitly lock accepted scope; no silent exclusions. | User and assistant. |
| Host does not offer a fail-closed tool boundary | Resolve early through proof/ADR; change host/interposition if needed, preserve failed evidence. | Implementer, then independent reviewer. |
| Shared dirty source and ignored runtime state | Lossless preservation, isolated integration/testing and path-level reconciliation. | Assistant. |
| SC-006 historical sequence cannot be recreated | Explicit owner disposition or criterion amendment; no retroactive pass. | Specification owner. |
| Frozen routing/migration evidence is absent | Record current state and approved new migration criteria; retain historical unknowns. | Policy/specification owner. |
| Ordinary direct-main policy conflicts with desired final publication | Reconcile source integration policy and protected-branch path explicitly; preserve review and no-bypass controls. | Repository owner with assistant implementation. |
| Independent reviewer availability | Prepare exact reproducible candidate and evidence first; independent approval remains required where applicable. | Review owner. |
| Full legacy review reveals more genuine gaps | Add traceable tasks; no in-scope deferral disguised as completion. | Assistant. |

No artificial finish date or readiness percentage is promised. Progress is measured by verified obligations closed and milestone exit checks satisfied.
