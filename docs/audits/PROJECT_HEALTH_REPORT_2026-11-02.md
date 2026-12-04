# AI Workflow: project health, branches, plans, and recovery report

**Historical baseline:** The findings below describe the 2 November audit. Implementation has since moved to the isolated completion branch. See [current progress](PROJECT_COMPLETION_PROGRESS.md), [the delivery plan](../../specs/PROJECT-COMPLETION-PLAN.md) and [host-boundary completion design](../control-plane-host-design.md) for repairs, remote reconciliation and remaining acceptance work. The old failures are retained as evidence, not current status claims.

**Assessment date:** 2 November 2026, Africa/Cairo.\
**Repository:** `repository root`\
**Current branch / committed revision:** `governance/w0-witness-chain-fix-20261001` / `0333081e8437ae23d5dd33e746034fcce61e1ee5`.\
**Verdict:** substantial local foundations exist, but the project is **not ready for successful governed end-to-end execution**. Local acceptance and repository validation are separate unfinished workstreams.

**Companion overview:** [Interactive project-health explainer](../../.archify/explainer-project-health-20261102-233000/project-health.html).

## 1. Why you are stuck

You have useful implementation, but there is no single reliable answer to “what version is finished?” The current working files, branch tips, preserved snapshots, old backlog, and readiness reports describe different stages of the project.

Five problems combine:

1. **Most newer implementation is uncommitted.** The active Feature 001 branch and the current governance branch point to the same old commit. The newer planning, efficiency, and operations implementation modules are absent even from the October preservation snapshots. Switching branches or comparing only commits hides the work you have actually done.
2. **Successful execution is deliberately unavailable.** The runtime has no registered host adapters, and the sole Flow scheduler is unfinished. The launcher blocks execution because the actual host authorization boundary has not passed acceptance.
3. **Passing component tests coexist with failing project checks.** Fresh component tests pass 127 cases, with two host tests skipped. Skill validation, runtime parity, contract validation, JSON formatting, website synchronization, and local preflight fail.
4. **The pipeline compiler disagrees with the existing reference validator.** Pipeline-specific reviewer roles and explicit placeholders are valid to one checker but unknown to the new compiler. The main full pipeline therefore cannot compile.
5. **The planning records have drifted.** Old feature folders still say everything is draft/pending, some roadmaps say complete, historical audits say implementation is not authorized, and current plans say local implementation is authorized. Several completed task IDs refer to different work in different records.

**Recommended focus:** preserve the latest local work, repair the local validation baseline and pipeline compiler, then finish the existing Feature 001 host boundary. After that, connect its scheduler and successful Normal Task lifecycle. New dashboards, agents, provider integrations, and additional plans will not resolve this bottleneck.

## 2. Scope and confidence

This assessment inventoried all **seven local branches**, all four registered worktree entries, both existing source workspaces, all four active specification/task sets, all 19 legacy feature plan folders, all 49 numbered root backlog tasks, the enhancement master roadmap and phases 1–8, the root production-readiness documents and phase-9 plan, the research/remediation plans, and current verification/audit records. It also inspected the implementation and validation entrypoints and ran the checks in section 7.

Graphify was queried first. Its returned subgraph was too narrow for the full audit; direct Git, planning, source, and test evidence supplied the remaining scope. There is no `graphify-out/wiki/index.md` in this workspace.

**Confidence is high** in the branch inventory, working-tree counts, current checklist counts, reproduced test results, and concrete source findings. **Historical only:** the installed-host fail-open experiment from 18 October; it was not rerun here. **Unverified:** live provider behavior, production trust, deployment readiness, online vulnerability status, and unseen remote repositories. No Git remotes or remote-tracking refs are configured, so “all branches” here means every branch available in this local repository.

This is a repository-wide health review with targeted source verification, not a claim that every line or every historical branch passed every test. The two review passes used `skills/pipelines/quick-review.json`; they do not satisfy Feature 001's formal T035 independent acceptance gate.

## 3. What exists and what works

| Area | Evidence-backed state | Practical meaning |
|---|---|---|
| CLI, schemas, skills, pipeline definitions | Existing Bash/Node/Python framework; 25 pipeline JSON definitions | A substantial local engineering framework exists. |
| Compiler and event reducer | Local contracts, dependency checks, deterministic replay and denial fixtures pass | Reuse these modules; do not create another engine. |
| Grants and policy | Local grant binding, expiry/replay, identity, scope, and denial tests pass | Useful authorization components; successful installed-host execution remains unaccepted. |
| Route containment | AIW launch/run/live/worker routes block before launching; loaded OpenCode hook denies tools | Current blocking is intentional containment, not a missing API key. |
| Recovery and evidence | Local signed/proof-bound replay, budget preservation, evidence subject/freshness checks | Component coverage exists; real-host usage and effect/event lineage are unfinished. |
| Planning intelligence | Local evidence collection, requirement validation and task-graph compilation | Usable foundations, with validation defects and pipeline compatibility gaps below. |
| Efficiency | Context builder, usage provenance, cache eligibility, hard/soft budget components | Local components exist; runtime hooks and durable cross-process budget state do not. |
| Operations/catalog | 123 registered catalog entries reconcile with local metadata; projections/proposals have tests | Registry consistency does not prove all discoverable skills are registered or trusted. |
| Model and gate declarations | Model validation passes; all 103 human-approval declarations explicitly prohibit timeout bypass | Declaration checks are healthy; they do not prove execution of those gates in a running engine. |
| Preserved sibling snapshot | Fresh temporary extraction passed 80/80 control-plane tests | The historical candidate remains reproducible, despite the old review directory being unusable. |

## 4. Branches and workspaces

### 4.1 Complete local branch inventory

The counts below compare committed history with `main`; they exclude all uncommitted files.

| Branch | SHA | Last commit date | Behind / ahead of main | Assessment |
|---|---|---|---:|---|
| `codex/001-execution-control-plane` | `0333081` | 2026-10-01 | 0 / 2 | Same commit as current; implementation lives in dirty sibling files. |
| `codex/001-snapshot-canonical-20261017` | `74ec11c` | 2026-10-17 | 0 / 3 | Preserves canonical October state; excludes later Features 002–004 code. |
| `codex/001-snapshot-sibling-20261017` | `f5dda3d` | 2026-10-17 | 0 / 3 | Preserves older sibling candidate; fresh extracted tests 80/80. |
| `governance/w0-bootstrap-20260930` | `01fcc73` | 2026-10-01 | 0 / 1 | Historical W0 witness alternative; diverges from current history. |
| `governance/w0-retry-20261001` | `755c9f8` | 2026-10-01 | 0 / 6 | Historical W0 retries; six commits not in current branch, two current commits not in it. |
| `governance/w0-witness-chain-fix-20261001` | `0333081` | 2026-10-01 | 0 / 2 | Current canonical workspace; newer implementation is in dirty working files. |
| `main` | `6d0911c` | 2026-09-30 | 0 / 0 | Older committed baseline; no Feature 001–004 implementation. |

The current governance branch and `codex/001-execution-control-plane` have **zero committed divergence**. Both are two commits ahead of `main`. The two October snapshot branches each add one preservation commit on that shared base; they are separate snapshots, not successive implementations. All seven refs were inspected for history and implementation-path presence; their complete test suites were not each executed.

The bootstrap and retry branches are historical alternatives. Their extra commits are primarily the old W0/source-governance work. Current local policy intentionally removes GitHub-dependent product operation. Blindly merging those older branches could reintroduce retired hosted workflows. Compare behavior and retain only specifically needed deltas.

### 4.2 Working files contain the real implementation

Counts were captured before creating this report and its explainer.

| Workspace | Tracked modifications | Tracked deletions | Untracked files | Interpretation |
|---|---:|---:|---:|---|
| Canonical `AI-Workflow` | 74 | 34 | 226 | 334 changed/untracked paths; mixes GitHub-independence changes, Spec Kit import, Features 001–004, shared policy/test updates, and website mirrors. |
| Sibling `AI-Workflow-001` | 13 | 0 | 143 | 156 changed/untracked paths; older Feature 001 candidate and provider/infrastructure material. |

The canonical tracked diff is **108 files, 1,131 insertions and 5,223 deletions**, before this report. That statistic excludes the 226 untracked files. Deletions include hosted workflows and retired GitHub skills; the amended constitution explains their intended direction. They must not automatically be treated as accidental loss.

Neither `main` nor either active branch tip contains `scripts/control-plane/agent-runtime.js`, the active Feature 001 task file, or the newer planning/efficiency/operations modules. The October snapshot commits contain the Feature 001 nucleus, but neither contains `scripts/planning/pipeline-compiler.js`, `scripts/efficiency/budget-manager.js`, or `scripts/operations/catalog-generator.js`.

**Implication:** the snapshot refs are recoverable historical copies, not backups of the latest implementation. In the four inspected Feature 001 subtrees, 19 canonical files have changed since its snapshot; additional files and Features 002–004 also postdate it. The corresponding sibling snapshot paths still match its working files.

### 4.3 Worktree health and safe reconciliation

| Registered worktree | Current state | Required treatment |
|---|---|---|
| Canonical project | Present, dirty, branch `governance/w0-witness-chain-fix-20261001` | Use as current implementation evidence; preserve its user changes. |
| `AI-Workflow-001` sibling | Present, dirty, branch `codex/001-execution-control-plane` | Retain as historical candidate/recovery source. |
| `/private/tmp/aiw-candidate-review-20261017` | Git marks it prunable: its gitdir no longer exists. Only residual `.claude` content remains; `git status` fails. | Recreate a pinned review checkout when needed; do not rely on the old “clean review checkout exists” claim. |
| `/private/tmp/aiw-supply-resolve.P8aL6U` | Detached `02e26bb…`, prunable, missing gitdir | Historical maintenance entry; no implementation conclusion drawn from it. |

A fresh disposable extraction of sibling snapshot `f5dda3d…` into `/tmp/aiw-health-sibling-snapshot-20261102` passed 80 tests using existing root Node dependencies. This is fresh reproduction evidence, not restoration of the registered review worktree or acceptance of its contents. Earlier verification records describe an inherited flaky forged-signature fixture in that snapshot; the current run passed without modifying it.

Shared implementation files must be compared individually:

| Subtree | Canonical files | Sibling files | Byte-identical shared | Different shared | Canonical-only / sibling-only |
|---|---:|---:|---:|---:|---:|
| `scripts/control-plane` | 19 | 16 | 10 | 6 | 3 / 0 |
| `tests/control-plane` | 27 | 19 | 12 | 7 | 8 / 0 |
| `config/execution-contracts` | 70 | 52 | 47 | 5 | 18 / 0 |
| `specs/001-execution-control-plane` | 12 | 9 | 0 | 7 | 5 / 2 |

The six differing shared control-plane modules are `agent-runtime.js`, `compiler.js`, `dispatcher.js`, `projections.js`, `recovery.js`, and `run-reducer.js`. Replacing the canonical folder with the sibling folder would discard newer hardening. Merging branch tips alone cannot integrate their uncommitted work.

## 5. Active plans: actual pending work

The current active authority is `specs/001-*` through `specs/004-*`, supported by their verification records and the implementation. `specs/TEMPLATE` is an unwired legacy template, not a second live execution record.

| Active feature | Checked tasks | Open tasks | Current meaning |
|---|---:|---:|---|
| 001 Execution Control Plane | 30 / 37 | 7 | Local foundations and denial paths implemented; successful runtime and full acceptance incomplete. |
| 002 Specification and Task Intelligence | 9 / 9 | 0 recorded | Local checklist complete, but compiler incompatibility and validator defects remain. “All checked” does not mean the full pipeline is usable. |
| 003 Context, Model and Efficiency | 9 / 10 | 1 | Local components implemented; runtime mediation unavailable. |
| 004 Catalog, Operations and Improvement | 6 / 8 | 2 | Local components and static self-review exist; accepted integrations and safe mutation remain incomplete. |
| **Total** | **54 / 64** | **10** | Counts only; tasks have unequal weight, so this is not a readiness percentage. |

### 5.1 Exact open-task register

| Task | What is pending | Blocker type | What closes it |
|---|---|---|---|
| 001 T017 | Installed-host deny/no-effect proof, including plugin failure/absence and all required routes | Engineering and host verification | Runtime-enforced fail-closed boundary; missing/invalid/stale/replayed grants and route matrix have no effects. |
| 001 T019 | One allow-capable final tool interposer | Depends on T017 | Registered, authenticated host adapter; exact scoped grant; one-time consumption; effect limits and receipts. |
| 001 T023 | Complete decision → consumption → effect → receipt event lineage | Engineering; depends on T019 | Durable consumption linkage and recovery for uncertain post-effect/journal failures. |
| 001 T014 | Sole dependency-aware Flow scheduler | Depends on boundary/event work and recovery | Compiled DAG runs through the same interposer; dependencies, gates, retry, cancellation and replay behave correctly. |
| 001 T033 | Successful persisted Normal Task lifecycle | Depends on T019/T023 | Correlated invocation, receipt and restart recovery without constructing a DAG. Current code proves denial only. |
| 001 T034 | Complete local quickstart/E2E evidence | Depends on preceding engineering | Required Flow and successful Normal scenarios run against the exact review snapshot. |
| 001 T035 | Independent security acceptance review | Independent reviewer, after stable implementation/T034 | Attributed review of exact source/evidence; unresolved acceptance-blocking findings closed. Current security checklist remains 16/16 unchecked. |
| 003 T008 | Runtime pre/post mediation hooks | Depends on accepted Feature 001 boundary | Runtime-integrated context/reserve/reconcile/usage evidence; tested durability/concurrency as required. |
| 004 T005 | Accepted read-only projection integration | Depends on accepted 001/003 contracts | Projection fidelity verified against actual accepted events/budgets. |
| 004 T006 | Accepted projection-to-proposal integration | Depends on accepted T005 | Evidence-bound, expiring, approval-required recommendations connected to accepted projections. |

**Critical path:** `T017 → T019/T023 → T014/T033 → T034 → T035`, followed by Feature 003 runtime integration and Feature 004 integration. Local preparation can overlap; acceptance cannot skip the dependencies.

### 5.2 Real decisions versus engineering work

| Item | Classification | Current action |
|---|---|---|
| Candidate copied before SC-006's required pre-adoption ordering | Historical acceptance exception | Preserve provenance; owner must explicitly disposition the missed temporal criterion. A new snapshot cannot change history. |
| Final host boundary and effect confinement | Engineering | Finish within Feature 001; do not solve by enabling broad permissions. |
| Independent acceptance review | Acceptance evidence | Arrange only once the exact source and E2E evidence are stable. This report is not a substitute. |
| Provider/production trust and external activation | Separate future operational scope | Remain inactive; unnecessary for current local component repair and planning. |
| GitHub token, hosted checks, branch protection | Superseded historical requirements for core operation | The current constitution requires GitHub-independent operation. These are not the reason local execution is blocked. |
| G0/P2 adaptive-router and token-budget cutover | Recorded historical rollout boundary | Execution-authority flags remain off; `token-budget.json` is still proposal-only. The named frozen-window manifest was absent, so closure/freshness could not be independently established. Keep this distinct from the authorized local 001–004 implementation. |

## 6. What is wrong: prioritized findings

### F01 — High: the real execution boundary is incomplete

`HOST_ADAPTERS` is an empty frozen registry. `dispatcher.js` exports grant issuance, Normal classification, and deny-only Normal invocation; it has no Flow scheduler. Successful governed invocation is unreachable. The loaded OpenCode hook denies calls, but the 18 October installed-host record documents a real temporary native write after plugin initialization failed. That historical failure was not rerun during this audit.

**Impact:** the product cannot safely complete the promised workflow. Current route blocks are justified. **Fix:** finish T017/T019/T023 before attempting scheduler or live enablement. Evidence: E01–E03.

### F02 — High: pipeline namespace/placeholder semantics are inconsistent

The old reference validator accepts names from `.agents/skills/` **or** the five pipeline-scoped role documents under `skills/pipelines/`. It also recognizes an explicit `config.placeholder` with a reason. The new `compilePipeline()` checks only `.agents/skills/<name>/SKILL.md`.

Therefore `full-pipeline.json` fails at `architecture-reviewer`, even though that role exists at `skills/pipelines/architecture-reviewer.md`. `data-ml-pipeline.json` fails at the explicitly reserved `ml-specialist` placeholder. Fresh result: **23/25 compile**. The component test explicitly expects these two failures, so its green result does not close the problem.

**Fix:** define and share resolution semantics for portable skills, pipeline roles, and non-dispatching placeholders; retain real-path containment and fail-closed unknown references. Check all five role documents, not just the first rejection. Replace the known-failure expectation with positive supported-definition coverage once resolved. Inventing replacement skills is not necessary to explain this defect. Evidence: E04–E06.

### F03 — High for delivery: imported Spec Kit skills break catalog validation

There are **133 skill directories but 123 index entries**. The ten additional directories are the imported `speckit-*` workflows. Each fails the standard 12-section keyword check; the count check also fails. This accounts for 11 of the skill validator's 13 failures.

**Fix:** decide whether Spec Kit workflows belong to the portable catalog or a separately validated integration namespace. Register/adapt them consistently, or validate their own manifest format explicitly. Do not merely weaken the counter or ignore failures without establishing discovery ownership. Evidence: E07.

### F04 — Medium: ordinary verification is incomplete and inconsistent

Additional reproduced failures:

- `ci-pipeline-generator`: index version `1.1.0`, file frontmatter `1.0.0`.
- Credential-guidance validator reports a missing safe-guidance marker in `scripts/health-check.sh`. This is a checker/content mismatch; no secret exposure was established.
- Execution contract registry includes `task-graph`, but its required `fixtures/invalid/task-graph.json` is missing. The planning folder has a differently named invalid fixture; the execution validator requires its own registered fixture path.
- `skills/registry.json` is not canonical JSON, so local preflight exits at its first check.
- Website mirror's only reported drift is `docs/changelog.md`.

**Fix:** correct these small integration inconsistencies, then rerun the affected checks. They are separate from the much larger host-boundary work. Evidence: E07–E09.

### F05 — Medium: evidence from a different source revision is accepted

`validatePlan()` checks evidence shape and expiry but never compares its `source_revision` with the plan's revision. A plan for revision `a…a` with fresh evidence for `b…b` returned `{ready:true, diagnostics:[]}` in a read-only reproduction.

**Impact:** a planning readiness decision can be grounded in a different source version. This is not a demonstrated runtime authorization bypass. **Fix:** bind evidence revision to the plan and define content/subject compatibility rules; reject mixed or stale revisions with typed diagnostics. Evidence: E10.

### F06 — Medium: malformed plans crash after schema validation

The same validator records schema errors but continues dereferencing invalid nested entries. `requirements:[null]` throws at line 40; missing/null `acceptance_criteria` throws at line 51.

**Fix:** return after structural failure or safely validate every nested entry before traversal. Add meaningful malformed-input cases. Also clarify that its `ready` result excludes DAG validation: a cyclic plan returns `ready:true` here, while the later graph compiler correctly rejects it. Evidence: E10.

### F07 — Medium: invalid receipts produce an accidental TypeError

After `validateReceipt(receipt)` fails, `makeReceipt()` reads `ajv.errors.map`. The compiled validator stores errors on `validateReceipt.errors`; `ajv.errors` is null in the reproduced path. Passing `adapterId:null` therefore throws an untyped TypeError instead of `RUNTIME_RECEIPT_INVALID`.

**Fix:** read the compiled validator's errors and retain a safe fallback. This does not enable execution but weakens diagnostics/recovery at a sensitive boundary. Evidence: E11.

### F08 — Medium: new authority files are absent from governance protection

`isGovernancePath()` uses the exact/prefix list in `config/control-plane.yml`. The list protects older policy scripts but omits `scripts/control-plane/`, `config/execution-contracts/`, and `.opencode/plugins/feature-001-boundary.js`. Read-only classification returned false for the runtime, broker, route registry, and hook.

**Fix:** protect the new authorization/state contracts and implementation, with explicit classification regressions. This is a governance coverage gap; no live exploit was established while routes remain blocked. Evidence: E12.

### F09 — Medium: default verification omits the new component suites

`make validate` runs older skill/governance/batch/onboarding suites, and `preflight-check.sh` runs a smaller local set. Neither contains the Node test command for control-plane, planning-intelligence, efficiency, and operations suites. Thus future green default validation would still not establish the newer implementation's regressions pass.

**Fix:** add a clear local verification target for Features 001–004 and include it in the authoritative check path. Keep installed-host integration opt-in and distinguish skips from acceptance. Evidence: E09/E13.

### F10 — Medium: preservation evidence no longer represents the current review target

The October snapshots remain valid Git objects, but canonical implementation advanced afterward. The registered temporary candidate review checkout has lost its gitdir. Current documents still describe it as clean and available.

**Fix:** preserve the current Git-visible work plus separately inventoried ignored state, define the inclusion/exclusion manifest, and generate a new exact review target before T034/T035. Do not clean/reset either dirty source workspace. Evidence: section 4 and E14.

### F11 — Medium: status documents and identifiers mislead work selection

Examples:

- All 19 legacy feature indexes still report draft, and all 114 feature status checkboxes are unchecked. Their 98 task rows report 97 pending and one open, despite many matching skills/pipeline definitions existing.
- Root task files mark TASK-0042/0045/0046/0047/0048 complete while early enhancement tables or feature copies still show pending.
- `TASK-0049` means pipeline-reference debt in one file and token-policy rollout in the enhancement roadmap.
- Legacy `FEATURE-001` is Step 7c fixes; active specification `001` is Execution Control Plane. These are different namespaces.
- The consolidation audit's opening verdict has 127 passes/2 skips, while its closing paragraph still has 124/1 and an intermediate table calls 004 T008 independent review open. Current Feature 004 records correctly mark T008 static self-review complete with unresolved findings.
- The July action plan says a GitHub token and pushing to `origin main` are required and that green doctor output means production-ready. Current constitution and this audit contradict that advice.

**Fix:** publish one current status index with explicit supersession links and namespaced identifiers. Retain old plans as historical evidence; do not mass-reopen already represented work or mark instruction-only features runtime-complete. Evidence: E15–E17 and appendices.

### F12 — Medium, activation-conditional: external skill/adaptation mutation is not ready

Feature 004's documented static self-review contains five unresolved findings: approval boolean lacks exact proposal/decision binding; mutation targets lack specified containment; rollback omits some described writes; generated permissions omit tool surfaces; caller-fabricated lifecycle state can return in-memory `active`.

**Impact today:** these are pure components/instruction workflows; no verified catalog/host activation path consumes them. **Fix before activation:** trusted persisted history, exact digest-bound one-time approval, contained targets, complete staged write/rollback, and explicit deny-default permissions. Do not equate completion of the review task with resolution of its findings. Evidence: E18.

### F13 — Medium: routing and product instructions still describe different systems

The current routing report counts **13 primary intent rows, 26 AGENTS rows, and 10 observer branches**, plus four second-stage task routes. It exits zero by design as a report-only observer; that is not consistency. Documentation quoting 10/24 rows or three routes is stale.

CLI help calls `run` a “Durable kernel run”; README describes end-to-end orchestration, while actual current routes block before runtime contact. Configuration still declares broad OpenCode `allow` while permission docs describe read-only/ask behavior. The root constitution also lists TypeScript/Jest conventions, whereas active implementation plans intentionally use CommonJS and Node's built-in test runner.

**Fix:** make the supported current profile explicit in entrypoint documentation and reconcile the canonical routing/migration and implementation conventions. Retain the recorded adaptive rollout boundary; do not activate flags just to make the docs match. Evidence: E01/E19.

### F14 — Low for core execution: website source is unavailable locally

`website/` has data/dependency remnants but no `package.json` or application source. `rebuild.sh` explicitly requires a separately supplied companion website. A website build cannot be verified from this repository state. The data mirror's changelog also drifts.

**Fix:** treat local data synchronization separately from optional companion-site work. Website source is not a dependency for closing Feature 001. No companion account, deployment or external repository was inspected. Evidence: E20.

## 7. Fresh verification results

These results were reproduced on 2 November, rather than copied from prior reports.

| Check | Result | Scope / limitation |
|---|---|---|
| Combined Node suites: control-plane, planning-intelligence, efficiency, operations | **127 pass, 0 fail, 2 skipped; 129 total** | Both skipped cases require explicit installed-host integration. Includes known pipeline-rejection expectations. |
| Sibling snapshot extracted from `f5dda3d…` | **80 pass, 0 fail** | Existing canonical dependencies supplied through `NODE_PATH`; historical snapshot, not current canonical. |
| `bash scripts/validate-skills.sh` | **FAIL: 212 pass, 13 fail** | Ten Spec Kit formats, skill count, CI skill version, credential guidance. |
| `bash scripts/validate-runtime-parity.sh` | **FAIL: 9 pass, 2 fail** | 123/133 skill count and discovery count mismatch; other reported parity checks pass. |
| `python3 scripts/canonical-json.py --check` | **FAIL** | `skills/registry.json` formatting. |
| `.venv/bin/python scripts/validate-execution-contracts.py` | **FAIL: 49 pass, 1 fail** | Missing invalid `task-graph` fixture. |
| `node scripts/validate-pipeline-references.js` | **PASS** | 25 definitions, 438 references, 94 unique names, 133 source skill folders, five pipeline roles. Different resolver semantics from compiler. |
| Inventory through `compilePipeline()` | **23 pass, 2 rejected** | `full-pipeline` role namespace; `data-ml` placeholder. |
| `.venv/bin/python scripts/validate-model-requirements.py` | **PASS** | 21 agent and four task declarations; exact inheritance/projection boundary checked. |
| `.venv/bin/python scripts/validate-pipeline-gates.py` | **PASS** | 103 human-approval declarations; 103 explicit bypass declarations. |
| `bash tests/test-specs-structure.sh` | **PASS** | Legacy template structure and unwired token-budget proposal only; does not validate implementation acceptance. |
| `bash scripts/sync-website-data.sh --check` | **FAIL: one file out of sync** | `docs/changelog.md` mirror. No mirror updates performed. |
| `bash scripts/preflight-check.sh` | **FAIL at first check** | Stops at canonical JSON. Later preflight steps were not run by this command. |
| `node scripts/check-routing-consistency.js` | **Reports divergence, exit 0** | Report-only observer, not enforcement. |
| `git diff --check` in both source workspaces | **PASS** | Tracked whitespace checks; not functionality. |

The full `make validate` sequence was not run: its first constituent already fails, and some legacy tests can mutate shared runtime state. The new suites use temporary fixtures. No installed-host effect test, production provider activation, package installation, deployment, merge, commit, or external mutation was performed. Runtime-parity validation did query local OpenCode discovery; that is not the opt-in effect/authorization matrix.

Representative commands, all from the canonical project root:

```bash
rtk node --test --test-reporter=spec tests/control-plane/*.test.js tests/planning-intelligence/*.test.js tests/efficiency/*.test.js tests/operations/*.test.js
rtk bash scripts/validate-skills.sh
rtk bash scripts/validate-runtime-parity.sh
rtk python3 scripts/canonical-json.py --check
rtk .venv/bin/python scripts/validate-execution-contracts.py
rtk node scripts/validate-pipeline-references.js
rtk .venv/bin/python scripts/validate-model-requirements.py
rtk .venv/bin/python scripts/validate-pipeline-gates.py
rtk bash tests/test-specs-structure.sh
rtk bash scripts/sync-website-data.sh --check
rtk bash scripts/preflight-check.sh
```

## 8. Plan inventory and disposition

### 8.1 Current implementation and consolidation plans

| Record | Assessment | Disposition |
|---|---|---|
| [specs/PLANNING-INDEX.md](../../specs/PLANNING-INDEX.md) | Correctly records 17 October local implementation authorization and order 001 → 002 → 003 → 004 | Current index; add this report's fresh blockers and link to current evidence on the next documentation pass. |
| Four `specs/00N-*/plan.md` and task/verification records | Closest to current code; 10 tasks explicitly open | Continue these plans. Add defects from this report instead of creating a competing mega-plan. |
| [docs/audits/FEATURE_001_CONSOLIDATION_PLAN.md](FEATURE_001_CONSOLIDATION_PLAN.md) | Useful integration map, but internally conflicting counts/status and stale review checkout claim | Retain as historical/consolidation evidence; reconcile to current exact snapshot. |
| [docs/audits/FEATURE_001_HOST_BOUNDARY_VERIFICATION.md](FEATURE_001_HOST_BOUNDARY_VERIFICATION.md) | Detailed 18 October host experiment | Preserve as dated evidence; fresh host changes require fresh verification. |
| [docs/audits/AI_WORKFLOW_EXECUTION_READINESS.md](AI_WORKFLOW_EXECUTION_READINESS.md) | 17 October planning-only baseline; says Features 002–004 are only planned and code only in sibling | Superseded for current implementation location/status; useful design rationale. |
| [specs/PLANNING-READINESS.md](../../specs/PLANNING-READINESS.md) | New banner explains historical 9 October baseline; lower text retains pre-authorization blockers | Read banner first; do not re-treat old implementation authorization as pending. |
| [docs/control-plane-migration.md](../control-plane-migration.md) | Maps existing assets to one new authority and preserves compatibility | Keep as migration design; update exact evidence when integration is reviewed. |
| `docs/spec-lifecycle-bridge.md` and `specs/TEMPLATE` | Explicit no automatic writer/cutover; planning graphs confer no runtime authority | Keep boundary; template existence is not execution-history integration. |

### 8.2 Research and historical implementation proposals

| Record | Assessment | Disposition |
|---|---|---|
| [docs/AI-WORKFLOW-ENGINE-REPORT.md](../AI-WORKFLOW-ENGINE-REPORT.md) | 1 October implementation map, predates route blocks and current modules | Historical baseline, not current runtime truth. |
| [docs/WORKFLOW-END-TO-END-ANALYSIS.md](../WORKFLOW-END-TO-END-ANALYSIS.md) | 13 October declarative full-flow explanation | Useful intended flow; does not establish a running engine. |
| [docs/autonomous-multi-model-architecture-gap-analysis.md](../autonomous-multi-model-architecture-gap-analysis.md) | Broad target spanning more roles, services and routing modes than current four local features | Research reference; current narrowed plans win. Do not implement every “BUILD NEW” row as present backlog. |
| [docs/token-context-memory-efficiency-audit.md](../token-context-memory-efficiency-audit.md) | Predates new efficiency components | Baseline; “not found” claims must be qualified by current Feature 003 code. |
| [docs/token-context-memory-efficiency-implementation-plan.md](../token-context-memory-efficiency-implementation-plan.md) | Still says DRAFT/not approved/no implementation permitted | Historical proposal consolidated into authorized Features 001/003; its runtime/cutover constraints remain distinct. |
| [docs/remediation-plan-routing-specs-tokens.md](../remediation-plan-routing-specs-tokens.md) | Historical G0-safe routing/spec/token proposal; says no `specs` directory although it now exists | Keep migration restrictions/proposal context, supersede obsolete present-state assertions. |
| `config/token-budget.json` | Explicitly proposal-only, unwired | Not the currently enforced live token authority. |
| [PROJECT_CONTEXT.md](../../PROJECT_CONTEXT.md) | Verified 22 September; says only `main`, older catalog counts, hosted operation | Historical starting-point document; current constitution and fresh local inventory take precedence. |
| [Production-Readiness-Action-Plan.md](../../Production-Readiness-Action-Plan.md) | July instructions require GitHub token/push; obsolete “green doctor means production-ready” claim | Archive/supersede as an operational guide. Do not follow its bulk add/push instructions on this dirty workspace. |
| [Production-Readiness-Checklist.md](../../Production-Readiness-Checklist.md) | July 105/139 score and 187-test/113-skill baseline | Historical assessment only; do not reuse its percentage or security passes. |
| [phase-9-v3.9.0-review-pipeline-optimization.md](../../phase-9-v3.9.0-review-pipeline-optimization.md) | Ten tasks TASK-0071–0080 still “planned”; reviewer files/schemas and pipeline phases already exist | Reconcile per artifact and runtime proof. Token/latency benefit targets are not fresh measured results. |
| [artifacts/TASK-0073-0079-implementation-specs.md](../../artifacts/TASK-0073-0079-implementation-specs.md) | Ignored implementation-design artifact for part of phase 9 | Supporting local design, not accepted implementation or a tracked source of current task status. |

### 8.3 Enhancement roadmaps

| Plan | Recorded state | Current interpretation |
|---|---|---|
| Master roadmap v2.1.0 → v3.0.0 | Strategic task/dependency/savings plan | Historical grouping, not current execution acceptance. |
| Phase 1 correctness | Six task rows complete, TASK-0042 pending | TASK-0042 root copy says complete; reconcile to local validation ownership. |
| Phase 2 export/governance | TASK-0045/0046 pending, TASK-0027 open | Root copies 0045/0046 say complete; hosted-specific steps need local-policy disposition. |
| Phase 3 bidirectional sync/metadata | TASK-0047/0048 pending | Root copies both say complete; stale summary. |
| Phase 4 token efficiency | Five task rows complete; delivery checklist still unchecked | Mostly declared instruction/config work; savings/E2E claims remain unproved here. |
| Phase 5 parallel execution | Five task rows complete; delivery checklist unchecked | Instruction contracts do not prove current durable runtime scheduling. |
| Phase 6 persistent state | Four task rows complete; delivery checklist unchecked | Snapshot/memory/webhook declarations need accepted executable integration. |
| Phase 7 intelligence/durability | Four task rows complete; delivery checklist unchecked | Current Flow scheduler and runtime boundary still incomplete; scope differs from declarative completion. |
| Phase 8 API caching/output control | Four task rows complete | Runtime API caching/batch savings are not established by these status rows. |

### 8.4 Legacy feature folders and backlog

All **19 numbered legacy feature folders** still report draft in their index. Their task tables contain **98 rows: 97 pending and one open**. All **114 status checkboxes** remain unchecked. These records are not a credible measure of current remaining work.

The table below inventories every legacy feature and gives its next disposition. Existing skill/config artifacts prove some delivery, not end-to-end runtime acceptance.

| Legacy feature | Recorded task rows | Assessment / next disposition |
|---|---:|---|
| [FEATURE-001-step7c-correctness-fixes](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 4 | Step 7c fixes represented by completed root TASK-0038–0041 and current planning instruction. Reconcile stale feature copy. |
| [FEATURE-002-ci-pipeline-hardening](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 2 | Root TASK-0042/0046 marked complete. Hosted CI ownership is retired; preserve locally runnable checks. |
| [FEATURE-003-planning-ux-improvements](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 2 | Root TASK-0043/0044 marked complete. Reconcile stale feature copy. |
| [FEATURE-004-work-item-export-evolution](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 2 | Root TASK-0045/0047 marked complete; external exports remain separate, currently bounded/retired as applicable. |
| [FEATURE-005-skill-governance-strengthening](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 2 | Quality-scoring policy exists; root TASK-0027 still open. Root metadata backfill TASK-0048 complete. Compare current governance before reimplementation. |
| [FEATURE-006-project-constitution](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 6 | Root CONSTITUTION and loader instructions exist; legacy six pending rows are stale as an artifact inventory. |
| [FEATURE-007-spec-artifact-on-disk](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 6 | Spec artifact instructions/schema exist; canonical execution-history writer/cutover remains unwired. |
| [FEATURE-008-converge-mode](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 5 | Converge mode declared in orchestrator; durable executed convergence not accepted. |
| [FEATURE-009-research-artifact](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 5 | Research skill and pipeline phase exist; legacy pending table is stale. |
| [FEATURE-010-cross-artifact-consistency-guard](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 6 | Cross-artifact consistency skill/pipeline entries exist; successful engine integration unaccepted. |
| [FEATURE-011-github-issues-export](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 6 | GitHub Issues export conflicts with current GitHub-independent product policy; retire or explicitly redesign outside core. |
| [FEATURE-012-clarify-skill](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 5 | Clarify skill and pipeline phase exist; reconcile legacy pending tasks. |
| [FEATURE-013-multi-agent-spec-debate](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 6 | Debate synthesizer and optional debate phases exist; do not duplicate them. |
| [FEATURE-014-requirements-traceability-matrix](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 7 | Traceability skill/schema/validators exist; runtime source-of-truth integration remains distinct. |
| [FEATURE-015-living-spec-drift-detection](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 6 | Drift skill/phase exists; hosted scheduled-action subtask conflicts with current policy. |
| [FEATURE-016-auto-parallel-task-dag](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 7 | Task-DAG skill and local graph compiler exist; actual Flow scheduler remains 001 T014. |
| [FEATURE-017-compliance-first-pipeline](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 7 | Compliance profiler/gate and compliance-first pipeline exist; stale deferred/draft record. |
| [FEATURE-018-token-cost-estimator](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 7 | Cost-estimator skill and pipeline phase exist; measured runtime cost enforcement still depends on 003/001. |
| [FEATURE-019-community-skill-registry](../remaining-work-inventory-2026-12-04.md#3-all-98-pending-open-legacy-feature-rows) | 7 | Old registry-client skill is deleted locally. Acquisition/activation stays restricted; reassess against Feature 004 and current policy. |

There are also 49 numbered top-level task records: **27 complete and 22 open**. They are listed in Appendix B with their exact recorded states. The two key cautions are (a) their statuses can lag code and roadmap copies, and (b) hosted GitHub tasks may now conflict with the amended constitution.

`work-items` content and generated artifacts are mostly ignored by Git. Their local availability is not portable project history. The current `.opencode/state` directory contains 1,057 files; they were inventoried by path/type only, not treated as proof of successful current execution or copied into this report.

## 9. Concrete recovery sequence

### Step 1 — Establish one preserved current baseline

Record the current canonical and sibling revisions, complete path inventories, content hashes, and the intended integration inclusion/exclusion manifest. Preserve ignored/runtime content separately with secret review. Create a fresh pinned review target when the integration scope is settled; keep the original source workspaces intact. The existing October snapshots are recovery sources, not the finished review target.

**Done when:** another reviewer can reconstruct the exact current candidate and distinguish canonical-only hardening, older sibling/provider material, GitHub retirement, and generated website copies. Any commit/merge/promotion follows the applicable owner decision; this audit does not perform those actions.

### Step 2 — Repair the small local verification failures

Resolve Spec Kit catalog ownership/format, CI skill version drift, credential-guidance assertion, missing invalid contract fixture, registry formatting, and changelog mirror drift. Add the four new component suites to the local authoritative verification path.

**Done when:** affected structural/contract/parity/mirror checks pass, and the component suites remain green. This still does not authorize execution.

### Step 3 — Repair planning/compiler correctness

Unify portable-skill, role-spec and placeholder resolution; bind evidence revisions; return typed diagnostics on malformed input; correct receipt error reporting; cover new authority paths with governance classification. Record these as bounded defects under the existing feature plans.

**Done when:** all supported 25 definitions compile or have an explicit intentional disposition; mismatch/malformed-input tests reject correctly; no expected-failure test masks a supported default pipeline failure.

### Step 4 — Finish T017/T019/T023 as one boundary slice

Select one installed-host path and require fail-closed behavior on missing/failed boundary initialization. Bind its real tool calls to authenticated identity, exact one-use grants, effect confinement and normalized durable consumption/outcome evidence. Define crash/append-failure reconciliation before permitting successful effects.

**Done when:** actual host allow/deny/expiry/replay/wrong scope/wrong identity/failure cases produce the required effects or verified no-effect outcomes. Keep other routes blocked or explicitly unmanaged. Do not treat a readiness canary or model self-report as authority.

### Step 5 — Complete the single Flow and lightweight Normal lifecycles

Extend the existing dispatcher and reducer; do not introduce another state authority. Flow gets dependency-aware scheduling; Normal gets successful receipt/restart behavior without a DAG. Both use the boundary from Step 4.

**Done when:** T014/T033 scenarios run and replay through the same runtime seam, including budgets, gates, retry/cancel and recovery.

### Step 6 — Close acceptance, then dependent integrations

Run T034 against a stable exact review target; obtain T035 independent review and SC-006 owner disposition. Then connect Feature 003 T008 and Feature 004 T005/T006. Keep the five Feature 004 mutation findings unresolved/blocked until specifically fixed and tested; any production activation remains its own decision.

**The next bounded work package should be Steps 1–3, followed by the Feature 001 boundary slice.** Rewriting every historical plan, adding more agents, enabling route flags, obtaining a GitHub token, or building a dashboard should not displace that sequence.

## 10. Source evidence index

| ID | Evidence | Source |
|---|---|---|
| E01 | Runtime registry and receipt/invocation seam | [scripts/control-plane/agent-runtime.js](../../scripts/control-plane/agent-runtime.js#L20); [scripts/control-plane/agent-runtime.js](../../scripts/control-plane/agent-runtime.js#L179) |
| E02 | Dispatcher, route block, and deny-only hook | [scripts/control-plane/dispatcher.js](../../scripts/control-plane/dispatcher.js#L93); [scripts/control-plane/route-policy.js](../../scripts/control-plane/route-policy.js#L43); [.opencode/plugins/feature-001-boundary.js](../../.opencode/plugins/feature-001-boundary.js#L18); [scripts/aiw-run.js](../../scripts/aiw-run.js#L64) |
| E03 | Host experiment and exact Feature 001 pending tasks | [specs/001-execution-control-plane/verification.md](../../specs/001-execution-control-plane/verification.md#L24); [specs/001-execution-control-plane/tasks.md](../../specs/001-execution-control-plane/tasks.md); [specs/001-execution-control-plane/checklists/security-readiness.md](../../specs/001-execution-control-plane/checklists/security-readiness.md) |
| E04 | New compiler accepts skill-folder namespace only | [scripts/planning/pipeline-compiler.js](../../scripts/planning/pipeline-compiler.js#L18) |
| E05 | Existing validator accepts pipeline roles and placeholders | [scripts/validate-pipeline-references.js](../../scripts/validate-pipeline-references.js#L18); [skills/pipelines/architecture-reviewer.md](../../skills/pipelines/architecture-reviewer.md#L1); [skills/pipelines/data-ml-pipeline.json](../../skills/pipelines/data-ml-pipeline.json#L59) |
| E06 | Default full-pipeline reference and test expecting rejection | [skills/pipelines/full-pipeline.json](../../skills/pipelines/full-pipeline.json#L294); [tests/planning-intelligence/planning-intelligence.test.js](../../tests/planning-intelligence/planning-intelligence.test.js#L124) |
| E07 | Skill checks, Spec Kit import and version source | [scripts/validate-skills.sh](../../scripts/validate-skills.sh#L100); [.specify/integrations/speckit.manifest.json](../../.specify/integrations/speckit.manifest.json); [.agents/skills/ci-pipeline-generator/SKILL.md](../../.agents/skills/ci-pipeline-generator/SKILL.md#L1); [skills/index.yaml](../../skills/index.yaml) |
| E08 | Execution fixture registry/validator | [config/execution-contracts/index.json](../../config/execution-contracts/index.json#L34); [scripts/validate-execution-contracts.py](../../scripts/validate-execution-contracts.py#L64); [config/planning-contracts/fixtures/invalid-task-graph.json](../../config/planning-contracts/fixtures/invalid-task-graph.json) |
| E09 | Preflight and canonical JSON | [scripts/preflight-check.sh](../../scripts/preflight-check.sh#L14); [scripts/canonical-json.py](../../scripts/canonical-json.py); [skills/registry.json](../../skills/registry.json) |
| E10 | Plan schema and evidence validation | [scripts/planning/requirement-validator.js](../../scripts/planning/requirement-validator.js#L20); [scripts/planning/requirement-validator.js](../../scripts/planning/requirement-validator.js#L28); [scripts/planning/requirement-validator.js](../../scripts/planning/requirement-validator.js#L39) |
| E11 | Incorrect compiled-validator error source | [scripts/control-plane/agent-runtime.js](../../scripts/control-plane/agent-runtime.js#L143) |
| E12 | Governance protected paths and matcher | [config/control-plane.yml](../../config/control-plane.yml#L3); [scripts/policy-loader.js](../../scripts/policy-loader.js#L34) |
| E13 | Default validation wiring | [Makefile](../../Makefile#L61); [scripts/preflight-check.sh](../../scripts/preflight-check.sh#L14) |
| E14 | Preservation claims to reconcile | [specs/001-execution-control-plane/plan.md](../../specs/001-execution-control-plane/plan.md#L7); [docs/audits/FEATURE_001_CONSOLIDATION_PLAN.md](FEATURE_001_CONSOLIDATION_PLAN.md#L15) |
| E15 | Current authorization and historical blockers | [specs/PLANNING-INDEX.md](../../specs/PLANNING-INDEX.md#L3); [specs/PLANNING-READINESS.md](../../specs/PLANNING-READINESS.md#L3); [CONSTITUTION.md](../../CONSTITUTION.md#L43) |
| E16 | Legacy status copies and reused identifiers | [work-items/indexes/features.md](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks); [work-items/TASK-0049-validate-pipeline-references-debt.md](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks); [docs/enhancements/phase-4-v2.1.0-token-efficiency.md](../enhancements/phase-4-v2.1.0-token-efficiency.md) |
| E17 | Obsolete readiness instructions and conflicting counts | [Production-Readiness-Action-Plan.md](../../Production-Readiness-Action-Plan.md); [Production-Readiness-Checklist.md](../../Production-Readiness-Checklist.md); [docs/audits/FEATURE_001_CONSOLIDATION_PLAN.md](FEATURE_001_CONSOLIDATION_PLAN.md#L252) |
| E18 | Five unresolved static operations findings | [specs/004-catalog-operations-improvement/verification.md](../../specs/004-catalog-operations-improvement/verification.md); [scripts/operations/skill-lifecycle.js](../../scripts/operations/skill-lifecycle.js) |
| E19 | Routing, activation flags and product descriptions | [scripts/check-routing-consistency.js](../../scripts/check-routing-consistency.js); [docs/routing-authority.md](../routing-authority.md); [config/adaptive-flags.json](../../config/adaptive-flags.json); [aiw](../../aiw#L90); [README.md](../../README.md#L208); [docs/agents.md](../agents.md#L47) |
| E20 | Website dependency and data mirror | [rebuild.sh](../../rebuild.sh#L34); [scripts/sync-website-data.sh](../../scripts/sync-website-data.sh); [docs/changelog.md](../changelog.md); [website/data/docs/changelog.md](../../website/data/docs/changelog.md) |

## Appendix A. Every local pipeline definition

These are compilation results for non-dispatching plans. “PASS” is not runtime execution or provider acceptance.

| Definition | Compile result |
|---|---|
| [admin-panel.json](../../skills/pipelines/admin-panel.json) | PASS |
| [ai-agent-system.json](../../skills/pipelines/ai-agent-system.json) | PASS |
| [api-first.json](../../skills/pipelines/api-first.json) | PASS |
| [architecture-only.json](../../skills/pipelines/architecture-only.json) | PASS |
| [change-request.json](../../skills/pipelines/change-request.json) | PASS |
| [cloud-migration.json](../../skills/pipelines/cloud-migration.json) | PASS |
| [compliance-first.json](../../skills/pipelines/compliance-first.json) | PASS |
| [consumer-website.json](../../skills/pipelines/consumer-website.json) | PASS |
| [data-engineering.json](../../skills/pipelines/data-engineering.json) | PASS |
| [data-ml-pipeline.json](../../skills/pipelines/data-ml-pipeline.json) | REJECTED: explicit placeholder ignored |
| [defect-lifecycle.json](../../skills/pipelines/defect-lifecycle.json) | PASS |
| [developer-portal.json](../../skills/pipelines/developer-portal.json) | PASS |
| [full-pipeline.json](../../skills/pipelines/full-pipeline.json) | REJECTED: reviewer role namespace |
| [gap-to-skill.json](../../skills/pipelines/gap-to-skill.json) | PASS |
| [insights-adaptation-pipeline.json](../../skills/pipelines/insights-adaptation-pipeline.json) | PASS |
| [iot-embedded.json](../../skills/pipelines/iot-embedded.json) | PASS |
| [microservices-platform.json](../../skills/pipelines/microservices-platform.json) | PASS |
| [microservices.json](../../skills/pipelines/microservices.json) | PASS |
| [ml-platform.json](../../skills/pipelines/ml-platform.json) | PASS |
| [mobile-app.json](../../skills/pipelines/mobile-app.json) | PASS |
| [pre-deploy.json](../../skills/pipelines/pre-deploy.json) | PASS |
| [quick-review.json](../../skills/pipelines/quick-review.json) | PASS |
| [requirements-only.json](../../skills/pipelines/requirements-only.json) | PASS |
| [saas-platform.json](../../skills/pipelines/saas-platform.json) | PASS |
| [serverless-edge.json](../../skills/pipelines/serverless-edge.json) | PASS |

## Appendix B. Every numbered root task record

These are **recorded legacy statuses**, not freshly accepted implementation results. Open does not automatically mean unimplemented; complete does not establish runtime acceptance. See section 8 for conflicting copies and task-ID reuse.

| ID | Recorded status | Title |
|---|---|---|
| [TASK-0001](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Add dry_run flag to adr-generator |
| [TASK-0002](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Add dry_run flag to database-architect |
| [TASK-0003](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Add dry_run flag to frontend-ux-architect |
| [TASK-0004](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Add dry_run flag to design-system-generator |
| [TASK-0005](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Add consumes_from version pinning to 15 skills |
| [TASK-0006](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Add context_ttl to 8 session-scoped skills |
| [TASK-0007](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | HITL timeout model documentation in governance.md |
| [TASK-0008](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Add skill.failed, gate.blocked, session.expired to event-router dispatch map |
| [TASK-0009](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Version bumps — all Phase 1 modified skills + registry v4.1.0 |
| [TASK-0010](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Build api-contract-guard skill (SKL-059) |
| [TASK-0011](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Build bundle-size-guard skill (SKL-060) |
| [TASK-0012](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Dark mode compliance check — ui-ux-compliance-guard |
| [TASK-0013](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Circuit-breaker pattern in orchestrator |
| [TASK-0014](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | GitHub Actions CI workflows for skill validation and build |
| [TASK-0015](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Session state persistence — .opencode/state/sessions/ |
| [TASK-0016](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Event bus wiring — connect event-router to live pipeline triggers |
| [TASK-0017](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Dependency vulnerability scan spec in security-review |
| [TASK-0018](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Build environment-config-manager skill (SKL-061) |
| [TASK-0019](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Build release-notes-generator skill (SKL-062) |
| [TASK-0020](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Build localization-architect skill (SKL-063) |
| [TASK-0021](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Build i18n-compliance-guard skill (SKL-064) |
| [TASK-0022](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Snapshot + property-based testing — test-generator |
| [TASK-0023](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | hreflang support — seo-optimizer |
| [TASK-0024](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Data/ML pipeline template — data-ml-pipeline.json |
| [TASK-0025](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Microservices pipeline template — microservices.json |
| [TASK-0026](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Serverless/edge pipeline template — serverless-edge.json |
| [TASK-0027](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Automated quality-scoring on skill registration |
| [TASK-0028](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | skill-lifecycle stage enforcement |
| [TASK-0029](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | API versioning strategy — architecture-design |
| [TASK-0030](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Effort estimation — change-impact-analyzer |
| [TASK-0031](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Stakeholder conflict detection — requirement-analyzer |
| [TASK-0032](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Cross-session analytics — session-insights |
| [TASK-0033](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Smart routing — context-aware pipeline detection |
| [TASK-0034](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Website — complete Skills page (58 skills) |
| [TASK-0035](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Prometheus/OpenTelemetry spec — observability |
| [TASK-0036](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Work item bidirectional Jira sync |
| [TASK-0037](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | open | Performance regression baseline — performance-guard |
| [TASK-0038](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Fix Step 7c file_path: directory path → request.md file path |
| [TASK-0039](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Fix Step 7c features.md rebuild: merge existing rows, don't drop them on re-run |
| [TASK-0040](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Bump full-pipeline.json feature-planning version pin from ^2.0.0 to ^2.1.0 |
| [TASK-0041](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Add v1.1.0 entry to docs/changelog.md for feature-planning Step 7c |
| [TASK-0042](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | CI: add index.yaml ↔ SKILL.md frontmatter version consistency check |
| [TASK-0043](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | HITL gate: surface feature_folders[] in roadmap approval presentation |
| [TASK-0044](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Create docs/enhancements phase-1 file as framework example |
| [TASK-0045](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | work-item-exporter: add FEATURE → Jira Epic mapping |
| [TASK-0046](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | CI: add docs/ broken-link check triggered on docs/** changes |
| [TASK-0047](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | work-item-exporter v2.0.0: bidirectional Jira sync (import direction) |
| [TASK-0048](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Origin metadata batch backfill: add stubs to 58 pre-v5.1.0 skills |
| [TASK-0049](../remaining-work-inventory-2026-12-04.md#2-all-22-open-root-tasks) | complete | Triage unwired validate-pipeline-references.js unknown-skill failures |

## Appendix C. Audit boundaries and changes made

Only this Markdown report and the accompanying Archify explainer/delivery artifacts were authored for the audit. Source implementation, existing plans, branches, permissions, route flags, provider configuration and runtime state were not intentionally changed. Validation commands may create their own local discovery/temporary evidence. No cleanup, reset, stash, branch checkout, commit, merge, remote fetch/push, dependency install or deployment was performed.

The report intentionally avoids a synthetic readiness score: seven critical-path Feature 001 tasks carry far more risk than dozens of completed declaration/template tasks. The useful completion criterion is **one reproducible, verified end-to-end path through the existing control plane**, plus passing local validation and independent acceptance evidence.
