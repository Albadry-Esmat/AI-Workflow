# AI Workflow — Architecture Consolidation and Execution Readiness

**Date:** 2026-10-17\
**Scope:** Planning and readiness review only. No runtime configuration, permissions, packages, branches, or implementation code were changed.

## Executive verdict

AI Workflow has a credible set of local foundations: declarative pipelines, a fail-closed model resolver, a bounded adapter gateway, checkpoints, trace/evidence records, and extensive static validation. It is **not yet a working autonomous development orchestration system**. The important distinction is that pipeline declarations and skill instructions describe intended behaviour, whereas only a narrow adapter dispatch path is currently executable in the main checkout.

The smallest viable path is not more agents, templates, or guard skills. It is to consolidate around one local execution authority that:

1. chooses **Normal** or **Flow** deterministically, with an explicit user override;
2. compiles a selected pipeline to a durable DAG;
3. issues one scoped grant at the real runtime/tool boundary;
4. records append-only state, evidence, and recovery decisions; and
5. uses model, context, delegation, and skill discovery only when the selected route needs them.

No live mutation-capable execution should be enabled until the effective OpenCode permission policy and the selected runtime adapter are enforced together. The current global OpenCode `allow` setting conflicts with the least-privilege model described in the agent documentation.

## 1. Verified current state

### Repository baseline

| Location | Revision and state | Interpretation |
|---|---|---|
| Main checkout | `/Users/albadryesmat/Albadry-Macbook/Projects/AI/AI-Workflow`, branch `governance/w0-witness-chain-fix-20261001`, commit `0333081e8437ae23d5dd33e746034fcce61e1ee5` | Dirty: substantial user modifications, deletions, and untracked planning/specification material. Preserve all of it. |
| Feature 001 worktree | `/Users/albadryesmat/Albadry-Macbook/Projects/AI/AI-Workflow-001`, branch `codex/001-execution-control-plane`, same commit `0333081…` | Also dirty. It contains uncommitted Feature 001 source, schemas, tests, and planning records. |
| Temporary worktree | `/private/tmp/aiw-supply-resolve.P8aL6U` | Detached and marked prunable; not treated as an implementation source. |

There is no committed branch divergence for Feature 001: both active worktrees point at the same commit. The apparent conflict comes from uncommitted files in the Feature 001 worktree. That work must be explicitly reviewed, committed, and merged—or explicitly discarded by its owner—before it can be called repository implementation. It must not be copied or reimplemented from this audit.

### What is actually executable in the main checkout

- `aiw plan` is deliberately a side-effect-free manifest renderer, not a workflow executor. It reports warnings instead of inferring undeclared step effects. See [planning contract](../planning.md).
- `aiw run` selects one named template and performs one adapter dispatch; it does not execute the selected pipeline's phases, dependencies, conditions, or gates as a DAG. See [launcher](../../scripts/aiw-run.js).
- The default OpenCode adapter only returns a deterministic plan and explicitly makes no live model call. See [runtime adapter](../../scripts/runtime-adapter.js).
- The static route table provides only `quick-fix`, `feature-delivery`, and `release-review`; it is not a natural-language classifier and it has no Normal-to-Flow escalation. See [task router](../../config/task-router.yaml).
- `policy-gateway.js` is deny-by-default for calls that pass through it; direct runtime permission remains broader than this gateway. See [gateway](../../scripts/policy-gateway.js).
- The model manifest has a valuable exact, fail-closed resolution boundary, but current route model values mostly inherit the selected runtime model. See [model requirements](../../config/model-requirements.yml).

Focused main-checkout validation passed: the execution kernel (32 checks), model-boundary suite (21), gate-authorization suite (21), CLI-security test, and specification-structure test. These are useful component evidence, not proof of end-to-end orchestration.

### Feature 001 reconciliation

The main checkout's [Feature 001 task list](../../specs/001-execution-control-plane/tasks.md) says every task is future work. The sibling worktree has an updated, uncommitted task list claiming local completion of most historical tasks and contains `compiler.js`, `run-reducer.js`, `capability-broker.js`, `agent-runtime.js`, `recovery.js`, and projections.

I ran the deterministic control-plane suites from that sibling worktree: **75 tests passed, none failed**. This supports the following precise status:

| Feature 001 area | Status | Reason |
|---|---|---|
| Contracts, compiler, reducer, grants, runtime seam, recovery, projections | **Implemented locally but uncommitted** | Source and passing deterministic tests exist only in the dirty Feature 001 worktree. |
| Runtime/tool permission enforcement | **Not accepted** | The Feature 001 plan still leaves local host adapter, effect-boundary, approval-binding, and local checkpoint tasks T015–T019 open. |
| Live end-to-end local workflow | **Not accepted** | T020–T022 remain open; no controlled host execution evidence is present. |
| Production trust | **Blocked** | Protected issuers, trust registry, atomic protected state, canonical filesystem confinement, trusted checkpoints, and non-production provider verification remain open. |

Features 002–004 remain planned in both the main checkout and the sibling worktree. Their unchecked task files are the authoritative starting point after Feature 001's boundary is accepted.

## 2. Highest-risk gaps and simplification decisions

| Decision | Evidence | Action |
|---|---|---|
| **Keep** bounded policy, model, checkpoint, trace, evidence, and separation-of-duties primitives | The kernel and Feature 001 local suites test valuable fail-closed behaviour. | Reuse them behind one control-plane interface; do not replace them with prompts. |
| **Simplify** task execution modes | A small documentation correction renders the full 55-step/37-phase plan because planner routing is absent. | Make Normal and Flow the only execution modes. Existing topical pipelines become Flow profiles, not separate engines. |
| **Merge** execution paths | Planner, `aiw run`, worker launcher, interactive runtimes, and Feature 001 dispatch are separate paths. | One compiled-run entrypoint must own policy, grants, state, dispatch, receipts, and evidence. Keep `aiw plan` read-only. |
| **Replace** instruction-only orchestration claims | Pipeline JSON and `SKILL.md` describe retries, gates, and parallelism without a common interpreter. | Execute only compiler-validated workflow definitions; treat all other documents as contracts and guidance. |
| **Merge** registry projections | `skills/index.yaml`, `skills/registry.json`, capability index, graph, host projections, and website copies can drift. | Designate `skills/index.yaml` plus schema as canonical metadata; generate and validate every projection. |
| **Remove after migration** contradictory permission documentation | `docs/agents.md` describes read-only/ask permissions, while `opencode.json` declares global and agent `allow`. | Generate permission documentation from canonical policy; do not maintain two manually authored authorities. |
| **Defer** new agent roles, provider adapters, debates, and dashboards | They do not close the authority/runtime boundary. | Add only as optional Flow capabilities after the local execution contract is accepted. |
| **Defer** cloud production trust | Feature 001 correctly identifies live provider and protected-state prerequisites. | Keep it independent from the local-first execution path; do not make it a prerequisite for safe local read-only planning. |

### Permission-policy decision

The authority boundary must be the runtime/tool call, not a prompt, an agent label, or a post-hoc evidence record.

Until a host adapter is accepted, the only safe operational profile is **read-only planning and inspection**. A future live adapter must fail closed unless all of the following are true:

1. The compiled task carries an allowlisted workspace root, repository revision, tool/action set, model/runtime identity, expiry, and single-use grant.
2. The adapter verifies the grant immediately before tool invocation and produces a normalized receipt immediately after it.
3. File and command operations are canonical-path and no-follow constrained; rejected scope has no effect.
4. Host runtime permissions are a restrictive projection of the same policy. A global runtime `allow` is not acceptable as the enforcement mechanism.
5. Approval evidence is independently bound to the exact action and consumed atomically.

This is already the intended scope of Feature 001 local tasks **T015–T019**. Do not create a competing permission specification; promote/review the sibling Feature 001 implementation first, then amend only its accepted specification and contracts.

## 3. Minimal target architecture

The target is a local module composition, not a distributed scheduler or a set of services.

```mermaid
flowchart LR
  R[Request] --> C[Deterministic classifier]
  C -->|Normal| N[Normal executor]
  C -->|Flow| F[Flow compiler + reducer]
  C -->|user override| C
  N --> P[Context package + budget reservation]
  F --> P
  P --> A[Grant and runtime/tool boundary]
  A --> X[Selected runtime adapter]
  X --> E[Receipt + evidence journal]
  E --> S[Read-only run projection]
```

Responsibilities are deliberately narrow:

| Component | Responsibility | Must not do |
|---|---|---|
| Classifier | Explain Normal/Flow decision and policy floor | Dispatch tools or choose a provider silently |
| Compiler/reducer | Validate DAG, state transitions, gates, retries, cancellation and recovery | Interpret natural-language permissions |
| Grant broker | Bind one invocation to current facts and approval | Trust caller-provided claims |
| Runtime adapter | Enforce the grant at the tool boundary and return a receipt | Become the workflow authority or persist authoritative state |
| Context/budget mediator | Build a minimum, provenance-labelled package and reserve/reconcile resources | Select permissions or silently expand scope |
| Skill resolver | Resolve trusted, compatible instructions and projections | Install/activate third-party skills automatically |
| Projection/evidence | Provide inspectable state and evidence | Authorize execution |

### Normal Task contract

Normal is the default for a bounded request that has no high-risk effect, no cross-module dependency, no uncertain architecture decision, and no required independent review.

```mermaid
flowchart LR
  I[Request + explicit override] --> K[Classify]
  K --> Q[Resolve one small profile]
  Q --> B[Minimal context + hard budget]
  B --> G[Scoped grant]
  G --> W[One runtime/one workspace]
  W --> V[Targeted verification]
  V --> O[Evidence-backed result]
```

Normal invariants:

- Default scope is read-only. A requested code edit needs an explicit workspace-modification authorization.
- It has one bounded worker, one workspace, one compact context package, one targeted verification action, and no debate by default.
- It may use a small model only when the selected capability and budget allow it; otherwise it inherits the verified runtime model.
- It can escalate but never silently: exhaustion, changed scope, cross-module impact, high-risk tools, failed verification, or user selection produces a persisted explanation and a Flow proposal.

### Flow Task contract

Flow is selected or required for cross-module work, architecture/design change, external mutation, release work, unresolved high-risk findings, parallelizable independent work, or any policy floor that Normal cannot satisfy.

The compiler must produce a versioned `CompiledWorkflow` with nodes, dependencies, conditions, explicit side effects, required evidence, maximum retries, gates, and cancellation/recovery policy. The reducer alone advances task state. All dispatch goes through the broker and adapter; raw pipeline JSON is never executable by itself.

Acceptance criteria:

- A declared Normal task never loads or schedules the full pipeline.
- Identical classifier inputs and policy version produce the same route and explanation.
- A Flow run with a cycle, undeclared side effect, missing gate, unverified dependency, or exhausted budget fails before dispatch.
- Cancel/retry/recovery are append-only events; replay reconstructs the same state and cannot turn a failed action into success.
- A mutation needs an unexpired, single-use grant and a matching runtime receipt; no receipt means no successful task state.

## 4. Model, agent, delegation, context, and skill contracts

### Models and roles

Keep the current exact model resolver, but make roles optional profile entries rather than mandatory agents. Precedence should be explicit and deterministic:

```text
policy floor → explicit task override → workflow/profile override → project override
→ user default → role default → verified runtime session model
```

An override cannot weaken the policy floor, select an unavailable model, or expand a confirmed runtime/provider scope. Each selected role produces a receipt with exact model, runtime, context digest, usage provenance, and effective permissions.

```yaml
# Proposed profile shape; schema belongs in Feature 003 after Feature 001 is accepted.
profiles:
  normal:
    required_roles: [implementer]
    optional_roles: [reviewer]
    budgets: { calls: 2, retries: 1, context_tokens: policy_defined }
  flow:
    required_roles: [orchestrator, implementer, verifier]
    optional_roles: [advisor, reviewer, security_reviewer, tester, challenger]
    budgets: { calls: policy_defined, retries: policy_defined, context_tokens: policy_defined }
roles:
  implementer: { model: null, capabilities: [code_change] }
  verifier: { model: null, capabilities: [test_or_review] }
```

### Delegation

Delegation is a Flow-only capability unless a policy explicitly permits a read-only Normal subtask. A delegated task needs a self-contained brief, parent/run/task lineage, workspace lease, exact scope, budget, identity, grant, and structured receipt. Parallel workers are permitted only when the compiler proves no write-set or dependency conflict; otherwise use isolated worktrees or run sequentially.

`delegate-skills` is a useful adapter pattern, not a control plane: its relay contract, self-contained brief, separate CLI session, structured result, review-before-commit loop, and no-relay-commit rule are worth adapting. Its local permission vocabulary must still be wrapped in AI Workflow's grant and receipt boundary. See [delegate-skills](https://github.com/amElnagdy/delegate-skills).

### Context and budgets

Feature 003 should add a small `ContextPackage`, not a generic memory platform. Each package has request digest, repository SHA, selected evidence/artifacts, freshness labels, owner role, token limit, policy version, and content hash. Raw prompts, secrets, and unrestricted source must not enter durable execution records.

The mediator must reserve before dispatch, reconcile measured/provider-reported usage after receipt, and label estimates honestly. Cache keys include purpose, repository SHA, skill/version, policy, model, and context digest. Cache hits are never sufficient gate evidence.

### Skills

Use `skills/index.yaml` and a validated schema as the canonical metadata source. Generate `skills/registry.json`, capability index, host projections, website data, and graph inputs from it. A resolver returns only compatible, trusted, minimum-needed skills.

External skills follow: discover → quarantine → inspect/scan → explicit human approval → immutable activation → versioned revocation. New skills remain drafts until validation and approval; one-off prompts must not create permanent skills.

## 5. External integration decisions

| Project | Decision | Why |
|---|---|---|
| [delegate-skills](https://github.com/amElnagdy/delegate-skills) | **Adapt later through an adapter** | Its lane/configuration and result-contract ideas address the current delegation gap. Require Feature 001 runtime grants, worktree leases, receipt binding, and no automatic commit. |
| [guard-skills](https://github.com/amElnagdy/guard-skills) | **Defer; use as design reference** | AI Workflow already has overlapping clean-code, test, and documentation guards. Add no duplicate global guard catalog. Evaluate a narrowly scoped adapter only after canonical registry work. |
| [review-skills](https://github.com/amElnagdy/review-skills) | **Optional Flow adapter** | Its two-model PR review can add value for high-risk changes, but must not be mandatory, approve/merge, or post externally without an explicit grant. |
| [ui-review-loop](https://github.com/amElnagdy/ui-review-loop) | **Defer and isolate** | It is useful for UI evidence but records video, visible text, and ordinary form values. Enable only for authorized UI projects with retention, redaction, and never-use-real-secrets rules. |

## 6. Phased implementation plan

This plan preserves the existing Spec Kit layout. It does not create a fifth competing feature specification.

| Phase | Authoritative Spec Kit work | Dependency and outcome | Verification gate | Readiness |
|---|---|---|---|---|
| 0. Establish one baseline | Feature 001: decide the fate of the sibling dirty snapshot; update its `verification.md` only after exact review | One reviewed source tree and one accepted Feature 001 task status | Exact path inventory, commit/review decision, re-run local deterministic suite | **Ready after owner decision** |
| 1. Close local authority boundary | Feature 001 T015–T019 | Host adapter, canonical workspace/tool effects, scoped approval, protected local state, adversarial no-effect tests | Denied tool/path/network/symlink/expired-grant cases have no side effect | **Not authorized; technically next** |
| 2. Make a minimal executable run | Feature 001 T020–T022; reuse 001 compiler/reducer/broker | One bounded local read/write/test/review/repair Flow with receipts and recovery; no deployment, merge, push, or publication | Isolated worktree E2E acceptance with cloud credentials absent | **Blocked on Phase 1** |
| 3. Add Normal and classification | Feature 002, beginning with its FR-001–FR-006 and tasks T001–T009 | Deterministic classifier, override contract, route explanation, escalation record; compiler accepts Normal or Flow | Small task proves no full-pipeline expansion; route fixtures are deterministic | **Blocked on accepted 001 contracts** |
| 4. Add mediated context and model budgets | Feature 003 tasks T001–T009 | Context package, hard reserve/reconcile/release, labelled usage, purpose-split cache, model profile compatibility | Provenance, stale context, budget exhaustion, cache ineligibility, and exact-model tests | **Blocked on 001 execution contract and 002 route record** |
| 5. Canonicalize skills and projections | Feature 004 tasks T001–T008 | One generated registry, trusted lifecycle, read-only projections, recommendation-only improvement | Projection-divergence, activation-denial, expiry, and provenance tests | **Can design in parallel; activation waits for 001/003** |
| 6. Optional integrations | New, explicitly authorized work item linked to 001/004; no package installation in the core path | Adapter proof-of-concepts for delegation, review, guards, or UI evidence | One opt-in integration per isolated test repository; no competing control plane | **Later** |
| 7. Enterprise production trust | Feature 001 R2–R7 and P2A-LIVE | Real protected providers, trusted head/state/checkpoint stores, authenticated approval source, independently reviewed deployment | Separately authorized non-production provider tests followed by production acceptance | **Externally blocked** |

### Required compatibility and rollback rules

- Keep `aiw plan` side-effect-free permanently. Introduce a separate compiled-run command only after Feature 001's local authority boundary is accepted.
- Preserve current flat-file checkpoint and evidence formats behind a compatibility reader before moving storage; derive projections from append-only events.
- Keep current pipeline JSON as input profiles during migration. Do not delete templates until the compiler validates equivalent workflow definitions and regression fixtures pass.
- Roll back execution changes by disabling the new adapter/route via policy and retaining the evidence journal. Never roll back by accepting a weaker permission or grant check.
- Do not enable a cloud provider, external posting, commit, merge, push, publish, or deployment as part of the local-first phases.

## 7. Readiness assessment and remaining decisions

### May begin after explicit implementation authorization

1. Feature 001 snapshot ownership/review and its local authority work (T015–T019).
2. Design work for Feature 002 and Feature 003 contracts, provided they reference—not duplicate—the accepted Feature 001 contract identifiers.
3. Canonical-registry design for Feature 004, without external activation.

### Must remain blocked

- Any mutation-capable live runtime until actual host permissions, filesystem/tool containment, grant consumption, and receipts are enforced together.
- End-to-end autonomous delivery until Feature 001 T020–T022 pass in an isolated worktree.
- Production trust until Feature 001 R2–R7/P2A-LIVE have real provider and independent-review evidence.
- Third-party skill installation, external PR review/commenting, UI recording, or any external action until an explicit adapter policy and grant scope exists.

### Decisions required from the architecture owner

1. Is the sibling Feature 001 worktree the intended implementation candidate, and who owns review/commit/disposition of its uncommitted files?
2. Which runtime is the first supported local host adapter: Codex, OpenCode, or another explicitly selected runtime?
3. What exact local operations may the first live profile permit: read, edit, shell build/test, network, Git commit, and worktree creation?
4. What context, time, call, and spend limits define Normal and Flow defaults?
5. Is external review integration a local-only proof of concept or an externally posting capability?

## Final conclusion

The project is not over-engineered because it has too many primitives; it is over-composed because the primitives have not yet been joined under one executable authority. The highest-value work is therefore consolidation: accept one Feature 001 baseline, enforce the host boundary, run one minimal Flow end to end, then make Normal the inexpensive default. Only after those steps should AI Workflow add adaptive routing, model economics, richer delegation, external skills, or production trust integrations.
