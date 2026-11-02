# Context, Token, Memory & Efficiency — Implementation Plan

**Status:** DRAFT plan only. Not approved. No implementation model selected. No code, runtime, flag, model-config, governance, gate, dependency, provider, or commit changes authorized by this document.
**Source audit:** `docs/token-context-memory-efficiency-audit.md` (2026-10-03), re-verified 2026-10-02 against the working tree. No tracked-file drift found; only untracked report files present.
**Governing constraints:** analysis and planning only. Implementation must not begin until (1) this plan is explicitly approved **and** (2) the implementation model is explicitly selected/confirmed.
**Principles preserved:** `Declare → Verify → Consume → Execute`; existing governance, authorization, model-resolution precedence (agent-specific → global → current runtime model), evidence, review, and gate requirements are not weakened. Where an existing freeze/gate blocks work, the plan records the blocker instead of bypassing it.

---

## 1. Current state (verified)

### 1.1 Audit re-verification (2026-10-02)

Re-checked the audit's load-bearing claims directly in the tree. All material classifications still hold, with two refinements:

| Capability | Audit verdict | Re-verification | Evidence |
|---|---|---|---|
| Orchestrator as engine | `INSTRUCTION-LEVEL` | Confirmed — `.agents/skills/orchestrator/SKILL.md` (918 lines) prescribes Steps 3b–3k; no workflow engine executor found | `SKILL.md:280-504`; pipeline configs declare `token_policy` but no code consumes it |
| `config/token-budget.json` canonical budget | `PROPOSED / UNWIRED` | Confirmed + blocker recorded — file header says proposal-only, unwired, `sync-token-budget.js` BLOCKED until G0 close | `config/token-budget.json:1-6` |
| Invocation memoization | `IMPLEMENTED BUT NOT ACTIVE` | Confirmed — `scripts/invocation-cache.js` implements HEAD-bound key/lookup/store/eligibility; zero `require(...invocation-cache)` callers in `scripts/` | grep: no JS importers; consumer is orchestrator Step c text only |
| Deterministic retrieval | Audit said instruction-only + graph artifacts | Refined — `scripts/retrieve.js` is an **executable** deterministic retriever (graphify query sliced to 2000 chars, fallback `rg --files --max-count 20` sliced to 2000, `vector-trial` flag records trial but returns deterministic result with no embeddings); wired into `scripts/aiw-run.js --retrieval` and kernel test | `scripts/retrieve.js:6-19`; `scripts/aiw-run.js:4-33`; `tests/test-execution-kernel.sh:91` |
| Graph-first retrieval in skills | `INSTRUCTION-LEVEL` | Confirmed, now two skills (not one): `dependency-analyzer` and `requirement-analyzer` both instruct graphify-first with fallback | `dependency-analyzer/SKILL.md:45-67`; `requirement-analyzer/SKILL.md:40` |
| Tokenizer / verified meter | `NOT FOUND` | Confirmed — no tiktoken/encode/token-counter in `scripts/`; usage is best-effort runtime parse or model self-report | grep `tiktoken|count_tokens|encode\(`: no meter; `live-dispatch.js:25-66` best-effort only |
| Embeddings / vector / ContextBuilder / TokenOptimizer | `NOT FOUND` | Confirmed — only trial flag + “no embeddings in P2” notes; ML-skill “embeddings” mentions are domain prose | `scripts/retrieve.js:17`; `docs/execution-kernel.md:15`; grep embeddings hits are docs/audit only |
| Provider prompt caching | `INSTRUCTION-LEVEL` | Confirmed — orchestrator Step b4 defines 1h prefix / 5m conversation marks; no adapter sets `cache_control`; live CLIs have no cache params | `orchestrator/SKILL.md:334-354`; `live-dispatch.js:18-68`; `runtime-adapter.js:30-44` deterministic, no model call |
| Batch API saving | `PROPOSED / UNWIRED` | Confirmed — `batch_policy.enabled:false` + model lacks batch API | `full-pipeline.json:1113-1124`; orchestrator Step k |
| `FLAG_CACHE_V2` / adaptive execution authority | `PROPOSED / UNWIRED` | Confirmed — cache-v2/DAG/state-v2/floor-enforce/adaptive-router remain `false`/`disabled`; router stays first-match table, adaptive path shadow-only | `config/adaptive-flags.json:17-46` |
| Live usage capture | Sparse `ACTIVE` parse | Confirmed — Codex JSONL + Claude JSON usage parsed best-effort into traces; det mode reports zero live tokens; cost dashboard aggregates runtime-reported usage only | `live-dispatch.js:25-94`; `cost-dashboard.js:34-60` |
| Small-model routing | 4 static haiku pins, `tier_hint` metadata-only | Confirmed — test-generator/deployer/doc-maintainer/issue-manager pinned; `tier_hint` must not drive execution | `config/model-requirements.yml:92-196`; `docs/models.md` policy |
| Snapshots = full payloads | `INSTRUCTION-LEVEL` + heavy | Confirmed — snapshots store full payloads “not references only”; refs-plus-hashes explicitly future | Orchestrator Step 5; `config/token-budget.json:15` |

No other tracked-file changes affecting efficiency behavior were found.

### 1.2 What exists and is reusable (do not rebuild)

- **Deterministic kernel:** `scripts/runtime-adapter.js` (gateway + checkpoint + trace, no live call), `scripts/live-dispatch.js` (read-only Codex/Claude runners, best-effort usage), `scripts/policy-gateway.js` (deny-by-default + scoped single-use approvals), `scripts/checkpointer.js`, `scripts/trace-envelope.js`, `scripts/cost-dashboard.js`, `scripts/aiw-run.js` (template + retrieval flag plumbing), `scripts/retrieve.js` (deterministic graphify→ripgrep).
- **Identity/authorization/evidence:** `scripts/execution-identity.js`, `scripts/require-gate-decision.js`, `scripts/policy-approval.js`, gate-decision registry, producer/review/finding/case evidence stores, `scripts/release-review.js`, execution contracts + fixtures under `config/execution-contracts/`.
- **Validation/test harnesses:** `scripts/validate-batch6-controls.py` (budget/retry/policy shape), `scripts/validate-skills.sh`, pipeline-gate validators, `scripts/test-context-preservation.py` + 5 `evals/context-preservation/cases/CTX-*.json` fixtures, `tests/test-execution-kernel.sh`, quick-review suite.
- **Config authorities (read-only in this plan):** `config/model-requirements.yml` + `scripts/sync-opencode-models.js`, `config/budget-policy-schema.json` + `config/budgets/*.json` + `config/policies/*`, `skills/pipelines/*.json` `token_policy` blocks, `skills/index.yaml` sparse `max_output_tokens`, `config/adaptive-flags.json`.
- **Instruction contracts to convert, not discard:** orchestrator Steps 3b–3k, `context-compressor`, `context-memory`, `state-manager`, `cost-estimator`, telemetry/diagnostics skills, `delegate`, `plan-debate`, `research-artifact`, `dependency-analyzer`, per-skill Token Optimization sections.

---

## 2. Target architecture

### 2.1 Mediation pipeline (authoritative order)

The mediation layer sits between task dispatch and model execution and between model output and state/evidence. Deterministic steps run in code; model judgment is confined to explicitly marked steps.

```text
Request / Task
→ classify + route (existing first-match authority; adaptive path stays shadow)
→ resolve agent/model (existing precedence; availability-verified; no auto-install/auth)
→ resolve applicable budgets + reserve (Budget Manager; fail-closed if unreservable)
→ retrieve required context (deterministic retrieve.js v2: graph/index/state → ranked candidates)
→ build ContextPackage (ContextBuilder: schema projection + ranking + dedupe + priority + protected-context pinning)
→ apply invocation memoization (HEAD + Required-Context + input hash; gate-evidence rule preserved)
→ enforce token/context budget on the package (measure → compress/externalize or block/escalate; never silently drop protected context)
→ provider-cache marking (adapter capability-gated; measured creation/read accounting)
→ execute model (only through verified runtime path; read-only live path unchanged in scope)
→ capture verified usage (provider-reported preferred; fallback tokenizer; provenance-labeled)
→ normalize + validate output (schema validator; budget-forcing text stays instruction-level until measured)
→ persist artifacts/evidence (envelope + refs/hashes; full-payload snapshots deprecated per policy)
→ update memory/cache/metrics (content-hash/version/SHA-scoped; gate-eligibility enforced)
```

Deviations from the prompt’s draft order are intentional: reservation precedes retrieval/build so oversized work fails before burning retrieval; memoization precedes budget enforcement so cache hits release reservations; usage capture precedes normalization so validation failures still account waste.

### 2.2 Non-goals for this milestone

- No vector/semantic engine as default retrieval (trial flag preserved; deterministic path remains authoritative).
- No automatic provider install/auth/connect/configure; only verified-available models are used.
- No silent expansion of budgets, profiles, grants, or caches; every expansion is an explicit human/policy decision.
- No replacement of the full workflow, planner, or release system in one step.

---

## 3. Architectural decisions

| ID | Decision | Alternatives considered | Rationale |
|---|---|---|---|
| AD-01 | Mediation is a library + explicit hook points in `aiw-run` / workers paths, not a hidden proxy | Full proxy interceptor vs per-call helper | Preserves gateway/trace/identity flow; reviewable diffs; no ambient behavior change |
| AD-02 | Measurement labels are `estimated` / `measured-local` / `provider-reported` / `billed` (billed remains out of scope; never inferred) | Single “tokens” number | Prevents estimate-as-measurement fraud; matches cost-dashboard honesty |
| AD-03 | `config/token-budget.json` becomes canonical **only after** G0-close unblock + codegen; until then it stays proposal and pipelines/schemas remain normative | Immediate cutover | Honors explicit BLOCKED note; avoids premature authority migration |
| AD-04 | ContextPackage is content-addressed (package hash) and separate from conversation history | Enrich session blob in place | Enables dedupe, caching, refs/hashes, hydration-on-demand, and audit without resending history |
| AD-05 | Snapshots migrate full-payload → refs+hashes behind a policy flag with dual-read fallback | Immediate format break | Backward compatibility for resume/warm-start; rollback-safe |
| AD-06 | Debate becomes patch/challenge/adjudication deltas with resolved-criterion eviction; full plans archived, not resent | Keep symmetric full-plan resend | Directly fixes the largest deliberation growth vector while preserving auditability |
| AD-07 | Caches are purpose-split (invocation vs package vs content vs graph-query vs tool-result vs advisor vs summary vs model-resolution vs discovery vs provider-prefix) | One unified cache | Prevents cross-purpose staleness (e.g., reasoning reused as gate evidence) |
| AD-08 | Provider caching is adapter-capability-gated and measured; no savings claimed without creation/read evidence | Assume Anthropic-style caching everywhere | Runtime matrix is heterogeneous (CLIs, BYOM); honesty over optimism |
| AD-09 | Protected context is deny-by-default for compression/externalization/eviction | Budget-first truncation | Safety over savings; escalation preferred to silent loss |
| AD-10 | Difficulty-aware routing is future/optional; exact model precedence is untouched | Tier-based auto-routing now | Preserves `model-requirements.yml` authority and fail-closed semantics |

---

## 4. Components

Disposition: `EXISTING` (reuse as-is), `MODIFY` (change boundaries/contracts), `NEW` (build), `DEPRECATE` (retire after migration), `FUTURE` (explicitly out of scope).

| Component ID | Name | Disposition | Notes |
|---|---|---|---|
| CMP-MED | Mediation orchestrator helpers | NEW | Pre/post-call hook library used by `aiw-run`/workers paths |
| CMP-METER | Verified Token & Context Meter | NEW | Provider-usage normalizer + fallback tokenizer + provenance labels |
| CMP-BUDGET | Budget Manager (execution) | NEW | Reserve/consume/reconcile/release/inherit; soft/hard thresholds; exhaustion/escalation; compression trigger |
| CMP-CTXBUILD | Model-Aware ContextBuilder | NEW | Schema projection, ranking, dedupe, packing, priority, protected pins, hydration |
| CMP-RETRIEVE | Retrieval v2 (deterministic+) | MODIFY | Extend `scripts/retrieve.js`: ranked candidates, budgets, evidence refs, stale/insufficient fallback |
| CMP-TOOLOUT | Universal Tool Output Manager | NEW | Filter/dedupe/truncate/structure/summarize/persist/reference/hydrate with gate-evidence guard |
| CMP-CACHE | Purpose-split cache suite | NEW (+ MODIFY invocation-cache wiring) | 10 caches with explicit key/scope/TTL/hash/SHA/policy/model binding/eligibility/telemetry |
| CMP-ARTIFACT | Artifact-first store + refs/hashes | MODIFY | Envelope + stub + snapshot migration; stable IDs/hashes/versions/provenance |
| CMP-DEBATE | Incremental debate protocol | MODIFY | Baseline→patch→challenge→adjudication; resolved eviction; ID-referenced requirements/evidence |
| CMP-ADVISOR | Advisor request/artifact + reuse | MODIFY | `AdviceRequest`/`AdviceArtifact` with scope/question/constraints/evidence/expiry/model/hash; reuse on hash match |
| CMP-DELEGATE | Delegation ContextPackage + result summarizer | MODIFY | Task/success/constraints/artifacts/files/state/budget/permissions/return contract; parent receives summary + refs |
| CMP-MEM | Tiered memory (working/session-project/semantic-trial/episodic) | NEW (phased) | Provenance/freshness/hash/scope/confidence/TTL/invalidation/isolation; semantic stays trial-gated |
| CMP-PROVCACHE | Provider prompt-cache adapters | NEW (capability-gated) | Static/semi-static/dynamic split; measured creation/read/write |
| CMP-ROUTING | Optional difficulty-aware routing (future) | FUTURE | Task difficulty/reasoning/window/tools/cost/latency/reliability; precedence untouched |
| CMP-OBS | Efficiency observability | MODIFY | Extend cost-dashboard + telemetry with verified metrics |
| CMP-KERNEL | Existing kernel/gateway/trace/identity/approvals/evidence | EXISTING | Reuse; no behavior change except hook points |
| CMP-PROMPT-INSTR | Budget-forcing text, auto-compress instruction, output pruning prose | EXISTING (measure first) | Keep until measured replacement lands; remove only with fidelity evidence |
| CMP-FULL-SNAPSHOT | Full-payload snapshots | DEPRECATE (phased) | Replace with refs+hashes where safe; dual-read during migration |

---

## 5. Contracts & schemas

New contracts live under `contracts/efficiency/` (proposed; no files created by this plan). All include `schema_version`, `producer`, `created_at`, `content_hash`, and provenance.

- `ContextPackage`: `package_id`, `task_ref`, `agent_role`, `model_ref`, `sources[{id,kind,path/symbol,hash,rank,priority,protected}]`, `payload_refs[]`, `summaries[]`, `omitted[]`, `package_hash`, `token_measured|estimated`, `budget_reservation_id`, `hydration_map`.
- `UsageRecord`: `execution_id`, `task/attempt`, `agent/model/runtime`, `input/output/reasoning/cache/cache_read/cache_write` with per-field `provenance: provider-reported|measured-local|estimated`, `context_sizes{built,retrieved,compressed,tool_output}`, `cost{provider_cost|unknown}`, `receipt_refs[]`. Estimates are never labeled measured.
- `BudgetReservation`: `reservation_id`, scope (workflow/task/phase/agent/call/planner-round/advisor/delegation/retry), `dimensions{tokens,calls,cost,ms}`, `soft_limit`, `hard_limit`, `parent_id`, `child_caps`, `expires_at`, `state: reserved|consumed|released|exhausted`.
- `ArtifactRef`: `artifact_id`, `version`, `hash`, `storage_uri`, `summary`, `hydration_policy`, `protection_class`.
- `PlanPatch` / `PlanChallenge` / `Adjudication`: stable IDs, target paths, rationale, evidence refs, round, author (A/B), status; resolved criteria carry `evicted_from_prompt:true` + archive pointer.
- `AdviceRequest` / `AdviceArtifact`: scope, question, constraints, evidence hashes, recommendation, uncertainty, `valid_until`, model, artifact hash; reuse key = `hash(question+evidence+constraints+model-policy)`.
- `DelegationPackage` / `DelegatedResultSummary`: task, success criteria, constraints, artifacts/files/state slices, budget, tool permissions, return contract; parent-facing summary + artifact refs, raw output archived.
- `ToolOutputRecord`: `tool`, `command_hash`, `size`, `policy{filter,dedupe,truncate,structure,summarize}`, `persist_uri`, `redaction_report`, `gate_evidence_pin` (when pinned, truncation forbidden).
- `CacheEntry`: `key`, `value_hash`, `scope`, `ttl`, `content_hash`, `repo_sha`, `policy_hash`, `model_binding?`, `gate_eligible:boolean`, `telemetry`.
- `MemoryRecord`: `tier`, `key`, `value_hash`, `provenance`, `freshness`, `version`, `scope/project_id`, `confidence`, `ttl`, `invalidation_rule`.

---

## 6. Phases

Each phase is independently shippable, tested, and rollback-safe. No phase enables autonomous behavior beyond its scope.

### Phase 0 — Foundation & freeze compliance (P0)

- **Objective:** lock authority, interfaces, and non-bypass rules before building enforcement.
- **Scope:** docs/contracts only; zero runtime behavior change.
- **Affects:** `contracts/efficiency/*` (new), `docs/*` (new plan/decision records), `config/token-budget.json` (still proposal; no cutover).
- **Tasks:** T-001 ratify mediation hook points; T-002 freeze measurement labels; T-003 freeze protected-context classes; T-004 record G0/gate blockers (token-budget codegen, adaptive-router authority, cache-v2, batch enablement).
- **Tests:** contract schema validation; blocker registry completeness.
- **Acceptance:** hook-point list + label taxonomy + protected classes merged as docs; no runtime diff.
- **Risks/evidence:** premature canonicalization; evidence = decision records + schema checks.

### Phase 1 — Measurement (P1)

- **Objective:** trustworthy numbers before optimization.
- **Scope:** `CMP-METER`, `CMP-OBS` extensions, `scripts/cost-dashboard.js` (read-only extension), `live-dispatch` usage normalization (parse-only, no behavior change).
- **Interfaces:** `measureUsage(execution) → UsageRecord`; fallback tokenizer interface with `provenance: measured-local`.
- **Tasks:** T-010 provider-usage normalizer (Codex JSONL, Claude JSON, unknown→absent with reason); T-011 fallback tokenizer selection + calibration fixture; T-012 per-agent/task/phase/round/advisor/delegation/retry/failed-waste aggregation model; T-013 estimated-vs-measured-vs-reported labeling in all outputs.
- **Tests:** unit (parser fixtures incl. missing/partial usage), integration (det eight-case benchmark still 8/8, zero-token honesty preserved), reconciliation test (provider vs fallback divergence flagged, never silently merged).
- **Acceptance:** every reported number carries provenance; no estimate labeled measured.
- **Dependencies:** Phase 0. **Rollback:** remove new reporting fields; old dashboard output unchanged.

### Phase 2 — Mediation skeleton + budgets (P2)

- **Objective:** enforce reserve→execute→account lifecycle on existing paths.
- **Scope:** `CMP-MED`, `CMP-BUDGET`, hook `aiw-run` + workers read-only/execute paths; reuse `policy-gateway`, `execution-identity`, `require-gate-decision`, `budget-policy-schema` + `config/budgets/*`.
- **Interfaces:** `reserve()`, `check()`, `consume()`, `reconcile()`, `release()`, `exhaustion → escalate|compress-trigger|pause`.
- **Tasks:** T-020 budget scopes (workflow/task/phase/agent/call/planner-round/advisor/delegation/retry) with inheritance/child caps; T-021 soft (warn/compress) vs hard (block/escalate) thresholds; T-022 wiring of existing `quick-review-v1.json` / `operational-dry-run-v1.json` semantics without changing their zero-token det meaning; T-023 pause/resume hooks.
- **Tests:** budget unit tests (inheritance, double-consume, release), exhaustion/escalation tests, stale-policy tests.
- **Acceptance:** over-budget execution cannot proceed silently; every grant decision is logged with reservation ID.
- **Dependencies:** Phase 1. **Risks:** budget denial breaking legit runs → mitigation: dry-run/monitor mode first.

### Phase 3 — ContextBuilder + retrieval v2 (P3)

- **Objective:** smallest-sufficient packages, never whole-repo/state by default.
- **Scope:** `CMP-CTXBUILD`, `CMP-RETRIEVE` extension, `scripts/retrieve.js` ranking/budget/evidence extensions (deterministic only).
- **Interfaces:** `buildPackage(task, agent, model, budgets) → ContextPackage`; `retrieveRanked(requirements, budget) → candidates[]`.
- **Tasks:** T-030 model-capability table (window/output/provider/cache/tools/reasoning/cost/latency where available; unknown explicitly marked); T-031 schema projection + file/section selection + graph/state/memory inputs; T-032 ranking/dedupe/priority/protected-pinning/token-aware packing; T-033 hydration-on-demand API; T-034 stale/insufficient-graph fallback (ripgrep-bounded, then explicit insufficient-evidence signal).
- **Tests:** packing tests (protected never dropped), window-overflow tests, isolation tests (role packages differ), hydration tests, stale-graph fallback tests.
- **Acceptance:** sampled tasks show retrieved-vs-delivered reduction with fidelity checks; no whole-state sends.
- **Dependencies:** Phases 1–2.

### Phase 4 — Tool-output management (P4)

- **Objective:** bound the largest repeated-cost vector.
- **Scope:** `CMP-TOOLOUT` for shell/test/build/diff/status/search/file/static-analysis/scanner/CI/web/compiler/log outputs.
- **Interfaces:** `handleToolOutput(tool, bytes, policy, gate_pin) → {delivered, persisted_ref, reduction_report}`.
- **Tasks:** T-040 per-tool policies (filter/dedupe/truncate/structure/summarize/persist/reference); T-041 gate/security-evidence pinning (never silently truncate); T-042 raw retrievability + redaction report.
- **Tests:** truncation tests with fixtures (10MB log → bounded delivery + retrievable raw), gate-pin tests (pinned evidence survives), redaction tests.
- **Acceptance:** large outputs never enter prompts unbounded; gates keep required evidence.
- **Dependencies:** Phases 1–3.

### Phase 5 — Caching (P5)

- **Objective:** safe reuse without stale reasoning as fresh evidence.
- **Scope:** invocation memoization wiring, package/content/graph-query/tool-result/advisor/summary caches; model-resolution/discovery caches only if invalidation is provable; provider-prefix cache stays measurement-first (Phase 8).
- **Interfaces:** per-cache key/value/scope/TTL/hash/SHA/policy/model-binding/eligibility/telemetry per §11 of the request.
- **Tasks:** T-050 wire `invocation-cache.js` as pre-invocation gate with HEAD + Required-Context invalidation + 50-LRU + never-sole-gate-evidence rule; T-051 package/content/graph/tool/advisor/summary caches with repo-SHA + policy/config binding; T-052 cache telemetry (hit rate, reuse rate, hydration rate); T-053 keep `FLAG_CACHE_V2` off until strong-key criteria pass (recorded blocker).
- **Tests:** invalidation tests (SHA move, context change, policy change), stale-context tests, gate-eligibility tests (cached reasoning rejected as fresh evidence), capacity/LRU tests.
- **Acceptance:** hits measurably avoid calls; no stale hit passes a gate.
- **Dependencies:** Phases 1–4.

### Phase 6 — Artifact/reference architecture (P6)

- **Objective:** replace history-resend with refs+hashes+summaries.
- **Scope:** envelope/stub/snapshot migration; stable IDs/hashes/versions/provenance for Requirement/Architecture/Plan/Patch/Challenge/Adjudication/Advice/Contract/Task/Finding/Test/Security/Receipt/Decision/Failure artifacts.
- **Interfaces:** `persistArtifact()`, `referenceArtifact()`, `hydrateArtifact(ref, scope)` with protection checks.
- **Tasks:** T-060 artifact registry + hydration policy; T-061 snapshot refs+hashes migration with dual-read + rollback; T-062 default reference+summary+selected-sections delivery; T-063 dependency-graph/req-map reuse via hashes.
- **Tests:** hydration tests, stale-hash rejection tests, resume/warm-start tests on both formats, fidelity tests (summary + refs sufficient for downstream task).
- **Acceptance:** sampled STANDARD/GOVERNED runs show reduced resend with identical gate outcomes on fixtures.
- **Dependencies:** Phases 1–5.

### Phase 7 — Debate + advisor + delegation efficiency (P7)

- **Objective:** eliminate full-resend deliberation and parent-history delegation.
- **Scope:** `plan-debate` protocol change (instruction + validators first, executor later), `AdviceRequest/Artifact` reuse, delegation packages + result summarizer.
- **Interfaces:** `BaselinePlan → PlanPatch → PlanChallenge → Adjudication → merged + evicted-criteria`; `requestAdvice()` with reuse key; `delegatePackage()` + `summarizeResult()`.
- **Tasks:** T-070 incremental debate (deltas only, ID-referenced requirements/evidence, resolved-criteria eviction, full-plan archive, round usage accounting); T-071 A/B independence preserved (separate models/agents where configured; no shared hidden reasoning); T-072 advisor reuse on evidence+question hash with expiry/freshness; T-073 delegation ContextPackage + artifact persistence + SoD (delegated output never sole gate evidence).
- **Tests:** debate tests (no full-plan resend, audit reconstructable from archive, independence preserved), advisor-reuse tests (identical hash reuses; changed evidence regenerates), delegation isolation tests.
- **Acceptance:** debate rounds carry deltas, not full plans; advisor regeneration rate drops on repeats; parents ingest summaries + refs.
- **Dependencies:** Phases 1–6. **Blocker note:** planner behavior changes require pipeline/skill governance approval; no bypass.

### Phase 8 — Memory (P8)

- **Objective:** useful recall without overriding repo truth.
- **Scope:** working/session-project memory execution; semantic trial-gated; episodic failure→resolution recall.
- **Interfaces:** `recall(scope, query, freshness_policy) → ranked records[]` with provenance/confidence/TTL/isolation.
- **Tasks:** T-080 working/session/project tiers with hash/version/scope/TTL/invalidation/isolation; T-081 semantic trial behind explicit flag (keyword/graph baseline vs trial, trial logged, deterministic default); T-082 episodic “failed at X for Y, resolved by Z” records from failures/recoveries/advisor/reviews; T-083 memory-never-overrides-truth guard (repo/state hash wins; conflicts surface, not silent override).
- **Tests:** isolation tests (project A never serves B), freshness/invalidation tests, confidence/TTL tests, truth-override tests.
- **Acceptance:** repeat-domain tasks retrieve relevant decisions/patterns/bugs with provenance; no cross-project leakage.
- **Dependencies:** Phases 1–7.

### Phase 9 — Model-aware routing (optional/future-gated) (P9)

- **Objective:** optional difficulty-aware routing without breaking precedence.
- **Scope:** `FUTURE` unless explicitly approved; design + dry-run evaluation only in this milestone.
- **Interfaces:** routing signals (difficulty/reasoning/window/tools/cost/latency/reliability) as advisory scores; final selection still via `model-requirements.yml` + availability verification.
- **Tasks:** T-090 signal definitions + offline evaluation on fixtures; T-091 role-specific candidate sets (advisor/planning/implementation/debate/test/security) as proposals; T-092 no-install/no-auth/no-config enforcement tests.
- **Acceptance:** no precedence change; no unavailable-model use; router stays advisory until separate governance promotion.
- **Dependencies:** Phases 1–8. **Blocker:** adaptive-router authority stays shadow-only per `adaptive-flags.json`.

### Phase 10 — Optimization & telemetry hardening (P10)

- **Objective:** prove efficiency with measured benchmarks.
- **Scope:** benchmark harness, dashboards, regression gates, cost/token benchmarks for DIRECT/STANDARD/GOVERNED.
- **Interfaces:** benchmark scenario specs + measured before/after reports.
- **Tasks:** T-100 benchmark fixtures; T-101 regression gates (tokens/cost/latency caps per scenario); T-102 dashboard panels from verified metrics; T-103 runbook for efficiency regressions.
- **Tests:** full required-test matrix green; benchmarks reproducible.
- **Acceptance:** measured improvements with provenance; no claim without evidence.
- **Dependencies:** Phases 1–9 as applicable.

---

## 7. Features & tasks (stable IDs)

Disposition legend: `E` existing/reusable, `M` modify, `N` new, `D` remove/deprecate, `F` future/not-in-scope.

| Task ID | Title | Disp. | Phase | Dependencies | Acceptance |
|---|---|---|---|---|---|
| T-001 | Freeze mediation hook points + non-bypass rules | N | P0 | — | Hook list + decision record; no runtime diff |
| T-002 | Freeze measurement provenance labels | N | P0 | T-001 | Labels in contracts; no estimate-as-measured |
| T-003 | Freeze protected-context classes | N | P0 | T-001 | Protected list enforced by later phases |
| T-004 | Record G0/gate blockers (budget codegen, adaptive authority, cache-v2, batch) | N | P0 | — | Blocker registry; no bypass |
| T-010 | Provider-usage normalizer | N | P1 | T-002 | Fixture-covered parsers; unknown explicitly marked |
| T-011 | Fallback tokenizer + calibration | N | P1 | T-002 | Deterministic local counts; calibration report |
| T-012 | Usage aggregation model (agent/task/phase/round/advisor/delegation/retry/waste) | N | P1 | T-010–T-011 | Aggregation tests green |
| T-013 | Provenance labeling in all outputs | M | P1 | T-010–T-012 | No unlabeled numbers |
| T-020 | Budget scopes + inheritance/child caps | N | P2 | T-012 | Unit tests for reserve/consume/release/inherit |
| T-021 | Soft vs hard thresholds + exhaustion/escalation/compression-trigger/pause-resume | N | P2 | T-020 | Exhaustion never silent; escalation logged |
| T-022 | Wire existing budget profiles without changing det zero-token semantics | M | P2 | T-020 | Det benchmark still 8/8; zero-token honesty kept |
| T-023 | Pause/resume hooks | N | P2 | T-021 | Resume tests green |
| T-030 | Model-capability table (window/output/provider/cache/tools/reasoning/cost/latency) | N | P3 | T-012 | Unknowns explicit; no fabricated limits |
| T-031 | Schema projection + file/section + graph/state/memory inputs | N | P3 | T-030 | Packages validate against consumer schemas |
| T-032 | Ranking/dedupe/priority/protected-pinning/packing | N | P3 | T-031 | Protected-loss tests green |
| T-033 | Hydration-on-demand API | N | P3 | T-032 | Full content retrievable on demand |
| T-034 | Stale/insufficient-graph fallback | M | P3 | T-031 | Bounded ripgrep fallback + explicit insufficient signal |
| T-040 | Per-tool output policies | N | P4 | T-032 | Fixture-bounded delivery |
| T-041 | Gate/security-evidence pinning | N | P4 | T-040 | Pinned evidence survives reduction |
| T-042 | Raw retrievability + redaction report | N | P4 | T-040 | Raw fetchable; redactions logged |
| T-050 | Wire invocation memoization gate | M | P5 | T-020,T-032 | Hit avoids call; stale rejected; never sole gate evidence |
| T-051 | Package/content/graph/tool/advisor/summary caches | N | P5 | T-050 | Per-cache key/scope/TTL/hash/SHA/policy/model/eligibility/telemetry |
| T-052 | Cache telemetry | N | P5 | T-051 | Hit/reuse/hydration rates measured |
| T-053 | Strong-key (cache-v2) readiness gate | N | P5 | T-051 | Stays off until criteria pass; blocker recorded |
| T-060 | Artifact registry + hydration policy | M | P6 | T-032,T-051 | Stable IDs/hashes/versions/provenance |
| T-061 | Snapshot refs+hashes migration (dual-read) | M | P6 | T-060 | Both formats resume; rollback safe |
| T-062 | Reference+summary+sections delivery default | M | P6 | T-060 | Gate-outcome parity on fixtures |
| T-063 | Req-map/graph reuse via hashes | M | P6 | T-060 | No per-session re-derivation when hashes match |
| T-070 | Incremental debate protocol | M | P7 | T-060–T-063 | Deltas only; archive reconstructs full audit |
| T-071 | A/B independence preservation | M | P7 | T-070 | Separate models/agents; no shared hidden state |
| T-072 | Advisor reuse on evidence hash | M | P7 | T-060 | Same hash reuses; changed evidence regenerates |
| T-073 | Delegation packages + result summarizer + SoD | M | P7 | T-031,T-060 | Parents ingest summaries+refs; delegated output never sole gate evidence |
| T-080 | Working/session/project memory execution | N | P8 | T-060–T-063 | Hash/version/scope/TTL/isolation tests green |
| T-081 | Semantic trial (flag-gated) | F | P8 | T-080 | Trial logged; deterministic default unchanged |
| T-082 | Episodic failure→resolution recall | N | P8 | T-080 | Useful recall with provenance; no truth override |
| T-083 | Truth-override guard | N | P8 | T-080–T-082 | Repo/state hash wins; conflicts surfaced |
| T-090 | Difficulty-aware routing signals (advisory) | F | P9 | T-030 | Offline eval only; no precedence change |
| T-091 | Role candidate sets (proposal) | F | P9 | T-090 | Proposal docs only |
| T-092 | No-install/no-auth enforcement tests | F | P9 | T-090 | Unavailable-model use blocked in tests |
| T-100 | DIRECT/STANDARD/GOVERNED benchmark fixtures | N | P10 | All prior | Reproducible before/after with provenance |
| T-101 | Regression gates (tokens/cost/latency caps) | N | P10 | T-100 | CI fails on unexplained regression |
| T-102 | Dashboard panels from verified metrics | M | P10 | T-012,T-052 | Panels show provenance; no self-reported-only numbers |
| T-103 | Efficiency regression runbook | N | P10 | T-101 | Runbook merged + linked from alerts |

Out of scope in this milestone (`F`): vector-default retrieval, automatic provider provisioning, tier-based auto-routing execution, billed-cost integration.

---

## 8. Dependency graph / order

```text
P0 contracts/blockers (T-001..T-004)
→ P1 measurement (T-010..T-013)
→ P2 budgets + mediation hooks (T-020..T-023)
→ P3 ContextBuilder + retrieval v2 (T-030..T-034)
→ P4 tool-output manager (T-040..T-042)
→ P5 caches incl. memoization wiring (T-050..T-053)
→ P6 artifact/reference migration (T-060..T-063)
→ P7 debate/advisor/delegation (T-070..T-073)
→ P8 memory (T-080..T-083)
→ P9 routing advisory (FUTURE; T-090..T-092, gated)
→ P10 benchmarks/regression/dashboard/runbook (T-100..T-103)
```

Hard edges: T-012 blocks T-020; T-030 blocks T-031–T-034 and T-090; T-032 blocks T-040, T-050–T-051, T-060; T-060 blocks T-061–T-063, T-070, T-072–T-073, T-080; T-021 blocks exhaustion-dependent tests; T-053 blocks any cache-v2 claim; P9 execution blocked by adaptive-router promotion (recorded, not bypassed).

---

## 9. Testing (required matrix)

- **Unit:** meter parsers, tokenizer calibration, budget reserve/consume/release/inherit, packing/dedupe/priority, cache key/eligibility/TTL, artifact hash/refs, debate patch/challenge/adjudication transitions, advisor reuse key, delegation packaging, tool-output policies.
- **Integration:** mediation hooks on `aiw-run`/workers paths; gateway + identity + approvals + trace preserved; budget exhaustion → escalate/compress/pause; stale-policy denial.
- **Workflow:** DIRECT/STANDARD/GOVERNED golden paths withstalked efficiency assertions; resume/warm-start on both snapshot formats.
- **Cache invalidation / stale-context:** SHA moves, Required-Context changes, policy/config changes, graph staleness, TTL expiry; cached reasoning rejected as fresh gate evidence.
- **Isolation:** role packages differ; delegate receives package only; no parent-history leakage; project isolation (A never serves B).
- **Budgets:** per-scope caps, inheritance caps, soft/hard behavior, retry-budget interaction, unreservable dispatch blocked.
- **Window overflow:** oversized packages trigger compress/externalize/block per policy; protected context never dropped.
- **Compression fidelity:** downstream task parity on fixtures; protected-field preservation; cascade stops at target; warning when target unmet.
- **Hydration:** stub→full fetch on declared demand; fetch cost accounted; missing-ref failure is explicit.
- **Debate/advisor/delegation:** no full-plan resend; archive reconstructs audit; A/B independence; advisor hash reuse vs regeneration; delegation SoD.
- **Truncation:** per-tool fixtures (e.g., 10MB log → bounded delivery + retrievable raw + reduction report); gate-pin survival.
- **Usage reconciliation:** provider vs fallback divergence flagged; provenance preserved; det zero-token honesty kept (8/8 benchmark).
- **Failure/recovery/resume:** retry classification, bounded repair, checkpoint replay, quarantine, terminal escalation; warm-start intents.
- **Security:** secret/PII redaction before persistence; `SECRET_DETECTED` rejection paths; permission/capability denial; supply-chain fixture checks unchanged.
- **Performance:** retrieval/build/cache p95 budgets; no mediation regression beyond declared allowance.
- **Regression:** token/cost/latency caps per benchmark scenario; CI fails on unexplained drift.
- **Benchmarks:** DIRECT (single question), STANDARD (bounded implementation), GOVERNED (full debate + delegates + review + release) — before/after measured with provenance; no improvement claimed without evidence.

---

## 10. Security

- Deny-by-default gateway unchanged; privileged tools still require scoped single-use expiring approvals; approvals never double as governance advancement.
- No credentials/PII in memory/cache/artifacts/telemetry; preserve `SECRET_DETECTED_IN_MEMORY_BLOCK`, `SENSITIVE_CONTENT_DETECTED`, PII scrubber, `.opencode/state` gitignore discipline.
- Delegated/minimal contexts must not carry secrets; tool-output persistence honors redaction reports.
- Cached reasoning is never sole gate evidence; `head_unbound` entries never gate evidence; hash/SHA/policy/model bindings enforced before reuse.
- Protected context (requirements, security constraints, authorization/governance state, approved architecture, implementation contract, gate/release/test evidence) cannot be compressed/externalized/evicted; escalation wins over silent loss.
- Supply-chain posture unchanged (SBOM/scan/pinning); no new dependencies installed by this plan.

---

## 11. Migration & rollback

- **Incremental:** each phase ships behind existing behavior with monitor/dry-run modes first; no flag flips bundled with refactors.
- **Canonical budget:** `config/token-budget.json` stays proposal until G0-close + `sync-token-budget.js` + tier-parity/snapshot-size/no-double-read/baseline tests pass; pipelines/schemas/docs remain normative until cutover.
- **Snapshots:** dual-read (full-payload + refs/hashes) with rollback to full-payload reader; migration only after resume/warm-start parity.
- **Caches:** start monitor-only (log would-hit/would-save), then enforce per cache with independent rollback.
- **Debate/skills:** instruction + validator changes before executor changes; pipeline governance approval required; no gate bypass.
- **Rollback per phase:** remove hook/library calls → previous instruction-only behavior; restore previous snapshot reader; disable cache writes/reads in reverse order; keep evidence files for audit.
- **Compatibility:** existing session/archival/cost-history/trace formats remain readable; new fields are additive with provenance.

---

## 12. Telemetry / observability

Extend (not replace) `skill.tokens_consumed`, `api.cache_hit`, `batch.submitted`, `artifact.dispatched/externalized` with verified fields: `provenance`, `model/runtime`, `package_id`, `retrieved_vs_delivered`, `compression_ratio_measured`, `hydration_count/cost`, `tool_reduction`, `cache_hit/read/write`, `advisor_reuse`, `delegation_usage`, `retry/failed waste`, `cost_per_successful_workflow` (where provider cost reported; else `unknown`). Dashboards show provenance on every number. Model self-reported counts are retained only as `estimated` until a meter verifies them.

---

## 13. Acceptance criteria (milestone)

1. Every model/agent call on covered paths traverses mediation hooks with reservation + package + budget check + usage capture.
2. No estimate is stored or displayed as measured/provider-reported.
3. Over-budget or unreservable work blocks/escalates; protected context is never silently dropped.
4. Debate rounds carry deltas + ID refs; full plans are archived, not resent.
5. Delegates receive packages, parents ingest summaries + refs, SoD preserved.
6. Large tool outputs are bounded with retrievable raw + reduction reports; gate evidence pinned.
7. Cache hits avoid calls with valid invalidation; no stale hit passes a gate.
8. Refs+hashes replace full resends where safe; hydration is on-demand and accounted.
9. DIRECT/STANDARD/GOVERNED benchmarks show measured before/after with provenance; regressions gate CI.
10. All required tests/security/perf/token-efficiency checks pass; rollback procedures verified.

---

## 14. Risks

- **Meter inaccuracy:** fallback tokenizer diverges from provider counts → mitigation: provenance labels + reconciliation tests + conservative reservation.
- **Over-compression/fidelity loss:** summaries drop decision-critical info → mitigation: protected classes + fidelity parity tests + escalation over silent loss.
- **Stale reuse:** SHA/policy/model drift → mitigation: multi-dimensional binding + fail-closed invalidation + gate-eligibility rules.
- **Budget denial breakage:** legit work blocked → mitigation: monitor-first rollout, soft-before-hard, explicit amendment/escalation path.
- **Debate behavior change:** patch protocol alters convergence → mitigation: archive-full-audit + parity tests + governance approval gate.
- **Scope creep into execution rewrite:** mediation becomes shadow orchestrator → mitigation: hook library only, kernel/gateway/trace untouched.
- **Premature canonicalization:** token-budget cutover before G0 → mitigation: recorded blocker, no cutover in this milestone.

---

## 15. Open decisions (require human approval; defaults in parentheses)

- OD-01: Canonicalize `config/token-budget.json` now or after G0? (Default: after; keep proposal status.)
- OD-02: Fallback tokenizer choice and calibration corpus? (Default: زبان-agnostic deterministic counter + fixture calibration; exact algorithm in P1.)
- OD-03: Snapshot migration timing and dual-read window? (Default: dual-read one milestone, then deprecate full-payload writes.)
- OD-04: Semantic retrieval beyond trial flag? (Default: no; deterministic remains authoritative.)
- OD-05: Difficulty-aware routing execution in this milestone? (Default: no; advisory evaluation only.)
- OD-06: Provider-cache enablement per adapter? (Default: measure first, enable only with creation/read evidence.)
- OD-07: Benchmark cost/latency caps per scenario? (Default: set from P1–P2 measured baselines, not guesses.)

---

## 16. Progress tracking

| Phase | State | Evidence required to mark done |
|---|---|---|
| P0 Foundation | Not started | Decision records + contracts + blocker registry merged |
| P1 Measurement | Not started | Parser/tokenizer/aggregation tests + provenance in outputs |
| P2 Mediation + budgets | Not started | Hook integration + exhaustion/escalation/pause tests |
| P3 ContextBuilder + retrieval | Not started | Packing/isolation/hydration/fallback tests + retrieved-vs-delivered report |
| P4 Tool-output | Not started | Per-tool fixture tests + gate-pin tests |
| P5 Caching | Not started | Invalidation/gate-eligibility/LRU tests + hit telemetry |
| P6 Artifacts/refs | Not started | Hydration/resume parity + rollback verification |
| P7 Debate/advisor/delegation | Not started | Delta-debate + reuse + isolation/SoD tests |
| P8 Memory | Not started | Isolation/freshness/truth-override tests |
| P9 Routing (future) | Not started / gated | Advisory eval only unless promotion approved |
| P10 Benchmarks | Not started | Before/after reports + CI regression gates + runbook |

**Governance freeze blockers recorded (not bypassed):** `token-budget.json` wiring BLOCKED until G0 close; adaptive-router/floor-enforce/cache-v2/DAG/state-v2 remain disabled; batch enablement blocked by model capability; planner/pipeline authority changes require governance approval; model policy changes require manifest + sync projection.

---

## Appendix A — Budget authority resolution

`config/token-budget.json` **should** become canonical, but only via the remediation-prescribed path: ratify values behavior-neutral from `pipeline-schema.json` tiers, add `scripts/sync-token-budget.js --check/--write`, generate pipeline/docs projections, add budget-presence/tier-parity/snapshot-size/no-double-read/baseline tests, then cut over and retire duplicate tables. Until then, pipelines/schemas/docs remain normative and this plan treats the JSON file as a frozen proposal.

## Appendix B — Model routing preservation

Resolution order is unchanged: agent-specific → global → current runtime model, exact-match fail-closed, availability-verified, no install/auth/configure. Four haiku role pins remain execution policy, not a general cheap-model strategy. Future difficulty signals (task difficulty, reasoning need, context size vs window, tool needs, cost, latency, reliability) are advisory and role-scoped; they must not override precedence or use unavailable models.
