# Autonomous Multi-Model AI Engineering System

## Current-State Architecture Review and Target-State Gap Analysis

**Repository reviewed:** AI Workflow\
**Review date:** 2026-10-01\
**Revision date:** 2026-10-05 — ContextMemoryManager architecture extension (memory, context management, token optimization review)\
**Review type:** Read-only architecture and gap analysis\
**Target:** Autonomous Multi-Model AI Engineering System\
**Architecture status:** `ARCHITECTURE_FREEZE_CANDIDATE`\
**Implementation status:** No implementation, installation, configuration, model selection, or migration was performed. This revision is architecture-only: it extends the freeze candidate with the `ContextMemoryManager` control-plane subsystem. No subsystem is implemented by this document.

---

## 1. Executive conclusion

The repository has valuable governance, evidence, model-resolution, validation, and release-review primitives, but it is **not yet an executable autonomous multi-model engineering control plane**.

The current repository is best understood as three partially connected systems:

1. **A host-driven skill framework** in which Markdown contracts instruct OpenCode or another host how to behave.
2. **A deterministic execution/evidence kernel** that performs a policy-checked adapter operation and records evidence, but does not interpret the full workflow pipeline.
3. **A rich declarative architecture** of pipelines, gates, skills, schemas, and governance rules that is extensively documented and statically validated, but is not consistently enforced by executable code.

The primary architectural gap is not a lack of skills or pipeline definitions. It is the lack of a single authoritative, executable control plane that owns routing, state transitions, planning convergence, authorization, runtime selection, delegation, repository isolation, evidence, review, and release progression.

### Overall recommendation

- **Preserve** deterministic governance and evidence primitives.
- **Refactor** model resolution, state, pipeline schemas, planning assets, and release controls behind stable interfaces.
- **Replace** fragmented routing, registries, adapter claims, and contradictory planning/authorization flows.
- **Remove or retire** duplicated policy projections and unsafe or misleading behavior claims.
- **Build new** the workflow engine, task-intelligence authority, planning deliberation engine, advisor boundary, delegation engine, worktree manager, runtime-neutral execution contract, and governed implementation state machine.

### Most important finding

Every repository-mutating `STANDARD` or `GOVERNED` workflow must enforce this sequence:

```text
PLAN_READY / PLAN_CONVERGED
→ HUMAN PLAN APPROVAL
→ IMPLEMENTATION EXECUTION PROFILE CONFIRMATION
→ IMPLEMENTATION_AUTHORIZED
→ IMPLEMENTATION
```

`STANDARD` may reach `PLAN_READY` through a lightweight plan, while `GOVERNED` reaches `PLAN_CONVERGED` through the full Planner A/B protocol. Neither may mutate controlled project or repository state before plan approval and human confirmation of an explicit `ImplementationExecutionProfile`. `DIRECT` is restricted to non-mutating work. This is not enforced today as an executable state machine. It must become a code-level invariant, with subject-bound authorization records and single-use execution grants. Prompt instructions and pipeline labels are insufficient.

---

## 2. Review basis and limitations

The review examined the repository's executable scripts, pipeline definitions, skill contracts, runtime configuration, model requirements, governance documentation, tests, CI workflows, state stores, and evidence mechanisms.

Important review observations:

- The requested quick-review pipeline is declared in `skills/pipelines/quick-review.json`.
- The orchestrator contract requires every pipeline skill to resolve through `skills/registry.json` (`.agents/skills/orchestrator/SKILL.md:103-106,175-182`).
- `clean-code-review` and `security-review` are present in `.agents/skills/` and `skills/index.yaml`, but do not have resolvable top-level entries in `skills/registry.json`. The routed pipeline therefore cannot be executed through the registry contract as documented.
- Attempts to dispatch several configured specialist agents failed because the configured model `github-copilot/claude-sonnet-4.6` was unavailable. This is direct evidence that configured model declarations and verified runtime availability are not yet aligned across execution paths.
- The repository graph was queried first, then the executable implementation and declarations were inspected directly.
- No DeepSeek Harness or external `delegate-skills` dependency was found in the repository. Both are therefore assessed as external candidate/reference designs, not existing dependencies.

---

## 3. Current-vs-target architecture comparison

| Concern | Current implementation | Target architecture | Gap |
|---|---|---|---|
| Control plane | Host instructions, CLI utilities, deterministic kernel, and declarative pipelines are separate | One authoritative executable control plane | Critical |
| Routing | Multiple trigger tables, static task router, and shadow risk classifier | One risk-aware `DIRECT` / `STANDARD` / `GOVERNED` routing authority | Critical |
| Workflow execution | `plan-workflow.js` renders a dry-run manifest; `aiw-run.js` performs one adapter dispatch | Durable pipeline/DAG interpreter with conditions, retries, gates, compensation, and resume | Critical |
| Project state | Sessions, cases, checkpoints, work items, decisions, findings, specs, and evidence use separate stores | Transactional project/run aggregate with append-only events and projections | High |
| Planning | Dual independent plans plus symmetric debate are declared | Planner A owns canonical plan; Planner B challenges; A adjudicates; bounded deterministic convergence | Critical |
| Authorization | Strong gate primitives exist, but implementation ordering is inconsistent and not universally enforced | Code-enforced plan approval and `ImplementationExecutionProfile` confirmation before every controlled mutation | Critical |
| Model selection | Exact fail-closed resolution exists on selected paths | Profile-bounded resolution constrained by capability, independence, diversity, and adapter-bound availability | High |
| Implementation execution policy | No human-approved profile bounds dynamic per-task model/runtime resolution | Confirmed, hash-bound `ImplementationExecutionProfile` with staleness rules | Critical |
| Runtime abstraction | Plan adapters, interactive launch, and live dispatch are separate mechanisms | One `AgentRuntime` interface and verified execution token | Critical |
| Delegation | Detailed `delegate` skill contract; basic sequential worker launcher | Executable delegation service with worktrees, monitoring, retries, verification, recovery | High |
| Advisor | No dedicated role | Read-only, advisory-only, capability-restricted service | High |
| Budget management | Token limits are fragmented across documentation and pipeline settings | Deterministic multi-dimensional Budget Manager integrated with workflow state | High |
| Recovery | Checkpoints and rollback concepts are fragmented | Explicit Recovery Engine with deterministic failure classification and actions | High |
| Skills | Large local catalog and multiple registries/projections | One authoritative resolver plus secure external-skill quarantine and activation | High |
| Evidence | Strong but fragmented subject-bound evidence stores | Unified evidence ledger bound to run, task, plan, runtime, model, and repository SHA | Medium/High |
| Git lifecycle | Scattered HEAD/diff checks; no worktree lifecycle manager | Control-plane-owned worktree, branch, commit, PR, and merge lifecycle | High |
| CI/CD | Strong static validation and governance checks | End-to-end engine, authorization, runtime, release, and deployment verification | High |
| Separation of duties | Strong release-path principal checks | Enforced for all governed producer/reviewer/gatekeeper operations | Medium |
| Release readiness | Strong attestation primitives, separate from pipeline declarations | Unified release state computed from fresh evidence and consumed authorization | High |

---

## 4. Subsystem gap matrix

Disposition meanings:

- **KEEP**: retain substantially as-is.
- **REUSE**: retain as a component behind a new architecture.
- **REFACTOR**: preserve intent and significant implementation, but change boundaries or contracts.
- **REPLACE**: retire the current mechanism in favor of a different implementation.
- **REMOVE**: delete or formally retire after dependents migrate.
- **BUILD NEW**: no adequate executable implementation exists.

| Subsystem | Disposition | Current assessment | Required target change |
|---|---|---|---|
| AI Engineering Control Plane | **BUILD NEW** | No single authority spans routing through release | Implement one executable coordinator with policy enforcement points |
| Task Intelligence | **REPLACE** | Trigger tables, static router, and shadow classifier diverge | Canonical risk classifier with non-bypassable governance floor |
| Direct/standard/governed routing | **BUILD NEW** | `FAST/STANDARD/GOVERNED` is shadow-observed, not enforced | Typed route decision persisted with rationale and policy version |
| Workflow Engine | **BUILD NEW** | Pipeline JSON is not executed end to end | Compile pipeline definitions to a validated DAG/state machine |
| Project and workflow state | **REFACTOR** | Many local JSON/JSONL stores with separate semantics | Unified aggregate, transactional event append, derived projections |
| Planning Engine | **BUILD NEW** | Planning is host-mediated and declarative | Executable planning service with canonical artifacts and bounded rounds |
| Planner A / Planner B protocol | **REFACTOR** | Symmetric competing plans and consensus synthesis | A-owned plan, B challenge, A adjudication, repeated bounded B review |
| Deterministic plan convergence | **REPLACE** | Model verdict ratios and stable ID sets can appear converged | Canonical hashes, zero blocking challenges, deterministic checks, bounded exhaustion |
| Advisor service | **BUILD NEW** | No dedicated advisor or enforceable capability boundary | Advisory-only service restricted to READ/ANALYZE/RESEARCH/RECOMMEND |
| Delegation Engine | **BUILD NEW** | `delegate` is mostly an instruction contract; workers are sequential | Durable task handoff, isolated execution, monitoring, retry, verification, recovery |
| Delegation-depth control | **BUILD NEW** | No enforceable recursive-delegation limit | Default depth permits control-plane worker delegation but denies worker recursion unless granted |
| Budget Manager | **BUILD NEW** | Limits are fragmented and do not govern the whole run | Deterministic workflow, token, call, round, worker, retry, duration, and compute budgets. Remains sole authority for token/cost limits; `ContextMemoryManager` consumes reservations and optimizes usage within them, never sets limits |
| ContextMemoryManager (project memory, context assembly, token optimization) | **BUILD NEW** | No explicit executable system for minimizing unnecessary model context while preserving reliable long-term project memory. Token accounting exists (Budget Manager target), workflow/project state, specifications, and evidence exist, but no control-plane-owned MemoryStore/Retriever/Builder/Compressor/Cache/Optimizer with freshness, provenance, and role-isolated packages. Prior `context-memory`/`context-compressor` behavior is instruction-level, invocation memoization is implemented-but-not-active, semantic retrieval is NOT FOUND | Control-plane-owned `MemoryStore`, `MemoryRetriever`, `ContextBuilder`, `ContextCompressor`, `ContextCache`, `TokenOptimizer`; P0 never-lossy; event-bound FRESH/STALE/SUPERSEDED/INVALID; capability-gated provenance; budget-consuming optimizer; role-isolated packages; content-hash evidence. See §16.3. Runtime adapters only consume opaque `ContextPackage`s and own no authoritative memory |
| Recovery Engine | **BUILD NEW** | Recovery behavior is distributed across prompts and utilities | Deterministic failure taxonomy and recovery decisions |
| Model capability resolution | **REFACTOR** | Exact fail-closed resolution is strong but incomplete | Bind precedence and per-task exact resolution to the confirmed `ImplementationExecutionProfile` and execution token |
| Provider/model diversity | **BUILD NEW** | Breadth exists in catalogs; independence is not enforced | Frozen mode-specific diversity policy, `DiversityAssessment`, and degraded-diversity approval |
| ImplementationExecutionProfile | **BUILD NEW** | Model confirmation is ambiguous and task resolution is not bounded by a human-approved policy | Explicit profile and confirmation artifacts governing every implementation task |
| Runtime-neutral `AgentRuntime` | **REPLACE** | Three incompatible execution mechanisms | One interface used by every governed invocation |
| DeepSeek Harness adapter | **BUILD NEW** | Not present | Candidate adapter only; never workflow owner |
| OpenCode adapter | **REFACTOR** | Interactive launch and deterministic plan path are separate | Adapter-bound model verification, capabilities, execution, and receipt |
| Codex adapter | **REPLACE** | Contract is incomplete; live path is separate | Full interface implementation and model-binding evidence |
| Claude Code adapter | **REFACTOR** | Generic plan adapter plus separate live dispatcher | Full interface implementation with explicit sandbox and receipts |
| Skill Resolver | **REPLACE** | Registry/index/graph/authority sources diverge | One canonical generated registry and executable resolver |
| External skill security | **BUILD NEW** | Installation design is docs-only and hash-only | Signed metadata, quarantine, safe extraction, scan, approval, immutable activation |
| Specification lifecycle | **BUILD NEW** | `specs/` is explicitly not wired; generated artifacts use another format | Tracked, versioned spec lifecycle linked to plan, tasks, contracts, and evidence |
| Phase/task decomposition | **REUSE + REFACTOR** | Rich schemas and phase definitions exist but dataflow is inconsistent | Typed DAG compilation and schema-compatible producer/consumer bindings |
| Implementation authorization | **REPLACE** | Strong decision primitives, contradictory pipeline ordering | Enforced state machine and single-use grant for every mutating STANDARD or GOVERNED task |
| Testing | **REFACTOR** | Strong static/shell tests; limited behavior-level workflow tests | Engine, convergence, adapter, authorization, worktree, and recovery tests |
| Security | **REUSE + REFACTOR** | Good policy/evidence pieces; active host permissions can be broad | Capability broker at the actual runtime/tool boundary |
| Evidence | **REUSE + REFACTOR** | Subject binding and SoD are strong; stores are fragmented | Unified immutable ledger and evidence graph |
| Git/repository management | **BUILD NEW** | No integrated worktree/branch/PR controller | Repository service with isolation, leases, checks, and cleanup |
| CI/CD | **REFACTOR** | Strong metadata validation; no full workflow execution | End-to-end standard/governed pipeline and release promotion tests |
| Review and separation of duties | **KEEP + EXTEND** | Strong release checks | Apply independence constraints to planning, implementation, review, and release |
| Release readiness | **REUSE + REFACTOR** | Strong release attestation is disconnected from pipeline state | Authoritative readiness projection from current evidence only |

---

## 5. Components to preserve

The following are the strongest foundations and should be retained:

### 5.1 Model resolution primitives

- `scripts/resolve-model.js`: exact model identifiers, precedence, provider parsing, and fail-closed behavior.
- `scripts/require-model-availability.js`: useful preflight concept.
- `config/model-requirements.yml`: suitable as a policy source after schema expansion.

Preserve this precedence exactly:

```text
Agent-specific model
→ Global agent model
→ Current runtime model
```

Do not change the precedence order. The `ImplementationExecutionProfile` determines which declarations, inherited defaults, capabilities, providers, model families, runtimes, delegation choices, and fallbacks are human-approved. Extend the resolved candidate with profile, capability, and independence constraints before verification.

### 5.2 Governance decisions and authorization primitives

- `scripts/gate-decisions.js`: hash-chained decisions, scope, expiry, subject binding, and authority metadata.
- `scripts/require-gate-decision.js`: high-stakes validation and single-use decision consumption.
- `scripts/execution-identity.js`: trusted execution identity issuance.
- `scripts/separation-of-duties.js`: principal-based independence rules.

These are appropriate foundations for implementation and release authorization.

### 5.3 Evidence and release review

- `scripts/producer-evidence.js`
- `scripts/review-evidence.js`
- `scripts/finding-evidence.js`
- `scripts/release-review.js`
- `scripts/trace-envelope.js`

The concepts of freshness, repository SHA binding, finding lifecycle, independent review, and release attestation should remain.

### 5.4 Read-only inspection and deterministic validation

- `scripts/plan-workflow.js` should remain as a side-effect-free pipeline inspector, not become the workflow engine.
- Pipeline JSON schemas, output schemas, fixtures, and static validators are reusable after inconsistencies are corrected.
- CI secret scanning, supply-chain checks, JSON/YAML validation, and governance tests should remain.

### 5.5 Bounded workflow concepts

- The case-state transition concept in `scripts/workflow-state.js`.
- Checkpointing in `scripts/checkpointer.js`.
- Work locks and file locks.
- Bounded retry/fix-cycle concepts.

These need integration into one durable run model rather than independent use.

---

## 6. Components to refactor

### 6.1 Model resolution

After applying the existing precedence, the resolver must apply additional constraints in this order:

```text
1. Load the current human-confirmed `ImplementationExecutionProfile` and verify its confirmation is fresh.
2. Resolve a candidate by the existing precedence: agent-specific model → global agent model → current runtime model.
3. Reject any candidate outside the profile's allowed providers, model families, runtime constraints, role capabilities, fallback rules, or diversity requirements.
4. Verify the candidate meets task and agent capability requirements.
5. Verify adapter/runtime availability for that exact model.
6. Verify provider and authentication availability.
7. Evaluate independence and diversity constraints relative to prior participants.
8. If automatic resolution is allowed by the profile, select an exact compliant candidate; otherwise pause for explicit human selection within the profile.
9. Record a `DiversityAssessment` and resolve any required degraded-diversity approval.
10. Issue a short-lived verified execution token bound to the profile and exact resolved runtime/provider/model.
11. Execute only through the adapter that produced the availability evidence.
12. Verify the execution receipt reports the effective model/provider/runtime and matches the token.
```

No silent fallback is allowed where an explicit model requirement exists. When inheritance or fallback is allowed, every candidate must remain inside the confirmed profile and satisfy capability, independence, and diversity policy. If compliant resolution requires any provider, model family, exact model, runtime, capability, fallback, or policy not authorized by the profile, the confirmation becomes stale and the workflow returns to `IMPLEMENTATION_MODEL_CONFIRMATION_PENDING`. The control plane must never silently expand the profile.

### 6.2 Pipeline and planning schemas

The repository has incompatible versions and shapes across `SKILL.md`, pipeline bindings, and JSON schemas. Make schemas authoritative and generate or validate all projections from them. Add producer-to-consumer contract tests.

### 6.3 State and evidence

Current stores should be migrated behind interfaces before storage consolidation. Preserve record formats where possible, then build projections from one event stream.

### 6.4 Runtime adapters

OpenCode and Claude Code contain useful launch or dispatch behavior, but should only be called through the new runtime contract. Interactive unmanaged launch must be explicitly labeled as outside governed execution.

### 6.5 CI/CD

Retain static checks, then add executable acceptance tests for routing, workflow progression, plan convergence, implementation authorization, runtime verification, worktree isolation, and release readiness.

---

## 7. Components to remove or retire

Removal should occur only after migration and compatibility coverage.

1. **Pass-sticky planning consensus.** A criterion must be reopenable after a plan revision.
2. **Stable-ID-set convergence as proof of semantic convergence.** Unchanged IDs do not prove unchanged content or dependencies.
3. **Competing runtime execution paths.** Retire direct governed use of separate plan adapters, unmanaged shell launch, and disconnected live dispatch.
4. **Claims that instruction Markdown is executable code.** Classify it as `instruction_contract` unless backed by an executable handler.
5. **Duplicate routing authorities.** Generate host projections from one routing policy.
6. **Duplicate registry authorities.** Generate indexes, host projections, and website mirrors from one canonical registry.
7. **Byte-identical or stale policy variants** such as unused duplicate policy gateway files.
8. **Dangling skill references**, including the missing `skills/knowledge/delegate.md` reference, unless the referenced artifact is created.
9. **Broad host permission defaults** for any execution agent once capability projection is available.
10. **Hash-only trust for external skills.** A digest from the same untrusted index is not publisher authentication.

---

## 8. Components that must be newly implemented

1. Authoritative AI Engineering Control Plane.
2. Task Intelligence service with direct/standard/governed classification.
3. Pipeline compiler and workflow/DAG execution engine.
4. Unified project/run state service and event ledger.
5. Planner A/B deliberation coordinator.
6. Deterministic plan reducer, validator, and convergence engine.
7. Advisory-only Advisor service.
8. Delegation Engine.
9. Delegation-depth policy and enforcement.
10. Budget Manager.
11. Recovery Engine.
12. Runtime-neutral `AgentRuntime` contract and conformance suite.
13. DeepSeek Harness candidate adapter.
14. Control-plane-governed OpenCode, Codex, and Claude Code adapters.
15. Adapter-bound runtime/provider/model verifier.
16. Model/provider independence evaluator.
17. `ImplementationExecutionProfile` and confirmation contracts.
18. Immutable `ImplementationContract` freeze and validation contract.
19. Diversity policy, `DiversityAssessment`, and degraded-diversity acceptance contracts.
20. Capability broker and execution-grant service.
21. Authoritative Skill Resolver.
22. External-skill quarantine, verification, approval, and immutable activation pipeline.
23. Specification lifecycle service.
24. Implementation authorization state machine for all controlled mutation.
25. Git worktree and repository lifecycle service.
26. Unified evidence ledger and projections.
27. Release-readiness projector.
28. End-to-end workflow and authorization test harness.

---

## 9. Proposed authoritative control-plane architecture

```text
User / API / CLI
        │
        ▼
Request Intake
        │
        ▼
Task Intelligence ──────► Risk & Governance Floor
        │                         │
        ├── DIRECT               │ cannot downgrade
        ├── STANDARD             │ mandatory minimum mode
        └── GOVERNED ◄───────────┘
        │
        ▼
Workflow Compiler + Engine
        │
        ├── Specification Lifecycle
        ├── Planning Engine
        ├── Advisor (read-only)
        ├── Delegation Engine
        ├── ContextMemoryManager (MemoryStore/Retriever/Builder/Compressor/Cache/Optimizer)
        ├── Implementation Execution Profile Authority
        ├── Diversity Assessor
        ├── Budget Manager (sole limit authority; CMM is consumer/optimizer)
        ├── Recovery Engine
        ├── Authorization Service
        ├── Repository/Worktree Service
        ├── Test/Security/Review Services
        └── Release Readiness Service
        │
        ▼ (ContextPackage + context_hash bound in VerifiedExecutionToken)
Capability Broker
        │
        ▼
Runtime & Model Resolver
        │
        ▼
AgentRuntime Adapters
        │
        ▼
OpenCode | Codex | Claude Code | DeepSeek Harness | future runtimes

All transitions ───────► State Store + Evidence Ledger
All side effects ──────► Policy Enforcement Point + execution receipt
```

### 9.1 Control-plane ownership

The control plane must own:

- Request classification and governance mode.
- Workflow and task state transitions.
- Specification and plan identity.
- Planning rounds and convergence.
- Human approval state.
- `ImplementationExecutionProfile` confirmation, staleness, and implementation authorization.
- Diversity assessment and degraded-diversity acceptance.
- Capability grants.
- Delegation, delegation depth, retries, verification, and recovery.
- Deterministic budgets and budget-exhaustion decisions.
- Repository isolation and Git lifecycle.
- Evidence collection and freshness.
- Review independence and release readiness.
- Authoritative project memory and context policy (via `ContextMemoryManager` — see §16.3). This includes MemoryStore ownership, per-task ContextPackage assembly, freshness/invalidation, provenance, and token-efficient packing within Budget Manager reservations.

Runtimes execute bounded work. They do not own workflow architecture. Runtimes must not own authoritative project memory: runtime adapters only consume the opaque `ContextPackage` they are given (bound by `context_hash` in the `VerifiedExecutionToken`) and return receipts; promotion to project memory occurs only via control-plane `MemoryStore.commit()` behind a valid grant and freshness check.

### 9.2 Direct, standard, and governed modes

#### DIRECT

For work that does not mutate controlled project or repository state. Typical examples are reading, analysis, research, explanation, and recommendation. No repository mutation, package installation, project-state mutation, external write, merge, release, or deployment is permitted. Evidence remains required for runtime/model identity where a runtime is invoked.

#### STANDARD

For bounded repository work with a lightweight plan, isolated worktree, tests, review, and explicit mutation grant. Before any mutation it must enforce `PLAN_READY → HUMAN_PLAN_APPROVAL → IMPLEMENTATION EXECUTION PROFILE CONFIRMATION → IMPLEMENTATION_AUTHORIZED → IMPLEMENTATION`. It cannot bypass approval, profile confirmation, repository isolation, evidence, or capability enforcement.

#### GOVERNED

For high-risk, cross-cutting, security-sensitive, release-affecting, dependency-changing, infrastructure, migration, or policy work. It must use the full Planner A/B process and enforce `PLAN_CONVERGED → HUMAN_PLAN_APPROVAL → IMPLEMENTATION EXECUTION PROFILE CONFIRMATION → IMPLEMENTATION_AUTHORIZED → IMPLEMENTATION`.

The risk classifier may upgrade a requested mode but must never downgrade below the policy floor. A human may request stricter governance. A runtime or agent may not request weaker governance.

### 9.3 Universal mutation authorization invariant

Authorization is determined by side effect, not merely by routing tier. Every task that can mutate controlled project or repository content must run as `STANDARD` or `GOVERNED` and must cross the implementation authorization boundary. This includes file creation/edit/deletion, project dependency or tool installation, generated artifact writes inside the project, project configuration changes, and Git branch/commit operations. A `DIRECT` task that discovers mutation is required must stop and be rerouted; it may not continue under its original grant. Creating an empty isolated worktree and lease before implementation is control-plane workspace provisioning, authorized by a narrow `WorkspaceProvisioningGrant`; it may create isolation metadata and checkout the approved base SHA but cannot edit project content, create implementation commits, or expand scope.

Issue or pull-request mutation, push, merge, external-system writes, release, and deployment are also prohibited in `DIRECT`, but use their own downstream scoped authorization grants and gates. Those grants are additional controls, not substitutes: any project/repository implementation that precedes them must already have passed the implementation authorization sequence. Supply-chain acquisition outside a target project similarly uses a dedicated acquisition authorization; installation into a controlled project uses implementation authorization.

---

## 10. Proposed planning architecture

### 10.1 Canonical protocol

```text
Assess verified Planner A/B candidates and context lineage
        ↓
SATISFIED or DIVERSITY_DEGRADED_APPROVAL_PENDING
        ↓                         ↓ human accepts bound assessment
continue directly          DIVERSITY_DEGRADED_ACCEPTED
        ↓
Planner A creates canonical plan revision N
        ↓
Planner B receives the plan and emits structured challenges only
        ↓
Planner A adjudicates every challenge
        ↓
Advisor supplies evidence for NEEDS_ADVISOR adjudications, when invoked
        ↓
Planner A produces structured PlanPatch operations
        ↓
Deterministic reducer validates and applies Planner A's patches
        ↓
Deterministic validation runs
        ↓
Planner B reviews revised plan and unresolved challenges
        ↓
Repeat within max_rounds
        ↓
PLAN_CONVERGED or PLAN_ESCALATED
```

Planner B must not silently replace Planner A's plan. Planner A remains accountable for the canonical plan and must record an adjudication for each challenge:

```text
ACCEPTED | PARTIALLY_ACCEPTED | REJECTED | NEEDS_ADVISOR | DEFERRED_TO_HUMAN
```

Each adjudication must include rationale, evidence references, affected plan sections, and the resulting patch when content changes. `NEEDS_ADVISOR` invokes the advisory service and returns an immutable `AdviceArtifact` as additional evidence to both planners; it does not transfer plan ownership to the Advisor. `DEFERRED_TO_HUMAN` is reserved for unresolved product, business, governance, or architectural decisions that genuinely require human judgment—not for ordinary technical uncertainty that the planners or Advisor can resolve.

`NEEDS_ADVISOR` and `DEFERRED_TO_HUMAN` are intermediate, never converged outcomes. Advisor evidence returns the challenge to Planner A for a final adjudication. `DEFERRED_TO_HUMAN` transitions to `HUMAN_PLAN_DECISION_PENDING`; the attributed human decision returns to `PLAN_UNDER_ADJUDICATION` with a bound decision artifact or terminates at `ABORTED`. Convergence is prohibited while either intermediate state remains.

Planner A remains the semantic owner of the canonical plan. The deterministic reducer may validate the structure, preconditions, target paths, and consistency of `PlanPatch` operations produced by Planner A and apply valid operations mechanically. It must never invent, infer, rewrite, or synthesize architectural or implementation content independently. Invalid or ambiguous patches return to Planner A for correction.

### 10.2 Deterministic convergence

Convergence does **not** require the revised plan to have the same hash as the prior revision. A valid adjudication is expected to change the plan. Convergence instead requires Planner A and Planner B to review and accept the exact same final canonical artifact:

```text
planner_a_accepted_plan_hash == final_canonical_plan_hash
planner_b_accepted_plan_hash == final_canonical_plan_hash
unresolved_blocker_findings == 0
unresolved_major_findings == 0
hard_validation_failures == 0
every_challenge_adjudicated == true
pending_needs_advisor == 0
pending_deferred_to_human == 0
all_required_requirements_mapped == true
round <= max_rounds
```

Both acceptance records must be fresh, attributable, and bound to `final_canonical_plan_hash`. Any subsequent plan change invalidates both acceptances and reopens review. Convergence may occur during the final allowed round. If `max_rounds` is exhausted without satisfying every convergence criterion, a BLOCKER or MAJOR remains, required mapping is incomplete, or either planner does not accept the final hash, the result is `PLAN_ESCALATED`, never synthetic consensus.

### 10.3 Frozen diversity and independence policy

Independence must be recorded across dimensions rather than asserted as a Boolean:

| Dimension | Example measurement |
|---|---|
| Provider | same / different |
| Model family | same / different |
| Runtime adapter | same / different |
| Authentication account | same / different |
| Execution principal | same / different |
| Context lineage | isolated / partially shared / shared |
| Prompt lineage | independent / derived |
| Failure domain | shared / separate |

The initial policy is frozen as follows.

#### DIRECT

- No multi-model diversity requirement.
- Normal runtime, provider, model, capability, and receipt verification still applies whenever a runtime is invoked.

#### STANDARD

Mandatory:

- Implementer and independent reviewer are different execution principals.
- The reviewer cannot approve its own implementation.
- Normal separation-of-duties policy applies.

Preferred but not mandatory:

- Different model family between implementer and reviewer.
- Different provider when available.

Lack of preferred model/provider diversity does not automatically block `STANDARD` work when principal independence is valid. The `DiversityAssessment` must record the degraded dimensions and available alternatives as evidence.

#### GOVERNED

Mandatory:

- Planner A and Planner B use independent execution principals.
- Context lineage is isolated or explicitly controlled and recorded.
- Review lineage is independent.
- The implementer cannot be its sole reviewer.
- A reviewer cannot act as its own gatekeeper.
- Planner A and Planner B use different verified model families whenever at least two compliant verified model families are available.

A different provider is preferred when available. Provider difference does not substitute for principal or model-family requirements.

If required model-family diversity cannot be achieved, the workflow enters `DIVERSITY_DEGRADED_APPROVAL_PENDING`. It must record the verified available models, unavailable alternatives, achieved independence dimensions, missing independence dimensions, and the reason diversity cannot be satisfied. No `GOVERNED` planning or implementation progression may continue until a human explicitly accepts the degraded condition. Acceptance is subject-bound and expires when the model inventory, profile, participants, plan, runtime, or relevant policy changes. The system must never label degraded diversity as full independence.

#### Advisor

The Advisor should preferably use a different and suitably high-capability model from the caller when available. Model-family and provider diversity are preferred, not mandatory, because the Advisor is non-authoritative and cannot approve or implement. Its actual independence dimensions and any degradation must still be recorded in the `DiversityAssessment`.

### 10.4 Diversity artifacts

`DiversityRequirements` is the policy artifact derived from governance mode, participant roles, and current policy version. Planning and Advisor requirements are derived from the immutable `ControlPlaneExecutionPolicy`, because they run before implementation-profile confirmation. Implementation and implementation-review requirements additionally intersect the confirmed `ImplementationExecutionProfile`. It declares mandatory and preferred dimensions without creating a dependency cycle between planning and implementation confirmation.

`DiversityAssessment` binds the requirements to the workflow run, task or planning round, participant principals, verified model inventory, selected runtime/provider/model tuples, context and review lineage, achieved dimensions, missing dimensions, and verdict: `SATISFIED`, `DEGRADED_RECORDED`, `DEGRADED_APPROVAL_REQUIRED`, or `BLOCKED`.

`DegradedDiversityAcceptance` is a human decision artifact valid only for `DIVERSITY_DEGRADED_APPROVAL_PENDING`. It binds the assessment hash, reason, scope, accepting principal, policy version, expiry, and affected plan/task subjects. It cannot waive principal separation of duties or allow self-review/self-gating.

---

## 11. Advisor architecture

The Advisor is a distinct, non-authoritative service.

Allowed capabilities:

```text
READ
ANALYZE
RESEARCH
RECOMMEND
```

Explicitly forbidden:

- Repository writes or file mutation.
- Shell commands that can mutate state.
- Dependency installation.
- Git commit, push, merge, or branch protection changes.
- Gate approval or override.
- Deployment or release promotion.
- Marking tasks complete.
- Producing implementation authorization.
- Satisfying independent reviewer or gatekeeper duties for any workflow; Advisor evidence may inform those roles but never substitutes for them.

The capability broker must enforce these restrictions. Prompt text is not enforcement.

Advisor output should be an immutable `AdviceArtifact` containing the subject hash, evidence references, recommendation, alternatives, uncertainty, model/runtime receipt, and expiration. An authorized planner or human may consume the advice; the Advisor cannot apply it.

### 11.1 Planner adjudication escalation

The Planning Engine invokes the Advisor only when Planner A records `NEEDS_ADVISOR` against a specific challenge. The request must be bounded to that challenge and include the canonical plan hash, evidence already considered, allowed research scope, budget, and deadline. The Advisor returns evidence and recommendations to both planners. Planner A then resumes adjudication and remains responsible for choosing `ACCEPTED`, `PARTIALLY_ACCEPTED`, `REJECTED`, another bounded `NEEDS_ADVISOR`, or `DEFERRED_TO_HUMAN`.

Advisor calls count against the workflow's Advisor-call and cost budgets. Exhaustion is handled by the Budget Manager and Recovery Engine; it cannot cause implicit acceptance or uncontrolled continuation.

---

## 12. Proposed runtime-adapter architecture

### 12.1 ImplementationExecutionProfile

`IMPLEMENTATION_MODEL_CONFIRMATION` is not confirmation of a single ambiguous model string. It is the human confirmation gate for an explicit, immutable, hash-addressed `ImplementationExecutionProfile`. The profile defines the allowed execution envelope for all implementation tasks in the approved workflow scope.

The profile contains at minimum:

- **Default implementation model behavior:** exact default, inherited default, constrained automatic resolution, or per-task human selection.
- **Agent-specific model overrides:** allowed exact model or constrained model set per implementation role or agent.
- **Global agent model behavior:** whether a global model is set, inherited, prohibited, or used only when no agent-specific rule exists.
- **Capability requirements by role:** minimum reasoning, coding, context, tool-use, review, security, and other relevant capabilities.
- **Allowed providers and model families:** allowlists, denylists, and any exact-model restrictions.
- **Model-diversity requirements:** mandatory and preferred relationships among implementation-time implementers, delegates, implementation reviewers, and gatekeepers. Planner and Advisor diversity is governed earlier by `ControlPlaneExecutionPolicy`.
- **Runtime constraints:** allowed adapters, versions or version ranges, runtime capabilities, sandbox requirements, and prohibited runtime modes.
- **Delegation model-selection rules:** which roles may resolve models for child tasks, whether child selection is automatic, and how child choices are attenuated from the parent profile.
- **Fallback rules:** ordered or policy-based fallbacks, prohibited fallbacks, and fail-closed behavior.
- **Automatic model resolution policy:** whether dynamic exact-model selection is allowed and for which roles/tasks.
- **Deterministic candidate selection:** finite candidate set, ordered ranking keys, tie-break rule, and maximum verification attempts.
- **Human reconfirmation conditions:** the complete set of changes that stale the confirmation.
- **Scope and subjects:** workflow, approved plan hash, applicable specification hash, task classes, repository, and policy version.

The precedence remains:

```text
Agent-specific model
→ Global agent model
→ Current runtime model
```

Precedence selects a candidate source; it does not authorize an out-of-profile model. The control plane may dynamically resolve exact models for individual tasks only when `automatic_model_resolution_allowed` is true for that role/task and the selected runtime/provider/model remains fully inside the confirmed profile.

`ImplementationExecutionProfileConfirmation` is the attributed human decision artifact. It binds the profile ID and canonical profile hash, workflow and plan subjects, specification hash where applicable, confirming principal, policy version, confirmation time, expiry, and decision-registry reference. The profile is not active without this artifact.

The confirmation becomes stale and the workflow returns to `IMPLEMENTATION_MODEL_CONFIRMATION_PENDING` when any bound element changes in a way not already authorized by the profile, including:

- Profile content or policy version.
- Approved plan or applicable specification hash.
- Agent/role mapping or capability requirements.
- Allowed provider, model family, exact-model, fallback, or automatic-resolution policy.
- Runtime adapter, version constraints, runtime instance constraints, or sandbox requirements.
- Diversity or independence requirements.
- Delegation model-selection or depth rules.
- Task scope, repository, workspace/worktree policy, allowed paths, capabilities/tools, or side effects.
- A newly required runtime/provider/model/capability outside the approved envelope.

Availability changes inside the profile do not by themselves expand it. The control plane may select another already-approved compliant candidate only when fallback and automatic-resolution rules permit it. Automatic selection must evaluate a finite profile-approved candidate set in canonical order using declared ranking keys and a deterministic final tie-break on canonical `provider/model/runtime` identity. Verification attempts are capped by the profile and Budget Manager. A policy-based fallback must compile to this total order before confirmation; an ambiguous or unbounded policy is invalid. Otherwise human reconfirmation is required. The profile is never silently broadened.

### 12.2 Runtime-neutral interface

Every runtime used by the control plane must implement one interface:

```text
AgentRuntime
  detect()
  describeCapabilities()
  listModels(authContext)
  verifyAuth(authContext)
  prepareExecution(executionRequest)
  execute(verifiedExecutionToken)
  cancel(executionId)
  collectReceipt(executionId)
  health()
```

`execute()` must reject raw model declarations and unverified requests. It accepts only a short-lived, single-use `VerifiedExecutionToken` issued after declaration and verification.

For every **implementation task**, the token binds at least:

- Workflow run ID.
- Task ID.
- Task attempt ID and execution phase.
- Final approved plan hash.
- Specification hash where applicable.
- `ImplementationContract` ID and canonical hash.
- `ImplementationExecutionProfile` ID and canonical hash.
- `ImplementationExecutionProfileConfirmation` decision ID and hash.
- Applicable `DiversityAssessment` ID and degraded-diversity acceptance ID, when required.
- Implementation grant ID and hash for mutating execution.
- Runtime adapter ID and version.
- Runtime instance ID.
- Provider ID.
- Exact model ID.
- Model capability requirements and verified capability result.
- Execution principal and authenticated principal digest.
- Workspace/worktree identity and root.
- Repository base SHA.
- Allowed paths.
- Allowed capabilities and tools.
- Allowed side effects.
- Prompt/input hash.
- Issued-at time, expiry, and unique nonce.
- External skill canonical ID, version, content digest, provenance digest, and activation-decision hash when an external skill is invoked.

Planning, Advisor, pre-implementation review, and non-mutating `DIRECT` runtime calls also require `Declare → Verify → Consume → Execute` and a `VerifiedExecutionToken`, but are governed by the immutable `ControlPlaneExecutionPolicy` and consume a phase-appropriate, least-privilege grant (`PlanningGrant`, `AdviceGrant`, `PreImplementationReviewGrant`, or `DirectReadGrant`). Implementation and implementation-review calls occur after profile confirmation and are governed by the `ImplementationExecutionProfile`, using `ImplementationGrant` or `ImplementationReviewGrant`. Tokens bind the current workflow/task/phase subjects; plan hash, profile confirmation, diversity acceptance, and implementation grants are mandatory only when those artifacts are applicable. No pre-implementation token can authorize implementation or repository mutation.

The execution receipt must include the token ID and canonical token hash and echo or cryptographically bind every applicable token field: workflow, task, attempt, phase, plan/specification/profile/confirmation/diversity/grant hashes, `context_hash` (ContextMemoryManager package binding, see §16.3), adapter/version, runtime instance, provider, exact model, capability requirements, principal, workspace/worktree, repository base/result SHA, allowed and observed paths/tools/side effects, prompt/input hash, external-skill subjects when applicable, issuance, expiry, nonce, timestamps, exit status, output hash, and evidence references. Receipt verification performs exact equality or allowed-subset checks for every bound field, including `context_hash` equality (draft vs optimized vs executed). Any missing field, mismatch, expired token, nonce replay, out-of-scope path/tool/side effect, `context_hash` mismatch, or external-skill digest/provenance/activation change invalidates the entire execution result. Invalid results cannot update task state, be accepted as evidence, or contribute to release readiness; they are routed to the Recovery Engine. Token usage fields in the receipt (input/output/cached tokens, retrieved/compressed sizes, cache hit/miss, artifact hashes) are consumed by ContextMemoryManager TokenEvidence (§16.3.9) and reconciled by the Budget Manager; missing or unverifiable usage is charged at the full reservation per §16.1 and marked `USAGE_UNVERIFIED` — savings are reported only where deterministically measurable, never estimated.

### 12.3 Declare → Verify → Consume → Execute

This principle must be implemented as four explicit state transitions:

1. **Declare:** the task declares role, capability, runtime, provider, model, tools, side effects, and diversity needs within its applicable execution policy: confirmed `ImplementationExecutionProfile` for implementation, otherwise `ControlPlaneExecutionPolicy`.
2. **Verify:** the selected adapter proves runtime presence, authentication, exact model availability, capability support, applicable-policy compliance, diversity compliance, and governance compliance.
3. **Consume:** the control plane atomically validates and pins the verified availability record, validates reusable subject-bound policy/confirmation/diversity artifacts, and consumes only the phase-appropriate single-use grant to issue a single-use execution token. Implementation execution consumes the per-task `ImplementationGrant`; it references but does not consume the workflow-scoped `ImplementationExecutionProfileConfirmation` or applicable diversity decision.
4. **Execute:** only the verified adapter accepts the token and returns a receipt proving what actually ran. Receipt verification is part of execution completion, not an optional post-processing step.

Configuration presence is never evidence of runtime availability.

### 12.4 Adapter dispositions

#### OpenCode

Reuse discovery and interactive integration patterns, but route all control-plane-managed execution through the common interface. Bind model discovery to the selected OpenCode instance and authenticated provider. Project capability grants into actual OpenCode tool permissions.

#### Codex

Replace the incomplete adapter contract. Add capability discovery, exact model selection, workspace binding, explicit sandbox policy, cancellation, and receipt parsing. Do not infer the effective model from the requested model.

#### Claude Code

Unify the generic adapter and separate live dispatcher. Preserve explicit allowed-tool configuration, add root binding and receipt verification, and remove reliance on prompt-only restrictions.

#### DeepSeek Harness

DeepSeek Harness is a **candidate replaceable runtime**, not the workflow owner.

Potentially reusable behind an adapter, subject to verification:

- Model invocation and streaming.
- Session/context transport.
- Tool-call transport.
- Structured output transport.
- Cancellation and timeout handling.
- Runtime-local sandboxing.
- Usage and execution receipts.
- Runtime health and model discovery.

Responsibilities that must remain in the AI Workflow control plane:

- Task routing and governance mode.
- Planning protocol and convergence.
- Human approvals.
- `ImplementationExecutionProfile` confirmation and staleness.
- Diversity assessment and degraded-diversity acceptance.
- Capability authorization.
- Delegation policy.
- Project/workflow state.
- Repository/worktree lifecycle.
- Evidence authority.
- Review separation of duties.
- Release readiness and deployment authorization.

DeepSeek Harness support must remain `candidate` until conformance, sandbox, model-binding, credential-isolation, cancellation, tamper, and adversarial tests pass.

---

## 13. Skill Resolver and external skill security

### 13.1 Current gap

The repository has multiple skill authorities and a docs-only community installation flow. Pipeline validation often proves that a directory exists, not that the authoritative runtime registry can resolve a compatible executable implementation.

### 13.2 Target resolver

The frozen authority is a single canonical registry artifact at `skills/canonical/registry.yaml`, validated by schemas under `contracts/skills/`. The Skill Resolver is the only runtime reader of this authority. Existing `skills/index.yaml`, `skills/registry.json`, authority files, graphs, host mappings, and website data become generated compatibility projections and cannot override the canonical record.

The canonical registry contains:

- Skill identity and semantic version.
- Artifact type: instruction contract, deterministic function, runtime handler, composite workflow, or guard.
- Input/output schemas.
- Required capabilities.
- Allowed side effects.
- Compatible runtimes.
- Trust source and lifecycle state.
- Content digest and signature metadata.
- Publisher and provenance.
- Dependency graph.

Generate `index.yaml`, host projections, website mirrors, and documentation from this source.

### 13.3 External skill activation

```text
Fetch metadata
→ Verify publisher identity/signature/transparency evidence
→ Verify digest
→ Safe extraction into quarantine
→ Reject traversal, links, devices, overwrite, bombs, and excess size/count
→ Validate schemas and metadata
→ Scan prompt/tool/capability policy
→ Human approval
→ Store content-addressed immutable artifact
→ Explicitly activate for named agents and tasks
```

An external skill receives the intersection of:

```text
agent grant ∩ skill allowlist ∩ task grant ∩ governance-mode policy
```

It never inherits all host-agent capabilities.

External-skill acquisition into a control-plane-owned quarantine cache uses `SupplyChainAcquisitionGrant` and cannot alter a target project. Activation always requires `SkillActivationGrant`. Installation or activation that changes controlled project/repository state is also a mutating `STANDARD` or `GOVERNED` task and therefore requires the approved plan, frozen implementation contract, confirmed `ImplementationExecutionProfile`, per-task `ImplementationGrant`, verified execution token, and evidence. Activation outside a target repository additionally requires `AdministrativeSkillActivationDecision`. Grants are issued by the authorization authority after quarantine verification, are stale on any skill ID/version/content/provenance/trust/scope change, and cannot be issued or approved by the skill being activated.

---

## 14. Proposed state and evidence model

### 14.1 Authoritative aggregates

```text
Project
  ├── Specification
  ├── WorkflowRun
  │     ├── RouteDecision
  │     ├── PlanCycle
  │     ├── Authorization
  │     ├── ImplementationExecutionProfile
  │     ├── DiversityAssessment
  │     ├── BudgetAccount
  │     ├── RecoveryDecision
  │     ├── TaskExecution
  │     ├── ReviewCycle
  │     └── ReleaseCandidate
  ├── RepositoryBinding
  └── EvidenceLedger
```

### 14.2 Workflow state

The workflow engine should use append-only events with optimistic concurrency and transactional projections. A transition appends the event and updates the current projection atomically.

Minimum planning and implementation states:

```text
REQUEST_ACCEPTED
ROUTE_SELECTED
SPEC_DRAFTED
DIVERSITY_ASSESSMENT_PENDING
DIVERSITY_DEGRADED_APPROVAL_PENDING
DIVERSITY_DEGRADED_ACCEPTED
DIVERSITY_BLOCKED
PLANNING
PLAN_UNDER_CHALLENGE
PLAN_UNDER_ADJUDICATION
HUMAN_PLAN_DECISION_PENDING
PLAN_READY
PLAN_CONVERGED
PLAN_ESCALATED
HUMAN_PLAN_APPROVAL_PENDING
HUMAN_PLAN_APPROVED
IMPLEMENTATION_CONTRACT_FROZEN
WORKSPACE_PROVISIONING_PENDING
WORKSPACE_READY
IMPLEMENTATION_MODEL_CONFIRMATION_PENDING
IMPLEMENTATION_EXECUTION_PROFILE_CONFIRMED
IMPLEMENTATION_DIVERSITY_ASSESSMENT_PENDING
IMPLEMENTATION_AUTHORIZED
DIRECT_EXECUTING
IMPLEMENTING
VERIFYING
REVIEWING
RECOVERY_DECISION_PENDING
RECOVERING
RECOVERY_ESCALATION_PENDING
BUDGET_EXHAUSTED
BUDGET_AMENDMENT_PENDING
BUDGET_AMENDED
SKILL_ACQUISITION_AUTH_PENDING
SKILL_ACQUISITION_AUTHORIZED
SKILL_ACQUISITION_EXECUTING
SKILL_QUARANTINE_VERIFYING
SKILL_ACTIVATION_AUTH_PENDING
SKILL_ACTIVATION_AUTHORIZED
SKILL_ACTIVATION_EXECUTING
SKILL_ACTIVATION_RECEIPT_VERIFYING
REPOSITORY_PUBLISH_AUTH_PENDING
REPOSITORY_PUBLISH_AUTHORIZED
REPOSITORY_PUBLISH_EXECUTING
REPOSITORY_PUBLISH_RECEIPT_VERIFYING
MERGE_APPROVAL_PENDING
MERGE_AUTHORIZED
MERGE_EXECUTING
MERGE_RECEIPT_VERIFYING
EXTERNAL_WRITE_AUTH_PENDING
EXTERNAL_WRITE_AUTHORIZED
EXTERNAL_WRITE_EXECUTING
EXTERNAL_WRITE_RECEIPT_VERIFYING
RELEASE_CANDIDATE
RELEASE_READY
RELEASE_APPROVAL_PENDING
RELEASE_AUTHORIZED
RELEASE_EXECUTING
RELEASE_RECEIPT_VERIFYING
DEPLOYMENT_APPROVAL_PENDING
DEPLOYMENT_AUTHORIZED
DEPLOYMENT_EXECUTING
DEPLOYMENT_RECEIPT_VERIFYING
RELEASED
COMPLETED
REJECTED
FAILED
CANCELLED
EXPIRED
QUARANTINED
ABORTED
```

`PLAN_READY` is a validation-complete lightweight `STANDARD` plan awaiting human approval. `PLAN_CONVERGED` is valid only after the full `GOVERNED` convergence criteria pass. `IMPLEMENTATION_MODEL_CONFIRMATION_PENDING` is retained as the workflow state name required by policy, but its only valid resolution is a human-confirmed `ImplementationExecutionProfile`; it must not be satisfied by an ambiguous model name. `DIVERSITY_ASSESSMENT_PENDING` occurs before Planner A begins. `DIVERSITY_DEGRADED_APPROVAL_PENDING` is a blocking state that may recur before governed planning or implementation whenever mandatory diversity cannot be satisfied. Human acceptance transitions to `DIVERSITY_DEGRADED_ACCEPTED`, records a `resume_state` and assessment hash, and then resumes only that recorded state. Rejection transitions to `ABORTED`; any assessment-subject change invalidates acceptance and returns to `DIVERSITY_ASSESSMENT_PENDING`.

`DiversityAssessment.verdict: BLOCKED` is non-waivable when principal separation, self-review, self-gating, context-lineage integrity, or another mandatory non-degradable condition fails. It transitions to `DIVERSITY_BLOCKED` and then `RECOVERY_DECISION_PENDING`; Recovery may select `REVERIFY` to discover different compliant participants or `ABORT` when none exist. It can never transition to degraded human acceptance.

Mode-specific legal workflow paths are:

```text
DIRECT:
  REQUEST_ACCEPTED → ROUTE_SELECTED → DIRECT_EXECUTING → VERIFYING → COMPLETED

STANDARD mutation:
  REQUEST_ACCEPTED → ROUTE_SELECTED → SPEC_DRAFTED → PLANNING → PLAN_READY
  → HUMAN_PLAN_APPROVAL_PENDING → HUMAN_PLAN_APPROVED
  → IMPLEMENTATION_CONTRACT_FROZEN
  → WORKSPACE_PROVISIONING_PENDING → WORKSPACE_READY
  → IMPLEMENTATION_MODEL_CONFIRMATION_PENDING
  → IMPLEMENTATION_EXECUTION_PROFILE_CONFIRMED
  → IMPLEMENTATION_DIVERSITY_ASSESSMENT_PENDING → IMPLEMENTATION_AUTHORIZED
  → IMPLEMENTING → VERIFYING → REVIEWING
  → [COMPLETED | REPOSITORY_PUBLISH_AUTH_PENDING]

GOVERNED:
  REQUEST_ACCEPTED → ROUTE_SELECTED → SPEC_DRAFTED → DIVERSITY_ASSESSMENT_PENDING
  → [PLANNING | DIVERSITY_DEGRADED_APPROVAL_PENDING → DIVERSITY_DEGRADED_ACCEPTED → PLANNING]
  → [DIVERSITY_BLOCKED → RECOVERY_DECISION_PENDING → DIVERSITY_ASSESSMENT_PENDING | ABORTED]
  → PLAN_UNDER_CHALLENGE ↔ PLAN_UNDER_ADJUDICATION
  → [HUMAN_PLAN_DECISION_PENDING → PLAN_UNDER_ADJUDICATION | ABORTED]
  → PLAN_CONVERGED → HUMAN_PLAN_APPROVAL_PENDING → HUMAN_PLAN_APPROVED
  → IMPLEMENTATION_CONTRACT_FROZEN
  → WORKSPACE_PROVISIONING_PENDING → WORKSPACE_READY
  → IMPLEMENTATION_MODEL_CONFIRMATION_PENDING
  → IMPLEMENTATION_EXECUTION_PROFILE_CONFIRMED
  → IMPLEMENTATION_DIVERSITY_ASSESSMENT_PENDING
  → [IMPLEMENTATION_AUTHORIZED
     | DIVERSITY_DEGRADED_APPROVAL_PENDING → DIVERSITY_DEGRADED_ACCEPTED → IMPLEMENTATION_AUTHORIZED
     | DIVERSITY_BLOCKED → RECOVERY_DECISION_PENDING → IMPLEMENTATION_DIVERSITY_ASSESSMENT_PENDING | ABORTED]
  → IMPLEMENTING → VERIFYING → REVIEWING
  → [COMPLETED | REPOSITORY_PUBLISH_AUTH_PENDING]

Escalated plan:
  PLAN_ESCALATED → [PLANNING | PLAN_UNDER_ADJUDICATION | ABORTED]

Downstream side effects after review:
  REVIEWING → REPOSITORY_PUBLISH_AUTH_PENDING → REPOSITORY_PUBLISH_AUTHORIZED
  → REPOSITORY_PUBLISH_EXECUTING → REPOSITORY_PUBLISH_RECEIPT_VERIFYING
  → MERGE_APPROVAL_PENDING → MERGE_AUTHORIZED → MERGE_EXECUTING → MERGE_RECEIPT_VERIFYING
  → RELEASE_CANDIDATE → RELEASE_READY → RELEASE_APPROVAL_PENDING → RELEASE_AUTHORIZED
  → RELEASE_EXECUTING → RELEASE_RECEIPT_VERIFYING
  → DEPLOYMENT_APPROVAL_PENDING → DEPLOYMENT_AUTHORIZED
  → DEPLOYMENT_EXECUTING → DEPLOYMENT_RECEIPT_VERIFYING → RELEASED

External-system mutation outside that path:
  EXTERNAL_WRITE_AUTH_PENDING → EXTERNAL_WRITE_AUTHORIZED
  → EXTERNAL_WRITE_EXECUTING → EXTERNAL_WRITE_RECEIPT_VERIFYING

External-skill lifecycle:
  SKILL_ACQUISITION_AUTH_PENDING → SKILL_ACQUISITION_AUTHORIZED
  → SKILL_ACQUISITION_EXECUTING → SKILL_QUARANTINE_VERIFYING
  → SKILL_ACTIVATION_AUTH_PENDING → SKILL_ACTIVATION_AUTHORIZED
  → SKILL_ACTIVATION_EXECUTING → SKILL_ACTIVATION_RECEIPT_VERIFYING

Budget amendment:
  BUDGET_EXHAUSTED → RECOVERY_DECISION_PENDING
  → [RECOVERY_ESCALATION_PENDING → BUDGET_AMENDMENT_PENDING → BUDGET_AMENDED | ABORTED]
```

`PLAN_ESCALATED` requires a human decision that selects one of its three named transitions. External writes may interrupt only `REVIEWING`, `RELEASE_READY`, or `RECOVERING`; their exact source is persisted as `resume_state`. Administrative external-skill lifecycle is a standalone path `REQUEST_ACCEPTED → ROUTE_SELECTED → SKILL_ACQUISITION_AUTH_PENDING → … → SKILL_ACTIVATION_RECEIPT_VERIFYING → COMPLETED`. Target-project skill activation is a task inside `IMPLEMENTING`; a valid receipt completes that task and returns the workflow to `IMPLEMENTING`. A valid `ActionReceipt` advances each `*_RECEIPT_VERIFYING` state to its next named state or exact stored resume state; an invalid receipt enters `RECOVERY_DECISION_PENDING`. `BUDGET_AMENDED` similarly returns only to its stored state, while non-amendable exhaustion goes from `RECOVERY_DECISION_PENDING` directly to `ABORTED`.

From any nonterminal state, a typed failure transitions to `RECOVERY_DECISION_PENDING`. The Recovery Engine decision transitions to `RECOVERING`, which may move only to the exact target state named in the decision; `ESCALATE` uses `RECOVERY_ESCALATION_PENDING`, where a human selects a policy-permitted named target or `ABORTED`. `QUARANTINED` transitions only to `RECOVERY_DECISION_PENDING`. Terminal states are `COMPLETED`, `RELEASED`, `REJECTED`, `FAILED`, `CANCELLED`, `EXPIRED`, and `ABORTED`.

Each `TaskExecution` has its own state machine:

```text
TASK_DECLARED
→ TASK_EXECUTION_POLICY_RESOLVED
→ TASK_DIVERSITY_ASSESSED
→ TASK_AUTHORIZATION_PENDING
→ TASK_AUTHORIZED
→ TASK_TOKEN_ISSUED
→ TASK_RUNNING
→ TASK_RECEIPT_VERIFYING
→ TASK_VERIFIED
→ TASK_COMPLETED
```

Task terminal/compensating states are `TASK_REJECTED`, `TASK_FAILED`, `TASK_CANCELLED`, `TASK_EXPIRED`, `TASK_QUARANTINED`, `TASK_RECOVERY_PENDING`, and `TASK_ABORTED`. A retry creates a new attempt ID and token; it never reuses a consumed token or task grant.

### 14.3 Code-enforced implementation authorization

Before any repository-mutating `STANDARD` or `GOVERNED` task can run, the workflow must reach `IMPLEMENTATION_AUTHORIZED` once for the approved implementation envelope. Each individual task/attempt must then separately reach `TASK_AUTHORIZED` and receive its own grant/token. The workflow transition requires all of:

- Current state is `IMPLEMENTATION_DIVERSITY_ASSESSMENT_PENDING` with a `SATISFIED` assessment, or `DIVERSITY_DEGRADED_ACCEPTED` with `resume_state: IMPLEMENTATION_AUTHORIZED`; the valid `IMPLEMENTATION_EXECUTION_PROFILE_CONFIRMED` artifact remains a required predecessor.
- Approved plan hash equals current canonical plan hash.
- Human approval decision is valid, fresh, attributable, and bound to that plan hash.
- `ImplementationContract` hash is valid and bound to the approved plan/specification and current task DAG.
- `ImplementationExecutionProfileConfirmation` is valid, fresh, attributable, and bound to the current profile hash and selected implementation task scope.
- Applicable `DiversityAssessment` is satisfied, recorded as non-blocking degradation for `STANDARD`, or accompanied by valid degraded-diversity human acceptance for `GOVERNED`.
- Required capability grant has been issued.
- Repository base SHA and worktree identity are fixed.
- No blocking challenge, validation failure, or unresolved terminal failure exists.
- Sufficient workflow and task budget remains.
- Delegation depth and side-effect policy permit the intended executor.

`IMPLEMENTATION_AUTHORIZED` authorizes the workflow's approved implementation envelope once; it does not authorize any task to run by itself. Each task/attempt must separately reach `TASK_AUTHORIZED`. The authorization service then emits a distinct, single-use `ImplementationGrant` bound to exactly one task ID and attempt, the implementation-contract, plan and specification hashes, `ImplementationExecutionProfile` and confirmation hashes, applicable diversity decisions, workspace, base SHA, allowed paths, allowed operations, allowed side effects, and expiry. Exact task runtime/provider/model may be resolved later only within that bound profile and must be captured in the task's `VerifiedExecutionToken`.

The `ImplementationGrant` is consumed exactly once to issue the task token and transitions to `TOKEN_ISSUED`; it is never presented or reused afterward. The runtime accepts and consumes the `VerifiedExecutionToken` exactly once to start execution and atomically derives a non-transferable `ExecutionLease`. Every mutating operation presents that lease, not the already-consumed token or grant. Repository and runtime services validate the lease's token hash, execution ID, scope, workspace, paths, tools, side effects, and expiry before each operation. The lease expires on completion, cancellation, timeout, runtime-instance change, or token-scope violation and cannot start another execution. The final receipt includes the complete lease operation-log hash.

Any change to the plan, specification where bound, profile or confirmation, diversity requirement or acceptance, selected model outside approved automatic-resolution/fallback rules, base SHA, task scope, capability set, allowed paths, allowed side effects, or workspace invalidates the grant and returns the workflow to the appropriate confirmation or approval state. Any need to leave the confirmed profile returns the workflow specifically to `IMPLEMENTATION_MODEL_CONFIRMATION_PENDING`. A `DIRECT` workflow cannot receive an `ImplementationGrant`; it must be rerouted before mutation.

### 14.4 Architecture contracts

- **`ControlPlaneExecutionPolicy`:** immutable, versioned policy at `config/governance/control-plane-execution-policy.yaml` governing runtime/provider/model/capability/diversity constraints for `DIRECT`, planning, Advisor, and pre-implementation review before an implementation profile exists. The control-plane governance authority owns changes; runtimes cannot modify it.
- **`ImplementationContract`:** immutable artifact frozen after human plan approval and before profile confirmation. It binds approved plan/specification hashes, requirement-to-task mapping, task IDs and dependency DAG, acceptance/test obligations, allowed implementation scope, prohibited scope, repository/base constraints, and contract hash. `packages/control-plane/planning/` produces it deterministically from approved artifacts; `packages/control-plane/authorization/` validates it and no runtime may rewrite it.
- **`ImplementationExecutionProfile`:** immutable policy envelope for implementation model/runtime resolution, role capabilities, providers/model families, diversity, delegation, fallbacks, and reconfirmation rules.
- **`ImplementationExecutionProfileConfirmation`:** attributed human decision bound to the profile hash and workflow subjects.
- **`DiversityRequirements`:** mode- and role-specific mandatory/preferred independence policy.
- **`DiversityAssessment`:** verified inventory and participant assessment proving satisfied, recorded-degraded, approval-required, or blocked status.
- **`DegradedDiversityAcceptance`:** subject-bound human acceptance permitting a `GOVERNED` workflow to continue under explicitly recorded degraded model-family diversity; it never waives principal separation of duties.
- **`RepositoryPublishGrant`:** single-use grant for push or pull-request mutation, bound to repository, remote, ref, commit/diff hash, principal, allowed operation, policy, expiry, and nonce.
- **`ExternalWriteGrant`:** single-use grant for an external-system mutation, bound to destination, object/action, payload hash, principal, policy, expiry, and nonce.
- **`MergeGrant`:** single-use grant bound to repository, pull request, reviewed head SHA, checks/evidence hash, merge method, principal, policy, expiry, and nonce.
- **`ReleaseGrant`:** single-use grant bound to release artifact/SHA, readiness evidence hash, release channel, principal, policy, expiry, and nonce.
- **`DeploymentGrant`:** single-use grant bound to immutable release artifact, environment, deployment plan, rollback artifact, principal, policy, expiry, and nonce.
- **`SkillActivationGrant`:** single-use grant bound to canonical skill ID/version, content/provenance digest, quarantine verdict, activation scope, target project/repository when applicable, activating principal, policy, expiry, and nonce. Target-project activation requires both this trust grant and the task's `ImplementationGrant`.
- **`AdministrativeSkillActivationDecision`:** attributed human decision permitting activation outside a target repository; it binds the same skill/trust subjects and cannot authorize project mutation.
- **`PhaseGrantEnvelope`:** common schema for `DirectReadGrant`, `PlanningGrant`, `AdviceGrant`, `PreImplementationReviewGrant`, `ImplementationReviewGrant`, `RecoveryGrant`, and `SupplyChainAcquisitionGrant`. It binds grant type, issuing authority, workflow/task/attempt/phase, principal, subject hashes, policy/profile hash, capabilities, tools, paths, allowed side effects, budget reservation, issued-at, expiry, nonce, and single-use token-issuance status.
- **`WorkspaceProvisioningGrant`:** narrow pre-implementation grant bound to project/repository, approved base SHA, worktree path/lease, owner principal, no-content-write invariant, expiry, and nonce. It authorizes isolated checkout metadata only and produces `WorkspaceEvidence`; implementation grants bind the resulting workspace identity.
- **`BudgetPolicy`:** immutable versioned limits, reservation rules, conservative accounting, amendment permissions/maxima, and classification deadlines owned by the Budget Manager.
- **`BudgetAmendmentDecision`:** attributed human decision bound to workflow/task, exhausted dimension, prior limit/consumption, approved delta/new limit, policy maximum, reason, expiry, and resume state.
- **`ExecutionLease`:** non-transferable, process-scoped authorization derived atomically when a valid execution token is consumed. It binds token hash, execution ID, task/attempt, runtime instance, workspace, allowed paths/tools/side effects, start/expiry, and append-only operation log.
- **`VerifiedActionToken`:** single-use token for a non-`AgentRuntime` side effect such as push, PR mutation, merge, external write, skill activation, release, or deployment. It binds the downstream grant hash, subject/payload/destination hashes, principal, tool/service endpoint, policy, issued-at, expiry, and nonce.
- **`ActionReceipt`:** exact result proof from the repository/external/release/deployment service, echoing the action-token hash and bound subjects plus observed target, operation, resulting state/hash, timestamp, status, and audit evidence.
- **`MemoryArtifact`:** immutable content-addressed memory unit owned by `packages/control-plane/context-memory-manager/memory-store/`. Binds memory ID, project/run/task scope, memory type, subject hash, source refs, provenance, authoritative flag, model/runtime used, content hash, creation time, freshness, compression level, and access policy (see §16.3.6). Any field change creates a new ID with a `supersedes` link.
- **`ContextPackage`:** per-role bound assembly produced by `ContextBuilder` and consumed opaquely by runtimes. Binds package ID, role, project/run/task/attempt IDs, plan/spec/contract/profile-policy hashes, grant ID, repo SHA, `context_hash`, freshness map, priority manifest (P0–P4), `reservation_id`, and P4 descriptors (see §16.3.5).
- **`FreshnessPolicy`:** states FRESH/STALE/SUPERSEDED/INVALID, bound source events (spec/ADR/plan/contract/policy/SHA/grant), and stale-critical consumption rules (see §16.3.7).
- **`TokenEvidence`:** measured-only evidence per package/receipt: input/output/cached tokens, retrieved/included/compressed bytes, artifact refs with freshness, context hashes, cache hit/miss, deduped bytes, P3 summarization savings, deferred P4 bytes; `savings_vs_unoptimized` only when a baseline was actually constructed (see §16.3.9).
- **`RolePackagePolicy`:** per-role include/exclude + isolation rationale for Planner A, Planner B, Advisor, Implementer, Reviewer (see §16.3.5).

Every downstream grant is issued only from its named pending state after required gates pass, is consumed once to issue an exact `VerifiedActionToken`, and is recorded as consumed before the side effect. The owning repository/external/release/deployment service is the token consumer and must emit an exact `ActionReceipt`; if an agent runtime performs the action, its `VerifiedExecutionToken` additionally binds the action-token hash. Subject, payload, destination, principal, policy, or evidence changes stale the grant and return to its pending state. Missing/mismatched receipts and replays are rejected. Downstream grants cannot authorize source implementation and never substitute for an `ImplementationGrant`.

All phase grants are issued and consumed by `packages/control-plane/authorization/` under `PhaseGrantEnvelope`. A grant is stale when its principal, subject hash, applicable policy/profile, capability/tool/path/side-effect scope, budget reservation, or workspace changes. Supply-chain acquisition grants authorize quarantine-cache acquisition only; target-project activation requires a per-task `ImplementationGrant`. Recovery grants authorize only the exact Recovery Engine action and cannot broaden the failed task's scope.

### 14.5 Evidence model

Every evidence record should include:

- Evidence ID and type.
- Project, run, spec, plan, task, and execution IDs.
- Subject kind and cryptographic subject hash.
- Repository base and resulting SHA where applicable.
- Producing principal and role.
- Runtime, provider, model, and adapter receipt.
- Capability grant and authorization references.
- `ImplementationExecutionProfile`, confirmation, and staleness status.
- `DiversityRequirements`, `DiversityAssessment`, verified model inventory, and degraded-diversity acceptance where applicable.
- Budget reservation, consumption, and recovery-decision references.
- Source artifact hashes.
- `context_hash`, `memory_artifact_refs[]` ({memory_id, content_hash, freshness at use}), and `TokenEvidence` ref (see §16.3.9; measured-only, no estimated savings).
- Context lineage (`isolated | controlled-share`) for Planner A/B, implementer/reviewer, and delegation chains.
- Timestamp, expiry/freshness policy, and lineage.
- Signature or hash-chain fields.

Evidence projections should answer:

- What was declared?
- What was verified?
- What authorization was consumed?
- What executed?
- What context was provided, at what freshness, and what did it cost (measured)?
- What changed?
- What was tested and reviewed?
- Who was independent from whom?
- Why is release currently ready or blocked?

---

## 15. Delegation Engine and reference patterns

The local `delegate` skill contains useful protocol ideas: bounded turns, success criteria, structured handoff, retry/escalation, and audit entries. The executable `orchestrate-workers.js` does not yet implement those semantics and runs tasks synchronously.

No external `delegate-skills` dependency was found. Its patterns should be evaluated as references, not adopted automatically.

Recommended Delegation Engine capabilities:

1. Structured `DelegationRequest` with scope, inputs, allowed paths, success criteria, verification plan, budget, timeout, and fallback.
2. One execution identity and capability grant per delegated task.
3. Isolated Git worktree for every mutating delegate.
4. Runtime/model resolution per task, constrained by the parent workflow's confirmed `ImplementationExecutionProfile`.
5. Durable heartbeats, logs, checkpoints, and cancellation.
6. Retry classification: transient runtime, verification failure, policy denial, or deterministic task failure.
7. Structured `DelegationResult` containing diff, tests, evidence, unresolved issues, and handback status.
8. Independent verification before acceptance.
9. Quarantine on partial or suspicious execution.
10. Recovery by clean worktree disposal, checkpoint replay, or bounded repair—not blind continuation.

The parent workflow remains authoritative. A delegate cannot approve its own output, expand its scope, alter its grant, or mark the parent task complete.

Delegation context is governed by `ContextMemoryManager` (§16.3.5, §16.3.10): the Delegation Engine requests an attenuated child `ContextPackage` from `ContextBuilder` (strict subset of the parent package, decremented depth, carved sub-budget, narrowed paths/tools/side effects). The child grant (`may_delegate`, `max_delegation_depth`) and profile delegation rules bind the package; depth/attenuation violations are policy denials routed to Recovery. The parent ingests only a `DelegatedResultSummary` + artifact refs (raw output archived, never auto-promoted to project memory). Delegated model selection follows the confirmed profile; any out-of-profile selection stales confirmation per §14.3.

### 15.1 Delegation-depth policy

Delegation depth is enforced by capability grants, not by prompt convention.

Safe default:

```text
control-plane depth = 0
direct worker depth = 1
maximum permitted depth = 1
worker may_delegate = false
```

This permits the control plane to delegate bounded worker tasks while preventing workers from recursively creating additional delegates. A deeper chain is allowed only when the delegating principal's grant explicitly contains `may_delegate: true`, a numeric `max_delegation_depth`, permitted delegate roles, a sub-budget, and allowed capability attenuation rules. A child grant must be strictly no more powerful than its parent, must decrement the remaining depth, and cannot expand paths, tools, side effects, budget, or authorization scope. Missing or exhausted depth causes a policy denial routed to the Recovery Engine.

Delegated model selection follows the profile's role-specific and delegation rules. A delegate may automatically resolve an exact model only when the confirmed profile allows automatic resolution for that child role and the candidate remains within the allowed runtime, provider, model family, capability, fallback, and diversity envelope. A child cannot widen the profile or choose a fallback prohibited to the parent. Any required out-of-profile selection stales confirmation and returns the workflow to `IMPLEMENTATION_MODEL_CONFIRMATION_PENDING`.

---

## 16. Budget Manager and Recovery Engine

### 16.1 Budget Manager

The Budget Manager is an authoritative control-plane service. It reserves, measures, and reconciles deterministic limits at workflow and task scope for:

- Total workflow cost.
- Input, output, and total tokens.
- Model calls.
- Planning rounds.
- Advisor calls.
- Delegated workers and delegation depth.
- Maximum parallelism.
- Retries by class and total retries.
- Execution duration and workflow wall-clock duration.
- CI and compute usage where measurable.

Budgets are declared before execution, reserved before dispatch, consumed from verified receipts, and reconciled after completion or failure. Child task and delegate budgets are carved from the parent budget and cannot exceed it. Agents and runtimes cannot raise their own limits. Dispatch is forbidden when a worst-case reservation cannot be computed. If a runtime receipt omits or cannot verify usage, accounting charges the full reserved upper bound and marks the receipt `USAGE_UNVERIFIED`; the result is routed to `REVERIFY` and cannot release unused reservation. This is the frozen conservative fail-closed policy.

`ContextMemoryManager` integration (frozen): the Budget Manager owns all limits; ContextMemoryManager requests a context reservation (`reservation_id` bound in every `ContextPackage`), packs P0→P1→P2→P3 within the reservation via `TokenOptimizer`, serves P4 as descriptors only, and reports measured usage/savings (§16.3.9) for reconciliation. On over-budget P0 it emits `BUDGET_EXCEEDED` to Recovery/Amendment and never silently truncates P0. Amendment invalidates outstanding reservations and unstarted task tokens (including context-bound tokens) and resumes deterministically; it never broadens memory, capability, or profile authority.

Budget exhaustion emits an immutable `budget.exhausted` workflow event identifying the dimension, limit, consumed amount, reservation state, task, and execution. The workflow stops the affected progression and asks the Recovery Engine for a deterministic action. Exhaustion never causes implicit fallback, approval, unmetered retries, or uncontrolled continuation.

When `BudgetPolicy` marks the dimension amendable, Recovery selects `ESCALATE` and transitions to `RECOVERY_ESCALATION_PENDING`, then to `BUDGET_AMENDMENT_PENDING`. A human may issue `BudgetAmendmentDecision` only within the policy's absolute maximum and permitted dimensions. Approval transitions through `BUDGET_AMENDED`, invalidates outstanding reservations and unstarted task tokens, recomputes the workflow budget, and resumes the recorded state with new grants/tokens as needed. Rejection, expiry, or a request above the policy maximum transitions to `ABORTED`. Budget amendment does not broaden model, capability, path, side-effect, or profile authority. Non-amendable exhaustion goes from `RECOVERY_DECISION_PENDING` directly to `ABORTED` without entering amendment.

### 16.2 Recovery Engine

The Recovery Engine consumes a typed failure plus current workflow state, authorization freshness, evidence, remaining budget, and repository/worktree condition. It returns one deterministic action:

```text
RETRY | REPLAN | REVERIFY | ROLLBACK | QUARANTINE | ESCALATE | ABORT
```

The decision includes reason code, prerequisites, affected scope, authorization impact, budget impact, evidence requirements, and next permitted state. Recovery cannot weaken policy, mint approval, expand a grant, or bypass a budget. Classification uses the first matching predicate in the following ordered table, making the initial recovery action deterministic:

| Priority | Failure predicate | Initial action |
|---:|---|---|
| 1 | Partial execution, unknown side effects, or integrity cannot be established | `QUARANTINE` |
| 2 | Explicit non-amendable policy denial | `ABORT` |
| 3 | Policy decision is explicitly classified as requiring authorized human judgment | `ESCALATE` |
| 4 | Stale profile confirmation, grant, approval, token subject, or changed plan/specification | `REVERIFY` and return to the required confirmation/approval state |
| 5 | Unavailable model/provider/runtime or unverifiable execution/usage receipt | `REVERIFY` |
| 6 | Merge conflict or deterministic non-transient test/CI failure changes implementation assumptions | `REPLAN` |
| 7 | Worktree contains known reversible authorized changes and rollback evidence is complete | `ROLLBACK` |
| 8 | Transient runtime, delegation timeout with proven zero side effects, transient test, or transient CI failure, with retry budget remaining | `RETRY` |
| 9 | Exhausted budget dimension, including retry budget, with `human_amendment_allowed: true` | `ESCALATE` |
| 10 | Exhausted budget dimension with `human_amendment_allowed: false`, or unclassified failure after classification deadline | `ABORT` |

After `QUARANTINE`, a new deterministic classification runs against preserved evidence: complete rollback evidence selects `ROLLBACK`; changed assumptions select `REPLAN`; a required human decision selects `ESCALATE`; otherwise select `ABORT`. No table cell leaves the initial action to model discretion.

Predicate terms are canonical data, not model judgments:

- `transient` means the failure reason code appears in the versioned `FailureClassifierCatalog.transient_reason_codes` and verified evidence proves zero unauthorized side effects.
- `amendable` means the exhausted dimension has `human_amendment_allowed: true` in the confirmed `BudgetPolicy`; otherwise it is non-amendable.
- `changed assumptions` means the canonical hash of plan inputs, requirements, repository base, or verified environment differs from the hash bound to the current plan/task.
- `complete rollback evidence` means the `RollbackEvidence` schema proves pre-state snapshot, authorized change set, reverse action, post-rollback verification, and subject hashes.
- `classification deadline` is a fixed duration per failure class in `FailureClassifierCatalog`; expiry selects priority 10 `ABORT`.
- A reason code absent from the catalog is unclassified and cannot be retried.

All recovery attempts have attempt IDs, consume budget, preserve prior evidence, and are bounded. Repeated recovery cannot create an infinite retry loop. Mutating recovery operations require a valid grant or a narrowly scoped recovery grant issued by the control plane.

### 16.3 ContextMemoryManager — first-class control-plane subsystem (architecture-only, not implemented)

**Disposition:** `BUILD NEW`. **Status:** architecture extension only. No code, runtime, provider, or model selection by this document. This subsystem closes the memory/context/token-optimization gap identified on 2026-10-05: the freeze candidate preserved Budget Manager token accounting, workflow/project state, specifications, and evidence, but had no explicit executable system for minimizing unnecessary model context while preserving reliable long-term project memory. Prior `context-memory`/`context-compressor` contracts are instruction-level, invocation memoization is implemented-but-not-active, and semantic retrieval is NOT FOUND (see `docs/token-context-memory-efficiency-audit.md`).

**Ownership invariant (frozen):** The AI Workflow control plane owns memory/context policy via `packages/control-plane/context-memory-manager/`. Runtime adapters (`packages/runtime-adapters/*`) and `packages/runtime-core/` must not persist, reinterpret, or promote working memory to project memory. They receive an opaque `ContextPackage` + `context_hash` (bound in the `VerifiedExecutionToken`) and return receipts. Promotion occurs only via `MemoryStore.commit()` behind a valid phase/implementation grant and freshness check.

**Budget invariant (frozen):** Budget Manager remains the sole authority for token/cost limits (§16.1). `ContextMemoryManager` is a budget consumer/optimizer: it requests reservations, packs within them, reports measured usage, and routes `BUDGET_EXCEEDED` to Recovery. It never sets limits, never silently expands budgets, and never silently drops P0 to fit a budget.

#### 16.3.1 Memory classes

| Class | Scope | Lifetime | Owner | Content examples | Lossy? |
|---|---|---|---|---|---|
| Authoritative project memory | Project (+ spec/run/task refs) | Durable; immutable versions, supersede-only | `MemoryStore`; source authorities remain Specifications / Planning / Authorization / Project State | Requirements text, approved spec hash+sections, security policy hash, `ImplementationContract`, active `PhaseGrantEnvelope`/downstream grants, acceptance criteria, current task scope/DAG slice | NEVER lossy. P0 exact-inclusion or hash-bound reference with guaranteed on-demand fetch |
| Semantic project memory | Project | Durable, versioned, invalidated on source change | `MemoryStore` (generated index; authority stays with source) | Entity glossary, decision summaries with ADR refs, constraint digests, semantic index entries pointing at authoritative sections | Generated; must carry `source_refs[]` + `authoritative:false` |
| Episodic execution memory | Run → Task → Attempt | Bounded by run retention; append-only; incrementally summarized, raw hash-pinned | ContextMemoryManager; evidence refs consumed by Evidence Ledger | Attempt transcript digests, tool-result hashes, receipt IDs, recovery decisions, budget consumption events | Raw immutable; summaries are P3/P4 with provenance |
| Agent/task working memory | Single TaskAttempt + ExecutionLease | Ephemeral; created at `TASK_TOKEN_ISSUED`, destroyed/quarantined at terminal state | `ContextBuilder` per execution; bound to token + lease | Assembled `ContextPackage`, retrieved slices, scratch notes (never written back as authoritative) | Ephemeral; never promoted without re-validation |

#### 16.3.2 Components

| Component | Responsibility | Key I/O |
|---|---|---|
| `MemoryStore` | Sole writer/owner of `MemoryArtifact`s; content-addressed immutable store; project-isolated namespaces; secret/PII rejection at write; supersede chains | `commit(candidate, grant_ref, freshness_proof) → MemoryArtifact \| REJECT`; `supersede(old_id, new_id, cause_event)` |
| `MemoryRetriever` | Policy-filtered semantic + exact retrieval; capability/project scoping; deterministic relevance ranking; never returns SUPERSEDED/INVALID as FRESH | `retrieve(query{subject_hash, role, capability, task_scope, budget_hint}) → ranked[{artifact_ref, relevance_score, freshness, priority_class}]` |
| `ContextBuilder` | Deterministic per-role `ContextPackage` assembler; enforces never-lossy P0, isolation slices, hash binding to plan/spec/profile/grant/SHA | `build(request{role, task_id, attempt, plan_hash, spec_hash, profile_hash, grant_id, model_window, reservation_id}) → ContextPackage` |
| `ContextCompressor` | Lossy operations ONLY on non-authoritative history (P3); extractive-first; preserves `source_refs[]`; rejects P0/P1 | `compress(artifact_refs[P3-eligible], level) → SummaryArtifact`; P0/P1 → `COMPRESSION_DENIED_AUTHORITATIVE` |
| `ContextCache` | Content-hash-keyed cache of artifacts/slices/packages; hit/miss evidence; event-driven invalidation; reservation-aware | `get(content_hash, freshness_policy) → HIT \| MISS`; `invalidate_on(event{spec\|plan\|contract\|policy\|SHA\|grant})` |
| `TokenOptimizer` | Model-aware window budgeting + slice selection within reservations; dedupe, incremental-summary reuse, retrieval-on-demand planning; measured-only savings | `plan_window(draft, model_window, reservation) → optimized_package + on_demand_plan + measured_savings` |

Data flow: Specifications/Planning/Authorization → (source-change events + hashes) → MemoryStore → MemoryRetriever → ContextBuilder → TokenOptimizer → (opaque package via token) → Runtime/Model Resolver → Adapters. ContextCompressor → MemoryStore (generated summaries). ContextCache ↔ Builder/Retriever. Budget Manager → (reservation/exhausted) → TokenOptimizer/Builder. ContextMemoryManager → (artifact refs + TokenEvidence) → Evidence Ledger. Repository State → (SHA events) → Cache/Store invalidation.

#### 16.3.3 Token optimization mechanisms

Within the Budget Manager reservation only: (1) semantic retrieval (P1–P4; P0 is exact fetch by hash, bypasses semantic ranking); (2) deterministic relevance ranking (priority → freshness → subject-hash match → recency; canonical tie-break on `memory_id`; scores in evidence); (3) task-specific slicing (section-level addressing, DAG-aware slice: task + ancestors + direct deps); (4) content-hash dedupe (including shared bytes across Planner A/B with isolated lineage); (5) cached artifacts (content-hash keys; package key = role + plan/spec/contract/SHA/grant-scope hashes); (6) incremental summaries (`summary_N = f(summary_N-1, delta_N)`, hash-linked); (7) compression of non-authoritative history only (P3); (8) selective file/section retrieval (file-range + symbol-range; never whole-repo dump by default); (9) model-aware window budgeting (resolver-provided window minus output/tool/receipt headroom; priority-ordered fill P0→P1→P2→P3, P4 as descriptors); (10) retrieval-on-demand (P4 as descriptors; lease-scoped fetch, budgeted); (11) no repeated tool output (tool results stored once by content hash, re-referenced); (12) stable artifacts by content hash (identical content → identical hash → cross-task/run cache hit).

#### 16.3.4 Priority classes

Never-lossy rule: P0 must be included exactly or as a hash-bound reference with guaranteed on-demand fetch inside the lease scope. If P0 does not fit even after P1–P4 reduction, `ContextBuilder` emits `BUDGET_EXCEEDED` → Recovery/Amendment, never silently truncates or summarizes P0. Generated summaries must retain refs to authoritative sources and never silently become authoritative.

| Class | Rule | Examples |
|---|---|---|
| P0 mandatory exact authoritative | Exact bytes, never compressed/summarized; hash-bound | Current task scope + acceptance criteria; applicable `ImplementationContract` sections; active task grant bounds; profile-confirmation hash + reconfirmation conditions; task governing security/capability policy excerpt; base SHA + allowed paths |
| P1 highly relevant | Full or large-slice; exact preferred, extractive-only if trimmed with omission markers + refs | Approved plan sections for this task subtree; mapped requirement texts; prior blocking challenge + adjudication for this scope; current spec sections; role diversity/profile constraints |
| P2 useful supporting | Slices/summaries with source refs; may be extractive | Sibling-task interfaces; relevant ADR excerpts; prior attempt receipt summary; Advisor `AdviceArtifact` excerpt |
| P3 compressed historical | Summarized, provenance-labeled, `authoritative:false` | Older round transcripts; superseded revisions (flagged SUPERSEDED); prior-run episodic rollups |
| P4 retrieve-only-on-demand | Descriptors only; lease-scoped fetch | Full file contents; entire evidence history; unrelated memories; full tool logs; beyond-top-k neighbors |

#### 16.3.5 Role-specific context packages

Common envelope: `package_id`, `role`, project/run/task/attempt IDs, `plan_hash`, `spec_hash`, `contract_hash`, `profile_hash|policy_hash`, `grant_id`, repo SHA, `context_hash`, `freshness_map`, `priority_manifest`, `token_evidence_ref`, `p4_descriptors[]`.

| Role | Includes | Excludes | Isolation rationale |
|---|---|---|---|
| Planner A | P0 scope+policy; requirements, architecture, project constraints, relevant research; prior adjudications it authored | Planner B scratch reasoning; reviewer verdicts on unbuilt work; implementer transcripts | A is semantic owner; B reasoning arrives only as structured challenges |
| Planner B | Same P0; canonical plan revision N (hash-pinned) + challenge mandate + validation rules; architectural constraints, relevant evidence | Planner A hidden reasoning/draft scratch beyond plan history; Advisor evidence except via `NEEDS_ADVISOR` | B challenges the artifact, not A's mind; prevents prompt-lineage contamination |
| Advisor | Bounded scope only: specific question, attempted solutions, constraints, challenge hash, cited evidence, allowed research scope, budget/deadline | Plan authorship; grant/token authority; implementation paths; other tasks' memories | Advisory-only enforcement; capability intersection |
| Implementer | P0 exact (approved task/plan slice, contract slice, grant bounds, acceptance criteria, SHA+paths); P1 task plan slice; relevant source files/interfaces, requirements, tests, allowed paths | Planner deliberation transcripts; other tasks' working memory; reviewer expectations beyond published acceptance criteria; SUPERSEDED plans as current | Least privilege; binds execution to frozen contract |
| Reviewer | Requirements, approved plan, resulting diff, tests and evidence, contract scope (P0) | Implementer private reasoning/scratch; authoring grants; implementer model identity beyond lineage record | Independence + anti-self-review; judges artifact against contract |

#### 16.3.6 MemoryArtifact (immutable)

Fields: `memory_id`, project/run/task scope, `memory_type` (authoritative|semantic|episodic|working|summary), `subject_hash`, `source_refs[]` ({kind, id, hash, section}), `provenance` ({producer principal/role, runtime receipt ref, grant ref, policy version, derivation chain}), `authoritative` boolean (true only for source-authority mirrors), `model_runtime_used` (adapter/provider/model/receipt or deterministic synthesizer), `content_hash` (SHA-256, dedupe + cache key), `created_at`, `freshness` (FRESH|STALE|SUPERSEDED|INVALID + supersede links + cause), `compression_level` (none|extractive|abstractive-l1|rollup-N; only when authoritative=false), `access_policy` ({project_id, allowed roles/capabilities, grant scope hash}). Any field change → new `memory_id` + `supersedes` link; never in-place mutate.

#### 16.3.7 Freshness and invalidation

States FRESH → STALE → (SUPERSEDED | INVALID). INVALID requires re-derivation; SUPERSEDED retains chain for audit. Events: spec/ADR/requirement change, plan revision/`PlanPatch`, contract re-freeze, policy/profile/confirmation change, repo base/result SHA change, grant expiry/consume/scope change, summary-source invalidation — each stales exactly the bound packages/artifacts; new commit marks old SUPERSEDED. Stale-critical policy: P0 that is STALE/SUPERSEDED/INVALID must not be consumed as fresh; `ContextBuilder` fails closed with `STALE_CRITICAL_BLOCKED` → `REVERIFY`/confirmation state; retriever never ranks SUPERSEDED/INVALID as fresh (may return SUPERSEDED only flagged for audit diff); cache serving stale-critical is a correctness violation; bound reservations/unstarted tokens stale with their subjects.

#### 16.3.8 Provenance, security, access control

Project isolation (namespace by `project_id`, filter before ranking, no global-pool fallback, cross-project denied); capability gating (per-artifact `access_policy`, Authorization `capability_check` per retrieval; Advisor/child scopes are intersections, never expansions); secret/PII rejection (deterministic scanners before `commit()`; hits → REJECT + quarantine candidate + evidence event; never persisted/cached/indexed; secret material is vault-pointer-only, never plaintext); full provenance on every artifact (producer, role, receipt, grant, policy version, derivation chain; summaries add `authoritative:false`, compression level, summarizer model/runtime); A/B + cross-agent lineage recorded (`isolated|controlled-share`, feeds `DiversityAssessment.context_lineage`); lease-scoped P4 retrieval (presents `ExecutionLease`, validated per-operation).

#### 16.3.9 Token evidence

Per package build + receipt reconciliation, measured only: `input_tokens`, `output_tokens`, `cached_tokens` (from verified receipt; missing → `USAGE_UNVERIFIED` + charge full reservation per §16.1); `retrieved_bytes`, `included_bytes`, `compressed_bytes`; `memory_artifacts_used[]` (id + hash + freshness at use); `context_hashes` ({draft, optimized, executed}; mismatch → invalid); `cache_hit/miss` counts + keys; `deduped_bytes`; `summarization_savings` (raw − summary per P3 artifact); `retrieval_on_demand_deferred` (P4 count + bytes deferred); `savings_vs_unoptimized` present ONLY when an unoptimized baseline was actually constructed ({baseline, optimized, delta}), otherwise omitted — never estimated, never model-guessed. `reservation_id` + budget-dimension state link to Budget Manager accounting (CMM reports, BM owns).

#### 16.3.10 Integrations (provides / consumes / binding)

| Peer | CMM provides | CMM consumes | Binding |
|---|---|---|---|
| Budget Manager | Measured usage, measurable savings, reservation requests | Policy, reservations, exhaustion/amendment events | `BudgetReservation.id` in package; `BudgetAmendmentDecision` |
| Workflow Engine | Freshness-gated package, `STALE_CRITICAL_BLOCKED` signals | Task lifecycle events | Task/attempt IDs; build/invalidate timing |
| Planning Engine | Role-isolated A/B packages; hash-bound rebuilds | Canonical plan hash, patch hashes, challenge scope | Plan hash + DiversityAssessment |
| Advisor | Bounded research package | `AdviceArtifact` (generated, never authoritative) | `AdviceGrant`; Advisor-call budget |
| Delegation Engine | Attenuated child package (strict subset, decremented depth) | Parent hash, sub-budget, attenuation rules | Child grant (`may_delegate`, depth); profile rules |
| Runtime/Model Resolver | `context_hash` + window descriptor for token binding; on-demand plan | Model window sizes, verified availability (window budgeting only) | `VerifiedExecutionToken` binds `context_hash`; receipt echoes it |
| Evidence Ledger | Artifact IDs, `context_hash`, TokenEvidence | Evidence IDs for lineage | Run/task/plan subjects |
| Specifications / Project State | Change subscription; version-bound artifacts | Canonical hashes + sections | Spec hash/version; staleness source |
| Repository State | SHA-bound invalidation | Base/result SHA, diff hashes | Base SHA in package; lease identity |
| Authorization | — | Grant validity + capability checks before retrieve/build | Grant ID/scope/expiry; denial → REJECT/REVERIFY |

---

## 17. Testing, security, evidence, Git, CI/CD, review, and release

### 17.1 Testing

The current repository has extensive static and shell validation, but many tests verify strings, declarations, and manifest shape rather than executing workflow behavior.

Add tests for:

- Route floor and non-downgrade behavior.
- Complete legal workflow/task transition tables for DIRECT, STANDARD, GOVERNED, recovery, diversity interruption/resume, and terminal states.
- Pipeline DAG compilation and invalid forward references.
- Planner challenge/adjudication and round exhaustion.
- Canonical hash convergence.
- Schema compatibility across every producer/consumer edge.
- Stale plan approval and stale `ImplementationExecutionProfileConfirmation`.
- `ImplementationContract` deterministic freeze, plan/spec/task-DAG binding, immutability, and stale-contract rejection.
- Profile-bounded automatic resolution, forbidden fallback, and mandatory reconfirmation.
- `DIRECT`, `STANDARD`, `GOVERNED`, and Advisor diversity-policy cases.
- `DiversityAssessment` inventory completeness and degraded-diversity approval staleness.
- Non-waivable `DiversityAssessment.BLOCKED` transition to re-verification or abort, never degraded acceptance.
- Implementation grant issuance, consumption, replay prevention, and invalidation.
- Runtime model mismatch between request and receipt.
- `VerifiedExecutionToken` task/attempt binding, expiry, single-use consumption, replay denial, and mismatch across every bound field.
- Per-task grant consumption followed by token-only mutation enforcement; consumed grants cannot be reused as operation credentials.
- Token consumption creates one process-scoped `ExecutionLease`; lease scope/expiry/operation logging and cross-execution reuse denial are tested.
- Phase-appropriate grants for planning, Advisor, review, and `DIRECT` calls without leaking implementation authority.
- Exact preservation of agent-specific → global-agent → current-runtime precedence inside the confirmed profile.
- Advisor mutation denial.
- Budget reservation, exhaustion, reconciliation, and amendment denial.
- Budget amendment bounds, decision staleness, reservation invalidation, and deterministic resume/abort transitions.
- Recovery classification, bounded retries, quarantine, rollback, and terminal escalation.
- Recursive delegation denial and capability attenuation.
- Planner A-only authorship of semantic `PlanPatch` operations and reducer rejection of invented content.
- Canonical registry authority, generated projection drift, and runtime resolution exclusively through the Skill Resolver.
- External-skill signature/provenance verification, safe quarantine, acquisition authorization, project activation authorization, and revocation.
- External-skill token/receipt binding to canonical ID, version, content/provenance digest, and activation decision.
- Repository-publish, external-write, merge, release, and deployment grant issuance, token binding, replay denial, and staleness.
- `VerifiedActionToken` single-use consumption and exact `ActionReceipt` matching for non-runtime side effects.
- `RELEASE_READY` computation before release approval/grant issuance.
- Migration activation guards proving controlled mutation remains disabled through Phases 4–5 and external-skill execution remains disabled until Phase 8 controls pass.
- Worktree isolation and cleanup.
- Delegate retry, cancellation, verification, and recovery.
- Separation-of-duties failure cases.
- Release readiness evidence freshness.
- Context budget enforcement: P0-full package exceeding reservation → `BUDGET_EXCEEDED`, no silent truncation (assert byte-exact P0 or block).
- Retrieval relevance boundaries: P0 exact-hit regardless of semantic score; P4 never auto-included beyond descriptors.
- Stale-memory rejection: consume package bound to superseded plan/spec/contract/SHA/grant → `STALE_CRITICAL_BLOCKED` → `REVERIFY`.
- Authoritative-source preservation: compressor invoked on P0/P1 → `COMPRESSION_DENIED_AUTHORITATIVE`; fuzzer proves no lossy path reaches P0.
- Summary provenance: every generated artifact without `source_refs[]` + `authoritative:false` rejected at `MemoryStore.commit()`.
- Cache invalidation: each freshness event in §16.3.7 evicts exactly the bound keys; stale-critical served-from-cache test fails if hit.
- Cross-agent context isolation: Planner B package contains no Planner A scratch; reviewer package contains no implementer scratch (negative-content assertions).
- Planner A/B reasoning isolation: shared-source dedupe preserves separate lineage records; prompt-lineage contamination test.
- Token-budget exhaustion: mid-build exhaustion routes to Recovery; amendment invalidates unstarted context-bound tokens.
- Context compression safety: P3 summary round-trip preserves refs; abstractive output never marked authoritative.
- Secret/sensitive-memory access control: secret/PII-seeded candidates rejected at commit, absent from store/cache/index; capability-denied retrieval returns denial, not redacted partial.

### 17.2 Security

The policy gateway, decision registry, evidence binding, and SoD logic are useful. The major gap is enforcement at the actual host/runtime/tool boundary. `skills/registry.authority.yaml` is descriptive while active runtime permissions may be broader.

Introduce a default-deny capability broker covering:

- Filesystem roots and operation types.
- Shell command allowlists.
- Network destinations.
- MCP servers and individual tools.
- Secrets and credentials.
- Git operations.
- Package installation.
- Deployment and external writes.
- Gate, merge, and release authority.
- Memory-artifact read scope (`project_id`, role, grant scope) as broker-enforced capability; `MemoryStore.commit` as broker-gated capability (control-plane writer identity only; runtimes denied).
- Secret/PII scanner as non-bypassable pre-commit enforcement point with quarantine path; lease-scoped P4 retrieval presenting `ExecutionLease` validated per-operation like repo operations.

### 17.3 Git and repository management

Create a repository service that owns:

- Clean-base verification.
- Branch and worktree creation.
- Worktree leases and ownership.
- Allowed-path enforcement.
- Diff collection.
- Commit creation with evidence references.
- Push and PR creation under explicit grants.
- Check monitoring.
- Rebase/conflict handling.
- Merge authorization and execution.
- Cleanup or quarantine.

### 17.4 CI/CD

Keep existing static checks and add:

- Workflow engine integration tests.
- Runtime adapter conformance matrix.
- Security/capability denial tests.
- Model verification/receipt tests.
- Standard and governed golden workflows.
- Release readiness and authorization replay tests.
- Deployment promotion using immutable release attestations.

CI governance labels must be backed by authenticated decision records, not label presence alone. Changed-file enumeration must handle pagination.

### 17.5 Review and separation of duties

Extend current principal-based SoD so that:

- `STANDARD` implementer and independent reviewer are different execution principals; model-family/provider diversity is preferred and degradation is recorded rather than automatically blocking.
- `GOVERNED` Planner A and Planner B use independent execution principals, isolated or controlled context lineage, and independent review lineage.
- `GOVERNED` Planner A and Planner B use different model families whenever at least two compliant verified families are available; otherwise explicit degraded-diversity acceptance is required.
- Implementer cannot be sole reviewer.
- Reviewer cannot issue the gate it evaluates or act as its own gatekeeper.
- Advisor cannot satisfy reviewer or gatekeeper independence.
- Runtime identity and human identity are both recorded.

### 17.6 Release readiness

Release readiness is a computed projection, not an agent assertion. `RELEASE_READY` is established before release approval and requires fresh evidence bound to the exact release SHA, approved plan and implementation contract, passing tests and security gates, resolved findings, independent review, CI status, and rollback information. Only after `RELEASE_READY` may the workflow request human release approval and issue a single-use `ReleaseGrant`; readiness never depends on a grant that has not yet been issued.

---

## 18. Migration phases and dependency order

### Phase 0 — Freeze semantics and resolve contradictions

1. Declare the target state machine and artifact schemas.
2. Correct pipeline ordering contradictions around validation, approval, contract freeze, implementation, and deployment.
3. Ratify `skills/canonical/registry.yaml` as the sole skill authority and `contracts/` as the schema authority; all existing indexes and host files become projections.
4. Mark docs-only capabilities explicitly.

No autonomous implementation should be enabled in this phase.

### Phase 1 — Foundation contracts

1. Define the control-plane domain model.
2. Define `AgentRuntime`, capability grant, execution token, and execution receipt schemas.
3. Define the event and evidence ledger contracts.
4. Define route, plan, challenge, adjudication, convergence, and authorization schemas.
5. Define budget, delegation-depth, failure taxonomy, and recovery-decision schemas.
6. Define `ImplementationExecutionProfile`, confirmation, diversity requirements, `DiversityAssessment`, and degraded-diversity acceptance schemas.
7. Define `ControlPlaneExecutionPolicy`, `PhaseGrantEnvelope`, per-task grants, downstream grants, `ExecutionLease`, and `BudgetAmendmentDecision` schemas.
8. Define immutable `ImplementationContract`, `VerifiedActionToken`, `ActionReceipt`, `SkillActivationGrant`, and administrative activation-decision schemas.
9. Define `contracts/memory/*` schemas: `memory-artifact`, `context-package`, `freshness-policy`, `token-evidence`, `role-package-policy` (§16.3.6–§16.3.9).

### Phase 2 — Unify registry and policy authority

1. Build the canonical Skill Resolver.
2. Generate existing projections from the canonical source.
3. Compile capability policy into runtime-enforceable grants.
4. Add compatibility validators before retiring old sources.

### Phase 3 — State and workflow engine

1. Introduce the durable event store and projections.
2. Build pipeline compilation and DAG validation.
3. Implement transition guards, Budget Manager, Recovery Engine, bounded retries, resume, compensation, and terminal failures.
4. Implement `MemoryStore` + `ContextCache` + event subscriptions (spec/plan/contract/policy/SHA/grant) + `TokenEvidence` emission; wire Budget reservation checks for context (no limit ownership).
5. Adapt existing evidence and gate stores behind interfaces.

### Phase 4 — Planning and authorization

1. Implement Planner A/B coordinator.
2. Implement deterministic reducer and convergence.
3. Add Advisor with hard capability restrictions.
4. Enforce the frozen mode-specific diversity and independence policy.
5. Build human plan approval, `ImplementationExecutionProfile` confirmation, staleness, and per-task implementation-grant enforcement.
6. Implement `ContextBuilder` role packages + `MemoryRetriever` ranking + `ContextCompressor` (P3-only) + `TokenOptimizer`; enforce stale-critical blocks and Planner A/B, Advisor, implementer, reviewer isolation before controlled mutation activates.
7. Keep mutation execution disabled; Phase 4 establishes authorization contracts but does not activate autonomous writes.

### Phase 5 — Runtime adapters

1. Implement adapter conformance suite.
2. Migrate OpenCode.
3. Migrate Claude Code and Codex.
4. Add DeepSeek Harness as a candidate adapter only after verification.
5. Bind every exact per-task resolution and `VerifiedExecutionToken` to the confirmed profile.
6. Keep mutating adapter paths disabled until repository enforcement and end-to-end authorization tests pass in Phase 6.
7. Make every legacy or disconnected live mutation path hard-disabled or read-only after compatibility verification; this is a Phase 6 activation prerequisite, not a deferred cleanup.

### Phase 6 — Delegation and repository isolation

1. Implement worktree/branch lifecycle service.
2. Implement Delegation Engine.
3. Enforce delegation depth, grant attenuation, worker budgets, monitoring, retries, independent verification, and recovery.
4. Bind every mutation to an implementation grant.
5. Verify all legacy/unmanaged mutation paths are hard-disabled and cannot bypass the control plane.
6. Activate controlled mutation only after profile, token/lease, action-token/receipt, worktree, allowed-path, recovery, replay, and legacy-bypass tests pass together.

### Phase 7 — Review, release, and deployment integration

1. Connect testing, security, findings, SoD, and release evidence to workflow state.
2. Build release-readiness projection.
3. Enforce merge and deployment authorization.
4. Add end-to-end CI workflows.

### Phase 8 — External ecosystem hardening

1. Implement secure external-skill quarantine and activation.
2. Route MCP/runtime/plugin acquisition through verified supply-chain controls.
3. Add revocation and trust-policy management.
4. Keep all external-skill execution disabled until signature/provenance, quarantine, activation, canonical-ID/digest token binding, revocation, and adversarial tests pass together.

### Dependency principle

Do not build autonomous delegation or mutation before state, capability grants, runtime verification, and implementation authorization are enforceable. The safe dependency order is:

```text
Contracts
→ Authority/registry
→ State/evidence
→ Workflow engine
→ Budget/recovery
→ Planning/authorization
→ Runtime adapters
→ Delegation/worktrees
→ Release/deployment
→ External ecosystem
```

---

## 19. Risks, compatibility concerns, and migration hazards

1. **Behavioral breakage:** existing host-driven workflows may depend on implicit prompt behavior not represented in schemas.
2. **Registry migration:** collapsing authorities can expose version and path inconsistencies currently hidden by different validators.
3. **State migration:** local ignored JSON/JSONL evidence may be incomplete, malformed, or uncorrelated.
4. **Approval invalidation:** stronger subject binding will invalidate approvals after plan, model, or SHA changes; this is intentional but operationally disruptive.
5. **Runtime observability:** some CLIs may not report the effective model or tool usage. Such runtimes must be marked unverifiable or restricted.
6. **Provider diversity scarcity:** independent providers may be unavailable. Policy must distinguish preferred diversity from mandatory independence.
7. **Permission regression:** moving from broad host permissions to capability grants may initially block legitimate workflows.
8. **Worktree complexity:** concurrent delegates introduce disk, lock, cleanup, and merge-conflict hazards.
9. **Evidence transactionality:** partial writes across state and evidence can create false readiness unless unified transaction semantics are introduced.
10. **Pipeline compatibility:** current conditional phases contain forward/missing dependencies and may fail compilation.
11. **CI duration and cost:** executable multi-model tests require deterministic fixtures and a small optional live-test layer.
12. **DeepSeek Harness coupling:** adopting Harness internals directly would recreate runtime ownership of workflow semantics. Keep the adapter boundary strict.
13. **External skill compromise:** skill text is executable influence over agents; activation must be treated as code installation.
14. **False confidence from current tests:** static PASS results do not prove the documented orchestration path executes.
15. **Budget-accounting gaps:** runtimes may report usage inconsistently; unverified usage must fail closed or use conservative accounting.
16. **Recovery loops:** retries and replanning can amplify cost or side effects unless every recovery action is bounded, budgeted, and subject-bound.
17. **Delegation explosion:** recursive delegation can multiply cost and authority unless depth and child-grant attenuation are enforced.
18. **Profile ambiguity:** treating profile confirmation as a single model choice would leave role overrides, fallbacks, and automatic resolution ungoverned.
19. **Inventory-dependent diversity:** verified model availability can change after assessment; stale inventories or acceptances must not authorize continued execution.
20. **Silent profile expansion:** fallback or delegation logic can bypass human intent unless every candidate is checked against the canonical profile hash.

---

## 20. Over-engineered or duplicated areas

1. Multiple overlapping skill authorities: `skills/index.yaml`, `skills/registry.json`, `skills/registry.authority.yaml`, capability index, skill graph, host mappings, and website mirrors.
2. Multiple routing authorities: `AGENTS.md`, `.opencode/agent/primary.md`, `config/task-router.yaml`, shadow routing, and adaptive evaluation logic.
3. Multiple state systems: sessions, cases, checkpoints, generic store, decisions, evidence, findings, work items, specs, and onboarding stores.
4. Multiple meanings of quick review: pipeline, deterministic local scan, route label, and host skill execution.
5. A large number of pipeline phases, gates, schemas, and guard declarations without a corresponding executable pipeline interpreter.
6. Extensive onboarding O0–O7 machinery while the core engineering workflow scheduler remains missing.
7. Duplicate policy/config projections and physical website mirrors increase drift surface.
8. Planning layers—dual plans, debate, specialist review, confidence, aggregation, revision, validation, and freeze—are more complex than their current executable foundation supports.

The target should reduce authorities and projections, not reduce governance.

---

## 21. Documented behavior that is not enforced

| Documented claim | Current reality |
|---|---|
| Orchestrator executes complete pipelines | Main executable kernel performs one adapter operation; full behavior is in `SKILL.md` pseudocode |
| Pipeline retries and feedback loops | Primarily instructional; no full engine owns them |
| Durable async jobs and batch reconciliation | Described in orchestrator contract, not integrated into a pipeline engine |
| Direct/standard/governed routing | Shadow-observed and disabled, not authoritative |
| Planner B independence | Declared, not proven by runtime/provider/context isolation |
| Deterministic convergence | Current approaches depend on model verdicts or shallow ID stability |
| Human implementation execution confirmation | No explicit `ImplementationExecutionProfile` or profile-bound confirmation contract exists |
| Mode-specific diversity policy | No executable `DiversityAssessment` or degraded-diversity approval state exists |
| Runtime-neutral adapters | Current plan, launch, and live execution paths are incompatible |
| Runtime/model availability | Often catalog union or configuration assertion, not adapter-bound execution proof |
| Capability restrictions | Authority registry is not consistently projected to active host permissions |
| Advisor is read-only | No dedicated Advisor service or enforceable grant exists |
| Delegation monitoring/retry/recovery | Strong prose contract; no complete executable service |
| Delegation recursion is bounded | No capability-grant depth control currently enforces it |
| Workflow budgets are deterministic | Limits are fragmented and not reconciled across the whole run |
| Recovery follows a deterministic policy | Recovery behavior is split across prompts, snapshots, and utilities |
| Specification lifecycle | `specs/` is not wired; another artifact format is described elsewhere |
| Implementation contract authorization | Pipeline ordering and gate naming are contradictory |
| Isolated implementation | No Git worktree manager exists |
| Secure external skills | Installation flow is documentation only and lacks adequate trust controls |
| Release/deploy gate ordering | Declarative phase placement does not prove deployment is blocked before action |

---

## 22. Recommended final repository structure

```text
/
├── apps/
│   └── cli/                         # aiw CLI; thin client of control plane
├── packages/
│   ├── control-plane/
│   │   ├── routing/
│   │   ├── workflows/
│   │   ├── planning/
│   │   ├── authorization/
│   │   ├── execution-profile/
│   │   ├── diversity/
│   │   ├── delegation/
│   │   ├── context-memory-manager/  # MemoryStore/Retriever/Builder/Compressor/Cache/Optimizer; owns project memory + packages
│   │   │   ├── memory-store/
│   │   │   ├── memory-retriever/
│   │   │   ├── context-builder/
│   │   │   ├── context-compressor/
│   │   │   ├── context-cache/
│   │   │   └── token-optimizer/
│   │   ├── review/
│   │   └── release/
│   ├── domain/
│   │   ├── project/
│   │   ├── specification/
│   │   ├── workflow-run/
│   │   ├── plan/
│   │   ├── task/
│   │   └── evidence/
│   ├── runtime-core/
│   │   ├── agent-runtime.ts
│   │   ├── capability-broker/
│   │   ├── model-resolution/
│   │   ├── profile-enforcement/
│   │   └── verification/
│   ├── budget-manager/
│   │   ├── policy/
│   │   ├── reservations/
│   │   └── accounting/
│   ├── recovery-engine/
│   │   ├── classifiers/
│   │   ├── decisions/
│   │   └── actions/
│   ├── runtime-adapters/
│   │   ├── opencode/
│   │   ├── codex/
│   │   ├── claude-code/
│   │   └── deepseek-harness/        # candidate until conformance passes
│   ├── repository-service/
│   │   ├── worktrees/
│   │   ├── git/
│   │   └── pull-requests/
│   ├── skill-resolver/
│   │   ├── registry/                # resolver/index over skills/canonical/registry.yaml
│   │   ├── trust/
│   │   ├── quarantine/
│   │   └── activation/
│   ├── state-store/
│   │   ├── events/
│   │   ├── projections/
│   │   └── migrations/
│   └── evidence-ledger/
├── contracts/
│   ├── workflow/
│   ├── planning/
│   ├── authorization/
│   ├── execution-profile/
│   ├── diversity/
│   ├── budget/
│   ├── recovery/
│   ├── runtime/
│   ├── skills/
│   ├── memory/                      # memory-artifact, context-package, freshness-policy, token-evidence, role-package-policy schemas
│   └── evidence/
├── config/
│   ├── routing/
│   ├── governance/
│   ├── models/
│   ├── runtimes/
│   └── skills/
├── skills/
│   ├── canonical/
│   │   └── registry.yaml            # sole authoritative skill record
│   ├── built-in/
│   └── external-lock.json
├── workflows/
│   ├── templates/
│   └── policies/
├── specs/
│   └── <project-or-feature>/
├── tests/
│   ├── unit/
│   ├── contract/
│   ├── integration/
│   ├── adversarial/
│   ├── conformance/
│   └── end-to-end/
├── docs/
│   ├── architecture/
│   ├── governance/
│   ├── operations/
│   └── migrations/
└── tools/
    ├── generators/
    ├── validators/
    └── compatibility/
```

Key structural rule: host-specific files under `.opencode/`, `.claude/`, or future runtime directories should be generated projections or thin adapters. They must not be architectural authorities.

Authoritative component ownership is frozen as follows:

| Authority | Sole owner | Runtime responsibility |
|---|---|---|
| Workflow state and transitions | `packages/control-plane/workflows/` | State store persists events/projections only |
| Pre-implementation execution policy | `config/governance/control-plane-execution-policy.yaml` governed by `packages/control-plane/` | Runtime core enforces the immutable policy hash |
| Implementation execution profile | `packages/control-plane/execution-profile/` | Runtime core enforces the confirmed hash; it does not author profiles |
| Diversity requirements/assessment/acceptance | `packages/control-plane/diversity/` | Runtime/model discovery supplies verified inventory only |
| All phase/downstream grants and token issuance; grant-consumption and canonical nonce/replay registry | `packages/control-plane/authorization/` | Issues signed tokens and exposes atomic compare-and-set consumption; it does not execute side effects |
| Runtime-token consumption and `ExecutionLease` derivation | `packages/runtime-core/verification/` through the authorization service's atomic nonce registry | Selected adapter must consume before execution and enforce the resulting lease |
| Action-token consumption and `ActionReceipt` | Owning repository/external/release/deployment service through the same atomic nonce registry | Service consumes before side effect and emits the exact receipt |
| Runtime/model availability and receipt verification | `packages/runtime-core/verification/` | Adapters provide signed/verifiable observations and receipts |
| Capability enforcement | `packages/runtime-core/capability-broker/` | Adapters project and enforce granted capabilities |
| Budget policy/accounting | `packages/budget-manager/` | Control plane requests reservations; runtimes report usage; ContextMemoryManager requests context reservations and reports measured usage but never sets limits |
| Project/context memory and per-task context packages | `packages/control-plane/context-memory-manager/` | Runtimes receive opaque packages only; never persist, reinterpret, or promote working memory |
| Failure classification/recovery decision | `packages/recovery-engine/` | Control plane executes only the returned authorized action |
| Canonical skill record | `skills/canonical/registry.yaml` | Skill Resolver reads it and emits projections |
| External-skill trust/quarantine/activation | `packages/skill-resolver/` | Runtime token binds activated skill identity and digest |

---

## 23. Recommended decision

Approve the target architecture direction with the following conditions before implementation planning:

1. Confirm that the control plane—not any runtime or Harness—owns workflow semantics and authoritative project memory/context policy (via `ContextMemoryManager`); runtimes consume opaque `ContextPackage`s only.
2. Confirm the canonical planning protocol, Planner A semantic ownership, Advisor escalation, and final-hash convergence criteria.
3. Confirm that every controlled mutation in STANDARD or GOVERNED mode requires plan approval, human confirmation of `ImplementationExecutionProfile`, and the code-enforced implementation authorization sequence.
4. Confirm the canonical registry and schema authorities, including `contracts/memory/*` and `skills/canonical/registry.yaml`.
5. Confirm the frozen `DIRECT`, `STANDARD`, `GOVERNED`, and Advisor diversity/independence policy, including `DIVERSITY_DEGRADED_APPROVAL_PENDING`.
6. Confirm the durable state-store technology only during implementation planning; do not couple the architecture to a database prematurely.
7. Treat all current runtime adapters as provisional until they pass the same conformance suite.
8. Keep DeepSeek Harness optional and replaceable behind `AgentRuntime`.
9. Confirm deterministic budget dimensions and budget-exhaustion behavior, with Budget Manager as sole limit authority and ContextMemoryManager as budget-consuming optimizer.
10. Confirm recovery actions, delegation-depth default, and child-grant attenuation, including attenuated child context packages and stale-critical `REVERIFY` paths.
11. Confirm profile-bound automatic model resolution, fallback, staleness, and human reconfirmation rules.
12. Confirm P0 never-lossy, FRESH/STALE/SUPERSEDED/INVALID binding, role-isolated packages (Planner A/B, Advisor, Implementer, Reviewer), immutable `MemoryArtifact`, `context_hash` token binding, and measured-only token evidence.

After architecture-freeze approval, the next stage should produce an implementation plan only. No implementation runtime/provider/model is selected or configured by this architecture document. Implementation must not begin until the implementation plan is approved, its `ImplementationExecutionProfile` is explicitly confirmed, and each actual task receives an exact verified execution token.

---

## Appendix A — Key repository evidence

- `scripts/aiw-run.js`: one model gate and adapter operation, not full pipeline execution.
- `scripts/plan-workflow.js`: explicit dry-run planner; conditions are not executed.
- `.agents/skills/orchestrator/SKILL.md`: extensive intended orchestration semantics, primarily instructional.
- `skills/pipelines/full-pipeline.json`: rich phase and gate design with ordering/dataflow contradictions.
- `.agents/skills/plan-debate/SKILL.md`: symmetric plan debate rather than A-owned adjudication.
- `scripts/resolve-model.js`: reusable model precedence and fail-closed resolution.
- `scripts/runtime-integration/index.js`: model catalogs are aggregated without adapter-bound availability proof.
- `scripts/runtime-adapter.js`, `scripts/adapter-factory.js`, `scripts/live-dispatch.js`, and `aiw`: fragmented runtime execution paths.
- `scripts/gate-decisions.js` and `scripts/require-gate-decision.js`: strong reusable decision primitives.
- `scripts/separation-of-duties.js`: strong reusable principal independence checks.
- `scripts/release-review.js`: strong but separately integrated release evidence path.
- `scripts/workflow-state.js` and `scripts/case-store.js`: useful bounded state concepts with fragmented persistence.
- `skills/registry.json`, `skills/index.yaml`, and `skills/registry.authority.yaml`: overlapping authorities and resolution drift.
- `opencode.json`: active runtime permissions are not a reliable projection of authority registry intent.
- `.github/workflows/`: strong static governance and scanning, but no end-to-end full-pipeline execution.
- `specs/README.md`: specification lifecycle is not currently wired.

## Architecture Freeze Checklist

Internal consistency review status: complete — rerun 2026-10-05 after `ContextMemoryManager` extension (§16.3). No contradictions introduced: Budget Manager remains sole limit authority; workflow/project state, specifications, and evidence authorities preserved; runtime owns no project memory; P0 never-lossy; stale-critical fail-closed; measured-only token evidence. Every architecture decision below is defined in this freeze candidate. The checkboxes remain for final human acceptance; implementation planning must not begin until every applicable item is explicitly approved.

- [ ] The AI Workflow control plane is the sole owner of workflow semantics, state transitions, governance, authorization, budgets, recovery, release readiness, and project memory/context policy (via `ContextMemoryManager`).
- [ ] Runtimes are replaceable execution backends and cannot own or bypass control-plane workflow policy.
- [ ] DeepSeek Harness remains an optional candidate `AgentRuntime` adapter until it passes the same conformance and security requirements as every other adapter.
- [ ] `DIRECT` is restricted to work that does not mutate controlled project or repository state.
- [ ] Every mutating `STANDARD` workflow enforces `PLAN_READY → HUMAN_PLAN_APPROVAL → IMPLEMENTATION EXECUTION PROFILE CONFIRMATION → IMPLEMENTATION_AUTHORIZED → IMPLEMENTATION`.
- [ ] Every mutating `GOVERNED` workflow enforces `PLAN_CONVERGED → HUMAN_PLAN_APPROVAL → IMPLEMENTATION EXECUTION PROFILE CONFIRMATION → IMPLEMENTATION_AUTHORIZED → IMPLEMENTATION`.
- [ ] Human-approved plan/specification/tasks are deterministically frozen into an immutable `ImplementationContract` before profile confirmation, and all grants/tokens bind its hash.
- [ ] Workflow authorization creates an approved envelope, and each implementation task/attempt receives its own single-use `ImplementationGrant` and execution token.
- [ ] Pre-implementation worktree provisioning uses a narrow `WorkspaceProvisioningGrant` that fixes base SHA/workspace identity but cannot modify project content; implementation grants bind the resulting evidence.
- [ ] Mutation discovered during `DIRECT` execution causes stop and reroute; it never continues under the original grant.
- [ ] `STANDARD` may use a lightweight plan, while `GOVERNED` uses the full Planner A/B bounded deliberation protocol.
- [ ] Planner A is the semantic owner of the canonical plan.
- [ ] Planner B challenges and reviews but does not silently replace Planner A's canonical plan.
- [ ] Adjudication states are `ACCEPTED`, `PARTIALLY_ACCEPTED`, `REJECTED`, `NEEDS_ADVISOR`, and `DEFERRED_TO_HUMAN`.
- [ ] `NEEDS_ADVISOR` invokes the capability-restricted Advisor and returns evidence to both planners without transferring decision authority.
- [ ] `DEFERRED_TO_HUMAN` is reserved for genuine human product, business, governance, or architectural decisions.
- [ ] `NEEDS_ADVISOR` and `DEFERRED_TO_HUMAN` are intermediate states that must resolve to final adjudications before convergence; deferred human decisions return to adjudication or abort.
- [ ] The deterministic reducer validates and applies only structured `PlanPatch` operations authored by Planner A; it never invents or rewrites semantic content.
- [ ] Plan convergence does not require equality with the previous revision's hash.
- [ ] Convergence requires Planner A and Planner B to accept the identical final canonical plan hash.
- [ ] Convergence also requires zero unresolved BLOCKER findings, zero unresolved MAJOR findings, zero hard validation failures, no pending Advisor/human adjudications, every challenge finally adjudicated, and all required requirements mapped.
- [ ] Round exhaustion or failure of any convergence condition results in escalation, never synthetic consensus.
- [ ] Planner independence is measured and recorded across provider, model family, runtime, account, principal, context, prompt lineage, and failure domain.
- [ ] `DIRECT` has no multi-model diversity requirement, while normal runtime/provider/model verification still applies when a runtime is used.
- [ ] `STANDARD` requires different implementer/reviewer execution principals, prohibits self-review/self-approval, and records degraded preferred model/provider diversity without automatically blocking valid principal independence.
- [ ] `GOVERNED` requires independent Planner A/B principals, isolated or controlled context lineage, independent review lineage, no sole implementer review, and no reviewer self-gating.
- [ ] `GOVERNED` requires different Planner A/B model families whenever at least two compliant verified families are available; different provider is preferred.
- [ ] Unachievable required model-family diversity enters `DIVERSITY_DEGRADED_APPROVAL_PENDING`, records the verified inventory and achieved/missing dimensions, and requires explicit human acceptance.
- [ ] Human acceptance transitions to `DIVERSITY_DEGRADED_ACCEPTED` and resumes only the recorded interrupted state; rejection aborts and subject changes require reassessment.
- [ ] Non-waivable `DiversityAssessment.BLOCKED` conditions can only reverify different participants or abort; human degraded acceptance cannot waive them.
- [ ] Degraded-diversity acceptance never waives principal separation of duties, self-review, or self-gating prohibitions.
- [ ] Advisor diversity is preferred rather than mandatory, and its actual independence dimensions are recorded.
- [ ] The Advisor remains restricted to `READ`, `ANALYZE`, `RESEARCH`, and `RECOMMEND` and can never mutate, approve, complete, merge, install, release, or deploy.
- [ ] The existing model precedence remains `Agent-specific model → Global agent model → Current runtime model`.
- [ ] `ImplementationExecutionProfile` explicitly defines default implementation behavior, agent-specific overrides, global-agent behavior, role capabilities, providers/model families, diversity, runtimes, delegation selection, fallbacks, automatic-resolution permission, and reconfirmation conditions.
- [ ] Automatic resolution uses a finite profile-approved candidate set, canonical ordering, deterministic tie-break, capped attempts, and fail-closed behavior.
- [ ] `ImplementationExecutionProfileConfirmation` is an attributable human decision bound to the canonical profile hash, plan/specification subjects, workflow scope, policy version, and expiry.
- [ ] `ControlPlaneExecutionPolicy` independently governs `DIRECT`, planning, Advisor, and pre-implementation review so implementation-profile confirmation has no dependency cycle with planning.
- [ ] Capability requirements, the confirmed profile, independence constraints, diversity policy, runtime availability, and provider availability constrain the resolved model after precedence is applied.
- [ ] Dynamic exact-model resolution is allowed only when the confirmed profile permits it and the result remains entirely inside the approved profile.
- [ ] An out-of-profile runtime, provider, model family, exact model, capability, fallback, delegation rule, or policy requirement stales confirmation and returns the workflow to `IMPLEMENTATION_MODEL_CONFIRMATION_PENDING`.
- [ ] The control plane never silently expands the confirmed profile.
- [ ] `Declare → Verify → Consume → Execute` is mandatory for every runtime execution.
- [ ] Runtime, provider, model, tool, and external-skill availability is verified rather than inferred from configuration.
- [ ] Runtime execution accepts only a valid, unexpired, single-use `VerifiedExecutionToken`.
- [ ] Every implementation token binds workflow run, task/attempt, plan hash, applicable specification hash, profile and confirmation hashes, diversity decision, per-task implementation grant, adapter/version, runtime instance, provider, exact model, capability requirements, principal, workspace/worktree, base SHA, allowed paths, allowed capabilities/tools, allowed side effects, issuance, expiry, and nonce.
- [ ] Planning, Advisor, review, and non-mutating `DIRECT` calls use phase-appropriate tokens and grants that cannot authorize implementation or mutation.
- [ ] All phase grants share a frozen `PhaseGrantEnvelope`, staleness, issuance, single-use token-issuance, and authoritative ownership contract.
- [ ] Consuming a runtime token creates one non-transferable `ExecutionLease`; repeated side effects use the lease, and neither token nor grant is replayed.
- [ ] `ExecutionReceipt` proves the effective runtime, provider, and exact model actually used and is verified before the result can update workflow state.
- [ ] Any token/receipt mismatch invalidates the execution result and routes it to recovery.
- [ ] Delegation defaults to control-plane-to-worker depth only; workers cannot recursively delegate unless explicitly granted.
- [ ] Child delegation grants attenuate depth, capabilities, paths, side effects, and budget and can never exceed the parent grant.
- [ ] The Budget Manager enforces workflow cost, tokens, model calls, planning rounds, Advisor calls, delegated workers, parallelism, retries, duration, and measurable CI/compute limits.
- [ ] Budget exhaustion emits an explicit event and requires a deterministic recovery or escalation decision; it never permits uncontrolled continuation.
- [ ] Budget amendment requires a bounded `BudgetAmendmentDecision`, invalidates outstanding reservations/unstarted tokens, and deterministically resumes or aborts.
- [ ] The Recovery Engine classifies failures and returns only `RETRY`, `REPLAN`, `REVERIFY`, `ROLLBACK`, `QUARANTINE`, `ESCALATE`, or `ABORT`.
- [ ] Recovery covers runtime failure, unavailable model/provider, stale authorization, delegation timeout, test failure, verification failure, worktree failure, merge conflict, CI failure, partial execution, policy denial, and budget exhaustion.
- [ ] Recovery attempts are bounded, budgeted, evidence-preserving, and unable to weaken policy or mint approval.
- [ ] Recovery selects its initial action by an ordered deterministic predicate table; unknown side effects quarantine first and no initial action is left to model discretion.
- [ ] Missing or unverifiable usage is charged at the full reserved upper bound and routed to re-verification; dispatch without a computable worst-case reservation is forbidden.
- [ ] Independent review and separation of duties are enforced for planning, implementation, review, release, and deployment.
- [ ] `skills/canonical/registry.yaml` is the sole skill authority, validated by `contracts/skills/`; all indexes, graphs, host mappings, and website copies are generated projections.
- [ ] External skills require publisher/provenance verification, safe quarantine, policy scanning, explicit approval, immutable installation, and explicit activation.
- [ ] External-skill acquisition uses a dedicated quarantine authorization, while installation/activation that changes a target project requires the normal per-task implementation authorization sequence.
- [ ] External-skill execution tokens and receipts bind canonical skill ID, version, content/provenance digest, and activation-decision hash; any change invalidates execution authority.
- [ ] Repository mutation occurs only in an authorized workspace/worktree with subject-bound evidence and allowed-path enforcement.
- [ ] Push/PR mutation, external writes, merge, release, and deployment use separate subject-bound, single-use downstream grants with exact token binding, replay denial, and staleness; none substitutes for implementation authorization.
- [ ] Non-runtime side effects consume a single-use `VerifiedActionToken` and must return an exact `ActionReceipt`; agent-mediated actions additionally bind the action token in the runtime token.
- [ ] Merge, external-skill acquisition/activation, repository publication, external write, release, and deployment each have named pending/authorized states and legal transitions.
- [ ] `RELEASE_READY` is computed before release approval and `ReleaseGrant` issuance.
- [ ] Complete legal workflow and task transition paths are frozen for DIRECT, STANDARD, GOVERNED, diversity interruption/resume, recovery, downstream publication/release, and terminal outcomes.
- [ ] Planning-time and implementation-time diversity reassessment use distinct pending states and resume their own phases without unintentionally restarting the other.
- [ ] Plan approval, profile confirmation, per-task grants, and execution tokens become stale when their bound profile, policy, plan, specification, participant/role mapping, runtime/model constraints, base SHA, scope, path, capability, side effect, or workspace identity changes.
- [ ] A verified-model inventory change stales the affected `DiversityAssessment` and degraded-diversity acceptance; it does not by itself stale an unchanged profile when an in-profile fallback is explicitly authorized.
- [ ] Release readiness is computed from fresh evidence bound to the exact repository SHA and cannot be asserted by an agent.
- [ ] The migration dependency order remains contracts → authority/registry → state/evidence → workflow engine → budget/recovery → planning/authorization → runtime adapters → delegation/worktrees → release/deployment → external ecosystem.
- [ ] Controlled mutation remains disabled until Phase 6 integrated authorization/runtime/worktree tests pass; external-skill execution remains disabled until Phase 8 trust and binding tests pass.
- [ ] Every legacy or unmanaged mutation path is hard-disabled or read-only before controlled mutation is activated.
- [ ] Authoritative ownership follows the component-ownership table; no generated projection, adapter, state store, or duplicate package may become a policy authority.
- [ ] Authoritative project memory is owned by `packages/control-plane/context-memory-manager/`; runtimes consume opaque `ContextPackage`s and own no project memory.
- [ ] Budget Manager remains the sole token/cost limit authority; ContextMemoryManager optimizes within reservations and never sets limits.
- [ ] P0 authoritative content is never silently replaced by lossy summaries; over-budget P0 blocks to recovery/amendment rather than truncating.
- [ ] Every generated summary carries source refs, `authoritative:false`, compression level, and provenance, and never silently becomes authoritative.
- [ ] Freshness states `FRESH/STALE/SUPERSEDED/INVALID` bind spec/ADR/plan/contract/policy/SHA/grant changes; stale-critical content is never consumed as fresh.
- [ ] Retrieval and packages enforce project isolation, capability-gated access, and secret/PII rejection at commit.
- [ ] Planner A, Planner B, Advisor, Implementer, and Reviewer receive role-specific isolated packages per §16.3.5.
- [ ] `MemoryArtifact` immutability, `context_hash` token binding, and measured-only `TokenEvidence` (§16.3.6–§16.3.9) are enforced and tested including stale-rejection, isolation, and secret-control cases.
- [ ] No implementation plan, implementation model selection, or code change begins until this architecture is frozen and explicitly approved.
