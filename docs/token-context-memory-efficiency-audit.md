# Token, Context, Memory & Efficiency Audit — AI Workflow

**Date:** 2026-10-03
**Mode:** read-only audit. No implementation, no file modifications except this report, no new token-saving mechanisms, no runtime/config changes.
**Question answered:** exactly what does AI Workflow currently do to reduce token usage and cost?
**Method:** inspected executable scripts, configuration, skills (`.agents/skills/*/SKILL.md`), agents (`.opencode/agent/*.md`, `opencode.json`), pipelines (`skills/pipelines/*.json`), runtime adapters (`scripts/runtime-adapter.js`, `scripts/live-dispatch.js`, `scripts/runtime-integration/*`), state/memory handling, caches, evidence, tests, and docs. A `SKILL.md` existing is **not** treated as proof of execution. A feature is described as working only where an executable caller path was found.

## Classification legend

- `ACTIVE / ENFORCED` — executable code path found that performs it; wired into a real caller.
- `IMPLEMENTED BUT NOT ACTIVE` — executable code/library exists but no wired production caller, or caller is test/fixture/manual only.
- `INSTRUCTION-LEVEL` — defined in `SKILL.md`/docs/orchestrator instructions; executed only if a model/host follows the instruction. No deterministic engine found.
- `CONFIGURATION ONLY` — declared in JSON/YAML/pipeline config; no enforcement code found.
- `PROPOSED / UNWIRED` — explicitly marked proposal/future/blocked, or designed but gated off by flags.
- `NOT FOUND` — no repository evidence found.

Core architectural fact shaping every verdict below: the orchestrator is an instruction contract (`.agents/skills/orchestrator/SKILL.md`, 918 lines), not a checked-in workflow engine. All “orchestrator Steps 3b–3k” are therefore `INSTRUCTION-LEVEL` even when precisely specified.

---

## 1. Token Budgeting

### 1.1 Findings table

| Mechanism | Location defined | Consumed by | Status | Enforced? | Usage reporting reliable? | On exceed |
|---|---|---|---|---|---|---|
| Per-agent-tier invocation token limits (read 50K / write 100K / primary 200K) | `docs/governance.md:233-253` | Orchestrator instruction (“MUST track consumed_tokens… halt”) | `INSTRUCTION-LEVEL` | No executable tracker found | No — `consumed_tokens` has no verified meter | Instruction says `token_budget_exceeded`, discard partial output, retry with pruned input |
| Session token budget example (`token_budget.tier/max/consumed/remaining`) | `docs/context-engineering.md:31-36`, `docs/context-engineering.md:126-137` | Session context schema illustration | `CONFIGURATION ONLY` | No | No | Halt with `status: halted`, return partial, resume with fresh allocation (docs only) |
| Pipeline `token_policy` tiers (standard 16K / large 32K / xl 48K, `trigger_at_percent: 85`, `cascade_mode`) | Every `skills/pipelines/*.json`, e.g. `skills/pipelines/full-pipeline.json:1090-1112`; `skills/pipelines/requirements-only.json:25-42`; `skills/pipelines/quick-review.json:36-…` | Orchestrator Steps for auto-compress/externalize (instruction) | `CONFIGURATION ONLY` | No code reads `token_policy` except docs/skill text | No | Instruction: auto-compress and/or externalize; no halt rule tied to these ceilings |
| `externalize_threshold` 8000 | `skills/pipelines/full-pipeline.json:1094`, `skills/pipelines/compliance-first.json:315`; default 8000 in orchestrator Step b6 | Orchestrator Step b6/b7 (instruction) | `INSTRUCTION-LEVEL` | No executable externalizer found | No | Replace payload with ~100–150-token stub, write full payload to `.opencode/state/artifacts/<id>.json` |
| Canonical `config/token-budget.json` | `config/token-budget.json:1-20` | Nothing | `PROPOSED / UNWIRED` | Explicitly “PROPOSAL ONLY… Not consumed by any code… BLOCKED until G0 close” | N/A | N/A |
| `config/budget-policy-schema.json` + `config/budgets/quick-review-v1.json` + `config/budgets/operational-dry-run-v1.json` | `config/budget-policy-schema.json`, `config/budgets/*`, validated by `scripts/validate-batch6-controls.py:27-50` | CI validator only | `CONFIGURATION ONLY` (validator itself is `ACTIVE` for schema-shape, not for runtime enforcement) | Schema/shape only; token fields in `quick-review-v1.json:10-12,17-20` are `0` (deterministic zero-token adapter) | No — notes say “deterministic zero token… accounting” | Notes say future runtimes “must fail or escalate”; currently terminal evidence, no live metering |
| `cost-estimator` pre-run estimate + HITL + post-run report + rolling history | `.agents/skills/cost-estimator/SKILL.md`, `docs/cost-estimator.md`, wired as `phase-0-cost-estimate` in `skills/pipelines/full-pipeline.json:8-23` | Pipeline phase-0; human approver; `artifacts/cost-history.json`, `artifacts/cost-report-*.md` | `INSTRUCTION-LEVEL` | Estimate formula is LLM-free (`ceil(len/4)+effective_skills×8000)×multiplier`); gate is instruction/HITL, skippable via `skip_cost_check`/`ci_mode` | No — actuals depend on `actual_tokens` supplied to `post_run`; no verified meter | `YES` proceeds, `NO` clean abort, `REDUCE` reduced scope, timeout defaults to `YES`; CI skips gate |
| Per-skill `max_retries` (usually 1–2, schema max 5) | Pipeline JSON per skill; orchestrator pipeline-config schema | Orchestrator Steps e/f (instruction) | `INSTRUCTION-LEVEL` | No retry executor in code | No | Re-invoke with corrected input or pause pipeline |
| Feedback-loop cap (max 3), skill retry cap (max 5, guards 1) | `.agents/skills/orchestrator/SKILL.md:511-517`, `docs/governance.md` integrity rules | Orchestrator instruction | `INSTRUCTION-LEVEL` | No counter-enforcing engine found | No | Force-terminate/halt (instruction) |
| `budget_forcing_enabled` output-length instruction + per-skill `max_output_tokens` | Orchestrator Step b5 (`.agents/skills/orchestrator/SKILL.md:355-366`); `skills/index.yaml:269` (orchestrator 6000), `:1357` (behavioral-telemetry 2000), `:1385` (session-insights 3000), all others `null` → default 4000 | Every skill invocation (instruction), minus 6 exempt generator skills | `INSTRUCTION-LEVEL` + sparse `CONFIGURATION ONLY` | Prepends “[TOKEN BUDGET…]” text; does not cap decoding | No | Retry tightens budget 20% per retry (instruction) |
| `batch_policy.enabled:false` (Anthropic Batch, claimed 50% saving) | `skills/pipelines/full-pipeline.json:1113-1124`, orchestrator Step k | None (disabled) + note that configured model “does not expose a batch API” | `PROPOSED / UNWIRED` | Off by default | No | N/A; must never gate downstream progression |
| Per-task / per-workflow / per-phase / delegated / Planner A-B / Advisor / model-call / planning-round / cost / duration / child-inheritance / reservation / consumption / reconciliation / exhaustion state machine | Target architecture `docs/autonomous-multi-model-architecture-gap-analysis.md` (Budget Manager) | Nobody (target only) | `NOT FOUND` in current implementation | No | No verified usage stream | Target behavior only; current `quick-review-v1.json` has step/run/retry/backoff/cancel fields as static config |

### 1.2 Who actually enforces anything today?

- CI shape validation is enforced: `scripts/validate-batch6-controls.py` checks budget/policy/retry schema consistency and `enforced=true` at `local-adapter` boundary for the read-only policy profile. This proves config shape, not token metering.
- `scripts/validate-skills.sh` / pipeline-gate validators check declarations, not live token counts.
- No checked-in process was found that meters live LLM tokens per invocation and halts on tier/session/policy breach. The only live usage capture is best-effort and sparse (see §14).

---

## 2. Context Reduction

All items below are `INSTRUCTION-LEVEL` unless noted. No deterministic context-packing engine was found.

| Mechanism | Exact behavior (as instructed) | Status | Evidence |
|---|---|---|---|
| Output-field pruning / projection (TASK-0051) | Load target input schema; pass ONLY required+optional fields; always keep id/status/error; always drop `metrics{}`/`feedback[]` to telemetry; record `token_count` in `event_log`; claimed “40–60% per handoff” | `INSTRUCTION-LEVEL` | Orchestrator Step b, `.agents/skills/orchestrator/SKILL.md:289-300`; identical doctrine in `docs/prompt-engineering.md:53-59` |
| Skill prompt section slicing / lazy loading (TASK-0055) | Load only Purpose/Inputs/Schema/Required Context/Execution/Outputs/Schema/Rules by default; conditionally load Security/Failure/HITL/Checklist/Token-Optimization/Composition; first invocation full-loads to `skill_sections_cache` | `INSTRUCTION-LEVEL` | Orchestrator Step b2 `:301-313` |
| Artifact envelope (TASK-0060) | Wrap pruned payload with `artifact_id/source/target/content_type/payload/created_at/token_count/compressed/schema_version`; “measured” `token_count`; dispatch logged as `artifact.dispatched` | `INSTRUCTION-LEVEL` | Orchestrator Step b3 `:314-333`; schema in `docs/context-engineering.md:191-266` |
| Large-artifact externalization (TASK-0069) | If `token_count>threshold` (default 8000; full-pipeline 8000) and type in code/docs/design-system/test-suite/dependency-graph: write `.opencode/state/artifacts/<id>.json`, replace with stub (`artifact_ref`, 500-char summary, `full_token_count`, `externalized:true`); stub billed as ~100–150 tokens; fetch only if consumer schema declares `full_artifact`; never externalize requirements/architecture/plan/security/completeness | `INSTRUCTION-LEVEL` | Orchestrator Steps b6/b7 `:367-393` |
| Old-output compression (TASK-0053) | After skill N consumed by N+1 and >3 prior outputs: call `context-compressor(content=serialized output, content_type=skill_output, max_tokens=500, goal=lossless_index, cascade=single_pass, auto_compress=true)`; replace output; mark `compressed:true` + ratio | `INSTRUCTION-LEVEL` | Orchestrator Step i `:435-449`; retention “keep last 3” from `docs/context-engineering.md:106-115` |
| Per-skill Token Optimization sections | Each skill documents truncation rules; e.g. `clean-code-review` analyzes only top-level signatures + first 200 lines/function body when input >3000 tokens; max 30 issues then `truncated:true` | `INSTRUCTION-LEVEL` | `.agents/skills/clean-code-review/SKILL.md:212-235`; pattern repeated across skills via template `skills/template/skill-template.md:144` |
| Research bounding | `research-artifact`: if `requirements.length>50`, scan first 50 by priority + `WARN: requirements_truncated_for_research`; `plan-debate`: `research_token_budget_per_criterion` default 2000, `max_concurrent_research` 1–10 default 3 | `INSTRUCTION-LEVEL` | `.agents/skills/research-artifact/SKILL.md:193`; `.agents/skills/plan-debate/SKILL.md:29-47` |
| Selective file/section selection | Via target-schema projection + `delegate.context.files/state_keys/constraints` + `dependency-analyzer` scoped subgraph + `context-memory.block_keys[]`; no repo-wide loader in workflow instructions | `INSTRUCTION-LEVEL` | Delegate `SKILL.md:30-42`; dependency-analyzer retrieval-first lines 45–67; context-memory Token Optimization 303–310 |
| History truncation / summarization | Execution log keep last 20, summarize older to 1 line each; old skill outputs compressed to ID+status+metrics; conversation/session-history strategy in compressor | `INSTRUCTION-LEVEL` | `docs/context-engineering.md:106-115,173-181`; compressor strategies `:67-79` |
| Automatic pressure response | `token_policy.auto_compress:true` + `trigger_at_percent:85` in every pipeline template | `CONFIGURATION ONLY` (+ `INSTRUCTION-LEVEL` trigger semantics) | Pipeline JSONs; compressor rejects `auto_compress:true` without pipeline `token_policy` (`context-compressor/SKILL.md:172,209`) |

**Repository vs relevant-files:** the workflow never instructs “send entire repository.” The instructed pattern is task→schema projection→targeted retrieval→scoped files/sections→pruned artifacts→stubs/summaries. But the decision procedure lives in model-followed instructions and per-skill schemas, not in executable code. Counter-example that increases context: `project_context` (CONSTITUTION) is prepended fresh to **every** downstream skill invocation (orchestrator Step a/FEATURE-006), and snapshots store full payloads, not references.

---

## 3. Memory

### 3.1 Working memory (request/task/agent/round/session)

| Mechanism | Storage / format | Retrieval | Scope / lifetime / freshness / invalidation | Saves tokens? | Status |
|---|---|---|---|---|---|
| `session_context.working_memory` (in-flight artifacts, HITL gate state, invocation context) | In-memory `session_context` only | Direct field access per `docs/context-engineering.md:117-124` | Session / ephemeral / no freshness hash / destroyed on complete/fail | Yes if reused instead of recomputation, but no meter | `INSTRUCTION-LEVEL` |
| Per-invocation pruned input + `skill_sections_cache` | `session_context` (instruction) | Orchestrator loads once, reuses cached sections | Session / first full load then cache / no hash | Yes in theory | `INSTRUCTION-LEVEL` |
| Live thread checkpoints/traces | `.opencode/state/<thread>/checkpoint.jsonl`, `trace.jsonl` via `scripts/checkpointer.js`, `scripts/trace-envelope.js`; prompt sliced to 500 chars in checkpoint | `latestCheckpoint`/`readCheckpoints`; trace read by `scripts/cost-dashboard.js` | Thread / persistent files / no TTL / no content-hash invalidation | No — stores metadata, not reusable reasoning context | `ACTIVE / ENFORCED` as storage; `NOT FOUND` as token-saving recall |

### 3.2 Workflow memory (state, tasks, checkpoints, plans, challenges, decisions, failures, recovery)

| Mechanism | Storage | Retrieval | Status / token effect |
|---|---|---|---|
| Session file + snapshots + job registry | `.opencode/state/sessions/<id>.json`, `snapshots[]` with full payloads, `job_registry[]`, `async_task_registry` | `resume_from`, `resume_from_phase`, `restore_from_snapshot`, `warm_start` (3 intents), `query_async_jobs` (orchestrator Step 2 + Step 7) | `INSTRUCTION-LEVEL` as memory-driven token saving; files themselves are `ACTIVE` storage. Restores avoid re-running phases, but snapshot payloads are full copies (token-budget doc notes future “refs-plus-hashes,” current “full-payload unchanged”) |
| Gate decisions, events, rollback log, ADR index | `session_context.gates_passed/event_log/decision_log/adr_index` + `scripts/gate-decisions.js` records | Gate history lookup; ADR sync after emitting skills | `INSTRUCTION-LEVEL` / storage `ACTIVE` where files exist; saves re-clarification only if consulted |
| Failure/recovery history | `event_log`, `rollback_log`, retry registries, `finding-evidence.js` / `review-evidence.js` / `producer-evidence.js` stores | Manual/log read; no episodic query API found | Storage partial `ACTIVE`; recall as memory `NOT FOUND` |
| `state-manager` scopes | `.opencode/state/system_state.json`, `.opencode/state/snapshots/<uuid>.json` (skill text) | `read/write/diff/snapshot/restore` by scope/fields | `INSTRUCTION-LEVEL` (no `state-manager` executor found in `scripts/`); `fields[]` selective read would save tokens only if used |

### 3.3 Project memory (requirements, specs, ADRs, implementation, repo knowledge, prior features)

| Mechanism | Storage | Retrieval | Status |
|---|---|---|---|
| Constitution/project context | `CONSTITUTION.md` → `session_context.project_context` → injected into every skill | Automatic prepend (instruction) | `INSTRUCTION-LEVEL`; increases per-call tokens to avoid re-derivation |
| Archival project memory (approved architecture, ADRs, module map, task graph) | `.opencode/state/archival/<project_id>/{architecture,adr_index,module_map,task_graph}.json` + `content_hash` | `context-memory` read/inherit with `block_keys[]`, hash check, pipeline-start preload + phase skipping | `INSTRUCTION-LEVEL`; claimed ~40K saving for second same-architecture run in `docs/context-engineering.md:401-407` is an estimate, not measured |
| Domain knowledge base | `state-manager` scope `domain_knowledge.<domain>` (skill text) | Keyword-bucket classify → patterns for entities/security/API/compliance; `query/inject/list-domains`; inject only into 4 supported skills | `INSTRUCTION-LEVEL`; not semantic retrieval (see §3.4) |
| Specs/artifacts/cases/exports | `specs/` proposal (unwired per remediation plan), `work-items/`, `artifacts/spec-*.md`, `cases/*` largely absent/empty per remediation plan | No consumer reads `specs/` | `PROPOSED / UNWIRED` |

### 3.4 Semantic memory

`NOT FOUND` as a retrieval system.

- No embeddings, vector store, semantic index, or similarity-search code/config found.
- `domain-knowledge-extractor` is keyword counting (fintech/healthcare/ecommerce/b2b-saas/iot buckets) plus OWASP grouping and auth/protocol patterning — not semantic search. It can inject prior domain patterns, but cannot answer “which prior implementation solved a similar problem?” by meaning.
- Graphify produces a structural/semantic graph (`graphify-out/graph.json`, 18,417 nodes / 19,243 edges), but no workflow skill performs embedding retrieval over it; only `dependency-analyzer` uses `graphify query/path` for scoped subgraphs.

### 3.5 Episodic memory

- **Stored:** skill/gate/feedback/capability-gap/token/cache/batch events (telemetry schema), traces/checkpoints, session summaries, cost-history entries, findings/reviews. Partially `ACTIVE` as files.
- **Remembered for reasoning:** `NOT FOUND`. No API answers “last time this failed after 2 retries with X, so do Y.” `session-insights` aggregates counts/ratios/p95, not episodes. `historical_summaries` (up to 10) are for trend stats, not case-based recall. Recovery is rule/instruction based, not memory based.

---

## 4. Context Memory Skills

| Skill/component | Claims | Actually does (evidence) | Auto-invoked? | Called by? | Measurably reduces tokens? |
|---|---|---|---|---|---|
| `context-memory` v2.1.0 | 3-tier Working/Session/Archival lifecycle, project isolation, hash-checked reads, idempotent writes, TTL, phase skipping | Defines file paths, schemas, isolation/hash/TTL rules, composition wiring; no executor in `scripts/` | Intended yes at pipeline start + architecture/planning gate approval | Orchestrator (instruction) | No measurement; claimed compounding savings are estimates |
| `context-compressor` v2.0.0 | Semantic summaries, cascade light/medium/aggressive, auto mode, pipeline_state/session_history, efficiency score | Defines strategies, cascade, validation, credential rejection, composition; no executor in `scripts/` | Only if pipeline `token_policy.auto_compress:true` **and** `auto_compress:true` passed; otherwise explicit call | Orchestrator Step i + any skill needing budget fit (instruction) | Reports `compression_ratio`/`token_efficiency_score` in-output, but retention estimates are fixed constants (0.90/0.70/0.50/0.80), not measured |
| `state-manager` v1.1.1 | Sole state interface, scoped read/write/diff/snapshot/restore, audit diffs | Defines state file paths and operations; no executor found | Intended as sole writer path | `context-memory` composition note; all agents/skills (instruction: “MUST NOT write directly”) | Selective `fields[]` reads could reduce context; unwired |
| `session-insights` (SKL-048) | Per-skill perf report, aggregates, anomaly flags, `token_efficiency` block | Defines aggregation over telemetry events; read-only on events | Typically at `pipeline.ended` (instruction), async non-blocking | Observability pipeline SKL-047→048→049→050 | No — observability only; does not itself compress/cache |
| `behavioral-telemetry-collector` (SKL-047) | Privacy-first event intake, opt-out gate, PII scrub, enum/numeric-only events | Defines 10 event types incl. `skill.tokens_consumed`, `api.cache_hit`, `batch.submitted`; no executor found | At 4 collection points + fire-and-forget token/cache/batch events (instruction) | Orchestrator (instruction) | No — adds small event-write overhead to enable future savings |
| `cost-estimator` (SKL-118) | Pre-run estimate + HITL + post-run report + rolling history (100 cap, atomic write) | Defines formula, bands, confidence, CI skip, report/history shapes; wired as full-pipeline phase-0 | Yes as phase-0 unless `skip_cost_check`/`ci_mode` | Pipeline template + orchestrator (instruction) | No direct context reduction; prevents spend by abort/reduce |
| `project-context` / CONSTITUTION loader (FEATURE-006) | Persistent project context injected everywhere | Parses `CONSTITUTION.md`, emits `token_count`, prepends read-only field per invocation | Yes if file exists | Orchestrator Step -1 → Step 3b | **Increases** per-call tokens; net effect depends on avoided re-clarification (unmeasured) |
| `repository-map` / `code_map` | Path→module/content-hash/language map in state | Updated by dependency analysis; read via `state-manager` scope | On dependency/change flows (instruction) | `dependency-analyzer`, `state-manager` | Would reduce full-repo reads if used; unwired as cache |
| `domain-knowledge-extractor` | Cross-run domain pattern mining/injection | Keyword extraction + state-manager persistence; 4-skill inject allowlist | Only post-pipeline extract; query/inject on later runs (instruction); “Do NOT use mid-pipeline” | Orchestrator (instruction) | Claimed re-clarification saving; unmeasured |
| `knowledge/context-compressor.md` | Reference strategies, tier table, anti-patterns | Pointer/reference doc; target says it becomes pointer to canonical config | Manual reference | Human/skill author | No |
| Embeddings / semantic retrieval / ContextBuilder / TokenOptimizer | — | No skill, script, config, or dependency found | — | — | `NOT FOUND` |

---

## 5. Caching

| Cache | Key | Value | Persistence / TTL / binding | Hit / miss | Saves tokens or only time/compute? | Status |
|---|---|---|---|---|---|---|
| Skill invocation memoization (TASK-0057) | `SHA256(skill:HEAD:canonical(input))` → `skill:head12:digest` | Output + `skill/head_sha/head_unbound/stored_at`; hit tags `cache_hit:true` | In-memory `invocation_cache`; capacity 50 LRU (instruction); HEAD binding mandatory; Required-Context change invalidates; gate use requires fresh execution for same subject | Hit: return cached, `tokens_out=0` in telemetry, skip c1–c4; miss: invoke | Tokens (avoids LLM call) **if** hit path executes | `IMPLEMENTED BUT NOT ACTIVE`: `scripts/invocation-cache.js:32-60` implements key/lookup/store/gate-eligibility; no production JS caller found — consumption is orchestrator Step c instruction only |
| Anthropic prompt-cache breakpoints (TASK-0067) | Static SKILL.md prefix ≥1024 tokens → `cache_control:{ephemeral,1h}`; prior assistant message → ephemeral 5m | Provider cache creation/read tokens in `prompt_cache_log`; `api.cache_hit` event when read>0 | 1h skill-prefix, 5m conversation; never cache dynamic task/payload/user blocks | Hit: 90% claimed on prefixes; miss: 2× write cost, break-even ~2 reads | Tokens/cost **if** provider honors it | `INSTRUCTION-LEVEL`: no adapter code sets `cache_control`; `live-dispatch.js` uses CLIs without cache params |
| `skill_sections_cache` | Skill name → loaded SKILL.md sections | Parsed sections in `session_context` | Session; first invocation full-load then reuse | Hit avoids re-reading skill text | Tokens/time in theory | `INSTRUCTION-LEVEL` |
| Externalized artifact store | `artifact_id` | Full payload JSON at `.opencode/state/artifacts/<id>.json` + in-context stub | Persistent files; no TTL; bound by `artifact_id` + `full_token_count` | Hit: stub (~100–150 tokens); miss/full-need: `fetch_token_cost` to load full payload if schema declares `full_artifact` | Tokens per transfer | `INSTRUCTION-LEVEL` (no writer/reader code found) |
| Snapshot / session / archival stores | `(session_id,phase/gallery)` / `project_id/block` / `content_hash` | Full state/artifact payloads; archival blocks with `content_hash` | Session files; snapshots max 10 LRU; archival max 50 LRU; hash-checked reads | Hit: skip phases / restore; mismatch: stale-excluded + re-run | Tokens by avoiding re-execution | `INSTRUCTION-LEVEL` as saving; storage `ACTIVE` where files exist |
| Registry search cache | Local `index.json` age | GitHub registry index | `.opencode/registry-cache/index.json`, fresh 60m, manual delete to refresh | Hit: no GitHub API call | API quota/time, **not** model tokens | `IMPLEMENTED BUT NOT ACTIVE` for token purpose; docs-only evidence in `docs/community-skill-registry.md:45-62` (registry client itself is skill instruction) |
| Graphify AST/stat cache | File path → `mtime/ast_hash/semantic_hash` | Parsed AST + stat index | `graphify-out/cache/{ast,stat-index.json}`; `semantic_hash` empty in sample; freshness by `git rev-parse HEAD` vs built commit | Hit avoids re-extraction | Extraction compute/time, not prompt tokens directly | `ACTIVE / ENFORCED` as build cache; token saving only indirect via scoped queries |
| Telemetry/session-summary/history | `session_id` / rolling 100-cost / 10-summary / 500-event ring | Events, summaries, cost ratios | Session files; `artifacts/` gitignored; ring/LRU caps | N/A | No; enables future proposals | Storage `ACTIVE` where written; use as memory `INSTRUCTION-LEVEL` |
| Context / repo-map / code-analysis / semantic / summary / file-content / model-resolution / runtime-discovery / tool-result / pipeline / DAG / state / generated-artifact caches | — | — | — | — | — | `NOT FOUND` as dedicated caches (beyond memoization/externalization/snapshot/archival above) |
| `FLAG_CACHE_V2` strong cache keys | — | — | `config/adaptive-flags.json:37-41` default `false`, mode `disabled`, P6 future | — | — | `PROPOSED / UNWIRED` |

---

## 6. Prompt Reuse / Provider Caching

- **Intended reusable prefixes:** system instructions, repository architecture, coding standards, security policies, AGENTS instructions, skills, project context. Orchestrator Step b4 explicitly scopes the cacheable static prefix to loaded SKILL.md sections and explicitly forbids caching dynamic artifact payloads/task/user blocks.
- **Anthropic path:** instruction-level `cache_control` with 1h skill-prefix TTL and 5m conversation TTL; telemetry captures `cache_creation_input_tokens`/`cache_read_input_tokens`/`estimated_savings_pct`; batch path claims 50% but is disabled and unsupported by configured model.
- **Runtime evidence:** `scripts/runtime-adapter.js:30-44` is deterministic (no live model call, no Anthropic API params). `scripts/live-dispatch.js:18-68` shells to `codex exec --json` and `claude -p --bare … --allowedTools Read --max-turns 3`; neither runner passes prompt-cache breakpoints, cache TTLs, or reusable-prefix directives. `scripts/runtime-integration/*` + `scripts/runtime-models.js:31-43` discover model IDs only (env-override → integration union → empty), never cacheability.
- **Per-runtime verdict:** OpenCode / Codex / Claude Code / Gemini / Copilot / Cursor / Aider / Antigravity: `NOT FOUND` for provider-native prompt-cache use in checked-in runtime code. Anthropic caching exists only as orchestrator instruction + telemetry fields.
- **Result:** repeated stable content (notably per-invocation `project_context` and first-load skill text) cannot be shown to reuse provider cache today. The 90% prefix-saving claim is an instruction-level expectation, not a measured provider outcome.

---

## 7. Retrieval Instead of Full Context

Actual instructed flow (not code-executed):

```text
Task
→ target-skill input schema determines required fields
→ state/graph lookup for required information
→ graphify query/path scoped subgraph preferred
→ select relevant files/sections
→ pruned artifact / stub / summary
→ send only selected context
```

| Mechanism | Evidence | Status |
|---|---|---|
| `dependency-analyzer` retrieval-first graphify | “First attempt `graphify query/path` … avoids loading full dependency_graph … token savings ~60–80%… Fall back to full state load only if graph absent/empty”; `query` returns only `affected_modules`, truncates traversal at depth 10 | `INSTRUCTION-LEVEL`; saving % is asserted, not measured |
| Graphify graph | `graphify-out/graph.json` (18K+ nodes/edges), `GRAPH_REPORT.md`, `manifest.json`, AST/stat cache; freshness via built commit vs `git rev-parse HEAD`, `graphify update .` | `ACTIVE` artifact/cache; query-first behavior `INSTRUCTION-LEVEL` (one skill instructs it) |
| File search / grep / symbol lookup | Host/runtime tools (`grep`, file search) available to agents; no workflow-owned selective-retrieval engine | Runtime capability, not workflow token mechanism; `NOT FOUND` as governed retrieval path |
| Skill lookup | `skills/registry.json` + `skills/index.yaml` + `skills/graph/skill-graph.yaml` resolution (instruction) | `INSTRUCTION-LEVEL` |
| Domain/knowledge lookup | Keyword-bucket query/injection into 4 skills | `INSTRUCTION-LEVEL`, not semantic |
| Indexed repo metadata (`code_map`, dependency graph, module map) | State scopes + `existing_graph` incremental update | `INSTRUCTION-LEVEL`; no cache-hit telemetry for metadata reuse |

No checked-in ContextBuilder retrieves, ranks, packs, and cites only the needed sections before every model call. The “only relevant files” outcome depends on models obeying schema/delegate/graph instructions.

---

## 8. Agent Context Isolation

| Agent | Receives (as instructed) | Hidden / withheld (as instructed) | Token effect |
|---|---|---|---|
| Planner A / Planner B (`plan-debate`) | Full `plan_a` + full `plan_b` + `requirements`; same 10 criteria; research evidence on stalemate | `plan_b` must exclude `phase-4-planning` (`exclude_phases`) with audit-log proof; otherwise full cross-exposure | Isolation is anti-contamination, not token-saving: both full plans are resent every round |
| Advisor / research (`research-artifact`) | Bounded topic + req IDs + alternatives + references summary; requirements scanned max 50 | Rest of project/plan/conversation | Bounded input (`INSTRUCTION-LEVEL`); output is 1–3-sentence summary + structured results |
| Architect / Implementer / Reviewer / Tester / Security Reviewer / Delegated workers | Role input schema projection + `delegate.context.{files,state_keys,constraints}` for delegates; reviewer/tester receive findings/code paths per task | Full session history, unrelated artifacts, other agents’ hidden reasoning (instruction) | Would save tokens if obeyed; unverified |
| Gatekeeper guards | Findings/scores/policy only; `edit:deny,bash:deny` | Cannot modify implementation/promote/approve PRs | Narrow evidence evaluation reduces context vs full code |
| All subagents | Pruned artifacts + stubs, never raw full upstream output (instruction) | `metrics{}`, `feedback[]`, unneeded schema fields | 40–60% handoff claim, unmeasured |

**Isolation enforcement gap:** `opencode.json:94-340` grants `"permission":"allow"` to primary + nearly all subagents (only `gatekeeper` is deny/deny). Host-level tools therefore remain broad even where skill instructions say “ONLY the provided context.” Context isolation is prompt-level, not sandbox-level.

**Duplication sources:** per-invocation `project_context`; first full SKILL.md load per skill; full dual plans + requirements in debate; full snapshots (not refs); telemetry/metrics retained alongside payloads until pruned; repeated tool outputs when re-invoked after feedback/retries.

---

## 9. Planner A / Planner B Efficiency

Based on `.agents/skills/plan-debate/SKILL.md:29-120+` (481 lines) and pipeline `debate_plan` flag:

- **Per round inputs:** full `plan_a` + full `plan_b` + `requirements` + debate state/transcript + criteria verdicts. No delta-only or PlanPatch path in current skill; structured `PlanPatch` appears only in target architecture, status `NOT FOUND` in current implementation.
- **Reviews resent:** symmetric cross-review over 10 criteria; transcript/verdicts accumulate (`debate_transcript`, `criteria_verdicts_*`, `unresolved_disagreements`, `research_invocations`).
- **Accepted findings removal:** not defined; no “remove resolved criteria from future context” rule found.
- **Old versions:** both plans persist as round inputs; no version-pruning rule found.
- **Bounded loop:** `max_rounds` 1–5 (default 3), `consensus_threshold` 0.5–1.0 (default 0.80), stalemate research capped by `max_concurrent_research` (default 3) and `research_token_budget_per_criterion` (default 2000). These bound cost growth (`INSTRUCTION-LEVEL`) but do not reduce per-round context.
- **Growth risk:** context can grow every round (two full plans + requirements + growing transcript + research evidence). No instruction compacts prior rounds. Qualitatively this is the highest deliberation token risk; no numerical saving is claimed in-repo and none is invented here.

---

## 10. Advisor Efficiency

- There is no standalone “Advisor” agent in `opencode.json` or `config/model-requirements.yml`. Advisor-like work is `research-artifact` (evidence for stalemate), `profiling-advisor` (SRE diagnostic), and `investigation` (bounded read-only evidence gathering).
- **`research-artifact` bounding (`INSTRUCTION-LEVEL`):** topic/req-scoped inputs, first-50-requirements scan cap, per-criterion token budget, 1–3-sentence `overall_summary`, structured `research_results`; gate presents summary only.
- **Not bounded by code:** no executor caps input size or reuses prior advice. No advice cache/artifact store found in current implementation (target `AdviceArtifact` is architecture-only).
- **Reuse:** no advisor-output cache found. Repeated stalemates on the same criterion could regenerate research; `max_concurrent_research` caps parallelism, not regeneration.
- Verdict: advisor context is narrow by instruction, but boundedness is not enforced and reuse is `NOT FOUND`.

---

## 11. Delegation Efficiency

Per `.agents/skills/delegate/SKILL.md:28-117` (`INSTRUCTION-LEVEL` throughout):

- **Prompt creation:** caller supplies `task` + `target_agent` + mandatory `success_criteria` + optional minimal `context{files,state_keys,constraints}` + `max_turns` (default 5, max 10) + `fallback_action` + `return_format` + `priority`.
- **Parent copying:** instruction is explicit — “ONLY the provided context,” “minimal,” “Less context = faster.” Full parent history is forbidden by instruction, not by mechanism.
- **Repository duplication:** scoped `context.files` paths are named, not pasted wholesale, by instruction. No file-content dedupe/pack code found.
- **Result return:** `text`/`json`/`artifact` + `success`/`turns_used`/`escalation`/`audit_entry`; `delegated:true` + delegator identity + `task_hash`; delegated output is advisory only, never sole gate evidence.
- **Summarization before parent:** `NOT FOUND` as a required step. Caller integrates raw result; no “summarize delegate output to N tokens” rule found.
- **Reread risk:** retries (`retry` max 1), escalation, and feedback re-invocation can resend delegate outputs; no dedupe across rereads.
- **Implemented saving:** depth always 1, no re-delegation, no circular delegation, turn caps, narrow scoping — all instruction-level, architecturally sound, but unwired to enforcement.

---

## 12. Tool Output Management

| Output class | Handling found | Status |
|---|---|---|
| Skill token text / code | Per-skill Token Optimization rules; `clean-code-review` >3000-token code → signatures + first 200 lines/function; max 30 issues + `truncated:true`; budget-forcing prepends length instruction (minus 6 exempt generators) | `INSTRUCTION-LEVEL` |
| Requirements/research input | First-50 scan cap + truncation warning | `INSTRUCTION-LEVEL` |
| Shell/test/Git-diff/CI/search/file/static-analysis/web output | No generic large-output policy found (no universal truncate/summarize/filter/persist-and-reference rule). Handling is per-skill prose, not a tool-output manager | `NOT FOUND` as a system mechanism |
| Live runtime output | `live-dispatch.js:42-44,61-66,92-94`: checkpoint stores `prompt.slice(0,500)`; final output `slice(-2000)` fallback; `stderrTail` 500 chars; `maxBuffer` 10MB; usage best-effort parse | `ACTIVE / ENFORCED` truncation for stored checkpoints/traces (saves state bytes, not necessarily model context) |
| Deterministic adapter output | `runtime-adapter.js:42-44`: checkpoint stores sliced prompt + verdict + trace id; returns planned/not-live result | `ACTIVE` storage bound; not model-context reduction |
| Large artifacts | Externalize to `.opencode/state/artifacts/<id>.json` + stub; fetch full only on `full_artifact` schema demand | `INSTRUCTION-LEVEL` |
| Findings over volume | Structured findings/scores instead of prose dumps; `finding-aggregator`, `confidence-scorer`, `validation-checklist-engine` narrow review outputs | `INSTRUCTION-LEVEL` composition, not measured |

Net: the largest repeated-cost risk (full tool logs/diffs/searches resent to models) has no verified system-wide truncation/summarization/persistence layer in code.

---

## 13. Artifact-Based Context

| Artifact | Reuse mechanism (as instructed/documented) | Status |
|---|---|---|
| Specification / Plan / ArchitectureDecision / ADR / Task / ReviewFinding / TestEvidence / ExecutionReceipt / Trace | Schemas + state scopes + artifact envelope + snapshots + archival blocks + evidence stores (`producer/review/finding/case/trace`) | Storage partially `ACTIVE`; reuse as concise context `INSTRUCTION-LEVEL` |
| `PlanChallenge` / `PlanAdjudication` / `AdviceArtifact` / `ImplementationContract` / `ImplementationExecutionProfile` | Target-architecture contracts; `ImplementationContract`/`ExecutionProfile`/`AdviceArtifact` not found as current schemas | `PROPOSED / UNWIRED` or `NOT FOUND` in current repo |
| `task_graph` / `req_task_map` / `module_map` / `dependency_graph` | Archival/session reuse + incremental `existing_graph` update + phase skipping on hash match | `INSTRUCTION-LEVEL`; remediation plan notes current `req_task_map` is in-memory and re-derived per session |
| Cost/report artifacts | `cost-history.json` rolling 100, `cost-report-*.md`, `session_summary.token_efficiency`, dashboards | Files `ACTIVE` where written; reasoning reuse `INSTRUCTION-LEVEL` |

Artifacts *could* let later agents consume IDs/hashes/summaries instead of full history, but today that substitution is instructed (prune/stub/compress/block_keys), not executed by a packing service.

---

## 14. Token Usage Evidence

| Metric | Source | Reliability | Storage / aggregation / binding | Status |
|---|---|---|---|---|
| Per-skill `metrics.{tokens_in,tokens_out,duration_ms,items_produced,version}` | Model-reported skill output (required by `docs/development-standards.md:22`, `docs/monitoring.md:17-27`) | Low — self-reported, no independent meter; artifact `token_count` called “measured” but method unspecified | Session context/metadata, execution log, pipeline aggregates | `INSTRUCTION-LEVEL` |
| Artifact transfer `token_count` | Orchestrator Step b3/c3 “actual count” | Unknown counter (not identified as tiktoken/`len/4`/provider count) | `event_log: artifact.dispatched`, token telemetry | `INSTRUCTION-LEVEL` |
| `skill.tokens_consumed{skill,session,phase,tokens_in/out/total,model,cache_hit,artifact_ids}` | Orchestrator Step c3 fire-and-forget to telemetry collector | Depends on above counts; `tokens_out=0` on cache hit by definition | `behavioral_telemetry.events`, `session-insights` aggregation | `INSTRUCTION-LEVEL` |
| `api.cache_hit{cache_creation/read/input_tokens}` | Orchestrator Step b4 post-invocation API fields | No provider fields captured in code; live CLIs don’t expose them | `prompt_cache_log`, telemetry event | `INSTRUCTION-LEVEL`; code path `NOT FOUND` |
| `artifact.externalized{original/stub/saving_pct}`, `batch.submitted{estimated_saving_pct:50}` | Orchestrator Steps b6/k | Formulaic, not measured | Telemetry events | `INSTRUCTION-LEVEL`; batch disabled |
| Runtime-reported `usage` (codex JSONL `usage`, claude JSON `usage/total_cost_usd`) | `scripts/live-dispatch.js:25-66,83-94` | Best-effort parse; missing fields tolerated; only `read` tool, 2 adapters | Trace `tool_calls[].usage`, checkpoint latency, `scripts/cost-dashboard.js:34-60` aggregation | `ACTIVE / ENFORCED` parsing, but sparse/unreliable as a token meter |
| Cost dashboard | `scripts/cost-dashboard.js` (traces + benchmark reports) | Explicit: “Costs come exclusively from runtime-reported usage… Det mode reports zero live tokens” | Stdout JSON report; no billing integration | `ACTIVE` as reporter; not a saver |
| `prompt/input/output/reasoning/cached/cache-read/cache-write/context-size/retrieved-size/compressed-size/model-calls/per-agent/per-task/per-workflow/provider-cost/actual-billed` | — | — | — | `NOT FOUND` as verified meters (estimates/aggregates only in docs/skills) |
| `context-budget.json` / `telemetry-baseline-metrics.json` / `telemetry-policy.json` | Config/p measured baselines | N/A | Config only | `CONFIGURATION ONLY` |

If a runtime cannot report a metric, the code path says so by omission: deterministic adapter reports no usage; `cost-dashboard` reports zero live tokens in det mode; `quick-review-v1.json` uses zeros to mean “no LLM accounting.”

---

## 15. Token Efficiency Metrics

**Defined in prose (not computed in code):** `total_tokens_in/out`, `skills_executed/failed`, `validation_errors`, `feedback_loops`, `gates_passed/halted`, `retries`, `compression_savings_tokens` (`docs/monitoring.md:31-44`); `session_summary.token_efficiency{total,by_skill,cache_hit_rate,compression_events,outlier_skills,vs_baseline}` (`docs/context-engineering.md:452-473`); cost-band accuracy, rolling multiplier confidence, cache creation/read totals, externalized savings.

**Computed in code:** trace counts/allow/deny/live_calls/latency + benchmark pass counts (`scripts/cost-dashboard.js`); batch-6 schema counts; context-preservation ID/hash checks (5 fixtures). None computes tokens-per-task/success/plan/round/review/agent/model/runtime, hit/reuse rates, retrieved size, compression ratio, retry/failed waste, or advisor/delegation usage.

**Existing vs needed:**

- Existing (wired): live-call counts, latency totals, best-effort runtime usage sums, benchmark pass rates, schema/case pass counts.
- Needed for real efficiency control: verified tokens per task/attempt/agent/model/runtime/phase/round/delegate/advisor; cache hit/read/write rates; retrieved vs sent context size; stub vs full fetch cost; compression input/output ratio from a real counter; retry/failure waste; cost from receipts rather than estimates.

---

## 16. Duplicate Context

| Repeated content | Why it repeats | Evidence |
|---|---|---|
| Full SKILL.md text per skill | Prompt architecture: “Every skill's markdown file IS the prompt” (~2,150 tokens avg); first invocation full-loads all sections | `docs/prompt-engineering.md:7-38`; orchestrator Step b2 |
| `project_context`/CONSTITUTION | Prepended fresh to every downstream skill | Orchestrator Step a/FEATURE-006 `:286-288`; `config/token-budget.json:16` notes current “per-skill-inject (unchanged)” vs future “inject-once-plus-stub” |
| Full dual plans + requirements in debate | Symmetric cross-review needs both plans; no delta/patch mode in current skill | `plan-debate/SKILL.md:29-47,116-…` |
| Full snapshots | “Full artifact payloads stored… (not references only)” | Orchestrator Step 5 snapshot block `:525-536`; future “refs-plus-hashes” explicitly deferred in `config/token-budget.json:15` |
| System/governance/registry text | Loaded for resolution/validation each run; three routing representations + multiple registry projections manually synced | `docs/remediation-plan-routing-specs-tokens.md:6-21,38-50`; primary routing table `.opencode/agent/primary.md:26-48` |
| Tool outputs on retry/feedback | Re-invocation resends prior outputs + corrections; no cross-attempt dedupe | Orchestrator Steps e/f, Step 4 feedback loops, delegate retry |
| Metrics/feedback alongside payloads until pruned | Retained in session even after excluded from handoff | Orchestrator Step b(iv); context-engineering retention rules |
| Shared `$defs`/template boilerplate | Reused by reference in schema, but rendered in full in every SKILL.md read | `docs/prompt-engineering.md:42-50` |

---

## 17. Context Freshness

| Change | Invalidation behavior found | Status |
|---|---|---|
| Repo SHA change | Invocation memoization HEAD-bound key; `head_sha` mismatch → stale; `head_unbound` never gate evidence; snapshot `content_hash` mismatch warns and requires `force_warm_start` to override | Library `ACTIVE` (`scripts/invocation-cache.js:62-71`); orchestration use `INSTRUCTION-LEVEL` |
| Required-context field change | Invalidate memoization entry before lookup (instruction) | `INSTRUCTION-LEVEL` |
| Archival block change | SHA-256 `content_hash` check on read/inherit; mismatch → `stale_blocks[]`, excluded, re-run producing phase | `INSTRUCTION-LEVEL` |
| Plan/spec/architecture/policy/contract/runtime change | Target staleness rules only; current snapshot/hash guard is generic content-hash compare, not per-subject policy | `PROPOSED / UNWIRED` for policy-grade staleness |
| Graph change | Manual `git rev-parse HEAD` vs built commit + `graphify update .`; AST/stat mtime+hash cache | `IMPLEMENTED BUT NOT ACTIVE` (no automatic invalidation hook found) |
| Prompt-cache TTL | 1h skill prefix, 5m conversation (instruction); registry index 60m; telemetry ring 500; cost history 100; snapshots 10 LRU; archival 50 LRU; invocation cache 50 LRU (instruction) | `INSTRUCTION-LEVEL` / `CONFIGURATION ONLY`; only graph/stat cache has executable persistence |
| Reasoning-quality pins | Requirements/architecture/plan/security/completeness never externalized; security_state must not be compressed away | `INSTRUCTION-LEVEL` guardrails |

A cache that returned stale reasoning context would violate the injection-cache gate rule, but that rule itself is instruction-level except for the `invocation-cache.js` eligibility function.

---

## 18. Model Context Awareness

- **Context-window table:** `NOT FOUND`. No per-model max-input/max-output/context-window/provider-limit table in config, code, or docs was found.
- **`max_output_tokens`:** sparse config — only orchestrator (6000), behavioral-telemetry-collector (2000), session-insights (3000) in `skills/index.yaml`; capability index otherwise `null`; orchestrator defaults missing values to 4000 for budget-forcing text only. This bounds *asked* length, not model capability.
- **ContextBuilder / model-aware packing:** `NOT FOUND`. No component adapts retrieval/compression/externalization to the selected model’s window. `context-compressor.max_tokens` is caller-supplied (100–32,000), not model-derived. `tier_hint` (`cheap/balanced/frontier`) is explicitly “descriptive metadata ONLY and MUST NOT determine execution” (`config/model-requirements.yml:18`, `docs/models.md` policy).
- **Recommended usage:** `NOT FOUND`.

---

## 19. Small-Model Routing

- **What exists:** 4 exact pins to `github-copilot/claude-haiku-4.5` — `test-generator`, `deployer`, `doc-maintainer`, `issue-manager` (`config/model-requirements.yml:92-196`, projected into `opencode.json:162-196`). Resolution is deterministic and fail-closed via `scripts/resolve-model.js`, `scripts/require-model-availability.js`, `scripts/sync-opencode-models.js --check/--write`, `scripts/check-model-runtime-compatibility.js`, `scripts/validate-model-requirements.py`.
- **Why they exist:** role-based policy (test/deployment/docs/issue workloads), not measured difficulty/cost routing. `tier_hint: cheap` is metadata; execution follows exact IDs or inheritance, never tier.
- **Cost vs tokens:** pins can lower spend **if** haiku is cheaper than the session model, but no cost table, difficulty classifier, reasoning-requirement check, latency check, or context-window check routes work to smaller models. `DIRECT`/simple analysis/summarization/formatting/light review have no cheap-model rule. Batch (50% claim) is disabled and unsupported by the configured model.
- **Verdict:** cost-based routing is `ACTIVE` only as 4 static role pins; difficulty-aware small-model routing is `NOT FOUND`. This is cost control, not context reduction: a cheaper model receiving the same bloated context still consumes the tokens.

---

## 20. Reuse of Previous Analysis

- **Instructed reuse path:** Task B should retrieve verified artifacts (archival blocks, snapshots, warm-start state, memoization hit, domain patterns) instead of repeating Task A’s architecture analysis. Hash match → skip phases; mismatch → re-run.
- **Actual behavior:** conditional and instruction-bound. Cold starts recompute everything. Warm paths (`resume_from_phase`, `restore_from_snapshot`, `warm_start` 3 intents, `inherit`, memoization lookup, domain `inject`) are orchestrator-skill branches with no engine guaranteeing the skip. `specs/` reuse is explicitly unwired; `req_task_map` is re-derived per session per remediation plan.
- **Answer to A/B test:** today Task B **usually repeats** the analysis unless the host happens to follow the archival/snapshot/memoization instructions and hashes still match. No measured reuse rate was found.

---

## 21. Repository Graph / Knowledge Graph

- **What exists (`ACTIVE` artifacts):** `graphify-out/graph.json`, `GRAPH_REPORT.md` (901 files, ~1M words, 18K nodes/edges), `manifest.json`, `graphify-out/cache/{ast,stat-index.json}`. Build is AST-based with zero LLM token cost claimed (`Token cost: 0 input · 0 output`).
- **Token reduction path:** only `dependency-analyzer` instructs `graphify query/path` first for scoped subgraphs (≈60–80% claimed), falling back to full-state load. No other agent/skill was found with a “query graph before reading source” rule.
- **Authoritative?** No. Graph is advisory; state/graph fallback is explicit, and graph results are not gate evidence.
- **Selective loading?** Yes by instruction (affected modules only, depth ≤10, omit full graph on query), not by code.
- **Cached?** Yes for extraction (mtime/AST hash; semantic hashes empty in sample).
- **Freshness?** Manual: compare built commit vs `git rev-parse HEAD`, run `graphify update .`. No hook/auto-invalidation found.
- **Net:** graph *could* reduce repo-reading tokens substantially, but current wiring uses it in one skill’s instruction. System-wide “graph-first” retrieval is `PROPOSED / UNWIRED`.

---

## 22. Exact Token-Saving Features

Only features with repository evidence are listed. “Saves Tokens?” means model-context/calls avoided, not merely spend-gated or compute-saved.

| Feature | Location | Status | Trigger | Saves Tokens? | How | Scope | Measurable? | Risks |
|---|---|---|---|---|---|---|---|---|
| Output-field pruning / schema projection | Orchestrator Step b; `docs/prompt-engineering.md:53-59` | `INSTRUCTION-LEVEL` | Every skill handoff | Yes, if followed (claimed 40–60%) | Drop non-schema fields, metrics, feedback | Per handoff | No live meter; artifact `token_count` is instruction-reported | Under-projection can cause rework/retries |
| Lazy SKILL.md section loading + `skill_sections_cache` | Orchestrator Step b2 | `INSTRUCTION-LEVEL` | Every invocation after first | Yes, if followed | Avoid re-sending full skill text | Session | No | Stale sections if skill changed mid-session |
| `context-compressor` cascade + auto mode | `.agents/skills/context-compressor/SKILL.md`; pipeline `token_policy` | `INSTRUCTION-LEVEL` | Budget pressure / 85% trigger / old-output retention | Yes, if invoked | Summarize/prune by content type; 3-level cascade | Payload/session | Ratio/score emitted but retention constants are fixed | Lossy drops, security-state hiding, re-compression loops |
| Post-consumption old-output compression (keep-3) | Orchestrator Step i | `INSTRUCTION-LEVEL` | >3 prior outputs consumed | Yes, if invoked | 500-token `lossless_index` replacement | Session state | Ratio emitted | Index may be insufficient for later reasoning |
| Large-artifact externalization + stub | Orchestrator Steps b6/b7; threshold 8000 in full/compliance pipelines | `INSTRUCTION-LEVEL` | Large code/docs/design/test/graph payloads | Yes per transfer (stub ~100–150) | File persist + reference; full fetch only on `full_artifact` demand | Transfer | Original/stub/saving fields defined | Fetch churn; protected artifacts must stay in-context |
| Invocation memoization (HEAD-bound) | `scripts/invocation-cache.js` + orchestrator Step c | `IMPLEMENTED BUT NOT ACTIVE` | Identical `(skill,HEAD,input)` + unchanged Required Context | Yes on hit (`tokens_out=0`, skip c1–c4) | Serve cached output; never sole gate evidence | Skill invocation | Hit count/log defined | Stale use if HEAD/context checks skipped; capacity 50 LRU is instruction-only |
| Anthropic prompt-cache breakpoints | Orchestrator Step b4; telemetry `api.cache_hit` | `INSTRUCTION-LEVEL` | Static prefix ≥1024 tokens; prior assistant message | Claimed 90% on prefixes; unverified | 1h prefix / 5m conversation reuse; never cache payload | Invocation | Creation/read tokens defined, not captured in code | 2× write cost; false saving if provider ignores it |
| Budget-forcing output instruction | Orchestrator Step b5; sparse `max_output_tokens` config | `INSTRUCTION-LEVEL` | Every non-exempt invocation; tighter on retry | Sometimes (shorter answers) | Explicit length instruction | Response | No compliance meter | Quality loss; exempt generators unaffected |
| `cost-estimator` pre-gate + history | Phase-0 skill + `artifacts/cost-history.json` | `INSTRUCTION-LEVEL` | Every full-pipeline pre-run unless CI-skipped | Prevents spend, does not shrink context | Estimate → YES/NO/REDUCE; rolling multiplier | Run | Accuracy % defined | Timeout defaults YES; CI bypass; estimate is heuristic |
| Scoped delegation (minimal context, turns, depth-1) | `.agents/skills/delegate/SKILL.md` | `INSTRUCTION-LEVEL` | Delegated sub-task | Yes, if scoped | Files/state-keys/constraints only; 5–10 turns; no re-delegation | Sub-task | `turns_used`/audit only | Too-narrow context causes escalation/retry |
| Retrieval-first scoped graph | `dependency-analyzer` graphify-first | `INSTRUCTION-LEVEL` | Query/cycle-check/update | Claimed 60–80% iterative saving | Subgraph + affected-modules-only + depth-10 truncate | Query | No | Fallback loads full graph; stale graph risk |
| Per-skill truncation (code/requirements/research) | Skill Token Optimization sections | `INSTRUCTION-LEVEL` | Oversize inputs | Yes locally | Signatures/200-line bodies; 30-issue cap; 50-req cap; 2K/research cap | Skill input | Truncated flags/warnings | Missed findings outside sampled scope |
| Archival/session/snapshot/warm-start reuse | `context-memory`, orchestrator Steps 2/7, `docs/context-engineering.md:342-419` | `INSTRUCTION-LEVEL` (storage `ACTIVE` where files exist) | Hash-matched repeat project work | Yes when skip fires (claimed ~40K second-run) | Skip approved phases; restore state; inherit blocks | Project/session | No reuse meter | Stale reuse if hash checks skipped; full-payload snapshots are heavy |
| Domain-pattern injection | `domain-knowledge-extractor` | `INSTRUCTION-LEVEL` | Later same-domain runs, 4-skill allowlist | Possible re-clarification saving | Keyword patterns instead of rediscovery | Domain | No | Wrong-domain injection; keyword (not semantic) match |
| Live-trace slicing | `scripts/live-dispatch.js`, `scripts/runtime-adapter.js`, `scripts/cost-dashboard.js` | `ACTIVE / ENFORCED` | Every live/deterministic turn | State bytes, not prompt tokens | 500-char prompt / 2K output / 500-char stderr slices in stored traces | Stored evidence | Latency/usage fields countable | Sliced traces hide full prompt for debugging |
| Graph build cache | `graphify-out/cache`, `manifest.json` | `ACTIVE / ENFORCED` | Graph build/update | Compute/time, not prompt tokens | mtime/hash skip re-extraction | Repo graph | Build stats present | Stale graph if update skipped |
| Registry index cache (60m) | `docs/community-skill-registry.md` | `IMPLEMENTED BUT NOT ACTIVE` for tokens | Repeated skill search | API quota/time, not model tokens | Local `index.json` reuse | Registry lookup | Age log line | Stale index within 60m |
| Small-model role pins (4× haiku) | `config/model-requirements.yml`, `opencode.json` | `ACTIVE / ENFORCED` (selection) | Test/deploy/docs/issue agents | Cost, not context | Exact-model fail-closed resolution | Role | Resolution source logged | Unavailable pin blocks; no fallback |

---

## 23. Missing Token-Saving Features

| Missing / unwired capability | Impact | Evidence of absence |
|---|---|---|
| Workflow execution engine that actually enforces pruning/compression/externalization/memoization/budgets | CRITICAL | Orchestrator is markdown; all Steps 3b–3k lack a JS/TS/Python executor; `config/token-budget.json` explicitly unwired |
| Verified per-invocation token meter (tokenizer or provider usage) + halt/resume on breach | CRITICAL | No tokenizer, meter, or enforcer; `consumed_tokens` and `token_count` are instruction-reported; live usage best-effort only |
| `ContextBuilder` / model-aware context packing (window-aware retrieval, ranking, packing, citation) | CRITICAL | `NOT FOUND`; no window table; compressor `max_tokens` is caller-supplied, not model-derived |
| System-wide retrieval-before-read (graph-first file/section selection for every code task) | HIGH | Only one skill instructs graph-first; no builder/ranker; grep/file tools are runtime-owned |
| True context cache (reusable packed context by content hash, not just identical skill inputs) | HIGH | `NOT FOUND`; `FLAG_CACHE_V2` disabled; memoization is exact-input only |
| Provider prompt caching wired in adapters | HIGH | No `cache_control`/prefix code in any adapter; live CLIs lack cache params |
| Incremental/blackboard summarization across long runs (beyond keep-3 + log-20 rules) | HIGH | Instruction rules only; no summarizer service/state compactor in code |
| Context deduplication across agents/rounds (stable IDs/hashes, shared references) | HIGH | Full snapshots, dual full plans, per-call project context; refs-plus-hashes explicitly future |
| Semantic project memory (embeddings/vector recall for decisions/prior fixes) | HIGH | No embeddings/store/search; domain extractor is keyword-only |
| Stale-memory invalidation policy engine (SHA/plan/spec/policy/contract-driven) | HIGH | Hash checks are skill prose; no central invalidator; graph freshness manual |
| Role-specific context packages (least-privilege prompt assembly per agent) | MEDIUM | Schema/delegate scoping is prose; host permissions are `allow` for almost all agents |
| Delegation result summarizer + parent reread dedupe | MEDIUM | No summarization step; raw handback reintegrated |
| Tool-output manager (universal truncate/summarize/filter/persist-reference for logs/diffs/searches) | MEDIUM | Per-skill caps only; no system layer |
| Difficulty-based small-model routing (DIRECT/summarization/format/light-review → cheap model) | MEDIUM | 4 static role pins only; `tier_hint` must not drive execution; no difficulty router |
| `TokenOptimizer` / `ContextMemoryManager` service | MEDIUM | Names/concepts absent as executors; compressor+memory skills are unexecuted contracts |
| Advisor/output reuse cache | LOW | No advice artifact store/cache in current code |
| Deduplicated routing/registry projections (single table → generated views) | LOW for tokens directly | 4-way trigger lists + multi-registry copies persist; remediation explicitly defers codegen to post-G0 |

---

## 24. End-to-End Token Flow

### Scenario A — DIRECT question

```text
request
→ primary routing table (first-match; fallback ask-user)
→ single-skill or requirements-only pipeline selection
→ CONSTITUTION/project_context load (if present)
→ pruned skill input + lazy skill sections + budget-forcing line (instruction)
→ optional memoization lookup (library exists, caller is instruction)
→ model call via host runtime (prompt-cache breakpoints instruction-only)
→ response + self-reported metrics + telemetry event (instruction)
```

Token saving that actually happens in code: essentially none on the model path. Live-trace slicing saves stored bytes. Everything else (pruning, section cache, memoization hit, prefix-cache hit) requires host compliance with instructions. Main waste risk is low (single turn), except repeated `project_context`/skill-text resend across turns.

### Scenario B — STANDARD implementation

```text
request
→ analysis → lightweight plan → HITL approval
→ implementation → review → testing
→ per-handoff pruning/envelope/telemetry (instruction)
→ old-output compression after 3 (instruction)
→ large payload externalization/stub (instruction, threshold-gated)
→ snapshots after gates (full payloads)
→ cost pre-gate and post-report (instruction)
```

Repeated context: project context per skill, full plan/spec in multiple phases, growing session state until keep-3 compression fires, full snapshot copies. Savings: phase-scoped inputs, stubs for large code/test payloads, skipped rework via snapshots/memoization/archival — all conditional on instructions. No measured per-scenario total exists; estimator heuristic (`input/4 + skills×8K × multiplier`) is the only a priori number and is intentionally conservative.

### Scenario C — GOVERNED implementation

```text
request
→ research → requirements → architecture
→ Planner A + Planner B full plans
→ symmetric 10-criterion debate up to 5 rounds
→ bounded research on stalemate
→ convergence/HITL → implementation
→ delegates (depth-1, turn-bounded, minimal context by instruction)
→ review/testing/security/completeness → release
```

Growth hotspots: dual full plans + requirements resent every debate round plus accumulating transcript/research; full snapshots after every gate; per-skill project context; feedback re-invocation re-sending prior outputs. Current limits are round caps (default 3), research caps (3 concurrent × 2K), retry caps, HITL gates, and cost pre-approval — all spend/loop bounds, not context packers. Delegation depth/turn scoping is the strongest structural saving, but parent-result summarization, delta-only debate, accepted-criterion removal, and version pruning are missing. Long multi-agent projects therefore risk linear-to-superlinear context growth per round/phase unless the host aggressively follows pruning/compression/externalization instructions.

---

## 25. Final Assessment

### Current Token-Efficiency Architecture

A rich instruction architecture for token efficiency sits atop a thin executable base. Pipelines declare ceilings and auto-compress; the orchestrator skill prescribes pruning, lazy loading, envelopes, provider-cache marks, budget-forcing text, externalization, memoization, telemetry, old-output compression, batching, snapshots, archival reuse, delegation scoping, and graph-first retrieval. Deterministic code supplies HEAD-bound memoization math, live-usage parsing, cost aggregation, budget-schema validation, context-preservation hash checks, checkpointer/trace/file stores, and graph extraction caching. No workflow engine connects the two layers, so efficiency is requested, not guaranteed.

### What Actually Saves Tokens Today

Strictly `ACTIVE / ENFORCED` model-context or model-call savings: **almost nothing verifiable.**

- The only code-enforced savings are storage-side (live-trace slicing, graph extraction cache) and selection-side (4 static haiku role pins potentially lowering cost, not context).
- `scripts/invocation-cache.js` would save whole calls on exact repeats, but no production caller executes it; its saving is latent, not active.
- Everything else that could genuinely shrink prompts — pruning, compression, stubbing, scoped delegation, graph-first retrieval, truncation, phase skipping — is `INSTRUCTION-LEVEL`: real savings occur only when the host model obeys the skill text on a given turn.

### What Only Limits Spending

- `cost-estimator` pre-run bands + YES/NO/REDUCE gate + rolling history.
- Governance per-agent tier ceilings as policy text.
- Pipeline retry/feedback/round/research/turn/depth caps as instruction text.
- Batch policy (disabled), budget-schema validation (CI shape), cost dashboard (reporting), deterministic zero-token local adapter profile.
- These bound willingness to spend or loops to run; they do not compress a single prompt.

### What Is Declared but Not Executed

- End-to-end token metering/enforcement; session/workflow/phase/task/delegate/planner/advisor budgets with reservation/consumption/reconciliation/exhaustion behavior.
- Automatic context reduction pipeline (auto-compress trigger, cascade execution, old-output compaction, externalize/fetch).
- Memoization lookup/store/eviction in a running orchestrator.
- Provider prompt-cache breakpoint placement and cache-hit accounting.
- Context-memory/archival phase skipping, snapshot restore/warm-start execution, domain-knowledge injection execution.
- Token-efficiency aggregation (`token_efficiency`, `compression_savings_tokens`, hit rates) beyond prose.
- Canonical `token-budget.json` authority and `sync-token-budget.js` codegen.
- Graph-first retrieval as a system default; semantic/episodic memory; ContextBuilder/TokenOptimizer; model-aware packing; universal tool-output management.

### What Is Missing

See §23. The critical gaps are an enforcing execution/mediation layer, a verified token meter, a model-aware context builder/packer, a real context cache, wired provider caching, and semantic recall. Without these, long-running multi-agent work cannot be shown to stay efficient.

### Biggest Sources of Token Waste (ranked, architectural)

1. **Full dual-plan debate repeated every round** — two complete plans + requirements + growing transcript/research with no delta/patch/version pruning.
2. **Per-invocation project constitution/context** — fresh prepend to every skill; inject-once-plus-stub explicitly deferred.
3. **Full-payload snapshots and session accumulation** — full copies after every gate; refs-plus-hashes explicitly future; keep-3 compaction unwired.
4. **Repeated skill/prompt boilerplate** — full SKILL.md loads, governance/registry text, shared definitions rendered per call; prefix-cache reuse unwired.
5. **Feedback/retry/delegate rereads** — prior outputs resent with corrections; no cross-attempt dedupe or result summarizer.
6. **Unbounded tool-output resend** — no system truncate/summarize/persist-reference layer for logs/diffs/searches.
7. **Routing/registry duplication** — multiple trigger tables and registry projections increase the odds of wrong-scope invocation and rework.

### Highest-Impact Improvements (recommendations only — not implemented)

1. Execute the already-specified mediation chain (prune → envelope → externalize → memoize → compress) in code with a real token counter and phase-aware policy.
2. Make `token-budget.json` canonical and generate pipeline/docs tiers from it; add enforced per-task/attempt/delegate/planner/advisor budgets with reserve/consume/reconcile/exhaust semantics.
3. Add model-aware ContextBuilder: window table + retrieval ranking + delta debate + accepted-criterion removal + stub-first hydration.
4. Wire provider prompt caching for stable prefixes and measure creation/read hits; keep dynamic payloads uncached.
5. Promote memoization from library to enforced pre-invocation gate with HEAD/context invalidation and gate-evidence rules already written.
6. Make graph-first retrieval the default for code/architecture tasks and cache scoped subgraphs by content hash.
7. Add a universal tool-output policy (truncate → summarize → persist-reference → structured findings) before model delivery.
8. Add semantic project memory and episodic failure/advisor-review recall; keep hash/TTL invalidation already specified.
9. Extend small-model routing from 4 static pins to difficulty-aware routing with cost/latency/window trade-offs explicitly separated from token reduction.
10. Emit verified efficiency metrics (tokens/call, hit/reuse rates, retrieved/sent size, compression ratio, retry/failed waste) from measured counts, not model self-reports.

---

## Required end-report answers

1. **Actively saves tokens today:** no verified model-prompt/call saving is code-enforced end-to-end. Latent savers exist (`invocation-cache.js`, scoped-delegation/graph/compression instructions, truncation rules, phase-skip designs), but their activation depends on host compliance. Storage/compute savers (trace slicing, graph cache, registry-index cache) do not reduce billed model context by themselves.
2. **Merely enforces token/cost limits:** cost-estimator gate/history, governance tier text, pipeline retry/feedback/round/research/turn/depth caps, disabled batch policy, budget-schema CI checks, cost dashboard reporting.
3. **Memory mechanisms today:** instruction-level 3-tier working/session/archival memory + state-manager scopes + snapshots/warm-start/memoization/archival files + checkpoint/trace/session stores; keyword-only domain knowledge; no semantic/episodic recall engine.
4. **Caching today:** executable memoization math without a wired caller; executable graph/stat extraction cache; docs-level registry-index cache; instruction-level prompt-cache marks, section cache, externalized-artifact files, snapshot/session/archival stores with LRU/hash rules.
5. **Context-compression today:** instruction-level cascade compressor, keep-3 old-output compaction, per-skill truncation, research caps, log summarization rules; no executing compressor service found.
6. **Retrieval today:** instruction-level retrieval-first graphify in one skill; file/grep/symbol tools are host-owned; no system ContextBuilder/ranker/packer.
7. **Declared but unwired:** §25 “What Is Declared but Not Executed,” plus canonical token budget, budget-manager execution semantics, provider-cache wiring, memory-driven phase skipping, efficiency aggregation, graph-first default, semantic memory.
8. **Largest waste:** §25 ranked list (dual-plan debate growth, per-call constitution, full snapshots, prompt boilerplate, retry rereads, tool-output resend, duplicated routing/registry).
9. **Highest-impact missing capabilities:** §25 recommendations (enforcing mediator, verified meter, model-aware builder, real context cache, wired provider cache, semantic recall, universal tool-output policy, difficulty routing, measured metrics).
10. **Sufficient for efficient long-running multi-agent projects?** **No.** The repository has unusually thorough efficiency *doctrine* and useful primitives, but without an enforcing engine, verified metering, model-aware packing, wired caching, and semantic recall, long Planner A/B + delegation + review + release runs cannot be shown to control context growth or cost. The current architecture is sufficient to *limit loops and warn about spend*, not to guarantee efficient long-horizon execution.

## Evidence requirements note

Every material claim above cites exact file + line/section + caller/config/test where available. Existence of a file/skill was never treated as execution proof, per the required **Declare → Verify → Consume → Execute** principle: most token mechanisms are Declared (and sometimes Verified by schema/validator) but have no Consume/Execute path in checked-in code.
