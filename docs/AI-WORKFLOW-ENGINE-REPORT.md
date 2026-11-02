# AI Workflow Engine — architecture and operations, as implemented

**Repository inspection:** 2026-10-01. **Scope:** checked-in implementation, runtime instructions, pipeline definitions, tests, governance configuration, and generated/runtime directories. This is a map of *effective boundaries*, not a promise that every declared pipeline phase executes automatically. Paths below are relative to the repository root. Where a directory is gitignored, local contents are examples of runtime state, not a portable contract.

## Reading key and executive finding

**ACTIVE / ENFORCED** = invoked by a concrete entry point or CI check; scope is specified. **IMPLEMENTED BUT NOT ACTIVE** = callable code not integrated into ordinary prompt execution. **OBSERVE-ONLY** = produces measurements, not decisions. **PROPOSED / UNWIRED** = instructions, templates or schema without an executable caller. **DEPRECATED** = superseded interface still present. **UNKNOWN** = cannot establish the external/runtime fact from this repository. In particular, a JSON phase or a `SKILL.md` instruction is *not* proof that the CLI executes that phase.

The system is an **AI Workflow Engine** with a portable skill catalog and agent instructions, a declarative pipeline layer, a separate deterministic execution/evidence kernel, runtime-neutral launch/onboarding, governance and CI controls. It addresses repeatable specialist delegation, traceable requirements-to-delivery work, model/provider policy, and evidence-bound review/release. Its most important architectural boundary: **ordinary interactive prompts are routed by the host agent's instructions; `aiw run --template` executes a separate static task-class kernel, not the JSON pipeline's skills**. `aiw plan` renders JSON pipelines without executing them. The full pipeline is a detailed *instructional contract*, not a verified autonomous end-to-end executable program. Evidence: `.opencode/agent/primary.md:26-55`, `aiw:1087-1156`, `scripts/aiw-run.js:53-105`, `scripts/runtime-adapter.js:25-44`, `scripts/plan-workflow.js:144-150,300-309`, `.agents/skills/orchestrator/SKILL.md:122-140,276-284`.

```mermaid
flowchart TB
  U[User / operator] --> L{Entry}
  L -->|aiw start| R[Runtime selection + MCP checks] --> H[Host AI runtime / primary instructions]
  H --> I[First-match intent table] --> P[Declarative pipeline + skill instructions]
  L -->|aiw plan| M[Read-only manifest: pipeline, index, opencode.json]
  L -->|aiw run --template| T[Static task router] --> V[Model availability + precedence] --> K[Adapter policy check / checkpoint / trace]
  L -->|aiw release-review| E[Benchmark + producer/review/finding evidence + authenticated decision] --> A[Release attestation]
  P -. not automatically executed by .-> K
  H --> GH[Optional GitHub tools / host permissions]
  GH --> CI[GitHub Actions + branch settings]
```

## 1. Repository ownership and dependency map

| Area | Role / owner / reader / writer | Classification and boundary |
|---|---|---|
| `aiw`, `Makefile`, `package.json` | Operator CLI dispatch; shell/Node/Python tools; human/CI callers | **ACTIVE** command entry; `aiw run` without `--template` aliases `start` (`aiw:1091-1107`). |
| `.opencode/agent/*.md`, `opencode.json`, `AGENTS.md` | Host agent instructions and OpenCode agent/tool permissions; host reads; maintainers edit | **ACTIVE** when loaded by respective host; other runtimes' exact compliance **UNKNOWN**. `opencode.json` model fields are generated projection. `AGENTS.md` is a different, expanded routing table (`docs/routing-authority.md:7-26`). |
| `.agents/skills/*/SKILL.md` | Portable canonical skill instructions; host skill loader reads; skill authors edit | 126 skill directories in inspected tree; **available for invocation**, not all scheduled. `.claude/skills/` is runtime symlink projection; `scripts/sync-runtimes.sh` checks parity. |
| `skills/index.yaml`, `skills/registry.json`, `skills/registry.authority.yaml`, `skills/capability-index.json`, `skills/graph/`, `skills/knowledge/`, `skills/schema/`, `skills/template/` | Index, metadata, capabilities/authority source, dependency graph, reference knowledge, schemas/templates; planner/validators/agent read | Registry/index are discovery inputs; `registry.authority.yaml` is authority source for generated extensions (`scripts/sync-authority.js`); index/registry/graph sync checked in CI. Catalog listing is not an execution call (`scripts/plan-workflow.js:75-123`). |
| `skills/pipelines/*.json` | 25 declarative pipeline files; `aiw plan` reads, instructional orchestrator refers to them, validators check | **DECLARED**, not driven by `aiw run` (`scripts/plan-workflow.js:125-141`, `scripts/aiw-run.js:81-84`). Four `.md` specialist reviewer roles also live here. |
| `scripts/` | Kernel, model resolution, governance, launcher, validators, onboarding, evidence, Git helpers | Mixed: CLI-reachable, CI-only, standalone/on-demand; distinguish caller per section. `scripts/runtime-integration/` isolates model catalog probes. |
| `config/` | Model requirements, router, capability/runtime catalog, policies, JSON schemas, evaluation/rollout flags | **Source configuration**, not all policy files enforced at all entry points; `config/control-plane.yml` enumerates governance-sensitive paths. |
| `specs/README.md`, `specs/TEMPLATE/` | Proposed tracked eight-file feature history | **PROPOSED / UNWIRED**: explicitly no reader/writer (`specs/README.md:1-15`). |
| `work-items/` | Human/backlog feature/bug folders, indexes, legacy TASK files | Framework tracked; content ignored by default, status docs human-maintained; distinct from `artifacts/cases` (`work-items/README.md:7-87`, `.gitignore:44-52`). |
| `artifacts/`, `exports/`, `.opencode/state/`, `.aiw/`, `backups/` | Reports/evals/cases/shadow observations, external export projections, checkpoints and decisions, runtime-selection state, backups | Runtime/evidence, mostly ignored; no automatic Git archival or retention guarantee (`.gitignore:54-97`, `scripts/case-store.js:10-72`). |
| `.github/workflows/`, `.github/CODEOWNERS` | CI/evaluation, PR/governance checks, sync, issue triage, secret/supply-chain checks; GitHub Actions writes checks/comments/labels | **ACTIVE only when triggers fire**; required-check configuration is external to repo (`docs/branch-protection.md:1-45`). |
| `tests/`, `evals/` | Shell deterministic fixtures, model/routing/security/governance tests, golden/poison and benchmarks | CI and local invocation; passing fixtures demonstrates tested scope, not production API/provider connectivity. |
| `docs/`, `CONSTITUTION.md`, `SECURITY.md`, `PROJECT_CONTEXT.md`, `examples/`, `website/` | Human guidance/constitution, examples, website data projection | Documentation/source or generated mirror; website build source may live in separate repo (`.github/workflows/build-check.yml:40-58`). |
| `graphify-out/` | Locally generated graph/cache/report; `AGENTS.md` prescribes query-first | Generated, partly ignored (`.gitignore:25-36`); graph is navigation evidence, not routing authority. |
| `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, `config/mcp-manifest.json` | MCP runtime projections and source | `sync-mcp.js --check` gates `aiw start` (`aiw:287-307`); external tools retain their own credentials/permissions. |

Dependencies: `primary.md` → pipeline file → registry/index → skill instructions → host tools; *separately*, `aiw-run` → `task-router.yaml` → `model-requirements.yml` + model discovery → adapter → gateway → checkpoints/traces → producer evidence → optional `release-review`. GitHub CI reads source files and policies but does not run the instruction-only full pipeline. `scripts/plan-workflow.js:153-261` explicitly reports undeclared step side effects and unevaluated conditions.

## 2. Entry, classification, routing and actual execution lifecycle

### Interactive prompt path

1. `aiw start` resolves the runtime via `scripts/onboarding-o2.py`, checks MCP projection freshness and selected adapter dependencies; fails launch on resolution/check errors, then `exec`s the runtime or offers IDE guidance. It passes **no model flag** (`aiw:229-392`). `aiw init` copies portable core and selected projections, refuses conflicts and never copies populated `.env` (`aiw:602-826`).
2. In OpenCode, `primary.md:26-48` says choose the **first** matching keyword row, pass that JSON file to the orchestrator skill, and ask for a stage if no row matches. `primary.md:50-55` asks the agent to verify registry paths and consult governance. This is a *prompt instruction*: no prompt interception or server-side enforcement was found in `aiw start` or `aiw run`. An interactive host can answer directly under its own instruction/permission system; no executable complexity threshold forces a plan, debate or spec.
3. Row order: requirements → architecture → data/ML → microservices → serverless → full feature → quality review → security review → deployment → planning → defect → change request → export. First match wins, including ambiguous prompts; fallback asks the user. Domain extensions in `AGENTS.md` differ from `primary.md`, so actual host precedence depends on loaded instructions. `docs/routing-authority.md:7-31` declares `primary.md` normative for OpenCode P0/P1. No direct-vs-complex classifier has execution authority.
4. The **instructional** orchestrator takes `pipeline_config`, `initial_payload`, optional session/resume and describes normalization, registry resolution, context hydration, phases, schema checks (per-step retries), feedback loops (max three), HITL gates, snapshots, and final artifacts (`.agents/skills/orchestrator/SKILL.md:13-38,122-140,175-284,414-557,620-740`). No corresponding general-purpose JS/Python engine that interprets the pipeline JSON's phase conditions, dispatches every skill and persists that described session result is reached from `aiw run`. Treat these as **documented / host-mediated**, not guaranteed kernel transitions.
5. `aiw plan [request] [--pipeline name] [--json]` defaults to full-pipeline, flattens phase definitions, discovers skill/agent owners, displays configured gates and retries; it does **not** classify the prompt or evaluate conditions and makes no writes/network calls (`scripts/plan-workflow.js:144-150,166-261`).

### Template kernel path (implemented)

`aiw run --template ... "request"` dispatches `scripts/aiw-run.js` (`aiw:1096-1097`). The static routes are `quick-fix → quick-review/analyzer`, `feature-delivery → full-pipeline/planner`, `release-review → pre-deploy/reviewer`, `release-producer → pre-deploy/builder`; unknown templates throw, default feature-delivery (`config/task-router.yaml:10-38`, `scripts/task-router.js:24-47`). These pipeline values are **labels in a checkpoint**, not JSON pipeline execution. The launcher verifies the task model before adapter contact, mints launcher identity, starts adapter, retrieves context, checkpoints retrieval, calls adapter once, writes producer evidence on non-denied dispatch and prints result/trace. Evidence-write failure makes the run nonzero (`scripts/aiw-run.js:53-105`). No retry loop or automated code generation occurs here. Default adapter `runtime-adapter.js:25-44` returns `{planned:true}` after gateway approval; other factory adapters do likewise (`scripts/adapter-factory.js:21-48`). `scripts/live-dispatch.js:70-95` has an **on-demand read-only** Codex/Claude runner with runtime-owned auth; it is not called by the normal `aiw-run.js` path.

```mermaid
sequenceDiagram
  actor Operator
  participant CLI as aiw run --template
  participant Router as task-router
  participant Model as require-model-availability
  participant Adapter as adapter.send
  participant Policy as policy-gateway
  participant State as checkpoint/trace/evidence
  Operator->>CLI: template, prompt, tool, path
  CLI->>Router: route(template)
  CLI->>Model: verifyTemplate (catalog + session model)
  alt missing model
    Model-->>Operator: NO_AVAILABLE_MODEL; no adapter contact
  else verified
    CLI->>Adapter: start; send (exact model, identity)
    Adapter->>Policy: check(tool,path,thread,token)
    Policy-->>Adapter: allow or deny
    Adapter->>State: checkpoint + trace
    CLI->>State: producer evidence if non-denied
    CLI-->>Operator: planned/denied/failed result
  end
```

**Modes/overrides:** `aiw start` runtime `--for` / persisted selection / markers / installed / generic command, explicit choice no silent fallback (`aiw:259-285`, `scripts/onboarding-o2.py`); `aiw plan` dry-run; template kernel deterministic; `live-dispatch` read-only on demand; `FLAG_SHADOW` and `FLAG_FLOOR_OBSERVE` log only; `FLAG_FLOOR_ENFORCE`, `FLAG_ADAPTIVE_ROUTER`, `FLAG_PREDEPLOY`, `FLAG_DAG`, `FLAG_CACHE_V2`, `FLAG_STATE_V2` default off (`config/adaptive-flags.json:5-51`). The full pipeline's optional `debate_*`, `research_enabled`, `pipeline_mode`, `ci_mode`, `hitl_preset` are **declarative / host-interpreted**, not kernel CLI flags. No universally enforced direct/standard/governed mode exists. `scripts/task-intelligence-wrapper.js:19-82` infers complexity/risk only for shadow prediction; `scripts/log-shadow-observation.js:38-81` logs hypothetical results and never routes.

### State and transition scopes

```mermaid
stateDiagram-v2
  [*] --> READY: createCase
  READY --> ANALYZING
  ANALYZING --> PLANNING
  PLANNING --> PLAN_VALIDATION
  PLAN_VALIDATION --> PLANNED: accepted
  PLAN_VALIDATION --> PLANNING: revise
  PLANNED --> IMPLEMENTING
  IMPLEMENTING --> SELF_REVIEW
  SELF_REVIEW --> VALIDATING
  VALIDATING --> VERIFIED
  VERIFIED --> PR_CREATED
  PR_CREATED --> REVIEW
  REVIEW --> GATED: review accepted
  REVIEW --> FIXING: changes needed
  REVIEW --> INVESTIGATING
  FIXING --> VALIDATING: consumes fix cycle
  GATED --> MERGING
  MERGING --> POST_MERGE_VERIFY
  POST_MERGE_VERIFY --> DONE
  ANALYZING --> ESCALATED
  ESCALATED --> CANCELLED
  DONE --> [*]
```

This is **an implemented callable case state machine**, not evidence that every prompt creates a case. `scripts/workflow-state.js:5-45` enumerates the full transition table, max 3 fix cycles, and forbidden transitions; `scripts/case-store.js:19-72` persists case JSON and append-only events. `case-store.advance` validates transitions but explicitly leaves authorization to the owning flow (`:46-50`). Distinct states: work-item folder status (`Planned`, `In Progress`, `Blocked`, `Completed`, `Cancelled`; `work-items/README.md:55-63`), orchestrator-described session/gate states, release decision/consumption, and proposed spec lifecycle are **not one unified state machine**.

## 3. Agent architecture and separation of duties

**Inventory** (all configured names in `opencode.json:94-341`; instruction files under `.opencode/agent/`; exact skills in `opencode.json`, catalog in `skills/index.yaml`). Common contract: host invokes an agent with prompt/context and the named skill instructions; outputs are textual/structured artifacts as specified by that skill. Most agents have no machine-validated tool-to-skill binding at dispatch. `opencode.json` uses `permission:"allow"` for all except gatekeeper (`edit/bash: deny`); this is broader than the proposed granular permissions in `skills/registry.authority.yaml:13-244` and older `docs/agents.md`. Agent descriptions prohibit behavior **by instruction**, not by a universal sandbox. No per-agent retry loop in runtime config; pipeline JSON specifies step `max_retries`, while the kernel has no agent retries.

| Agent(s) | Assigned role / skill family / authority |
|---|---|
| `primary` | User-facing routing, orchestrator skill, relays (never originates) human gate decisions (`primary.md:7-24`). |
| `analyzer` | Requirement analysis; requirements evidence. |
| `architect` | Architecture, frontend UX, database design; design evidence. |
| `planner` | Feature planning; task/dependency proposal. |
| `reviewer` | Clean-code, security, completeness findings; **evidence producer, not gatekeeper**. |
| `gatekeeper` | Guard verdicts, consistency, traceability, checklist/confidence/contract utilities; deny edit/bash in runtime config (`opencode.json:294-320`). |
| `tester`, `test-generator` | Test strategy/mutation analysis; generated tests respectively. |
| `builder`, `impact-analyzer` | Code generation/repair/design files; change/dependency analysis respectively. |
| `recovery`, `deployer` | Rollback guidance; deployment strategy (not inherently production deploy). |
| `documenter`, `doc-maintainer` | Documentation generation and maintenance. |
| `data-engineer`, `api-designer`, `distributed-systems`, `cloud-platform`, `security-specialist`, `sre` | Specialized data/ML, API contracts, distributed design, cloud, security depth, reliability design. |
| `github-reviewer`, `merge-gatekeeper` | PR review findings (advisory); merge evaluation/possible merge under skill/branch rules. |
| `investigation`, `issue-manager` | Bounded diagnostics; GitHub issue lifecycle (no skill binding in `opencode.json:281-293`). |
| `build`, `plan`, `general`, `explore` | Additional OpenCode built-ins configured with **full `allow`**, independent of the 24 primary/specialist catalog entries (`opencode.json:321-340`); `skills/registry.authority.yaml` omits these. |

Agent-specific model overrides: `test-generator`, `deployer`, `doc-maintainer`, `issue-manager` pin `github-copilot/claude-haiku-4.5`; the other declared specialists inherit (`config/model-requirements.yml:35-204`, `opencode.json:162-180,190-197,287-293`). The four built-ins have no entries in that model manifest. No advisor-named agent or mandatory higher-capability model appears in `opencode.json`. `reviewer`, `github-reviewer` are reviewers; `gatekeeper`, `merge-gatekeeper` gate roles; `builder`, `test-generator` producers; `primary` orchestrator. `scripts/execution-identity.js` and `scripts/separation-of-duties.js` enforce *principal* independence for the release path (producer/reviewer/gatekeeper); changing an agent label or sibling worker ID does not supply an independent principal. `scripts/require-gate-decision.js` evaluates SoD before consuming a decision; this is **scope-specific**, not an automatic gate on every host agent edit.

## 4. Planning, debate, advisor and specification

`skills/pipelines/full-pipeline.json:7-831` declares requirements → clarification → optional advocate/skeptic requirements debate → optional research → architecture → optional architecture debate → parallel UX/DB design and design/graph → feature plan → optional isolated second planner → optional `plan-debate` (three rounds, 0.8 threshold, research, HITL on stalemate) → optional post-plan research → task DAG → optional four parallel specialized reviewers (`architecture-reviewer`, `security-reviewer`, `performance-reviewer`, `maintainability-reviewer`, defined in `skills/pipelines/*.md`) → confidence scoring → conditional debate → aggregation → change requests → checklist → conditional contract freeze → impact → generation → review/testing/guards/RTM/consistency → repair/audit/drift → deployment strategy → async docs/export/cost report. These are **pipeline data plus skill instructions**; default planner mode is a single pass, specialized review requires `pipeline_mode:'specialized_review'`, and dual-plan debate requires `debate_plan:true` (`full-pipeline.json:165-253,287-330`). Model A/B independence is requested in JSON via `orchestrator_context_isolation`; no concrete process/memory isolation is proved by the template. `plan-debate` is a skill contract, not an unconditional runtime model selection. Four-reviewer phase is conditional, while confidence/aggregation phases are unconditional in JSON, a dependency hazard. The debate phase's condition references aggregation output from a **later** phase (`:363-365,419-434`). Checklist HC-05/06 references `implementation_contract` before `phase-4i-contract-freeze` (`:493-505,570-585`). These descriptions must not be mistaken for working end-to-end guarantees.

**Advisor escalation:** no separately configured advisor agent, advisor invocation contract, higher-tier model policy, binding response, or audited advice handoff was found in `opencode.json`, `config/model-requirements.yml`, or `scripts/aiw-run.js`. There are `profiling-advisor` and `investigation` (diagnosis), research skill escalation in `plan-debate`, and `scripts/escalate-case.js` (case state), none constitutes an automatic higher-capability advisor. **Status: PROPOSED / UNWIRED for the requested advisor mechanism**. In an actual prompt, an operator can ask a specialist manually; no engine event automatically triggers it.

`specs/` has **only** README and `TEMPLATE/`: `spec.md`, `plan.md`, `tasks.md`, `decisions.md`, `progress.md`, `verification.md`, `review.md`, `completion.md`; intended stable REQ→TASK→implementation→test→review→completion links (`specs/README.md:17-44`). Its own README says **no reader or writer is wired** (`:1-15`). Separate instructional spec generation writes `artifacts/spec-<timestamp>.md` and `spec-latest.md` when a host follows orchestrator Step 7 (`.agents/skills/orchestrator/SKILL.md:675-692`); neither is the tracked `specs/` eight-file contract. `work-items/features/FEATURE-NNN-*/{request,plan,tasks,status}.md` and analogous bugs are actual locally present human/backlog records; `feature-planning`/work-item skills describe writes, but the template kernel does not create these folders (`work-items/README.md:7-87`, `scripts/aiw-run.js:53-105`). No mandatory idea→analysis→spec→approval→code gate was found on arbitrary interactive edits.

## 5. Skill system: full inventory and contracts

**Discovery:** directory ` .agents/skills/<slug>/SKILL.md` (without the leading space) is the portable content, `skills/index.yaml` maps SKL IDs, versions, triggers (`use_when`, `do_not_use_when`), dependencies and executable paths; `skills/registry.json` supplies orchestration contracts; `skills/registry.authority.yaml` supplies optional capability metadata (default `routing_eligible:false`). OpenCode agents reference subsets in `opencode.json`, and `.claude/skills/` links project skills (`aiw:750-767`). `aiw plan` joins the index, agents and pipelines, warning for unresolved or implicit ownership; `scripts/validate-pipeline-references.js`, `scripts/validate-skill-metadata.js`, `scripts/validate-skills.sh`, CI validate count, paths, versions and schemas. Invocation/loading occurs through the host skill mechanism/instructional orchestrator; skill `description`/frontmatter is a trigger hint, not a hard authorization. Orchestrator instructions claim it alone calls other skills (`.agents/skills/orchestrator/SKILL.md:9-11`); individual skills may instruct composition, but the kernel does not recursively execute them. No universal runtime precedence resolver for colliding skills is implemented; host/primary first-match and user request resolve collisions. `skill-registry-client` permits install/publish of community skill packages with hash verification and registration rules *when invoked*; fetched instructions/tool calls cross a trust boundary and should not be assumed sandboxed merely because metadata is valid. Version pin/declared retry behavior is per pipeline; `skills/index.yaml:1-29`, `scripts/plan-workflow.js:166-202`.

**Inventory (126 canonical skill directories; each path is `.agents/skills/<name>/SKILL.md`; purposes are condensed from names and catalog; exact per-skill inputs/outputs, tools, allowed writes, negative triggers, security, version and lifecycle are specified in each cited `SKILL.md` and indexed in `skills/index.yaml`, not enforced by this inventory).** A named skill being present means *discoverable*, not necessarily active.

| Domain / intent | Skills (complete directory inventory) | Typical producers / outputs and activation |
|---|---|---|
| Intake, analysis, planning, knowledge | `requirement-analyzer`, `acceptance-criteria-generator`, `clarify`, `prompt-normalizer`, `research-artifact`, `architecture-design`, `adr-generator`, `architecture-evolution-planner`, `feature-planning`, `task-dag`, `dependency-analyzer`, `change-impact-analyzer`, `domain-knowledge-extractor`, `context-memory`, `context-compressor`, `state-manager` | Analyzer/planner/architect/impact-analyzer; requirements, research, plans, dependencies, context; triggered by need or declared pipeline phase. |
| Debate, review, decision utilities | `debate-synthesizer`, `multi-agent-debate`, `plan-debate`, `pipeline-branching`, `confidence-scorer`, `finding-aggregator`, `validation-checklist-engine`, `contract-freezer`, `cross-artifact-consistency`, `traceability-matrix`, `drift-detector`, `implementation-completeness-auditor`, `implementation-completeness-guard`, `clean-code-review`, `semantic-diff-analyzer` | Reviewer/gatekeeper/planner; findings, consensus, pass/block/checklist, contracts and traceability; conditional or on-demand. |
| Implementation and tests | `code-generator`, `code-repair`, `design-system-generator`, `test-generator`, `testing-strategy`, `mutation-test-generator`, `quality-scoring`, `schema-validator`, `performance-guard`, `ui-ux-compliance-guard`, `database-guard`, `api-contract-guard`, `bundle-size-guard`, `i18n-compliance-guard` | Builder/tester/gatekeeper; code, tests, quality verdicts; gated in declarative pipelines. |
| Security, compliance, governance | `security-review`, `security-guard`, `threat-model-designer`, `secrets-management-architect`, `devsecops-pipeline-designer`, `compliance-profiler`, `compliance-mapper`, `compliance-gate`, `database-architect`, `rollback-manager`, `change-request-manager`, `defect-manager`, `work-item-lifecycle-guard`, `technical-debt-tracker` | Reviewer/security-specialist/gatekeeper/recovery; risks, guards, rollback and records. |
| Application/domain specialists | `ai-agent-specialist`, `analytics-schema-designer`, `api-design-architect`, `api-deprecation-manager`, `graphql-architect`, `event-schema-designer`, `event-sourcing-designer`, `data-contract-enforcer`, `data-pipeline-architect`, `data-quality-validator`, `ddd-architect`, `distributed-resilience-architect`, `microservices-architect`, `ml-pipeline-architect`, `mobile-platform-specialist`, `systems-specialist`, `realtime-system-architect`, `caching-strategy-designer`, `state-management-architect`, `saas-enterprise-architect`, `serverless-architect`, `container-orchestration-architect`, `cloud-architecture-reviewer`, `micro-frontend-architect`, `localization-architect` | Domain agents; design artifacts for matching system type. |
| UX, web, delivery and operations | `frontend-ux-architect`, `creative-experience-architect`, `motion-design-architect`, `ux-research-synthesizer`, `seo-optimizer`, `web-performance-optimizer`, `product-analytics-designer`, `deployment-strategy`, `ci-pipeline-generator`, `environment-config-manager`, `infrastructure-cost-estimator`, `slo-sla-designer`, `load-test-designer`, `profiling-advisor`, `chaos-engineering-designer`, `runbook-generator`, `documentation-generator`, `doc-maintainer`, `release-notes-generator`, `observability` | Architect/builder/cloud/SRE/documenter; UX specs, deploy plans, performance/evidence/docs. |
| GitHub, work items, orchestration | `orchestrator`, `delegate`, `github-pr-review`, `github-merge-gate`, `work-item-exporter`, `event-router`, `work-item-lifecycle-guard` | Host/primary and specialist agents; pipeline coordination, review/merge/issue export; do not confuse skill intent with GitHub branch permissions. |
| Skill lifecycle and adaptation | `skill-authoring`, `create-sub-agent`, `skill-lifecycle`, `validation-rules`, `versioning`, `trigger-engineering`, `skill-registry-client`, `skill-simulator`, `gap-to-skill-pipeline`, `adaptive-proposal-generator`, `adaptation-applicator`, `behavioral-telemetry-collector`, `session-insights`, `enhancement-dashboard` | Skill author/host; skill drafts, approval-gated adaptation, telemetry and read-only insights. |
| Evaluation and cross-repository extras | `cost-estimator`, `multi-repo-coordinator` | Token cost and cross-repository advisory tools. |

`work-item-lifecycle-guard` appears in two thematic rows but denotes a single skill. Directory count must be checked against `skills/index.yaml` before trusting catalog parity; listing does not prove each skill is registered or ever called. Per-skill schema validation exists as instructions and CI metadata checks; runtime kernel does not validate arbitrary skill payloads. Security-relevant skill metadata (`origin_metadata`, `security_sensitive`, activation restrictions) should be checked in the executable skill, index, registry and host permissions, not inferred from titles.

## 6. Pipelines and workflows (distinct inventories)

**Pipeline** = a JSON skill/phase/gate template, generally consumed by primary/orchestrator instructions and `aiw plan`; **workflow** = broader case/PR/release/CI process and its state/evidence (often executable scripts). **Agent** = host-configured specialist; **skill** = reusable instruction contract; **specification** = requirements/implementation history; **work item/task** = backlog/execution record; **gate** = policy or human advancement decision. `config/task-router.yaml` calls its destination a pipeline but records only its name at `aiw run` dispatch; these concepts have different execution semantics (`scripts/aiw-run.js:81-84`, `scripts/workflow-state.js:5-45`).

**All 25 pipeline JSON templates** (source `skills/pipelines/<name>.json`; version/phase/gate/step retry values live there; unless explicitly invoked via host they are **DECLARED**):

| Template(s) | Declared entry / stages / gates / outputs |
|---|---|
| `requirements-only`, `architecture-only` | Requirements; architecture adds design/decision; validation/HITL as configured. |
| `full-pipeline` | Detailed phases and six declared gate records (GATE-001, GATE-REQ-CONFLICT, GATE-002, GATE-ESC-001, GATE-003, GATE-004); contract, tests, docs and export; see §4 and `full-pipeline.json:870-1125`. |
| `quick-review`, `pre-deploy` | Parallel clean-code/security review with critical-vulnerability HITL; testing→security→guards→completeness→deployment strategy with human gates (`quick-review.json:6-35`, `pre-deploy.json:7-135`). |
| `defect-lifecycle`, `change-request` | Defect intake/triage/repair/test/guard; CR intake/approval/replan/code/completeness/export (`change-request.json:9-131`). |
| `compliance-first`, `admin-panel`, `consumer-website`, `developer-portal`, `api-first` | Domain-specific requirements→design/contract→planning/build/test/review/deploy with template-specific gates. |
| `ai-agent-system`, `data-engineering`, `data-ml-pipeline`, `ml-platform` | Agent/data/ML requirements and specialist architecture, testing and review. |
| `microservices`, `microservices-platform`, `serverless-edge`, `cloud-migration`, `iot-embedded` | Distributed/cloud/edge/hardware requirements, specialist design and implementation guards. |
| `mobile-app`, `saas-platform` | Mobile / tenant-enterprise specialist phases and reviews. |
| `gap-to-skill`, `insights-adaptation-pipeline` | Capability gap→draft/quality/HITL; telemetry→insights→proposal→approved application (`gap-to-skill.json`, `insights-adaptation-pipeline.json`). |

For **each** template, inspect its JSON `skills` or `phases[].skills` in listed order for exact inputs/outputs (`name`, `version`, `config`), `condition`, `parallel`, `async`, `gates`, `recovery` and `token_policy`: `scripts/plan-workflow.js:125-141,166-251` can render the precise per-template contract with `aiw plan --pipeline <name> --json`, but does **not** run it. Gate failure/human timeout semantics are prescribed in `.agents/skills/orchestrator/SKILL.md:519-613` and validated statically by `scripts/validate-pipeline-gates.py`; executable kernel runs do not reach those gates. The four reviewer `.md` files in `skills/pipelines/` are role specs rather than pipeline JSON; their phase is conditional (`full-pipeline.json:287-329`). Template `GATE-004` is placed **after** `phase-9-deploy` whose skill is `deployment-strategy`, so the label “before deployment executes” is not an executable predeploy interception.

**Executable/on-demand workflows:** `aiw start`/`init`/onboarding O2–O7 (runtime selection, optional install/verify/execute/attestation flows); `aiw plan` (dry run); `aiw run --template` (deterministic kernel); `aiw workers` (sequential `.map` fan-out with per-worker identity/store, despite parallel conceptual name; `scripts/orchestrate-workers.js:48-75`); `aiw release-review` (evidence-bound attestation, *not merge*); `aiw quick-review` evaluation; `scripts/case-store.js` state/evidence; `scripts/pr-router.js` pure PR-event routing helper; GitHub Actions workflows. `.github/workflows/` inventory: `agent-review.yml` deterministic PR gate; `build-check.yml` website conditional; `governance-gate.yml` protected-file label check; `json-format.yml` formatting; `nightly-evaluation.yml` scheduled evaluation; `secret-scan.yml` Gitleaks; `source-governance-witness.yml` signed one-shot witness; `supply-chain.yml` dependency/supply-chain checks; `sync-website.yml` website projection; `triage.yml` issue label; `validate-skills.yml` extensive metadata/runtime/governance fixtures. Trigger/permissions in each workflow are authoritative for CI execution; `pr-router.js` itself is not a GitHub webhook server.

## 7. Model/provider/runtime handling

**Policy authority:** `config/model-requirements.yml:1-33,35-233`; `scripts/sync-opencode-models.js` generates/checks OpenCode projection in `opencode.json:1-6,94-341`. Resolution in `scripts/resolve-model.js:171-306` *does* follow **specific agent or task explicit model → global agent model → runtime/session model**. Null means inherit, not fallback. Explicit entries allow only `fallbacks[]` declared in order; current manifest pins four agents and declares **empty fallback arrays**. Global unavailable blocks instead of silently inheriting. Empty/no session model blocks. Exact IDs require `provider/model` syntax. `tier_hint` in task router is descriptive, not authority. `scripts/require-model-availability.js:26-75` combines route, discovery, verification before kernel adapter contact. **Important qualification:** `aiw run` verifies the **task requirement**, not both the task and its routed agent requirement; host agent-specific pins are reflected in the native OpenCode projection but no repo-wide preflight proves their availability before each host subagent invocation. `release-review` also verifies `tasks.release-review` (`scripts/release-review.js:73-88`).

**Declare → Discover → Verify → Resolve → Consume → Execute:** manifest declaration; `scripts/runtime-models.js:26-43` reads `AIW_AVAILABLE_MODELS` (if populated, replaces live probing) or union from `scripts/runtime-integration/{opencode,claude,codex,copilot,gemini,generic}-provider.js`; unavailable probes return empty. `scripts/runtime-session-model.js:79-101` uses `AIW_RUNTIME_MODEL` → `OPENCODE_MODEL` → project `opencode.json:model` (only if no global policy), else missing. It **cannot observe the actual OpenCode TUI/CLI selected model or last-used model** (`:12-40`). Resolver compares selected ID against discovery set and creates resolution record; adapter consumes verified ID in checkpoint/trace. `AIW_AVAILABLE_MODELS` is an operator/test override and can overstate *actual* runtime usability; catalog union across runtimes is not identical to selected adapter availability (`scripts/runtime-integration/index.js:10-35`). Runtime-specific auth remains external (`scripts/runtime-auth.js`); model availability is not proof of authentication. `opencode.json` permits OpenCode-managed providers; the repository does not configure or authenticate providers itself. No provider API key should be stored in model policy; MCP config passes env references (`opencode.json:9-92`).

Supported launcher catalog (`config/agent-runtime-catalog.json`) includes OpenCode, Claude Code, Codex, Cursor CLI/IDE, Copilot CLI/VS Code, Gemini CLI, Aider, Antigravity, generic and other IDE guidance entries. **Capability support varies:** `aiw start` launches CLI, opener or guidance; `aiw run --template` enumerates eight adapter IDs (`scripts/aiw-run.js:11-25`); only `scripts/live-dispatch.js:70-95` has live read-only Codex and Claude commands; default kernel adapters plan deterministically. `aiw start` checks MCP projection and strict deps for selected MCP-surface adapters, but not a universal model/agent prerequisite before opening an interactive session (`aiw:287-309`). `opencode.json:8` global permission `allow` is an actual host runtime setting; the narrower kernel gateway only protects tools requested *through kernel adapters*.

## 8. Governance, security, approvals and Git

| Control / restriction | Scope and actual enforcement | Evidence / caveat |
|---|---|---|
| Read-only baseline / privileged tool approval | **ACTIVE in kernel adapters**: `policy-gateway` allows `read/grep/glob/plan` on configured paths; `write/shell/git/deploy/network/secrets` require scoped, expiring, single-use `policy-approval` token; default deny; parse error denies (`scripts/policy-gateway.js:14-55`, `config/policy-gateway.yaml:1-18`). | Not an OpenCode host tool interceptor. `p.startsWith(a)` and `p.startsWith(d)` use strings, not canonical filesystem paths; privileged token permits a tool-class decision, while default adapter still only returns `planned:true`. |
| High-stakes human decision | **ACTIVE for release-review and consumers invoking helper**: `gate-decisions.js:21-23,133-177,180-237,259-297` stores hash-chained `gd_...`, checks scope/expiry/subject; release demands authenticated human and single consumption via `require-gate-decision.js`. | No production authenticated-human minting path is supplied (`docs/execution-kernel.md:74-79`); `record()` accepts asserted `principal.authenticated` as data (`gate-decisions.js:77-106`) and integrity hash is not a signature. |
| Separation of duties | **ACTIVE for release attestation** via producer/review evidence, SoD check before decision consumption; review principal independent of producer/gate principal (`scripts/release-review.js:110-210`, `scripts/separation-of-duties.js`). | Reviewer record explicit/on-demand, not automatically generated for all code. |
| Findings and evidence freshness | **ACTIVE in release-review**: latest approving review, completed producer evidence, fresh HEAD-bound benchmark, no blocking findings (`scripts/release-review.js:89-210`, `scripts/finding-evidence.js`, `scripts/evidence-freshness.js`). | `release-review` writes attestation, does not create PR/merge/deploy. |
| Governance-change protection | **ACTIVE CI classification/check on PR**: `config/control-plane.yml:3-78`, `.github/workflows/governance-gate.yml:29-99` labels and requires `governance-approved` label. | A label check alone does not verify label applier is human; branch protections and required checks live on GitHub (**UNKNOWN from local repo**) (`docs/branch-protection.md:1-5`). |
| Prompt injection / external skills | **PARTIAL**: skill registry/index validation and hash-verification instructions for community packages; read-only live-dispatch tool allowlist; runtime-owned sandbox/auth. | No universal parser or adversarial prompt boundary intercepts all host-agent/MCP content; do not treat skill text as trusted code. `opencode.json:8` is `allow`, and external MCP services enabled at `:9-67`. |
| Secrets, filesystem, command execution | **SCOPED**: `.env` gitignored; init copies `.env.example` only (`aiw:799-814`); kernel gateway denies `.env` and default network/secrets; CI Gitleaks (`.github/workflows/secret-scan.yml:1-37`). | Host AI with general `allow` may use other tools outside kernel gateway; `allowed_paths` is not a filesystem sandbox. `scripts/live-dispatch.js` starts external CLI processes for read-only requests; actual CLI sandbox guarantees depend on runtime. |
| Git branches and merge | **MIXED**: `.github/CODEOWNERS` owns repo; `config/merge-policy.yml` declares 12 merge conditions and no admin bypass; `github-merge-gate` skill instructs live-check then merge/hold; GitHub settings specified in `docs/branch-protection.md:7-45`. | No executable Git interception on arbitrary host commands. No proof local branch protections actually configured. `scripts/release-review.js` never invokes merge. Bots may merge `Dev` only per documented standing delegation, never `main`; real privilege remains token/branch-policy bound. |

In pipeline JSON, `full-pipeline.json:870-1050` declares cost gate, stakeholder conflict gate, conditional failed-validation gate, revision escalation gate, conditional release-readiness gate, mandatory deploy gate. `GATE-001` alone has registered `ci_mode` skip with reason/identity (`config/governance-flags-policy.json:6-43`); no timeout bypass in these gates. `hitl_preset:'full'` promises legacy 18 gates but is not interpreted by the CLI planner/kernel. **Implementation authorization:** a template's `code-generator` after planning is an instruction-driven sequence; no universally binding pre-edit approval token/contract validation is checked by `aiw start`. An OpenCode agent may perform host-permitted edits unless host/human instruction restricts it. **Authenticated-human requirement** is actually checked in release/high-stakes gate helper; chat HITL alone must not be claimed authenticated. Production deployment is neither performed by `deployment-strategy` nor made safe merely by GATE-004's label.

Git lifecycle: humans/agents may create branches/commit/push/PR using their runtime Git/GitHub permissions; repository skills prescribe review, owner signoff, SHA freshness and squash merge (`.agents/skills/github-pr-review/SKILL.md`, `.agents/skills/github-merge-gate/SKILL.md`, `config/merge-policy.yml:1-25`). CI `agent-review.yml:25-56` runs deterministic tests and posts a comment; it explicitly leaves LLM review on demand. `triage.yml:3-28` labels issues. `.github/workflows/governance-gate.yml` gates protected paths *if its check is required*; branch settings are external. No automatic commit is made by `aiw run`, `aiw plan` or `release-review` (`scripts/aiw-run.js`, `scripts/plan-workflow.js`, `scripts/release-review.js`). Git rollback manager is a skill instruction; automatic kernel rollback on failure is **not wired**.

## 9. Testing, observability, error handling and recovery

**Testing:** `tests/` contains 27 shell suites including kernel, model boundary/compatibility, runtime selection/init/MCP, routing authority, specs structure, execution identity, gate authorization, SoD, governance adversarial/poison, workflow/case state, findings lifecycle, Git/CLI security. `evals/` provides benchmark cases and golden/adversarial evaluations; `scripts/evaluate-execution-kernel.js --mode det` is required by `release-review.js:95-102`. CI `validate-skills.yml:60-153,155-450` runs many validators and tests (including model policy, gate exceptions, projections, registry/index/schema, parity); `agent-review.yml:25-33` runs kernel suite/benchmark on PR. `secret-scan.yml`, `supply-chain.yml`, `build-check.yml`, `nightly-evaluation.yml` have separate scopes/triggers. A failed required GitHub check blocks merges only if configured as required in GitHub. Running tests is not implicit in `aiw run` (`scripts/aiw-run.js:53-105`). Standalone `aiw validate`, `aiw kernel-test`, `aiw benchmark`, `aiw quick-review` expose local checks (`aiw:82-106,1091-1140`). No evidence every declared skill has an executable unit test or every pipeline has an integration test.

**Records/correlation:** kernel `thread` links `.opencode/state/<thread>/checkpoint.jsonl` and `trace.jsonl` (`scripts/checkpointer.js`, `scripts/trace-envelope.js`); trace records include model resolution, tool decision, handoff and optional agent identity. Producer evidence is launcher-created and bound to repo HEAD (`scripts/producer-evidence.js`); reviewer evidence and findings stored separately (`scripts/review-evidence.js`, `scripts/finding-evidence.js`); gate decisions hash-link records and consumption log (`scripts/gate-decisions.js:21-23`, `scripts/require-gate-decision.js`); release attestation binds HEAD, benchmark hash, principals, SoD and decision (`scripts/release-review.js:184-210`). Cases link case ID, events, thread, PR, review, merge SHA (`scripts/case-store.js:36-70`). Shadow observation has `observation_id` and classifier/policy version bindings (`scripts/log-shadow-observation.js:47-81`). Orchestrator *describes* session_id, artifact_id, gate decisions and spec-latest; those outputs are **not guaranteed by kernel** (`.agents/skills/orchestrator/SKILL.md:620-692`). These are separate evidence stores, not a single globally transactional ledger; append-only JSONL is an application convention, not tamper-proof storage. Runtime state and artifacts are generally gitignored; retention/backup depends on operator policy (`.gitignore:68-97`, `aiw:970-1007`).

**Failure/retry matrix:** missing/invalid/unavailable model → `NO_AVAILABLE_MODEL` before adapter contact, operator must select/connect exact model; no silent substitute (`scripts/require-model-availability.js:91-125`). Unknown template → error (`scripts/task-router.js:24-40`); unavailable selected runtime/MCP stale → `aiw start` fails (`aiw:259-307`); unauthenticated or unsupported live adapter, non-read tool, timeout/CLI error → failed/denied result (`scripts/live-dispatch.js:72-94`); policy parse/path/token errors → deny (`scripts/policy-gateway.js:24-55`); evidence write failure → nonzero (`scripts/aiw-run.js:88-104`); bad/corrupt gate registry or stale/unauthorized decision → reject (`scripts/gate-decisions.js:180-237`, `scripts/require-gate-decision.js`); red benchmark/missing producer/reviewer/blocking findings → release fails before decision consumption (`scripts/release-review.js:95-181`). Case state invalid transition → throw, fourth fix cycle → escalate manually (`scripts/workflow-state.js:28-45`); `case-store.advance` temp+rename state but event appended separately (`scripts/case-store.js:51-60`). Declarative pipeline retries (usually 1–2 per step; repair 3), feedback loops (max 3), async retries and rollback are **instruction-level** (`full-pipeline.json:1078-1082`, `.agents/skills/orchestrator/SKILL.md:430-485,511-557`); kernel performs a single dispatch, no automatic replan/retry/rollback. Git conflicts and failed tests require host/human intervention and CI reconciliation.

## 10. Configuration authority, conflicts and status

| Configuration | Purpose | Source of truth / winning scope | Consumers | Generated? | Runtime mutable? |
|---|---|---|---|---|---|
| `.opencode/agent/primary.md` | OpenCode intent first-match | Effective instruction table for OpenCode P0/P1; `AGENTS.md` may differ by host | Primary agent | No | Host instruction reload |
| `AGENTS.md` | Portable agent guidance / expanded routing | Host-specific when loaded; conflicts with primary table | Other AI hosts | No | No |
| `config/task-router.yaml` | Kernel template → stage/agent | Kernel only; no model IDs permitted | `task-router.js`, launchers | No | File reload per call |
| `config/adaptive-flags.json`, `config/classifier-registry.json`, `config/g0-thresholds.json` | Shadow/adaptive policy | No execution routing authority with default flags | Evaluators/observers | No | Flag file / env conditional |
| `config/model-requirements.yml` | Agent/task/global model policy | **Sole model policy**; specific → global → current | Resolver, projection sync | No | File / env session override |
| `opencode.json` | OpenCode agents, MCP, permissions, projected model overrides | Native OpenCode runtime for permissions; *model projection* from manifest | OpenCode | Model/MCP portions generated | Runtime can load config |
| `config/agent-runtime-catalog.json`, `config/agent-runtime-policy.json`, `.aiw/` | Available adapter definitions/selection rules/operator selection | Catalog/policy for `aiw start`; `.aiw/` local preference | O2 onboarding/launcher | No / local state | Yes (selection) |
| `config/mcp-manifest.json`, `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` | MCP server source and runtime projections | Manifest; projections checked before start | MCP sync, runtimes | Projections yes | Env credential availability |
| `skills/registry.authority.yaml`, `skills/index.yaml`, `skills/registry.json` | Authority metadata, discovery, dependency/versions | Authority YAML for capability fields; index/registry for skill catalog | Host/plan/validators | Registry fields generated in part | No |
| `skills/pipelines/*.json`, `skills/schema/` | Pipeline contracts/schema | JSON is declaration; host must execute | Orchestrator instructions, plan/CI | No | Pipeline options only at invocation |
| `config/policy-gateway.yaml`, `config/governance-flags-policy.json` | Kernel tool permissions / documented weakening-input exceptions | Gateway JS reads first; flags validated in CI/instructional pipeline | Kernel/validators | No | Tokens runtime scoped |
| `config/control-plane.yml`, `config/merge-policy.yml`, `config/review-policy.yml`, `config/validation-profile.yml`, `.github/CODEOWNERS` | Protected paths, merge/review standards | CI + external GitHub branch rules control effective merge | GitHub workflow/skills | No | GitHub settings external |
| `config/quality-policy.json`, `config/evaluation-policies.json`, `config/retry-reasons.json`, `config/telemetry-policy.json`, `config/skill-sdk-policy.json`, `config/supply-chain-policy.json` | Specialized validations/metrics | Respective scripts, **not** universal prompt router | Validators/evaluators | No | No |

**Status matrix:**

| Subsystem | Status and scope |
|---|---|
| Portable skill catalog, instruction-driven OpenCode routing | **ACTIVE / ENFORCED by host instructions**; no deterministic server router for raw prompts. |
| `aiw start` runtime selection and MCP checks | **ACTIVE / ENFORCED for launcher**, not host operations after launch. |
| `aiw plan` manifest | **ACTIVE, read-only**, conditional phases not evaluated. |
| Static template router/model verification/kernel traces | **ACTIVE / ENFORCED for `aiw run --template`**, deterministic plan only. |
| Live Codex/Claude read dispatch | **IMPLEMENTED BUT NOT ACTIVE in default kernel**; explicitly callable. |
| Full JSON pipeline automatic executor, async jobs, contract enforcement | **PROPOSED / UNWIRED for CLI**; host-mediated instructions may perform pieces. |
| Shadow classifier and safety floor | **OBSERVE-ONLY** when logger invoked; `FLAG_FLOOR_ENFORCE` off. |
| Adaptive router/DAG/cache V2/state V2/predeploy flag | **IMPLEMENTED BUT DISABLED / PROPOSED** per flags; no promotion asserted. |
| `specs/` eight-file record | **PROPOSED / UNWIRED** (template only). |
| Work-item Markdown queue | **ACTIVE as human/local records; partially wired to skill instructions**, not auto-created by kernel. |
| Case state machine and evidence stores | **IMPLEMENTED / callable**; release consumes evidence, no universal case on each prompt. |
| Release attestation / SoD / authenticated gate | **ACTIVE / ENFORCED for `aiw release-review`**; cannot normally pass without external legitimate human decision/evidence. |
| GitHub CI/PR governance checks | **ACTIVE on configured workflow triggers**; branch-required status **UNKNOWN** locally. |
| Advisor / mandatory high-capability escalation | **PROPOSED / UNWIRED** as autonomous mechanism. |

### Documentation versus implementation (material discrepancies)

> **Documentation says:** `docs/architecture.md:56-67` orchestrator executes every step, schema-validates, retries, manages gates; `docs/workflows.md:79-95` feedback loops automatically re-run upstream. **Implementation shows:** `aiw run` routes a template to a single deterministic adapter `send`; `aiw plan` displays conditions without evaluating them. **Current effective behavior:** skill orchestration relies on the host obeying `SKILL.md`; kernel does not implement that pipeline.

> **Documentation says:** `docs/execution-kernel.md:5-7,36-49` kernel is runtime for declarative skills and all adapters enforce gateway/traces; `:49` implies adapter execution. **Implementation shows:** default/factory adapters return a deterministic `{planned:true}` (`scripts/runtime-adapter.js:25-44`, `scripts/adapter-factory.js:26-40`); live dispatch is a separate read-only module. **Current effective behavior:** model verification and tool policy surround a planned response, not a code change or full skill run.

> **Documentation says:** `docs/agents.md` describes `edit: ask`, `bash: deny` on most specialists and 24 total agents; `skills/registry.authority.yaml` contains narrow proposed metadata. **Implementation shows:** `opencode.json:94-340` has 24 named specialists **plus four built-ins** with `permission:"allow"` except gatekeeper. **Current effective behavior:** native OpenCode permissions are broader than the documented SoD intentions outside dedicated release helpers.

> **Documentation says:** full pipeline deployment approval precedes deployment (`full-pipeline.json:1033-1049`). **Implementation shows:** gate is `after_phase: phase-9-deploy`; phase skill is `deployment-strategy` (`:765-778`). **Current effective behavior:** the template describes a post-planning approval, not a kernel-enforced pre-deploy stop.

> **Documentation says:** `docs/routing-authority.md:7-26` primary table is sole first-match authority and `AGENTS.md` is projection. **Implementation shows:** checked-in `AGENTS.md` has additional domain rows and another order; no generator makes these tables identical. **Current effective behavior:** OpenCode primary uses its instructions; other hosts can route differently; shadow `legacyRoute` is a non-authoritative third copy (`scripts/log-shadow-observation.js:17-31`).

> **Documentation says:** `specs/README.md:1-15` specs will be tracked authoritative history. **Implementation shows:** only template + README; work items and ignored artifacts contain current records. **Current effective behavior:** `specs/` is not populated on normal execution.

## 11. End-to-end scenarios with explicit status

**A — simple direct question/edit.** User enters OpenCode via `aiw start` → runtime/MCP checks → primary instruction first-match. An unmatched question falls back to asking stage under `primary.md:48`; a host may directly answer/do a small edit using its own permissions (no kernel gate). `aiw run --template quick-fix "..."` instead verifies `tasks.quick-fix` → checks `read` → returns planned response and trace, without editing (`scripts/aiw-run.js:53-105`). **No guaranteed auto-simple mode.**

**B — complex implementation.** Prompt `build this feature` matches full pipeline (`primary.md:39`) → host loads `full-pipeline.json` and orchestrator skill; the template requests cost/requirements/architecture/planning, optional debate, review, gates, code/test/guards/docs. `debate_plan` and `pipeline_mode` must be enabled to request the respective debate/reviewer phases (`full-pipeline.json:181-253,287-330`); approval is via host/HITL according to instructions, but no CLI-enforced authorization before every implementation. `aiw plan --pipeline full-pipeline --json` previews; **`aiw run --template feature-delivery` does not perform these steps**. Models for host specialist agents are runtime-projected pins/inheritance; task kernel independently verifies `tasks.feature-delivery`.

**C — advisor request.** There is no automatic advisor/higher-model escalation. A host can invoke `investigation`, `research-artifact`, `multi-agent-debate` or `plan-debate` on request/declared conditions. The case `ESCALATED` state records escalation but has no model-switch side effect (`scripts/workflow-state.js:5-25`, `scripts/escalate-case.js`). Response authority is advisory unless a separate gate records a valid decision.

**D — failure.** `aiw run --template feature-delivery` with missing current model and no override → model resolver returns fail-closed before adapter/checkpoint; with verified model but denied `shell` → gateway denies and trace records rejection; release after failed producer/missing review/red benchmark refuses attestation without burning decision (`scripts/resolve-model.js:278-306`, `scripts/aiw-run.js:56-84`, `scripts/release-review.js:95-181`). Human/operator retries after correcting cause; automatic kernel repair loop absent.

**E — governance-sensitive change.** A PR changing `config/control-plane.yml` → GitHub governance workflow detects path, adds `governance` and requires `governance-approved` label; repository CODEOWNERS names owner; configured GitHub branch settings must make check required. If requesting release attestation, independently require green benchmark, HEAD-bound producer/review/finding evidence, SoD and authenticated-human gate decision (`.github/workflows/governance-gate.yml:29-99`, `scripts/release-review.js:60-210`). Neither PR label nor chat “yes” alone supplies authenticated release authority.

## 12. Gaps, risks and recommendations (analysis only)

| Severity | Finding / evidence | Recommendation |
|---|---|---|
| **Critical** | Host `opencode.json:8,94-340` defaults to `allow`, while restrictive gateway only wraps template kernel calls (`scripts/policy-gateway.js:24-55`); instruction-level implementation/gate controls do not constrain arbitrary host actions. | Treat runtime tool permissions and kernel policy as separate trust domains; align real enforcement before claiming universal approval controls. |
| **High** | No executable full-pipeline engine reached from CLI: JSON phase/gate/retry claims vs one adapter `send` (`scripts/aiw-run.js:81-84`, `scripts/plan-workflow.js:217-219`). | Label pipeline phases as contractual until a tested runner exists. |
| **High** | `GATE-004` declared after deployment phase; conditional validation references future aggregation and contract checks precede contract freeze (`full-pipeline.json:363-365,419-434,493-505,570-585,1033-1049`). | Resolve ordering and validate dependencies prior to operational promotion. |
| **High** | Governance PR check trusts `governance-approved` label presence rather than validating who applied it (`.github/workflows/governance-gate.yml:70-99`); branch protection is external (`docs/branch-protection.md:1-5`). | Verify actor/required-check settings in GitHub before claiming human-enforced protection. |
| **High** | Model availability union and env override can declare IDs unavailable to selected adapter; live TUI model cannot be observed (`scripts/runtime-integration/index.js:10-35`, `scripts/runtime-models.js:26-43`, `scripts/runtime-session-model.js:12-45`). | Verify availability in the actual selected runtime/session when possible. |
| **Medium** | Routing duplicates differ (`primary.md:32-48`, `AGENTS.md`, `scripts/log-shadow-observation.js:17-31`); substring first-match can select unintended route. | Generate shared routing projection after governed migration. |
| **Medium** | No configured advisor/higher-capability escalation; debate independence and context isolation described in template, not shown in executable runner (`full-pipeline.json:181-253`). | Define explicit advisor and isolation/evidence contracts if required. |
| **Medium** | Runtime session approval claims, JSONL integrity, work-item files and artifacts are locally writable/ignored; case state write and event append are not one atomic transaction (`scripts/gate-decisions.js:77-106`, `scripts/case-store.js:51-60`, `.gitignore:68-97`). | Provide authenticated minting, durable storage/retention and transactional linkage for regulated flows. |
| **Medium** | Path-prefix matching in gateway is not filesystem containment; broad MCP `enabled:true` + host `allow` delegates external input/tool safety to host (`scripts/policy-gateway.js:30-52`, `opencode.json:8-67`). | Canonicalize paths and bound external-tool trust when enforcing outside kernel. |
| **Low** | `docs/architecture.md` and `docs/workflows.md` contain historical promises and stale paths/phase descriptions; `docs/agents.md` overstates per-agent restriction. | Point maintainers to implementation-scoped source map and refresh legacy docs. |
| **Informational** | No complete feature folders under `specs/`; runtime-generated graph/website projections and local work items are different kinds of source (`specs/README.md:1-15`, `.gitignore:25-76`). | Keep source, evidence and proposed records explicitly labeled. |

## 13. How the AI Workflow Engine actually works today

An operator launches a selected AI host with `aiw start`; for OpenCode the primary agent uses a **first-matching textual intent table** to select an instructional JSON pipeline or ask the user which stage they need. The portable skill catalog supplies specialist instructions and metadata; the host chooses/calls agents and tools under its own runtime permissions. The full pipeline file describes planning, optional independent debate, review, gates, implementation, tests and evidence, but no CLI runner executes its phase graph automatically. `aiw plan` safely previews the declarations. Independently, `aiw run --template` maps one of four task classes to a route, verifies a manifest-defined exact model against runtime-discovered availability with specific→global→session precedence, runs one gateway-wrapped **deterministic adapter turn**, and writes checkpoints, traces and producer evidence; default behavior is a plan, not an edit or a pipeline execution. The optional live dispatcher is read-only Codex/Claude and runtime-authenticated. Case helpers track explicit work transitions. Release review is a separate fail-closed attestation path with green benchmark, HEAD-bound producer/reviewer/findings evidence, SoD and an authenticated-human single-use decision. Git/PR actions depend on host permissions, skills and external branch protections; GitHub Actions supply independent repository checks. Specs' proposed eight-file history and automatic advisor escalation are not active.

### Authoritative architecture map

```mermaid
flowchart TD
  U[User] --> C{Entry point}
  C -->|aiw start| S[O2 runtime resolve + MCP checks]
  S --> Host[Selected AI host / native permissions]
  Host --> Prim[OpenCode primary first-match instructions]
  Prim -->|match| PJ[JSON pipeline declaration + registry/skill instructions]
  Prim -->|no match| Ask[Ask which stage]
  PJ --> Agents[Host-mediated specialist agents/skills]
  Agents --> Optional[Optional planning/debate/review/HITL per instructions]
  Optional --> Tools[Host tools / GitHub with host permissions]
  C -->|aiw plan| Preview[Read-only phase/owner/gate manifest]
  C -->|aiw run --template| TR[Static 4-class task router]
  TR --> MR[Manifest model precedence + availability verification]
  MR -->|unavailable| Block[Fail closed]
  MR -->|verified| Adapter[Single deterministic adapter turn]
  Adapter --> PG[Kernel gateway]
  PG --> CT[Checkpoint + trace + producer evidence]
  C -->|aiw release-review| RR[Benchmark + HEAD producer/review/findings + SoD + human decision]
  RR --> Attest[Release attestation or block]
  Tools --> CI[PR CI + external branch protection]
  PJ -. no automatic CLI phase execution .-> Adapter
  Agents -. specs template not wired .-> Specs[specs/ TEMPLATE]
```

**Evidence navigation:** start with `aiw:1087-1156`, `.opencode/agent/primary.md:26-55`, `scripts/aiw-run.js:53-105`, `scripts/plan-workflow.js:144-261`, `config/model-requirements.yml:1-33`, `scripts/resolve-model.js:171-306`, `scripts/release-review.js:60-210`, `skills/pipelines/full-pipeline.json`, `.agents/skills/orchestrator/SKILL.md`, `specs/README.md`, `config/control-plane.yml`, and `.github/workflows/validate-skills.yml`. Recheck host version, local env and GitHub settings before relying on any runtime/external assertion.
