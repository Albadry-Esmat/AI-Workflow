# AI Workflow — End-to-End Flow Analysis

**Analysis date:** 2026-10-13\
**Scope:** Repository workflow definitions, orchestration contract, CLI behavior, and execution-control-plane code.\
**Method:** Static source review plus a read-only `aiw plan` manifest generation. No application workflow was executed and no source behavior was changed.

## Executive summary

AI Workflow is designed as a skill-orchestration framework: a user request is routed to a pipeline, specialist skills produce structured artifacts, automated validators and guards evaluate those artifacts, and human approvals control consequential transitions. The primary delivery route is `full-pipeline` v4.1.1, a hybrid workflow with **37 phases, 55 skill steps, 6 configured gates, 6 parallel phases, and 6 asynchronous steps**. Of its phases, 24 are unconditional and 13 are conditional.

There are two important realities to keep separate:

1. **The orchestration contract is comprehensive.** The full-pipeline JSON and orchestrator skill specify the intended ordering, branches, retries, artifacts, gates, rollback, snapshots, and governance rules.
2. **The executable CLI is intentionally narrower today.** `aiw plan` compiles and reports a deterministic dry-run manifest; it does not classify the request, evaluate conditions, invoke skills, write session state, or deploy. The `aiw run` execution kernel provides a controlled, template-based runtime dispatch with policy checks and evidence, but it is not a generic interpreter for every phase in `full-pipeline`.

This distinction is not a defect in planning: the planner explicitly treats side effects as undeclared and refuses to infer permission. It is, however, the main operational gap to resolve before representing the full declarative pipeline as an automatically executable delivery engine.

## 1. End-to-end model

```mermaid
flowchart TD
    U[User request] --> I{Entry surface}
    I -->|Interactive agent session| R[Prompt normalization and route selection]
    I -->|aiw plan| P[Read-only manifest compiler]
    I -->|aiw run template| K[Controlled runtime dispatch]

    R --> C[Load selected pipeline and skill registry]
    C --> A[Requirements and clarification]
    A --> G1{Required gate or condition}
    G1 -->|approved / condition passes| D[Architecture and domain design]
    G1 -->|reject / timeout / block| X[Stop, escalate, or return partial result]
    D --> PL[Planning, research, review, and validation]
    PL --> G2{Implementation approval}
    G2 -->|approved| B[Code generation]
    B --> Q[Quality, tests, traceability, guards]
    Q --> G3{Release-readiness decision}
    G3 -->|approved or deferred by policy| DEP[Deployment strategy and environment preparation]
    DEP --> G4{Explicit deployment approval}
    G4 -->|approved| O[Documentation, exports, cost report]
    G4 -->|rejected / no response| X

    P --> M[Manifest only: no writes, secrets, network, or deployment]
    K --> PG[Policy gateway and adapter checks]
    PG --> E[Trace and evidence records]
```

### Control boundaries

| Boundary | Purpose | Current behavior evidenced in repository |
|---|---|---|
| Request routing | Choose an appropriate workflow | Interactive orchestrator contract specifies prompt normalization and routing. `aiw plan` deliberately does **not** route; absent `--pipeline`, it shows the documented full-pipeline default. |
| Pipeline definition | Declare phases, dependencies, conditions, retries, and gates | JSON templates in `skills/pipelines/`; schema-validated by project tooling. |
| Skill contract | Define a skill’s inputs, outputs, validations, failures, and composition | Canonical `SKILL.md` specifications and skill registry. |
| Orchestration | Invoke skills, validate outputs, manage state and approvals | Fully specified in the orchestrator skill; general execution remains declarative rather than a single CLI runtime that interprets every phase. |
| Runtime dispatch | Safely call a selected agent runtime | `aiw run` uses named templates, model availability checks, a policy gateway, checkpoints, traces, and producer evidence. |
| Governance evidence | Bind approval, identity, policy, and artifact metadata | Append-only gate-decision registry and experimental execution-contract schemas. |

## 2. The default full delivery flow

The default pipeline is ordered as follows. Parallel items may run concurrently, but their state writes are specified to be serialized.

| Flow segment | Main work | Branches and outputs |
|---|---|---|
| 0. Cost estimate | Estimate pre-run token cost. | Human can approve, reject cleanly, or reduce scope. CI can skip the cost check. |
| 1. Requirements | Extract and normalize requirements, then clarify ambiguity. | Clarification pauses only when ambiguity exists. Optional advocate/skeptic debate hardens the specification. Technology research runs when enabled or requested by the analysis. |
| 2. Architecture and design | Create architecture; generate ADRs asynchronously; optionally debate architecture. | UI/UX and database design run in parallel; design system and dependency graph also run in parallel. |
| 3/4. Planning and plan assurance | Produce the implementation plan, optional isolated second plan, plan debate, post-plan research, and task dependency DAG. | Specialized review mode adds four parallel reviewers, confidence scoring, conditional debate, finding aggregation, change requests, deterministic validation, and optional immutable contract freeze. |
| 5–6. Impact and implementation | Analyze codebase impact, then generate code. | Work proceeds only after the planning/validation decision path permits it. |
| 7. Quality system | Run clean-code review, testing strategy, security review, and test generation in parallel. Build a traceability matrix, cross-artifact consistency report, and parallel guard results. | A blocking guard is intended to stop progression immediately. |
| 8. Repair and release evidence | Repair failed builds/tests when needed; audit completeness; detect drift; run release guard; manage detected defects. | Repair is conditional. Drift is advisory. Defects activate defect management. |
| 9. Deployment preparation | Create deployment strategy and environment configuration. | The non-bypassable deployment approval occurs after this phase. |
| 10. Closeout | Generate documentation and maintain it; export work items and release notes; issue post-run cost report. | Documentation, work-item export, release notes, ADR generation, and post-run reporting are designated asynchronous/non-blocking work. |

### Key approval and stop points

The normal full-pipeline configuration uses four consolidated gates plus two conditional/escalation gates. Every configured human gate explicitly sets `bypass_on_timeout: false`.

| Gate | Trigger | Timeout | Decision path |
|---|---|---:|---|
| GATE-001 | After pre-run cost estimate | 1 hour | Approve, reject, or reduce scope. |
| Requirements conflict review | After requirements, only if stakeholder conflicts exist | 1 hour | Resolve conflicts before architecture. |
| GATE-002 | After deterministic plan validation, when validation requires human review | 2 hours | Revise, reject, or continue according to the recorded choice. |
| GATE-ESC-001 | After three rejected validation cycles | No timeout | Force proceed with written justification, abort, or grant a bounded extension. |
| GATE-003 | When release readiness is poor, RTM score is below threshold, or defects exist | 2 hours | Approve release, defer with backlog work, or block. |
| GATE-004 | After deployment preparation | No timeout | Explicit approve-deploy or reject-deploy; no implicit continuation. |

The `hitl_preset: full` option is intended to replace the consolidated set with 18 finer-grained approvals for high-oversight environments.

## 3. Scenario walkthroughs

### Scenario A — Standard feature, low uncertainty

1. The user asks to build a feature.
2. The feature-delivery route selects `full-pipeline`; the standard path runs cost estimation, requirements, architecture/design, a single plan, task DAG, validation, impact analysis, implementation, quality checks, release evidence, deployment preparation, and closeout.
3. Optional debate/research/review phases are skipped unless their conditions are met.
4. If no gate condition is activated until deployment, the deployment gate still waits indefinitely for explicit approval.

**Expected outcome:** code and verification artifacts are produced before a deployment decision; documentation/export work may complete later.

### Scenario B — Cost or scope must change before work starts

1. Cost estimation presents the pre-run estimate.
2. `NO` aborts without starting the rest of the pipeline.
3. `REDUCE` changes the scope and re-enters the early workflow with a smaller request.

**Why it matters:** cost is deliberately an early human decision, not a post-hoc surprise.

### Scenario C — Ambiguous or disputed requirements

1. The clarification skill detects ambiguity and pauses for user input; it auto-advances only when no ambiguity exists.
2. If `debate_requirements` is enabled, advocate and skeptic analyses run in parallel.
3. A synthesizer produces the debate-hardened requirements set.
4. If stakeholder conflicts remain, the requirements gate blocks architecture until they are resolved.

**Expected outcome:** the system spends time reducing ambiguity before committing to architecture and plan artifacts.

### Scenario D — New technology or uncertain external dependency

1. Requirement analysis can request pre-architecture research; `research_enabled` can force it.
2. Later, planning can emit uncertainty markers or new dependencies.
3. Those markers activate post-planning research and inject a research appendix into specialist reviewers.

**Expected outcome:** uncertain choices are made explicit and reviewed before code generation, rather than silently becoming implementation assumptions.

### Scenario E — High-assurance plan review

1. Enable `debate_plan` to produce two independent plans: a strategic plan and an isolated pragmatic plan.
2. A plan-debate step cross-reviews and seeks consensus, with bounded rounds and research escalation.
3. In `specialized_review` mode, four reviewer types run in parallel. Their findings are deduplicated, scored for confidence, and debated only for contested/low-confidence areas.
4. Critical/high findings become change requests; deterministic validation checks task identity, requirement traceability, dependency cycles, finding resolution, plan integrity, module APIs, and confidence.
5. Passing validation may produce an immutable implementation contract with a limited lifetime.

**Expected outcome:** more latency and review cost in exchange for stronger plan integrity and traceability.

### Scenario F — Validation does not pass

1. A rejected hard check returns work to planning and increments the revision count.
2. After three rejected cycles, GATE-ESC-001 blocks indefinitely.
3. The human may abort, allow up to two bounded extensions, or force progression with a written justification.

**Expected outcome:** automatic rework is bounded; an exhausted loop is not silently treated as successful.

### Scenario G — Build, test, or guard failure

1. A failed build or test activates `code-repair` (up to three retries in this phase).
2. A guard with `verdict: block` is specified to halt immediately; it cannot be bypassed simply by continuing the workflow.
3. The orchestrator contract caps feedback loops at three and treats exhausted loops as terminal failures that block promotion-affecting phases.

**Expected outcome:** repair is a controlled loop with an escalation boundary, not an unlimited autonomous edit cycle.

### Scenario H — Release readiness is incomplete

1. Completeness audit, traceability coverage, drift review, and defects feed release readiness.
2. GATE-003 is activated when the release guard blocks, RTM coverage is below 60, or defects exist.
3. A human can approve, defer while creating backlog items, or block the release.

**Expected outcome:** a weak release cannot reach deployment preparation unnoticed; deferral captures remaining work rather than losing it.

### Scenario I — Deployment is not approved

1. Deployment strategy and environment configuration complete.
2. GATE-004 waits with no timeout for an explicit deploy decision.
3. Rejection aborts the pipeline; silence is not approval.

**Expected outcome:** no represented production action is authorized by a timer or an implicit default.

### Scenario J — Resume, warm start, and asynchronous closeout

1. Approved gates create named snapshots of session state and artifacts.
2. A later run can resume from a phase checkpoint, restore a snapshot, modify an artifact and continue, or branch into a new session.
3. Async jobs track status, retries, result references, and eventual failure. Documentation and export work can complete after the critical delivery path.

**Expected outcome:** the intended design supports recovery without repeating already-approved work, while keeping non-critical reporting off the critical path.

## 4. Other supported workflow shapes

| Use case | Template | Flow | Governance emphasis |
|---|---|---|---|
| Requirement discovery | `requirements-only` | Requirement analysis only | One requirements approval. |
| Architecture study | `architecture-only` | Requirements → architecture | One architecture decision point. |
| Existing-code review | `quick-review` | Clean-code and security reviews in parallel | Human approval if critical vulnerabilities are found. |
| Release preparation | `pre-deploy` | Testing → security → parallel guards → completeness → deployment preparation | Security approval, automated guard/release blocks, non-bypassable deploy approval. |
| Defect resolution | `defect-lifecycle` | Intake → triage → impact → repair → regression tests → review → validation → closure | Triage and closure approvals; lifecycle guard blocks invalid state transitions. |
| Change request | `change-request` | Intake → approval → re-plan → conditional code generation → completeness → closeout | Impact/scope/closure gates; only creates code when task delta requires it. |
| Compliance delivery | `compliance-first` | Full delivery with compliance analysis and gates | Six gates, focused on framework constraints. |
| Agent/RAG solution | `ai-agent-system` | Specialized agent-system pipeline | Hybrid mode with ten gates. |

The repository contains 25 pipeline templates. Domain templates such as API-first, SaaS, mobile, data engineering, serverless/edge, IoT, microservices, consumer website, and admin panel extend the same general pattern with specialist skills.

## 5. State, artifacts, retries, and observability

### Intended orchestration state model

The orchestrator contract specifies the following lifecycle:

1. Resolve skills and dependency graph from the registry; reject unknown skills and cycles.
2. Hydrate session context for a new run or a resume.
3. Prune handoff inputs to the receiving skill’s schema, then wrap the handoff in an artifact envelope.
4. Validate each skill output. Retry a validation failure within the phase’s retry budget; stop with partial results after exhaustion.
5. Persist gate decisions, snapshots, event logs, jobs, artifact references, and terminal failures.
6. Compress older state and externalize large, eligible payloads to control context size.

The configured full pipeline also sets an 8,000-token artifact externalization threshold and compression thresholds. The contract says that requirements, final architecture, feature plan, security findings, and completeness reports remain in context because they are essential to downstream reasoning.

### Durable evidence model

The execution-contract family defines metadata-only records for runs, steps, artifacts, gates, and policy decisions. It prohibits raw prompts, source code, credentials, unrestricted tool output, and PII from being placed in those records. Gate decisions are hash-chained and must include attributable principals, scope, subject binding, and expiry checks where applicable.

### Policy enforcement in the executable kernel

The runtime policy gateway defaults to deny. It allows only read/grep/glob/plan on configured safe paths; write, shell, git, deployment, network, and secret access require a scoped, single-use, expiring approval. The kernel records traces and checkpoints, and it refuses an unauthenticated live runtime rather than fabricating a result.

## 6. Current implementation boundary and implications

### What can be treated as implemented now

- `aiw plan` is a deterministic, side-effect-free manifest compiler. Its output identifies phases, owners, retries, parallelism, async work, gates, and warnings without reading secrets or making external changes.
- Named templates in the execution kernel statically map `quick-fix`, `feature-delivery`, `release-review`, and `release-producer` to a pipeline/agent/model-requirement route.
- The policy gateway, workflow state machine, approval registry, checkpoint/trace infrastructure, and execution-contract validators are concrete code surfaces with targeted test coverage in the repository.

### What remains declarative, experimental, or requires runtime integration

- `aiw plan` does not perform natural-language routing; it reports the default full pipeline unless the caller supplies a template name.
- `aiw run` starts a template-driven runtime dispatch; its launcher code does not parse and execute every phase/condition from a pipeline JSON.
- The orchestrator’s detailed skill invocation, schema projection, artifact externalization, cache behavior, batch reconciliation, snapshot restoration, and feedback-loop semantics are specified in the orchestrator skill. They should be validated as a runtime integration before being relied on as automatically enforced behavior.
- Execution-contract documentation labels the family **Experimental** and states that artifact storage/retention enforcement is a later runtime concern.
- The planner flags every step’s filesystem, network, secret, external-write, and production-action policy as **undeclared**, rather than assuming safety.

### Operational risk to watch

The deployment phase is named “Deployment,” but it contains `deployment-strategy` and `environment-config-manager`; GATE-004 is defined after that phase. This is coherent if the phase is preparation and the actual deployment happens only after gate approval. It would be misleading if callers interpret completion of phase 9 as a production deployment. The runtime implementation should make this semantic boundary explicit in its event names and user-facing status.

## 7. Recommended operating guidance

1. Use `aiw plan <request> --pipeline <template>` before work whenever the route has material cost, risk, or compliance implications; treat its result as a plan, not evidence of execution.
2. Use `quick-review`, `pre-deploy`, `defect-lifecycle`, and `change-request` for their narrow scopes instead of running the full pipeline by default.
3. Turn on requirement/architecture/plan debate and specialized review selectively for high-risk or high-uncertainty work; they trade speed for assurance.
4. Treat an absent or timed-out gate response as blocked. Use a recorded, attributed decision for overrides, never a plain boolean flag.
5. Before enabling autonomous execution of the full pipeline, implement and verify a single runtime interpreter that consumes the JSON template, evaluates conditions, persists the documented contracts, and enforces the same policies that the planner reports.

## 8. Source basis

This analysis is based primarily on the repository’s full-pipeline definition, orchestrator contract, planning documentation and implementation, task router, execution kernel, policy gateway, workflow state machine, gate-decision registry, governance documentation, execution-contract documentation, and selected focused pipeline templates. The generated planning manifest used for the count above reported full-pipeline v4.1.1 with 37 phases, 55 steps, six parallel phases, six asynchronous steps, and six gates.
