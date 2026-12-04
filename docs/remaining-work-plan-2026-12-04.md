# Remaining work and phased delivery plan

**Date:** 2026-12-04  
**Original baseline:** local `main`, `929ab8d69842016cdeaf5e375cbe93b3475984a4`

**Current refresh:** `c138273c7cb2553aa440b74c92db054977f4eab5` on `completion/m0-scope-reconciliation`
**Status:** planning baseline updated; milestones remain open until their exit gates are met.

## 1. Outcome and scope

Finish accepted current-product work, account for every historical task and research proposal, and
accept a reproducible release candidate. Do not mistake local component completion for runtime or
release acceptance. Research expansion is listed separately and requires an explicit scope decision.

Use the existing [completion ledger](../specs/PROJECT-COMPLETION-LEDGER.json) and
[completion plan](../specs/PROJECT-COMPLETION-PLAN.md), not a second task authority. This document is
a dated planning proposal. It neither overwrites their recorded statuses nor authorizes external actions.
The [inventory](remaining-work-inventory-2026-12-04.md) supplies the detailed source register.

### Recorded baseline

| Register | Recorded state | Interpretation |
|---|---|---|
| Delivery tasks | 48: 31 pending, 5 in progress, 12 locally verified | 36 unfinished delivery tasks; all 12 local verifications still await final-candidate acceptance |
| Active feature tasks | 64: 54 checked, 10 unchecked | The ten are mapped below; checked does not prove integration acceptance |
| Imported obligations | 555, all `needs_verification` | Includes the prior 443 plus 43 deferred efficiency rows, 53 historical readiness rows and 16 reviewer-owned criteria; NOT 555 distinct missing implementations |
| Legacy root tasks | 49: 22 open, 27 marked complete | Reconcile implementation/evidence rather than blindly rebuild |
| Legacy feature rows | 98: 97 pending, 1 open | Considerable overlap with root tasks and implemented skills |
| Enhancement roadmap rows | 44: 16 not marked complete, 28 complete | IDs collide with other documents; namespace by source |
| Efficiency research task rows | 43 | Individually imported and explicitly deferred by user until M0–M7 are green; not completed/deleted |
| Historical readiness checklist | 53 failed/needs-review rows | Individually imported with historical status preserved; re-evaluate applicability |
| Reviewer-owned requirements checklist | 16 unchecked criteria | Individually imported; reviewer evaluates requirements quality, not implementation completion |

Counts overlap. They must not be added into a claimed total of unique remaining implementations.

### Important corrections to older plans

- Current checkout is clean `main`, not the old dirty integration branch. Both registered sibling
  worktrees are detached at the same baseline SHA. Inventory any ignored/untracked material separately
  before changing or removing them; do not recreate or discard historical work automatically.
- Local `main` already includes the reconciliation checkpoint. Historical statements that no source
  integration occurred are not current facts. Remote publication/branch protection was not refreshed
  during this planning pass; publication tasks require verification, not an assumed missing push.
- All 25 pipeline definitions currently compile. The previous answer's suggestion that Feature 002
  still has unresolved `architecture-reviewer`/`ml-specialist` references was stale: roles resolve
  explicitly, and `ml-specialist` is a declared non-executable placeholder.
- M1 is recorded locally verified, but the December environment exposed prerequisite/discovery failures
  and a check-mode defect. Preserve the old evidence and add a current regression package.
- The immutable-source broker, protected reservation, journal recovery and read reconciliation exist.
  Do not implement them again; finish their remaining supported-host/effect integration and acceptance.

## 2. Immediate regression package

These labels identify proposed follow-ups, not newly registered TASK IDs. Attach them to the existing
owning tasks during ledger reconciliation. All need targeted tests, review and applicable docs.

| Label | Work | Requirement / existing owner tasks | Acceptance |
|---|---|---|---|
| AUD-01 | Declare and verify ripgrep as a planning prerequisite | CMP-REQ-003; TASK-1015, TASK-1021 | Fresh setup/diagnostics identify missing `rg`; evidence-collector tests run without an accidental host dependency |
| AUD-02 | Investigate installed OpenCode discovery-command failure | CMP-REQ-003, CMP-REQ-009; TASK-1015, TASK-1062 | Preserve stderr/version evidence; distinguish missing/incompatible runtime, project config failure and discovery regression; applicable parity test passes |
| AUD-03 | Make website `--check` genuinely read-only and failure-propagating | CMP-REQ-003, CMP-REQ-009; TASK-1013, TASK-1062 | Stale fixture returns nonzero with byte-identical inputs; fresh fixture returns zero; patcher errors cannot be swallowed |
| AUD-04 | Define consistent validation entry points | CMP-REQ-003; TASK-1014, TASK-1062 | CLI/npm/Make names declare their scope; authoritative full entry point includes component/contracts/governance checks and propagates each failure |
| AUD-05 | Repair portable documentation links and checker behavior | CMP-REQ-009; TASK-1061, TASK-1062 | Relative links resolve from a fresh checkout; valid angle-bracket links parse; real missing targets still fail |
| AUD-06 | Align capability/count/permission/setup claims with implementation | CMP-REQ-009; TASK-1023, TASK-1062 | Docs distinguish blocked, prototype and supported operations; validated counts and documented tool requirements agree |
| AUD-07 | Refresh stale task mirrors, history and source-line mappings | CMP-REQ-002; TASK-1003, TASK-1061 | No mirror presents 12 locally verified tasks as new implementation; retained source IDs resolve without collisions |
| AUD-08 | Record fresh exact-revision acceptance baseline | CMP-REQ-003, CMP-REQ-011; TASK-1015, TASK-1063 | All applicable checks execute; command/environment/SHA/pass/fail/skip evidence is retained; optional skips are not runtime acceptance |

**Observed checks from the preceding read-only project analysis:** skill validation 226 pass; execution
contracts 57 pass; component tests 228 pass / 1 fail / 7 skip; Python SLO tests 4 pass; governance policies
7 pass; runtime parity 11 pass / 1 fail; documentation-link check fails. The component failure is
`spawnSync rg ENOENT`; the parity failure is that the installed discovery command could not run.
These are environment-specific observations, not replacements for the historical November evidence.
The website check-mode mutation was reproduced in an isolated copy.

### Current completion-session reconciliation (2026-12-04)

- The owner selected **current product scope first**. R1–R5 are explicitly deferred until M0–M7 are
  complete and green; deferral does not remove their source records. This resolves TASK-1000's scope
  question and is recorded in `specs/PROJECT-COMPLETION-LEDGER.json#scope_inputs`.
- Remote `main` is `c138273c7cb2553aa440b74c92db054977f4eab5` (PR #60). Two preserved sibling worktrees
  are both clean and detached at `929ab8d69842016cdeaf5e375cbe93b3475984a4`; neither was modified or
  removed. The only remote branch besides `main` was `docs/remaining-work-phased-plan`, the merged PR #60
  head. After verifying its exact SHA and merged PR state, the local and remote merged branch refs were
  deleted; the remote now has only `main`.
- Issue #50 was triaged and kept open: PRs #51/#52 merged, but the original A0/W0 one-shot authorities
  expired and no current witness completion was found. It must not be closed or acted on without fresh
  owner authorization and successful witness evidence.
- M1 AUD-01–AUD-05 repairs are committed on `completion/m1-audit-regressions`. A fresh linked
  worktree at `4a50ae8f79a98c26a72c729397c482d7d583686e` was set up with isolated `HOME` and
  Python 3.11.16; `make validate` and `make preflight` both passed there. The primary checkout also
  passed the full local acceptance set. M1 is locally green; PR review/integration remains pending.
- M1 evidence at that revision: skill validation 226/0; runtime parity 13/0; canonical JSON clean;
  website mirror 192 files clean; Markdown links 130 files clean; `make test-components` 241 passed,
  0 failed, 7 explicit skips; full `make validate` passed; `make preflight` passed with no remote
  operations. Stale and malformed website fixtures both failed without mutation; fresh fixture passed.
- The fresh setup uses an isolated temporary HOME to prevent user-level CLI installation and uses
  Python 3.11.16 explicitly because the system `python3` is 3.9.6, outside the declared range.
  These are historical M1 validation results at that exact revision; current stacked validation must
  be rerun after the latest M0 reconciliation merge.
- M0 PR #61 is open at `e8afd665aa9ea93c2b511b3f9c89e30071870354`; M1 PR #62 is stacked on it.
  Neither PR merge nor final candidate acceptance is inferred.
- TASK-1005 remains pending owner response. The historical SC-006 ordering conflict is documented as
  missed, not passed; the prospective exception/amendment proposal has no owner approval. Historical
  routing-freeze claims remain unverified, and protected-branch policy has not been independently
  confirmed.

## 3. Delivery phases

Retain M0–M7 identifiers for continuity. No milestone is closed here. Lower-risk preparation may run
alongside later feasibility work; acceptance cannot skip dependencies.

### Phase 0 / M0 — Reconcile scope, evidence and current state

**Lead:** planner. **Support:** analyzer, impact-analyzer, documenter; owner decisions where required.

| Task | Remaining work | Done when |
|---|---|---|
| TASK-1000 | Lock current-product scope versus research expansion and intended release outcome | Accepted scope and each explicit deferral have an owner decision |
| TASK-1002 | Refresh local/remote branch-content dispositions against current main | Existing integrations are recognized; no delta is silently lost or replayed |
| TASK-1003 | Reconcile the full namespaced obligation register and newly discovered records | Every source item has a source-qualified ID, owner, phase and evidence/disposition target |
| TASK-1005 | Resolve SC-006 historical ordering, routing-freeze and integration-policy decisions | Authorized owners record current dispositions without inventing historical compliance |

**Revalidate, do not rebuild:** TASK-1001 preservation and TASK-1004 isolated integration/review targets.
Current worktrees must be inspected afresh; old paths and old dirty-state descriptions are not proof.

The ledger now preserves all 443 existing records and separately imports the 43 efficiency tasks, 53
historical readiness rows and 16 reviewer-owned criteria (555 total). It enumerates 23 repeated displayed
IDs under source-qualified keys and links the 18 master-roadmap TASK-0049–0066 rows to their phase
records. These controls prevent identifier conflation and unexplained omission; they do **not** settle
the remaining evidence-backed dispositions. All 555 records remain visibly `needs_verification`; the 43
R1–R5 items are deferred by the user's explicit current-product-first scope decision. Do not silently
approve old GitHub-runtime or database proposals. TASK-1003 remains `in_progress`, not accepted; the
ledger import and validator checks do not complete its outstanding evidence-backed dispositions or
acceptance gate.

**Exit gate:** complete register and agreed scope; recoverable baseline; no unexplained omissions.

### Phase 1 / M1 — Restore reproducible green local verification

**Lead:** builder. **Independent checks:** tester/test-generator and reviewer. **Docs:** doc-maintainer.

Revalidate these six locally verified tasks:

| Task | Scope |
|---|---|
| TASK-1010 | Portable/integration namespace and discovery ownership |
| TASK-1011 | Skill versions and credential-guidance validation |
| TASK-1012 | Registered valid/invalid contract fixtures |
| TASK-1013 | Canonical JSON and generated website/runtime/MCP mirrors |
| TASK-1014 | Component-suite wiring and verification command scope |
| TASK-1015 | Full isolated baseline, including later constituents previously hidden by early failure |

Execute AUD-01–AUD-05 and establish AUD-08 evidence. Plan AUD-06/AUD-07 here and finish them across
M2/M6. Keep tests isolated from shared user configuration, credentials and operational state.

**Exit gate:** locally satisfied at `4a50ae8f79a98c26a72c729397c482d7d583686e` with a supported fresh
setup and authoritative validation; M1 branch PR/integration remains open. Read-only checks make no
writes; seven unavailable/opt-in host tests remain disclosed rather than counted as passes.

### Phase 2 / M2 — One routing authority and trustworthy planning handoff

**Lead:** architect and builder. **Review:** reviewer, security-specialist, gatekeeper.

| Task | Remaining work | Done when |
|---|---|---|
| TASK-1023 | Establish one catalog/routing authority and validated projections | Approved migration preserves intent/risk semantics; primary/root/config/docs projections agree; unknown and ambiguous routing behaves explicitly |

**Revalidate:** TASK-1020 resolver/roles/placeholders, TASK-1021 evidence/readiness validation,
TASK-1022 diagnostics/governance protection, TASK-1024 typed workflow bridge.

Prepare the ten historical phase-9 review-planning tasks for disposition: actual role dispatch,
bounded challenges, deterministic validation, change requests, contract freeze and decision logs.
Creating another skill is not needed merely because a pipeline role is not a global skill.
Gate-count reduction must not remove mandatory authorization.

**Exit gate:** all supported definitions compile with typed provenance; bad/stale/cyclic/unowned plans
reject; planning artifacts alone cannot authorize execution.

### Phase 3 / M3 — Accept one real host boundary

**Lead:** builder with security-specialist. **Validation:** tester/test-generator and separate reviewer.
Use existing control-plane seams; consider specialist confinement assistance only if expertise is missing.

| Task | Recorded status | Remaining work |
|---|---|---|
| TASK-1030 | in_progress | Finish selected-host enforcement design and mandatory mediation proof |
| TASK-1031 | in_progress | Complete authenticated launcher/model transport and review-gated adapter registration |
| TASK-1032 | in_progress | Finish filesystem/process/network/dynamic-tool/subagent/resource/alternate-config effect matrix |
| TASK-1033 | in_progress | Finish host integration and acceptance of durable one-use grant/consumption lineage |
| TASK-1034 | in_progress | Complete receipts and uncertain-outcome protocols for every supported effect |
| TASK-1035 | pending | Execute full pinned-host allow/deny/expiry/replay/wrong-scope/no-effect acceptance matrix |
| TASK-1036 | pending | Connect supported entrypoints to the accepted seam; enforce blocked/unmanaged disposition elsewhere |

The read-only broker already has meaningful implementation. Extend and validate it rather than
calling all seven tasks unimplemented. Unsupported arbitrary effects stay denied.

**Engineering dependency refinement:** finish an internal authenticated candidate first, exercise
effect limits and durable outcomes, then obtain boundary acceptance before exposing a supported
registration. TASK-1031's title must not be interpreted as permission to activate before TASK-1035.
Likewise, isolated fixtures may test allow behavior; production allow paths require all mandatory
identity, approval, budget and usage safeguards, not just a successful read.

**Exit gate:** real independently observed effects match exact grants and receipts, including missing/
broken-plugin and crash cases; mandatory unknown usage/budget cases fail closed; no production
credential, provider, database or host-permission activation is implied.

### Phase 4 / M4 — Normal and Flow execution through the same authority

**Lead:** builder; architecture owner keeps a single dispatcher/reducer. **Tests:** tester/test-generator.

| Task | Remaining work |
|---|---|
| TASK-1040 | Sole dependency-aware Flow scheduler using the existing compiler/reducer |
| TASK-1041 | Successful persisted lightweight Normal Task lifecycle, without constructing a DAG |
| TASK-1042 | Durable worker leases, delegation-depth limits and independent identities |
| TASK-1043 | Durable gates, revoke/deny/timeout, cancellation, bounded retries and compensation hooks |
| TASK-1044 | Restart/checkpoint/replay retaining grants, usage, attempt limits, identity and evidence |
| TASK-1045 | Grounded request → spec → plan → task graph → authorized execution evidence |

**Exit gate:** successful bounded Normal/Flow scenarios plus adversarial dependency, gate, retry,
cancel, delegation and restart tests pass. Denied or merely planned work never becomes producer success.

### Phase 5 / M5 — Efficiency, operations and safe skill/configuration lifecycle

**Lead:** builder with architect. **Security:** security-specialist/reviewer. **Reliability:** sre.

| Task | Remaining work |
|---|---|
| TASK-1050 | Attach reserve/retrieve/package/cache/enforce/execute/usage/reconcile to real accepted invocations |
| TASK-1051 | Persist reservations and authenticate usage across processes/restarts; distinguish estimates from billing |
| TASK-1052 | Verify protected context, freshness, cache eligibility and exact fail-closed model selection |
| TASK-1053 | Integrate run/budget/evidence projections and bounded recommendation-only proposals |
| TASK-1054 | Authenticate lifecycle state/history and exact one-time activation decisions |
| TASK-1055 | Close proposal-approval binding, target containment, complete rollback and permission findings |
| TASK-1056 | Load only compatible, active, approved content through trusted catalog resolution |

Two preparation tracks are possible after the boundary/routing prerequisites: efficiency/usage and
lifecycle/security. Shared authority files require one integration owner and serialized updates.
This is a parallelization opportunity, not authorization to dispatch agents or activate a route.

**Exit gate:** accepted-path mediation cannot overspend/reset state; unknown usage never masquerades
as billed; forged/replayed lifecycle approval and escaping/partially applied mutations deny; projections
remain non-authoritative and proposals cannot self-apply.

### Phase 6 / M6 — Legacy closure, fresh-checkout acceptance and independent review

**Lead:** planner coordinates builder/documenter. **Acceptance:** independent reviewer and gatekeeper.

| Task | Remaining work |
|---|---|
| TASK-1060 | Close genuine accepted legacy/research obligations; disposition duplicates/retirements explicitly |
| TASK-1061 | Reconcile IDs, status mirrors, supersession, planning history and verification links |
| TASK-1062 | Verify fresh-checkout setup/CLI documentation, generated mirrors and optional website applicability |
| TASK-1063 | Full exact-candidate local, host, onboarding, evaluation, security and regression verification |
| TASK-1064 | Independent exact-candidate review, remediation and affected re-verification |
| TASK-1065 | Final requirement-to-code/test/review/evidence coverage and completion report |

Legacy triage starts in M0 and accepted work is scheduled in its owning earlier phase, not left as an
unbounded implementation bucket at the end. M6 checks coverage and closes evidence.

**Exit gate:** all accepted obligations have exact-candidate closure; the 12 local verifications have
been revalidated; the 16 reviewer-owned requirements criteria have legitimate dispositions; no
unresolved blocking findings, unexplained exclusions or applicable skipped acceptance tests remain.
Online advisory access is required for a real dependency vulnerability verdict; the offline lock
integrity scanner alone is insufficient. Optional deployment/service tests need explicit applicability.

### Phase 7 / M7 — Verify integration/publication rather than assume it is missing

**Lead:** deployer/documenter; repository owner and independent review as applicable.

| Task | Remaining verification / conditional action |
|---|---|
| TASK-1070 | Refresh intended remote main, source delta and current protection requirements |
| TASK-1071 | If needed, prepare traceable reviewed commits and integrate through the protected path |
| TASK-1072 | Validate the exact resulting main revision and affected merge changes |
| TASK-1073 | If an unpublished accepted delta exists and authorization applies, publish normally |
| TASK-1074 | Read back exact remote SHA; retain source/review/evidence manifests and final state |

This checkout is already on main with merged source work. Do not repeat old integrations or claim
remote publication is absent from stale November prose. This request plans work; it does not execute
commits, pushes, merges, infrastructure deployment or changes to protection.

**Exit gate:** accepted source identity and intended remote readback agree; no protection bypass.

## 4. Active feature task crosswalk

| Unchecked spec task | Delivery package |
|---|---|
| 001:T017 installed-host deny proof | M3, TASK-1030/1032/1035 |
| 001:T019 final allow-capable interposer | M3, TASK-1031/1036 |
| 001:T023 consumption/decision/receipt lineage | M3, TASK-1033/1034 |
| 001:T014 sole Flow scheduler | M4, TASK-1040 |
| 001:T033 successful Normal lifecycle | M4, TASK-1041 |
| 001:T034 complete quickstart/E2E | M4/M6, TASK-1044/1045/1063 |
| 001:T035 independent security review | M6, TASK-1064 |
| 003:T008 real mediation hooks | M5, TASK-1050/1051/1052 |
| 004:T005 accepted projection integration | M5, TASK-1053 |
| 004:T006 accepted proposal integration | M5, TASK-1053 |

Feature 002 has no unchecked task rows, but request-to-runtime acceptance still depends on M4/M6.
Feature 004:T008 is a completed self-review with unresolved findings, not independent acceptance.

## 5. Research and future-work phases

The inventory lists all 34 architecture research subsystems, all 43 efficiency-plan tasks and all
nine backlog entries. Inclusion in this list is not implementation approval. At M0 classify each as:
already covered by an existing task, missing accepted requirement, superseded/retired with reason,
or owner-approved future scope.

If approved, use these dependency-ordered expansion phases after the required foundations:

1. **R1 — Measurement and context contracts:** efficiency T-001–004, T-010–013, T-020–023,
   T-030–034; map existing implementations before adding code.
2. **R2 — Bounded output, caching and artifacts:** T-040–042, T-050–053, T-060–063;
   measure fidelity and authorization parity before claiming savings.
3. **R3 — Deliberation and project memory:** T-070–073, T-080, T-082–083; retain role isolation,
   source truth, provenance, expiry and bounded convergence.
4. **R4 — Trials and product extensions:** T-081, T-090–092; extra runtime adapters, diversity/
   execution-profile proposals, advisor/repository services, and backlog FEATURE-020–024
   after individual requirements/acceptance decisions.
5. **R5 — Measured optimization acceptance:** T-100–103; before/after benchmarks, local regression
   gates, provenance-correct views and operational runbook.

No automatic provider provisioning/authentication, autonomous merge/deploy, unrestricted skill
activation, database migration, or GitHub-dependent product workflow is added by this plan.

## 6. Critical path, effort and gates

```text
Scope + current-state reconciliation
  → reproducible local baseline
  → routing/planning contracts
  → authenticated confined host candidate + durable outcome protocols
  → complete boundary acceptance
  → shared Normal/Flow lifecycles
  → integrated budgets/context + trusted skill lifecycle
  → full candidate verification + independent review
  → applicable protected integration and exact remote readback
```

Existing ledger estimates assign **230 relative points** to the 36 pending/in-progress delivery tasks:
M0 16, M2 8, M3 58, M4 45, M5 47, M6 39, M7 17. These are full-task historical estimates, NOT a
remaining-hours forecast; in-progress work already has implementations. Revalidation, AUD follow-ups,
newly accepted legacy gaps and research expansion need estimation after scope reconciliation.
Team capacity is unspecified, and host-boundary confidence is low, so calendar commitments would be misleading.

For every task require: traced requirements; bounded scope and file ownership; passing targeted and
negative tests; review evidence; updated docs; exact source identity. Use the existing ledger DoD and
acceptance criteria, supplemented by the phase gates above. Never mark complete solely from prose.

### Decisions to resolve before implementation

- Current accepted product only, or inclusion of specific research/future proposals?
- Scope/disposition owner for SC-006, routing freeze and contradictory historical policies.
- Supported initial host/platform/effect profile, without weakening accepted requirements.
- Independent reviewer availability and the applicable release/publication authorization.

**Suggested first package:** M0 status/scope reconciliation plus M1 AUD-01–AUD-05, while preparing
the existing M3 host matrix. Review this roadmap before implementation; do not spawn a new broad
skill/agent catalog or resume blocked runtime execution merely because a plan exists.
