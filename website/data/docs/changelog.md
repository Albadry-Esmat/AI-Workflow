# Changelog

## [Unreleased] - 2026-12-04

### Documentation
- Clarified that stacked M0/M1 validation was rerun with the audit-finding source-pointer correction on top of `2817ed2`, not in a clean linked worktree at that immutable revision; no task status or acceptance was inferred. The website changelog mirror requires a post-update sync and is not byte-identical at this check.
- Aligned agent discovery/count claims with the supported OpenCode CLI probe, documented the optional read-only CI mirror exception and website `--check` guarantees, and clarified that M1 remains open pending its exit-gate validation.

### Changed
- Set Git 2.45.0 as the minimum for immutable source reads and declare ripgrep as an explicit planning prerequisite.
- Make preflight validate skill/runtime parity, catalog counts, Markdown links, canonical JSON, and website check-mode behavior.
- Permit a narrow, read-only GitHub Actions mirror of local preflight while keeping product operation and required validation locally independent.

### Fixed
- Corrected stale catalog count claims and added canonical-source count verification.
- Replaced machine-specific audit links and references to gitignored work-item records with portable links to the tracked inventory.
- Made website mirror check mode non-mutating and failure-propagating; removed the unsupported OpenCode `debug skill` probe.
- Recorded current OpenCode 2.3.0 CLI discovery evidence and clarified that static catalog parity does not prove runtime skill invocation.
- Made setup safe in linked Git worktrees and non-privileged environments: resolve Git's actual hooks directory and fall back to the user-local CLI path instead of falsely reporting a failed sudo install.

All notable changes to this project will be documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
Versioning follows [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

- Expanded the source-qualified completion register from 443 to 555 records, including deferred efficiency work, historical readiness findings and reviewer-owned criteria; added collision/mirror accounting and deterministic validation without inferring closure.
- Documentation review confirms all 555 source records remain `needs_verification`, the 43 efficiency rows remain deferred until M0–M7 are green, and TASK-1003 remains `in_progress` rather than accepted; legacy work-item originals may be gitignored and unavailable in clean checkouts.

### Completion baseline — 2026-11-03

- Added a separately keyed immutable-source reconciliation service and run-event v1.2 with explicit v1.0/v1.1 readers. It validates original historical admission, independently compares saved results with approved Git objects, preserves exact producer receipts and leaves missing evidence uncertain. Live audit retries reuse exact bytes; expired/stale candidates are fully embedded and certificate-bound before durable retirement. Twenty-one focused reported tests cover crash/retry/expiry, lost acknowledgements, source substitution and cancellation. Broader effects, full host/runtime integration and final acceptance remain open.
- Added durable exact-event staging and protected journal repair for available signed suffixes and matching torn records. Replaced stale directory mutexes with persistent kernel locks released on owner death. Private killed-writer tests cover publication, protected commit and torn append; external hardlink aliases remain denied. State writes now require trusted system Python/fcntl on supported local macOS/Linux filesystems. Old directory-lock writers require quiescence before migration. Independent effect reconciliation and final acceptance remain open.
- Added an internal immutable-source broker and authenticated loopback MCP seam. A confined pinned host can read granted Git object bytes and receive exact persisted output/receipts with plugins absent or broken; ungranted paths reject. Revalidation before read/reply, byte-preserving UTF-8/binary output, bounded exact-event acknowledgement repair and competing-call/failure regressions are covered. Routes remain unregistered; process-death recovery, full host acceptance and runtime usage integration remain open.
- Added the explicit v2 typed planning/workflow bridge, bounded data/condition validation, exact owner/runtime bindings and complete evidence provenance. Registered v1 contracts remain explicit historical readers. V2 execution stays blocked pending receipt/scheduler integration.
- Added an unregistered macOS confinement prototype with real filesystem/process/network sentinels and pinned OpenCode absent/broken-plugin controls. Fixed the prototype's overly broad system-query permission and the test runner's descendant cleanup. These local feasibility checks do not activate a host or close independent acceptance; raw plugin-init failure remains reproduced.
- Added invocation intent/dispatch/observation/settlement and uncertain-outcome states to the existing signed journal, with explicit run-event v1.1 and legacy v1 readers. Exact grant/decision/arguments/output evidence stays linked; pending effects block retries and enrolled task success requires a successful settlement. Unsafe JSON cannot alter meaning during persistence. This foundation does not execute effects or activate a host; real broker integration remains open.
- Coupled protected invocation reservation to one head/event/grant-consumption transaction, verified consumption during replay, and repaired exact non-initial appends after lost acknowledgements without allowing stale unanchored events. Added known-run checks for empty journals, configured head authority/signer binding, and expression-alias validation. Real broker/host effects and production activation remain separate unfinished work.
- Reconciled the latest canonical implementation with remote main in an isolated completion branch, preserving both dirty source workspaces and retaining the remote GitHub-independence/verifier removals. Runtime activation and final acceptance remain incomplete.
- Added a content-bound Spec Kit integration namespace alongside the portable skill catalog. Discovery validates all directories, source hashes, names and path containment; imported workflows cannot silently become pipeline skills.
- Made pipeline role, placeholder and version resolution consistent across the compiler and reference validator. Existing skills cannot be hidden as placeholders. Reconciled 47 stale declarations with the versions already present in local source; no skill implementation version was changed by the pin reconciliation.
- Bound task-graph v2 exports to repository revision and complete source-plan digest. Reject malformed plans, mismatched evidence revisions, duplicate evidence, invalid observation windows, cycles and missing owners with structured diagnostics.
- Corrected invalid receipt diagnostics and expanded governance protection to the new authority modules/contracts. Normal local validation now executes the new component suites.
- Producer dispatch evidence now requires an exact replayed runtime receipt, grant, identity and repository revision. Planned/caller-only outcomes reject; denied capability decisions are skipped regardless of the caller's outcome label. Successful host execution remains gated.
- Runtime adapter synchronization now consumes the validated namespace inventory, retains contained canonical symlinks, rejects invalid preconditions before adapter changes, and uses randomly created temporary files. Legacy entrypoint checks explicitly verify route denial, no subprocess contact and no execution checkpoint.
- Repaired legacy verified-approval fixtures, isolated runtime-absence tests, and supplied fresh evaluation prerequisites for service measurements. Latency metrics now derive from validated duration samples rather than a constant success value. These local fixtures do not establish production SLOs or host acceptance.

### Feature 001 — local execution-control-plane consolidation

- Added the Feature 001 contract registry, compiler/reducer core, route inventory, fail-closed AIW entrypoint checks, and deny-only OpenCode tool hook. Caller-injected runtime adapters are rejected; no governed host allow path is enabled.
- Added signed checkpoint-proof validation against the configured trust store and system time; tests use an ephemeral key and production trust remains unconfigured. Added evidence-reference validation and reducer-backed recorder APIs for decisions, receipts, and route dispositions. Normal Task denial now passes through the shared runtime boundary and persists a correlation derived from its reducer submission; caller-provided correlations are rejected and Flow journals reject Normal correlations. No host adapter or allow route is enabled. See the [migration map](control-plane-migration.md) and [Feature 001 audit](audits/FEATURE_001_CONSOLIDATION_PLAN.md). Flow scheduling, live-host authorization, and complete grant-consumption event integration remain acceptance blockers.
- Hardened the dormant read-only live-dispatch arguments: Codex explicitly requests `--sandbox read-only`, and Claude Code is limited to the `Read` tool. These arguments do not enable the routes; installed-host verification is still required.
- Added an opt-in installed OpenCode 1.18.34 boundary harness with a loopback-only mock provider, OS-sandbox preflight, and native-write positive control. The plugin/model probe times out before a tool call, so T017 remains open; see the [host-boundary verification](audits/FEATURE_001_HOST_BOUNDARY_VERIFICATION.md).
- Reproduced 100 canonical control-plane tests and 124 combined Feature 001–004 tests; the unchanged sibling candidate passed 80 tests, runtime selection passed 28 checks, and the Spec Kit structure check passed. No installed-host permission, real/external provider, external effect, commit, or merge was changed.

### Wave 3d — specialized pipeline wiring

- Added the subordinate `release-producer` route (`pre-deploy` → `builder`) and its inherited, fail-closed model requirement without changing natural-language primary routing. Release review now rejects non-completed producer evidence, including failed dispatches, before gate consumption; deterministic routing and evidence regressions cover successful, denied, and failed dispatch outcomes.
- Hardened producer evidence to accept only launcher-owned provenance, validate complete records, reject malformed/ambiguous or unknown-role entries, and fail dispatches when evidence writes fail; release-review now blocks malformed producer stores before gate consumption. Trusted dispatch entrypoints now issue a runtime-only, non-serialized capability marker, and issuance is callsite-bound to `aiw-run` and `orchestrate-workers`, so copied launcher-looking fields and attribution-only constructors cannot claim producer provenance.
- Updated execution-kernel and governance fixtures to use a separate test-only issuer (`scripts/test-launcher-fixture.js`) for dispatch-issued producer identities, rather than invoking production dispatch issuers directly; fixed the clean-state governance test by seeding producer evidence before removing its store so the missing-evidence assertion remains fail-closed.
- Updated `docs/execution-kernel.md` to make the explicit non-serialized launcher-module capability (`issuer: module`) and separate test-only fixture issuer operationally explicit; verified this changelog remains byte-identical to the website mirror.

- Reconciled lifecycle records for TASK-0024, TASK-0025, TASK-0026, and TASK-0047 with their implemented and validated deliverables.
- Recorded the normalized `phase-2b-data-schema` label used by the final data/ML pipeline template.
- Added routing, schema, workflow, and registry documentation for the `data-ml-pipeline`, `microservices`, and `serverless-edge` templates.
- Synchronized the requested skill versions across the index and graph, and wired the existing API contract, bundle-size, and environment-configuration guard nodes in the graph.
- Updated new-template version pins where they were stale against current skill frontmatter.
- Refreshed current-facing inventory references to 126 skills, 25 pipeline templates, and a 126-node/399-edge graph.
- Added effort estimation, stakeholder conflict detection, API-versioning guidance,
  dark-mode checks, dependency-CVE normalization, hreflang generation, performance
  baselines, snapshot/PBT framework coverage, and the observability artifact rebuild.
- Added Jira import-direction support, website catalog synchronization, CI build
  checks, fail-closed placeholder resolution, conflict approval gating, and state
  fields for imported IDs and performance measurements.
- Added a fail-closed Node.js Ed25519 verification fallback for macOS LibreSSL,
  keeping O6 attestation verification offline and dependency-free.

### P1 Slice S2 — IDE opener launch and MCP strict start gates (UNRELEASED WORK)

- `aiw start` launches IDE runtimes with catalog-verified openers
  (`cursor-ide` via `cursor`, `vscode-copilot` via `code`; new
  `opener-launch` kind): resolve emits `launch: opener-launch` + opener only
  when the verified opener is on PATH, otherwise fail-closed guidance
  (windsurf stays guidance-only: opener unverified). Foreground launch with
  target path only; no model flags ever (argv-tested, 28/28 runtime suite).
- MCP strict enforcement for every MCP-surface adapter: global projection
  freshness gate for all adapters plus `--strict` dependency gates for
  `opencode`, `claude-code`, `cursor`, `copilot-cli`, `cursor-ide`,
  `vscode-copilot`; new `.vscode/mcp.json` projection (VS Code `servers`
  shape, `${env:VAR}` refs-only) with manifest compatibility extended;
  stale projections block start even in dry-run (tested).
- `aiw init` covers IDE runtimes (`cursor-ide` → shared `.cursor/mcp.json`,
  `vscode-copilot` → `.vscode/mcp.json`, `--for all` extended) and explains
  MCP conflicts per server (adds/target-only/differing, values never shown)
  while still failing closed with the target untouched.
- `sync-runtimes` MCP phase default-on pinned by tests (`--skills-only`
  opt-out preserved); O2 contract `governed-launch-s2` + policy amendment
  (unverified-opener launch forbidden); `aiw doctor` reports `ide_openers`;
  `aiw agent forget` clears the remembered selection; health reports IDE
  opener readiness (warn-only).
- Governance preserved: no installs/logins/secret ownership/silent switches
  or model overrides; windsurf user-global MCP untouched (AIW never writes
  outside the repo).

### P1 Slice S1 — runtime-neutral execution and canonical MCP (UNRELEASED WORK)

- `aiw start` no longer requires OpenCode: catalog-driven resolution
  (explicit `--for` → persisted selection → project markers → installed
  runtimes → generic command → fail closed) with singleton-or-ambiguous
  semantics (`O2-RUNTIME-AMBIGUOUS`, precedence display-only), stale
  persisted selections failing closed without silent switching, CLI-direct
  launch for verified runtimes, and guidance (+best-effort openers) for
  IDE-only runtimes. No model flags are ever passed (argv-tested).
- `aiw init` installs the portable core (`.agents/skills/`, `AGENTS.md`,
  `skills/`, MCP manifest) plus selected S1 runtime projections with
  non-destructive default (fail closed) and `--merge` add/keep/fail-on-differ
  semantics; never copies `.opencode/` wholesale or secret material.
- `config/mcp-manifest.json` (+ schema) is the canonical MCP authority
  (7 servers migrated verbatim from `opencode.json`, refs-only, no new
  servers); `scripts/sync-mcp.js --write/--check` deterministically projects
  `opencode.json:mcp`, `.mcp.json` (Claude+Copilot shared, compat-verified),
  `.cursor/mcp.json`; `scripts/check-mcp-deps.js` gates required vs optional
  dependencies (env presence by name only; Q4 fail-closed start).
- Runtime catalog v0.3.0: 12 adapters (9 CLI/generic + 3 IDE guidance) with
  `launch_kind`, `project_markers`, `openers`, `mcp_projection`,
  `adapter_paths`; toolchain manifest covers 7 CLI adapters; O2 policy
  narrowly amended (`governed_launch`; launch no longer a non-goal) with
  matching O2 contract (`governed-launch-s1`) and schema updates.
- `aiw sync-runtimes` gains the MCP phase (`--skills-only` preserves P0);
  `aiw health`/`aiw doctor` surface selection, markers, manifest validity,
  and projection freshness (names only, never values).
- Governance preserved: no installs/logins/secret ownership/silent switches
  or model overrides; O2 `non_goals` prohibitions retained except the
  narrowed launch amendment. TASK-0049 untouched.

### P0 runtime-neutral foundation (.agents/skills canonical, Claude adapter, Python lazy)

- Moved all 121 skill directories `.opencode/skills/*` → `.agents/skills/*`
  (git history preserved via `git mv`). Historical note: the original audit
  reported `opencode debug skill` as a live listing command; current OpenCode
  2.3.0 exposes no such public subcommand. See [runtime discovery evidence](runtime-discovery.md).
- Retargeted every authoritative reference: `skills/index.yaml`,
  `skills/registry.json`, `skills/capability-index.json`,
  `skills/schema/*`, `opencode.json` (62 agent paths),
  `.opencode/agent/*.md` (23 files), `scripts/validate-skills.sh`,
  `scripts/health-check.sh`, `scripts/sync-website-data.sh`,
  `scripts/verify-website-sync.js`, `scripts/apply-skill-scaffold.py`,
  `aiw`, `Makefile`, `.github/workflows/*`, `docs/*`, `config/*`, `tests/*`.
- OpenCode compatibility: duplicate-discovery test proves single effective
  registration per skill ID with and without a compat symlink, but the symlink
  trial shows ambiguous source attribution (70 via `.opencode/` vs 51 via
  `.agents/` for identical bodies). Per approved amendment Case B: **no**
  `.opencode/skills` symlink shim — `.agents/skills/` is the sole
  discoverable path; diagnostics guide old tooling. Evidence:
  `artifacts/p0-opencode-discovery/SUMMARY.md`; CI: `tests/test-opencode-discovery.sh`.
- Claude Code adapter (symlink-primary): `.claude/skills/<name>` →
  `../../.agents/skills/<name>` (121 links, generated — never hand-edited).
  Fallback order on link-unavailable platforms: junction → lightweight proxy
  pointer. Maintained by `scripts/sync-runtimes.sh` (`aiw sync-runtimes`,
  `--check` for CI, deterministic).
- Python lazy: `scripts/setup.sh` + `scripts/health-check.sh` no longer fail
  without Python — core setup/health pass with warnings; `aiw validate`
  still fails closed when validation is explicitly invoked.
- `config/agent-runtime-catalog.json` v0.1.0 → v0.2.0: `documentation-reviewed`
  (2026-09-27) with per-adapter `interoperability{skills_path,
  instructions_path, mcp_path, skills_support}` (native for opencode, codex,
  cursor, copilot-cli, gemini-cli; adapter-required for claude-code; generic
  for aider/antigravity/generic-command). Schema extended with optional
  `interoperability` object. MCP architecture unchanged (P1).
- CI: `scripts/validate-runtime-parity.sh` (9 gates) wired into `make validate`
  and `.github/workflows/validate-skills.yml` (P0 parity, no-duplication,
  adapter drift, discovery, catalog schema, secrets). Workflow path filters
  gain `.claude/skills/**`. `website/data/.agents/skills/` mirror generated;
  stale `website/data/.opencode/skills/` mirror removed.
- Invariants preserved: model precedence (agent → global → runtime), no
  runtime installation/login, no secret ownership, HITL/guardrails unchanged,
  Declare → Verify → Consume → Execute throughout.
- Known debt (pre-existing, not a P0 regression — see
  `work-items/TASK-0049-validate-pipeline-references-debt.md`): unwired
  `scripts/validate-pipeline-references.js` reports 5 unknown skill IDs in
  `full-pipeline.json` (`architecture/maintainability/performance/security-reviewer`,
  `change-request-handler`); byte-identical baseline vs P0 fingerprints.

### Stage metrics in nightly (shadow autonomy)

- `scripts/stage-metrics.js`: merges case outcomes with merged-PR counts (gh, graceful degrade) into rollout evaluation; nightly step added.
- Tracker initialized at shadow day 0; promotion correctly holds (autonomy 0 — no autonomous cases yet, honestly reported).
- Workflow tests 10/10.

### JSON canonical format guard (closes #32)

- One-time normalization of `opencode.json` (3 lines, mixed escapes unified).
- `scripts/canonical-json.py --check/--write` + CI workflow + pre-PR gate step + CONTRIBUTING rule: surgical edits only, byte-stable round-trips enforced.

### Native runtime review (codex review, claude ultrareview)

- `scripts/native-review.js`: read-only native review via runtime auth (`codex review --base/--uncommitted`, `claude ultrareview --json`), gateway-wrapped, latency-traced. Proven: caught planted hardcoded credential (P1, file:line) in 43s.
- `docs/live-matrix.md` updated with native-review column.

### P4 issue ownership (manager agent, backlog selection)

- New read-only `issue-manager` agent: dedupe/create/link/label/update/close/reopen; close requires verified fix + green tests + reviewed SHA.
- `scripts/backlog-select.js`: enforces medium-risk cap, fingerprint dedup, depth ≤ 3, daily budget, ≤5 per case.
- `opencode.json` edited surgically (+10/−0) per issue #32's rule.
- Workflow tests 8/8.

### P3 shadow autonomy (metrics, rollout policy, shadow gate)

- `config/rollout-policy.yml` + `scripts/rollout-tracker.js`: promotion eligibility is human-decided, demotion automatic on trust-signal decay.
- `scripts/shadow-gate.js`: post-hoc MERGE_ALLOWED/BLOCKED recomputation without merging (measures gatekeeper agreement).
- `scripts/metrics-report.js`: autonomy/escalation/cycle rates from case events (proxies first).
- Workflow tests 7/7.

### P2 executable workflow (state machine, locks, cases, investigation)

- `scripts/workflow-state.js`: enforced transitions, forbidden-throw, 3-cycle cap with escalation.
- `scripts/case-store.js` + `case-report.js`: `artifacts/cases/<id>/` with immutable events and audit chain `thread → PR → reviews → merge`.
- `scripts/work-locks.js`: scoped locks with heartbeat/expiry; conflicts wait or escalate.
- `scripts/pr-router.js`: opened→review, synchronize→re-review, checks→gate, drafts observe-only.
- New read-only `investigation` agent (1 round, then resolve/escalate); `docs/autonomous-workflow.md`.
- `tests/test-workflow-p2.sh` 5/5.

### Governance foundation (policies as data, control-plane protection)

- 10 policy files under `config/` (validation-profile, development, review, risk, budget, merge, rollback, backlog, control-plane, policy-versions) with discovery via `scripts/policy-loader.js` (config/ first, `.ai/` adapter layout supported).
- Tiered PR template (7 always-required + conditional sections, placeholder rejection); branch/commit policy (no `bugfix/` dup, sync-before-review, squash default).
- Finding fingerprint v2 (repo+category+symbol+normalized+context hash; skill bumped to 1.2.0); severity/blocking tiers + `needs-investigation` + security-disclosure rules in review policy.
- `GOVERNANCE_CHANGE` classification with CI enforcement (`.github/workflows/governance-gate.yml` labels + requires human review); `governance` + `human-hold` labels; credential lifecycle in `bot-ownership.md`.
- `tests/test-governance-policies.sh` 8/8. Control-plane protection active from P1 per decision.

### Runtime-owned live execution (zero AIW model credentials)

- Removed the `PROVIDER_API_KEY` assumption: live now means execution through the runtime's own non-interactive entry with the runtime's own auth (`scripts/runtime-auth.js` attests installed+authenticated, read-only, never prints secrets).
- New `scripts/live-dispatch.js`: read-only dispatch (Codex `exec --json` proven live 12–14s with real usage tokens; Claude `-p --bare` runner implemented, correctly refused — CLI not logged in); gateway-wrapped; latency + runtime usage in traces; cost dashboard aggregates usage, never billing.
- New `docs/live-matrix.md`: per-runtime dispatch/auth status table (Antigravity stays unknown until flags verify; Cursor collision recorded).
- Regression test bans provider-key references outside redaction lists. Corrected per review: AIW is a control plane on top of coding agents, not beside them.

### Agent-owned review-to-merge (standing delegation for unanimous-green merges)
- `github-pr-review` v1.1.0: request-changes reviews, per-finding `bug` issues with dedup + PR links, bot-identity approvals (self-approval forbidden).
- New `github-merge-gate` (SKL-127) + `merge-gatekeeper` agent: merge only on C1–C5 unanimous green (squash), hold + reason otherwise; `--admin` forbidden unconditionally; audit-logged.
- New `agent-review.yml` CI: deterministic kernel gate comment on every PR sync; LLM review + gate run on demand.
- New `docs/bot-ownership.md`: machine-user + `REVIEWER_BOT_TOKEN` setup (missing → gate holds with `no-bot-identity`), ownership table, revocation.
- Index/graph 121 nodes · 371 edges · registry · agents docs (21 agents) updated.

### GitHub review agent + skill (active, HITL-approved; trial-reviewed PR #28 dry-run score 9.5/approve)

- Added `github-pr-review` (SKL-126) draft skill composing `clean-code-review` + `security-review` over PR diffs with scoring, verdict mapping, and triage labels; advisory only, never merges or pushes.
- Added `github-reviewer` subagent (`edit: ask`, `bash: deny`) owning PR reviews, `bug`-issue triage, and merge-gate summaries.
- Index/graph (120 nodes, 369 edges)/registry/agent docs updated. Status `draft` until quality-scoring + explicit HITL sign-off.

### Execution kernel Phases 1-4 complete (REQ-EXE-001..005, REQ-POL-001..003, REQ-TRC-001..003, REQ-MOD-001/002, REQ-UXI-001/002, REQ-GRP-001/002, REQ-DEL-001)

- Added M1 OpenCode-local adapter (`scripts/runtime-adapter.js`), M2 file checkpointer with idempotent `task()` (`scripts/checkpointer.js`), M3 deny-by-default gateway (`scripts/policy-gateway.js` + `config/policy-gateway.yaml`), M4 trace envelope (`scripts/trace-envelope.js` + schema), M5 static router (`scripts/task-router.js` + `config/task-router.yaml`), `aiw run --template quick-fix|feature-delivery|release-review` (`scripts/aiw-run.js`).
- `aiw run` preserves `aiw start` behavior unless `--template` is passed; privileged tools denied without scoped approval; per-thread evidence under `.opencode/state/<thread>/`.
- Added `tests/test-execution-kernel.sh` (21/21 deterministic, no network) and `docs/execution-kernel.md`.
- Phase 2: 8-case versioned benchmark (`aiw benchmark`, 8/8 det, live fails closed), Codex adapter (`--adapter codex`), scoped single-use approvals, retrieval `vector-trial` flag.
- Phase 3: cross-thread store, orchestrator-workers fan-out (`aiw workers`), serve supervision (`aiw serve-supervise`).
- Phase 4: frontier release gate (`aiw release-review --yes`, fail-closed), cost dashboard (`aiw cost-dashboard`).
- Full CLI matrix: kernel adapters for Claude Code, Copilot CLI, Antigravity (`agy`), Cursor (`agent -p`), legacy Gemini CLI, and Aider via shared `scripts/adapter-factory.js`; catalog + policy/toolchain schemas + O0/O2 validators extended to the nine-adapter set; `aiw run --adapter <id>` and `aiw agent list` cover all of them. Kernel suite 22/22.
- See `docs/agent-runtime-adapters.md` (OpenCode hardened; Codex launch-level + file evidence) and `docs/evaluations/quick-review-evaluations.md` (det baseline preserved; kernel benchmark nightly-ready).

### Fix: declare js-yaml dependency for aiw plan (REQ-FIX-001)

- Added `js-yaml ^4.1.0` to root `package.json` dependencies; fixes `aiw plan` failing on clean install where `scripts/plan-workflow.js`, `build-capability-index.js`, `validate-skill-metadata.js`, `validate-yaml.js` require `js-yaml`.
- Verified with `node scripts/plan-workflow.js --help` and `--json` plan output; `validate-yaml` passes.

### Vendor-Neutral Verifier Adapters and Optional Evidence Refresh (Onboarding Batch O7)

- Added a neutral verifier-adapter catalog for GitHub CLI attestations, Sigstore Cosign blobs, npm registry provenance, and the internal O6 local delegate, with deterministic record fingerprints and strict claim requirements.
- Added `aiw onboarding verifier-plan`, `verifier-verify`, `verifier-refresh-plan`, and consent-gated `verifier-refresh`; offline verification remains the default, vendor tools are never auto-installed, and unknown claims fail closed.
- Added bounded allowlisted HTTPS refresh that writes only an owned candidate, records source and response digests, never overwrites an active trust root, and requires explicit `--yes` after planning.
- Added O7 fixtures, validator, Makefile and CLI integration, source-owned synchronization mappings, and `docs/vendor-neutral-verifier-adapters.md` with GitHub, Sigstore, npm, and GitHub CLI references.
- Runtime installation, authentication automation, target initialization, target mutation, and runtime launch remain deferred.

### Offline Publisher Signature and Attestation Verification (Onboarding Batch O6)

- Added a repository-local O6 attestation catalog, Ed25519 trust-root schema, signed controlled-fixture bundle, and redacted verification state contract.
- Added `aiw onboarding attestation-plan` and `aiw onboarding attestation-verify`; verification is offline-only and fail-closed across exact artifact subject digest, signature, pinned trust root, publisher, builder, repository, commit, build type, predicate type, external parameters, and local transparency evidence.
- O6 is attestation-only: it cannot install or execute artifacts, query transparency logs, refresh trust roots, automate authentication, mutate target projects, or launch runtimes.
- Added O6 fixtures, validator, Makefile and CLI integration, source-owned synchronization mappings, and `docs/offline-attestation-verification.md` with GitHub, Sigstore, and SLSA references.

### Digest-Bound Local Runtime Execution (Onboarding Batch O5)

- Added an exact local-artifact execution catalog with SHA-256 and size binding, staging-root ownership, provenance, approval status, closed argv execution, bounded timeouts, and rollback ownership.
- Added `aiw onboarding execute-plan`, `aiw onboarding artifact-hash`, and `aiw onboarding execute`; digest mismatch, path traversal, symlinks, missing consent, missing approval reasons, platform mismatch, and unsafe command policy fail closed before command execution.
- O5 executes only an approved controlled fixture with `shell=False`, closed stdin, an empty environment, no stdout/stderr capture, one command maximum, and zero target-project mutations. Downloading, package-manager mutation, elevated commands, authentication, target initialization, and launch remain deferred.
- Added O5 schemas, policy, contract, fixtures, a 30-check validator, Makefile integration, source-owned sync mappings, and `docs/digest-bound-local-execution.md` with GitHub and npm integrity references.

### Verified Agent-Neutral Runtime Installation (Onboarding Batch O4)

- Added a provenance-aware runtime installer catalog for OpenCode, Claude Code, and Codex channels across Linux, macOS, and Windows, with official URLs, source fingerprints, platform/shell requirements, read-only verification probes, and rollback ownership.
- Added `aiw onboarding install-plan`, `aiw onboarding install-verify`, and exact-record `aiw onboarding install --yes`; planning and verification are bounded and redacted, while all current installer records remain manual-only and fail closed.
- Blocked shell-piped installers, PowerShell expression installers, network downloads, elevated commands, package-manager mutation, Docker mutation, target-project changes, and login automation under the O4 policy.
- Added O4 state/policy/catalog/contract schemas, deterministic fixtures, the 27-check master validator, Makefile gates, synchronization mappings, and `docs/verified-runtime-installation.md` with official-source references.

### Guided Agent-Neutral Onboarding (Onboarding Batch O3)

- Added `aiw onboarding plan`, `aiw onboarding apply --yes`, `aiw onboarding doctor`, and `aiw onboarding recover` for deterministic, lane-explicit first-use guidance with redacted resumable state.
- Added native, project-local, and Dev Container/Codespace lane summaries, safe runtime capability/install-channel reporting, explicit consent gating, and no-write/no-network planning output.
- O3 keeps runtime installation, provider login, target initialization, and runtime launch deferred; no platform-specific installer command or raw secret handling was introduced.
- Added O3 state/policy/contract schemas, safety fixtures, a 23-check master validator, Makefile integration, and the guided onboarding documentation.

### Resumable Agent-Neutral Onboarding (Onboarding Batch O2)

- Added a resumable, atomically persisted O2 onboarding state machine under `.aiw/onboarding-o2/` with redacted step status, structured evidence, deterministic recovery, and owned-path rollback.
- Added `aiw doctor`, `aiw agent list`, `aiw agent detect`, `aiw agent use <id|auto>`, `aiw demo`, `aiw auth status`, and `aiw recover`; explicit selection fails closed and automatic selection records deterministic precedence.
- Added the no-secret, zero-write demo and delegated authentication status boundary. O2 never installs a runtime, automates login, stores raw secrets, mutates target projects, or launches a provider-specific runtime.
- Added O2 schemas, policy, contract, fixtures, and master validation controls; synchronized the source-owned O2 contract and policy for the companion website.

### Deterministic Toolchain (Onboarding Batch O1)

- Added a source-owned deterministic toolchain manifest and policy for Git, Python, Node, npm, local dependency environments, adapter version boundaries, lockfile enforcement, and no-network check-only verification.
- Added pinned `requirements-dev.txt`, project-local AJV dependencies in `package.json`/`package-lock.json`, and replaced global `pip`/npm installation behavior in setup and validation paths with `.venv`, `npm ci`, and local binaries.
- Added `aiw toolchain-check`, `aiw validate-onboarding-o1`, `make toolchain-check`, and `make validate-onboarding-o1`; O1 fails closed on unknown versions, missing lockfiles, dependency drift, and missing local tooling.
- Updated the generated website with the O1 toolchain manifest and a deterministic-installation section on Getting Started. Runtime detection, authentication, guided setup, and neutral launch remain deferred to O2.

### Agent-Neutral Onboarding Contract (Batch O0)

- Added the provider-neutral runtime adapter schema and source-owned catalog for OpenCode, Claude Code, Codex CLI, and a generic user-managed command.
- Added the O0 onboarding contract for native, project-local, and Dev Container/Codespace lanes, no-secret demo boundaries, delegated authentication, deterministic selection, support-claim maturity, baseline metrics, and rollback.
- Added O0 validation fixtures and the `aiw validate-onboarding-o0` / `make validate-onboarding-o0` controls. Runtime installation, authentication flows, target mutation, and first-class adapter claims remain deferred to later gated batches.
- Extended generated website data with the runtime catalog and onboarding contract, and added the catalog to the website Agents page as a source-owned representation.

### Execution Contracts

- Added the versioned `ai-workflow-execution` contract family for run manifests, step executions, artifact references, gate decisions, and policy decisions.
- Added positive/negative fixtures, cross-contract relationship checks, version compatibility rules, and the `validate-contracts` developer command.

### Observable Quick Review

- Added a bounded local `quick-review` adapter that emits validated run, step, artifact, policy, gate, and terminal failure evidence without external writes.
- Added success, schema-failure, tool-failure, and retry-exhaustion fixtures plus `aiw quick-review` and `make quick-review` entry points.

### Evaluation and Mock Replay

- Added a versioned evaluation-case schema, four disposable fixture projects, ten golden cases, five adversarial cases, deterministic structure/behavior/security/traceability/replay-safety graders, and read-only saved-response replay.
- Added `make validate-evals`, `make eval-quick-review`, `aiw validate-evals`, and `aiw eval-quick-review` entry points with CI validation.

### Budgets, Retries, and Capability Policy

- Added versioned 1.1.0 run, step, and policy contract extensions for explicit run/step budgets, retry reasons, policy profiles, enforcement boundaries, and terminal budget/cancellation evidence.
- Added the bounded `quick-review-v1` budget profile, controlled retry taxonomy, enforced `quick-review-read-only-v2` capability policy, fail-closed capability-deny and approval-required scenarios, and Batch 6 control validation.
- Expanded the quick-review suite to 20 cases with budget-overrun, cancellation, capability-deny, approval-required, and retry-taxonomy adversarial coverage. Prompts are not treated as authorization for actions outside the enforceable local adapter boundary.

### Quality, Traceability, Context, and Release Gates

- Added the nine-dimension quality vector and score-independent hard blockers for security, execution contracts, critical requirement coverage, context loss, and source/website release incompatibility.
- Added end-to-end requirement traceability fixtures and checks spanning architecture, tasks, code, tests, and deployment evidence; critical requirements without complete links block release.
- Added five deterministic compression/resume, gate-pause, cross-session, and stale-artifact context-preservation cases protecting requirements, approvals, security findings, constraints, and artifact references.
- Added commit, pull-request, Dev, nightly, and release evaluation policies, plus a deterministic ReleaseManifest compatibility checker requiring matching Dev source commit and website data hash.
- Added `make validate-batch7`, `make validate-traceability`, `make test-context-preservation`, `make eval-quality-vector`, and corresponding `aiw` commands with CI and Dev synchronization gates.
- Deferred a public website freshness indicator because the implementation plan makes it conditional on explicit website product-owner approval; the machine-readable ReleaseManifest remains the freshness source.

### Operational Expansion

- Generalized metadata-only, contract-valid evidence recording to `full-pipeline` and `insights-adaptation-pipeline`, with run, step, artifact, policy, telemetry, redaction, retention, and zero-external-write controls.
- Added measured availability, correctness, and latency SLOs with error budgets, four burn-rate windows, and deployment-pause policy; local fixtures currently meet every target.
- Added model/provider compatibility fixtures with fail-closed promotion and last-known-good rollback evidence.
- Added CycloneDX 1.5 SBOM generation, two-repository lockfile integrity checks, immutable CI action pin enforcement, and an explicit advisory-database limitation.
- Added privacy-safe telemetry policies and tests for opt-out precedence, metadata allowlists, credential/email/path redaction, truncation, and 500-event retention caps.
- Added contained incident fixtures for runaway loops, prompt injection, supply-chain findings, and credential exposure; all prove quarantine/kill-switch behavior with zero external writes.
- Added `make validate-batch8`, operational subtargets, corresponding `aiw` commands, primary/Dev/nightly gates, and a dedicated pinned supply-chain workflow.
- Remediated the website Dev dependency audit by upgrading exact `next` from 16.2.9 to 16.3.1; the post-upgrade high-severity npm audit is clean.

### Skill SDK and Controlled Autonomy

- Added `aiw skill create` draft scaffolding for `SKILL.md`, skill manifests, contract-test placeholders, and eval-fixture placeholders without automatic registration or promotion.
- Added explicit, rollback-safe scaffold application that generates reviewable index, registry, and graph updates only after an approver is supplied and the full skill validator passes.
- Added governed ownership, maturity, evaluation score, security class, cost, and deprecation metadata with replacement and retention rules.
- Added sanitized feedback-to-eval ingestion with deterministic deduplication, pending-by-default status, sensitive-field rejection, and human approval before active corpus writes.
- Added bounded zero-write experiments for routing, parallel review, evaluator-optimizer, and planner-executor-critic patterns with baseline comparison, stop conditions, risk assessment, rollback, and approval evidence.
- Added recommendation-only consolidation analysis that cannot mutate the registry and requires replacements for deprecation recommendations.
- Added `make validate-batch9`, focused Make targets, corresponding `aiw` commands, schemas, fixtures, and `docs/skill-sdk-and-controlled-autonomy.md`.

### Security

- Replaced broad, non-expiring classic-token guidance with short-lived fine-grained credential guidance across setup, export, MCP, health-check, community registry, and website onboarding surfaces.
- Added `config/canonical-data-map.json` and validation coverage for canonical, generated, mirrored, and website-owned data boundaries.
- Corrected MCP documentation to reflect that the fetch server is disabled until its package and security posture are verified.

### Added

- **Canonical live website** — README now links to `https://ase-workflow.vercel.app/`.
- **MIT License** — clarified the framework's reuse terms in the root `LICENSE` file and linked it from the README.
- **`aiw uninstall <path>`** — removes AI Workflow from a project (reverses `aiw init`). Supports `--force`, `--backup`, `--dry-run`, `--clean-graph` flags. Never deletes `.env`.
- **Delegate skill (SKL-120)** — formal protocol for intra-pipeline task delegation with scoped context, success criteria, turn limits, and audit trail. Prevents ad-hoc agent-to-agent handoff sprawl.

---

## [4.0.0] — 2026-07-14

### Breaking Changes

- **Pipeline mode switch** — `full-pipeline.json` now supports `pipeline_config.pipeline_mode: "specialized_review"` (new default path) and `"legacy_dual_planner"` (v3.9.x behaviour). Set `legacy_dual_planner` to preserve previous behaviour.
- **HITL gates reduced from 18 to 4 mandatory** — `hitl_preset: "full"` restores all 18 legacy gates.

### Added

- **Phase 9 review pipeline optimization (TASK-0071–TASK-0080)** — complete overhaul of the planning-to-implementation path:
  - **TASK-0071** — 4 specialized parallel reviewers (`architecture-reviewer`, `security-reviewer`, `performance-reviewer`, `maintainability-reviewer`) replace dual-planner consensus. Reviewers run in parallel after planning; each produces typed `ReviewFinding[]` objects. Guardrail: reviewers cannot emit a replacement plan — orchestrator strips `proposed_plan` fields and logs violations.
  - **TASK-0072** — `ReviewFinding` schema (`skills/schema/review-finding.schema.json`): typed findings with `finding_id` (pattern `RVW-{REVIEWER}-{NNNN}`), `issue_fingerprint` (sha256 dedup key), severity, category, typed evidence, confidence score. `proposed_plan` field is schema-forbidden.
  - **TASK-0073** — Deterministic validation checklist engine replaces consensus scoring: 7 hard checks (fail = REJECTED) + 6 soft checks (fail = CONDITIONALLY_APPROVED). Max 3 revision cycles before HITL escalation (GATE-ESC-001).
  - **TASK-0074** — Conditional scoped debate: debate is only triggered per section when `confidence < 0.5`, ≥2 reviewers have contradictory findings, or unresolved critical findings exist. All other sessions emit `debate_skipped` event — eliminating unnecessary debate overhead.
  - **TASK-0075** — Research moved before reviewer dispatch: `phase-4b-research` triggers on planner uncertainty markers (`TBD`, `UNVERIFIED`, `ASSUMPTION`, etc.) and new external dependencies. Research appendix injected into all reviewer contexts.
  - **TASK-0076** — Implementation contract freeze (`phase-4i-contract-freeze`): generates an immutable `ImplementationContract` (UUID, SHA-256 hashes using RFC 8785 canonical form, per-section content hashes, 72h expiry, implementation rules derived from findings). Stored at `artifacts/contracts/contract-{uuid}.json`.
  - **TASK-0077** — Change request workflow (`change-request-handler`): implementation agents can submit a `ChangeRequest` against a frozen contract. Only affected streams are paused. Targeted reviewer dispatch runs for affected sections only. Approved CRs increment the contract version. Maximum 3 CRs per contract.
  - **TASK-0078** — HITL gate rationalization: 18 gates reduced to 4 mandatory + conditional set: GATE-001 (cost estimate), GATE-002 (architecture/validation, conditional on critical findings or hard check failures), GATE-003 (release readiness), GATE-004 (production deployment, non-bypassable). `hitl_preset: "full"` restores legacy 18-gate config.
  - **TASK-0079** — Section-level confidence reporting: `confidence = 1.0 - sum(penalties)` per section. Penalties: critical=0.30, high=0.15, medium=0.05, low=0.02. `plan_confidence = min(non-outlier section confidences)`. Sections < 0.7 flagged `needs_attention`; sections < 0.3 flagged as blocking.
  - **TASK-0080** — Decision log schema (`skills/schema/decision-entry.schema.json`): planner records `DecisionEntry` objects for all technology, architecture, data store, protocol, security, and deployment choices. Append-only. Entries include ≥2 options with pros/cons, rationale, evidence, and `supersedes` chain.
- **New schemas**: `review-finding.schema.json`, `decision-entry.schema.json`, `implementation-contract.schema.json`, `change-request.schema.json`, `confidence-report.schema.json`, `validation-result.schema.json`, `feature-planning-output.schema.json`, `research-appendix.schema.json`, `debate-skipped-event.schema.json`
- **New SKILL.md files**: `confidence-scorer`, `finding-aggregator`, `validation-checklist-engine`, `contract-freezer` (all deterministic, no LLM call)

### Changed

- `full-pipeline.json` bumped to **v4.0.0** with 8 new phases: `phase-4b-research`, `phase-4c-reviewer-dispatch`, `phase-4d-confidence-scoring`, `phase-4e-conditional-debate`, `phase-4f-finding-aggregation`, `phase-4g-change-requests`, `phase-4h-validation`, `phase-4i-contract-freeze`
- `phase-8-repair` and `phase-8d-defect-management` conditions fixed (`OR` → `||`)
- `review-finding.schema.json`: `reviewer_type` enum now correctly includes `architecture` and `maintainability` (was: `ux` and `clean_code`); `finding_id` pattern widened to `[A-Z]{3,6}` (was `[A-Z]{3}`)
- `implementation-contract.schema.json`: added `status`, `version`, `sections`, `expiry`, `approved_at`, `supersedes_contract_id`, `change_requests`, `implementation_rules` fields; language enum expanded to include `javascript`, `kotlin`, `swift`, `dart`, `csharp`, `cpp`

---

## [3.9.0] — 2026-07-14

### Added

- **Plan → Review → Implement enforcement** — `full-pipeline.json` now has a mandatory `human_approval` gate after `phase-5-impact` (impact analysis) and before `phase-6-execution` (code generation). Gate is `bypass_on_timeout: false` (fail-closed). CI bypass requires both `ci_mode: true` AND a valid `pre_approved_plan_ref` (sha256 signed, run-scoped, TTL 72h).
- **Dual-model planning debate** (`pipeline_config.debate_plan: true`) — two `feature-planning` instances run in parallel (Model A: Strategic Planner, Model B: Pragmatist Planner) with context isolation enforced by `orchestrator_context_isolation`. After both complete, `plan-debate` skill runs symmetric cross-review across 10 planning criteria, max 3 rounds, consensus threshold 0.80. Research escalation on per-criterion stalemate (one call per unique stale criterion). HITL gate fires when consensus not reached.
- **`plan-debate` SKILL.md** — 461-line specification with full execution logic, pass-sticky rule, early-exit on consensus, per-round 120s timeout, research queue abandonment, MERGE option (human-authored with re-entry into scoring), and CI bypass contract.
- **`phase-4-planning-b`** — second independent planning phase with Pragmatist persona and context isolation audit log.
- **`phase-4b-plan-debate`** — plan consensus phase producing `consensus_plan` artifact.

### Changed

- `full-pipeline.json` bumped to **v3.9.0**
- `parallel_groups` updated: added `["phase-4-planning", "phase-4-planning-b"]` and `["architecture-reviewer", "security-reviewer", "performance-reviewer", "maintainability-reviewer"]`



### Added

- **`aiw` CLI** — branded entry point with 18 commands (`start`, `run`, `doctor`, `validate`, `lint`, `status`, `init`, `backup`, `reset`, `sync`, `graph`, `logs`, `version`, `help`, and more). Replaces raw `make` commands with a discoverable CLI.
- **`aiw start <path>`** — run the AI Workflow while targeting a different project directory. Agents and skills load from the AI-Workflow folder; file reads/writes go to the target project.
- **`aiw init <path>`** — copy the full AI Workflow config (`opencode.json`, `.opencode/`, `.env`) into any project, making it self-contained.
- **`.nvmrc`** — pins Node.js 20 LTS for all contributors and CI.
- **`package-lock.json`** — root lockfile with 0 vulnerabilities.
- **`.github/dependabot.yml`** — weekly automated dependency updates for `github-actions` and `npm`.
- **`Production-Readiness-Checklist.md`** — 139-item, 14-category audit checklist.
- **`Production-Readiness-Action-Plan.md`** — step-by-step remediation plan for all audit findings.

### Fixed

- **`scripts/validate-skills.sh`** — syntax error on line 417 (`"else` on same line as string literal).
- **`AGENTS.md`** — all 22 pipelines now have routing entries (was 6/22 reachable).
- **`skills/schema/system-state-schema.json`** — added 10 missing pipeline names to the `pipeline_name` enum.
- **`scripts/reset.sh`** — removed `.env` deletion; tokens are always preserved on reset.
- **`docs/README.md`** — escaped placeholder link example to prevent broken-link CI failure.
- **`docs/versioning.md`** — fixed dead link to `skills/governance/versioning.md` → correct `.agents/skills/versioning/SKILL.md` path.
- **`.github/workflows/validate-skills.yml`** — added `permissions: contents: read` and pinned all action versions.
- **README, CONTRIBUTING, docs/how-to-use.md** — replaced `your-org` placeholder git URLs with `Albadry-Esmat/AI-Workflow`; updated commands to use `aiw`.
- **`.env.example`** — updated token instructions: classic PAT, no expiration.
- **`docs/github-export.md`** — removed 90-day expiry recommendation; classic PAT with no expiration is now the documented default.

---

## [3.3.1] — 2026-07-09

### Fixed

- **`opencode.json`**: Disabled `fetch` MCP server (`enabled: false`). `@modelcontextprotocol/server-fetch` does not exist on npm (404). The only similarly-named package on npm (`mcp-server-fetch@0.0.2`) is an explicitly labelled security-research canary / npx-confusion attack — must not be used. The entry is kept as a placeholder for when the official Node.js fetch server is published.

---

## [3.3.0] — 2026-07-05

### Fixed (Production-Readiness Pass — Second Round)

- **`skills/graph/skill-graph.yaml`**: Corrected 5 stale version entries — `feature-planning` 2.0.0→2.2.0, `skill-authoring` 1.1.0→1.2.0, `context-memory` 1.0.0→2.0.0, `enhancement-dashboard` 1.0.0→1.1.0, `work-item-exporter` 1.0.0→2.1.0.
- **`skills/graph/skill-graph.yaml`**: Promoted 43 skills (SKL-065 through SKL-107) from `status: draft` → `status: active`. All have complete, validated SKILL.md files and 27 are directly assigned to production agents in `opencode.json`.
- **`skills/graph/skill-graph.yaml`**: Fixed two wrong edge IDs — `SKL-029→SKL-069` corrected to `SKL-027→SKL-069` (adr-generator, not code-repair); `SKL-027→SKL-073` corrected to `SKL-026→SKL-073` (code-generator, not adr-generator). Also fixed the reverse `SKL-069→SKL-029` composition edge to `SKL-069→SKL-027`.
- **`skills/registry.json`**: Removed spurious `phase: 8` and `req_id: "N62"` fields from `realtime-system-architect` entry (not part of the registry schema).
- **`skills/registry.json`**: Fixed broken version constraint `code-generator@^1.4.0` → `code-generator@^1.1.0` (code-generator is at v1.1.0; ^1.4.0 would never resolve).
- **`skills/index.yaml`**: Fixed SKL-069 `depends_on` — replaced `SKL-029` (code-repair) with `SKL-027` (adr-generator). Fixed SKL-073 `depends_on` — replaced `SKL-027` (adr-generator) with `SKL-026` (code-generator).
- **`scripts/lib/common.sh`**: `warn()` now writes to stderr (`>&2`) — warnings no longer pollute stdout pipelines.
- **`scripts/lib/common.sh`**: `load_env()` allexport leak fixed — added `|| true` to `source` call so that `set +o allexport` is always reached even when source fails under `set -e`.
- **`scripts/health-check.sh`**: Added missing `-e` flag — changed `set -uo pipefail` to `set -euo pipefail` so errors in health check functions abort the script.
- **`scripts/setup.sh`**: Added `mkdir -p "$HOOKS_DIR"` before writing the pre-commit hook — prevents failure on repositories where `.git/hooks/` doesn't yet exist.
- **`rebuild.sh`**: Added `trap 'kill "$SERVER_PID" 2>/dev/null; exit' INT TERM` — server process is now killed on Ctrl+C or SIGTERM instead of leaking on the port.
- **`.github/workflows/validate-skills.yml`**: Check 4 `find` now includes `2>/dev/null` to suppress permission errors. Check 6 `GRAPH_NODES` extraction now includes `2>/dev/null || echo 0` fallback and a guard `GRAPH_NODES="${GRAPH_NODES:-0}"` to prevent unbound variable failures if `skill-graph.yaml` is missing.
- **`scripts/validate-skills.sh`**: Added YAML parse check 0/10 matching CI check 0/10 — local validation now runs all 10 checks (0–9) instead of 9 (1–9).
- **`scripts/cleanup-sessions.sh`**: Fixed word-splitting in display loop — changed `echo "$EXPIRED_FILES" | while read -r f` to `while IFS= read -r f; do ... done <<< "$EXPIRED_FILES"` for consistent handling of filenames with special characters.
- **`docs/models.md`**: Corrected 3 wrong agent model assignments — `analyzer` and `impact-analyzer` changed from `claude-sonnet-4.6` to `claude-haiku-4.5`; `deployer` changed from `claude-sonnet-4.6` to `claude-haiku-4.5` (matching actual `opencode.json` values).
- **`docs/skills-registry.md`**: Updated skill count from 101 to 102 in the index layer table. Fixed 11 stale `skills/<domain>/<name>.md` path references to use the correct `.agents/skills/<name>/SKILL.md` format. Updated 5 version numbers to match current skill versions. Converted two broken ADR hyperlinks (`ADR-0001`, `ADR-0002`) to plain text placeholders to prevent CI broken-link failures.
- **`docs/security.md`**: Updated Agent Permissions table — `Subagents` row split into read-only and write-enabled groups reflecting actual `opencode.json` permissions. Fixed stale skill path reference. Bumped version 1.0.0 → 1.2.0.
- **`docs/architecture.md`**: Bumped stale version header from 2.2.0 to 5.3.0; updated date to 2026-07-05.
- **`AGENTS.md`**: Added Pipeline Routing Table — maps trigger keywords to pipeline template files and entry agents. This table was previously only documented in the system prompt, leaving it undocumented at the project level.
- **`package.json`**: Added `"graph": "graphify update ."` npm script — provides `npm run graph` alias consistent with `make graph`.

---

## [3.2.0] — 2026-07-03

### Added

- **Infrastructure** — `.env.example`: Complete environment variable template with inline documentation for every variable. Resolves the critical onboarding gap where `cp .env.example .env` was documented but the file did not exist.
- **Infrastructure** — `Makefile`: Primary developer CLI entry point. Provides `make setup`, `make health`, `make validate`, `make sync`, `make graph`, `make clean`, `make reset`, `make update`, `make website`, `make sessions`, `make sessions-delete`, and `make help`.
- **Infrastructure** — `scripts/setup.sh`: Single-command project setup. Checks prerequisites, creates the project-local Python environment, installs pinned requirements and root Node dependencies from lockfiles, installs `.opencode/` packages when a package manifest exists, creates `.env` from template, creates required runtime directories, and runs health check.
- **Infrastructure** — `scripts/health-check.sh`: Environment validation script. Checks required tools, project-local dependencies, optional agent runtimes and tools, `.env` existence, optional credentials and env vars, plugin dependency state, skill count sanity, and `opencode.json` path integrity. Outputs PASS/WARN/FAIL with actionable guidance per item.
- **Infrastructure** — `scripts/sync-website-data.sh`: Automates the `website/data/` data sync. Copies `skills/`, `docs/changelog.md`, `opencode.json`, and all SKILL.md files to their `website/data/` mirror. Supports `--dry-run` and `--check` (CI mode) flags.
- **Infrastructure** — `scripts/clean.sh`: Removes build artifacts and cache files safely (website/.next/, graphify-out/cache/, dated graphify snapshots).
- **Infrastructure** — `scripts/reset.sh`: Resets workspace to clean state with confirmation prompt. Removes `.env`, session state, exports, and build artifacts. Accepts `--yes` to skip confirmation.
- **Infrastructure** — `scripts/lib/common.sh`: Shared bash utilities library. Provides color output (auto-disabled in CI/non-TTY), `ok/fail/warn/info/header/banner/step` helpers, `check_tool`, `require_tool`, `require_file`, `require_env`, `check_env`, and `load_env` functions. Sourced by all scripts.
- **Agents** — `.opencode/agent/data-engineer.md`, `api-designer.md`, `distributed-systems.md`, `cloud-platform.md`, `security-specialist.md`, `sre.md`: Created the 6 missing agent instruction files. All 19 agents now have `.opencode/agent/<name>.md` files, consistent with the convention documented in `docs/agents.md`.

### Changed

- **`package.json`**: Added `scripts` block with `npm run` aliases for all Makefile targets (`setup`, `health`, `validate`, `clean`, `reset`, `sync`, `website`, `sessions`, `sessions:delete`, `update`).
- **`rebuild.sh`**: Shebang changed from `zsh` to `bash` for cross-platform consistency. Port now reads `WEBSITE_PORT` env var (falls back to 3000). Added guard that exits with a clear message if `website/package.json` is missing. Added 30-second server readiness timeout.
- **`scripts/cleanup-sessions.sh`**: Now reads `SESSION_RETENTION_DAYS` env var as default retention window (overridable via `--days`). Sources `scripts/lib/common.sh` for consistent output. Updated header/help text.
- **`scripts/validate-skills.sh`**: Sources `scripts/lib/common.sh`. Added section numbering (`1/9` through `9/9`). Added actionable `Fix:` hint after every failure. Standardized SKIP output. Uses `find` instead of `ls` for portable directory counting.
- **`.github/workflows/validate-skills.yml`**: Added trigger on `scripts/**` path changes. Added checks 7/9 (registry.json↔skill-graph.yaml version consistency) and 8/9 (origin_metadata shape validation) — CI now runs all 9 checks matching the local validation script. Added third CI job `website-sync-check` that verifies key `website/data/` files are in sync with source. Docs link check now also covers `examples/` directory.
- **`docs/agents.md`**: Fixed stale model assignments in the JSON code block — `analyzer`, `impact-analyzer`, and `deployer` now correctly show `claude-haiku-4.5` (matching `opencode.json`). Added note that all 19 agents now have instruction files. Bumped version to 1.5.0.
- **`docs/how-to-use.md`**: Updated setup section to use `make setup`. Added Commands table. Updated debug table with new failure modes. Added env var configuration section. Bumped version to 2.3.0.
- **`README.md`**: Full rewrite. Updated skill count from 101 to 102 (SKL-001→SKL-108). Added Quick Start using `make setup`. Added Commands table. Added Configuration table. Added Troubleshooting section. Added Prerequisites table.
- **`CONTRIBUTING.md`**: Full rewrite. Setup section now uses `make setup`. Added complete step-by-step for adding skills (including registry.json, skill-graph.yaml, and sync steps). Fixed broken `.env.example` reference. Updated validation to use `make validate`. Fixed model tier documentation.

### Removed

- **`.opencode/opencode.json`**: Deleted stale duplicate of the root `opencode.json`. The opencode runtime reads from the project root. Eliminates the risk of the two copies diverging.

---

## [3.1.0] — 2026-07-03

### Added

- **TASK-0067** — `orchestrator` v2.0.0→v2.4.0: Anthropic prompt-cache breakpoint injection (Step 3b4) — marks static SKILL.md prefix with `cache_control: {type: "ephemeral", ttl: "1h"}` per invocation; 90% read-hit cost reduction. New inputs: `cache_control_strategy`, `budget_forcing_enabled`. New outputs: `prompt_cache_stats`, `externalized_artifacts`, `active_batches`, `pending_batches`.
- **TASK-0067** — `behavioral-telemetry-collector` v1.2.0→v1.3.0: `api.cache_hit` event type (9th) with `cache_creation_tokens` + `cache_read_tokens` fields; `batch.submitted` event type (10th) with `batch_id`, `batch_custom_id`, `estimated_saving_pct` fields.
- **TASK-0067** — `session-insights` v1.2.0→v1.3.0: `prompt_cache_efficiency` sub-block in `token_efficiency` — `total_cache_hits`, `total_cache_misses`, `cache_creation_tokens`, `cache_read_tokens`, `estimated_savings_pct` derived from `api.cache_hit` events.
- **TASK-0068** — `orchestrator` Step 3b5: Token budget forcing — prepends `[TOKEN BUDGET: ...]` instruction before each skill invocation (exempt: code-generator, design-system-generator, test-generator, mutation-test-generator, documentation-generator, adr-generator). `max_output_tokens` field added to orchestrator, btc, and session-insights in `index.yaml`.
- **TASK-0069** — `orchestrator` Steps 3b6–3b7: Artifact externalization — payloads > 8 000 tokens with eligible `content_type` are written to `.opencode/state/artifacts/<id>.json` and replaced in-context with a `ExternalizedPayloadStub`; estimated 60–80% context reduction for large code/doc artifacts.
- **TASK-0070** — `orchestrator` Step 3k + Step 7 batch reconciliation: Anthropic Batch API routing for 5 eligible non-blocking skills; 50% cost reduction; gate-conflict guard enforces `sync_override` when a batch-eligible skill is in a gate dependency chain.
- **TASK-0070** — `full-pipeline.json` v3.2.0→v3.3.0: `batch_policy` block (disabled by default) + `externalize_threshold: 8000` in `token_policy`.

### Changed

- `skills/graph/skill-graph.yaml` + website mirror: SKL-010 v1.2.0→v2.4.0, SKL-047 v1.1.0→v1.3.0, SKL-048 v1.1.0→v1.3.0.
- `skills/index.yaml`: orchestrator→2.4.0, behavioral-telemetry-collector→1.3.0, session-insights→1.3.0.

---

## [3.0.0] — 2026-07-02

### Added

- **TASK-0063** — New skill: `multi-agent-debate` v1.0.0 — adversarial Architect vs. Reviewer
  debate loop. Runs up to `max_rounds` critique cycles; produces a `final_architecture` artifact
  hardened by consensus, a full `debate_transcript`, and `unresolved_concerns[]` passed as
  `architecture_risks[]` to feature-planning. Enabled by `pipeline_config.debate_architecture: true`.
  Quality-scored 87/100; registered as SKL-108 in `skills/index.yaml`.
- **TASK-0064** — Durable async job registry in `orchestrator` v2.0.0 (Step 3j): every async
  skill dispatch creates a `job_registry[]` entry with idempotency key, retry policy (max 3,
  exponential backoff), and completion callbacks. Step 7 durable job reconciliation added.
  New inputs: `query_async_jobs`. New output: `job_registry[]`.
- **TASK-0065** — Pipeline warm-start from HITL gate snapshot: `orchestrator` v2.0.0 adds
  `warm_start` input with three intents (`re_run_from_snapshot`, `modify_and_continue`, `branch`).
  Content-hash guard prevents restoring a stale snapshot when inputs have changed. Snapshot
  selection menu presented at every HITL gate. New output: `warm_start_result`.
- **TASK-0066** — Token efficiency observability loop across four skills:
  `behavioral-telemetry-collector` v1.2.0 adds `skill.tokens_consumed` event type;
  `session-insights` v1.2.0 adds `token_efficiency` block to session summary;
  `enhancement-dashboard` v1.1.0 adds Token Efficiency tab (6th section);
  `adaptive-proposal-generator` v1.1.0 adds 3 new token-efficiency proposal types
  (`model_tier_downgrade`, `output_pruning_candidate`, `compression_policy_tighten`).
  `orchestrator` fires `skill.tokens_consumed` event fire-and-forget after every skill invocation.
- `full-pipeline.json` v3.1.0 → v3.2.0: optional `phase-2a-debate` phase added with conditional
  HITL gate; enabled by `pipeline_config.debate_architecture: true`.
- `docs/context-engineering.md` v3.0.0: Token Efficiency Events, Durable Job Registry, and
  Warm-Start sections added.

### Changed

- `orchestrator` SKILL.md v1.6.0 → v2.0.0: warm-start intents (Step 2), durable job registry
  (Step 3j), token event hook (Step 3c3), job reconciliation (Step 7).
- `skills/index.yaml`: `orchestrator` → 2.0.0; `behavioral-telemetry-collector` → 1.2.0;
  `session-insights` → 1.2.0; `enhancement-dashboard` → 1.1.0;
  `adaptive-proposal-generator` → 1.1.0; `multi-agent-debate` SKL-108 added.
- `skills/registry.json`: `multi-agent-debate` entry added; `realtime-system-architect` name
  field restored; `adaptive-proposal-generator` version synced to 1.1.0.

---

## [2.3.0] — 2026-07-02

### Added

- **TASK-0060** — Artifact envelope: all inter-skill data transfers now wrapped in a typed
  `Artifact` envelope (`artifact_id`, `source_skill`, `target_skill`, `content_type`,
  `payload`, `token_count`, `compressed`, `schema_version`). Enables exact per-transfer token
  accounting — foundation for Phase 7 TASK-0066 token observability.
- **TASK-0062** — Pipeline snapshot API: named snapshots automatically taken after every
  approved HITL gate. Snapshots are durable (persisted to session files) and enable
  `restore_from_snapshot` across session boundaries. Max 10 snapshots per project with LRU
  eviction. Foundation for Phase 7 TASK-0065 warm-start.
- **TASK-0061** — `work-item-exporter` v2.1.0: new `mode=webhook` for event-driven
  Jira/GitHub/Linear integration. Validates HMAC signatures (Step 13), parses events (Step 14),
  maps to sync/export operations (Step 15), dispatches automatically (Step 16). Rate limit:
  10/min. `issue_deleted` events are HITL-gated — no auto-deletion of local work items.
- **TASK-0059** — `context-memory` v2.0.0: three-tier memory model (Working / Session /
  Archival) inspired by Letta (MemGPT). Archival memory is cross-session and project-scoped.
  New inputs: `operation`, `tier`, `project_id`, `memory_blocks`, `inherit_from`,
  `clear_tier_scope`. Expected savings: ~40,000 tokens on second pipeline run for same
  project (architecture phase skipped via archival). v1.0.0 backward-compat shim included.
- `docs/context-engineering.md` v2.3.0: new sections — Artifact Envelope, Pipeline Snapshot
  API, Cross-Session Memory (Archival).

### Changed

- `orchestrator` SKILL.md v1.5.0 → v1.6.0: artifact envelope wrapping (Step 3b3), snapshot
  write after HITL approval (Step 5), `restore_from_snapshot` input, `snapshots[]` and
  `artifact_log[]` added to outputs.
- `skills/index.yaml`: `orchestrator` → 1.6.0; `context-memory` → 2.0.0;
  `work-item-exporter` → 2.1.0.

---

## [2.2.0] — 2026-06-30

### Added

- **TASK-0054** — `full-pipeline.json` v3.0.0 → v3.1.0: `design-system-generator` and
  `dependency-analyzer` merged into a single `phase-2c-design-and-graph` parallel group.
- **TASK-0055** — `orchestrator` v1.4.0 → v1.5.0: lazy SKILL.md section loading (Step 3b2)
  — only mandatory sections loaded per invocation; conditional sections loaded on demand.
- **TASK-0056** — `orchestrator`: `resume_from_phase` input + phase checkpoints written after
  each approved HITL gate.
- **TASK-0057** — `orchestrator`: invocation memoization cache (Step 3c) — SHA-256 input hash,
  50-entry LRU, Required Context invalidation.
- **TASK-0058** — `orchestrator`: `async_task_registry` — async skill dispatch registration
  and Step 7 reconciliation.
- `skills/index.yaml`: `orchestrator` → 1.5.0.

---

## [2.1.0] — 2026-06-28

### Added

- **TASK-0049** — `token_policy` block added to all 21 pipeline templates; `resumable` and
  `token_policy` properties added to `pipeline-schema.json`.
- **TASK-0050** — `work-item-exporter` pin in `full-pipeline.json` corrected: `^1.0.0` → `^2.0.0`.
- **TASK-0051+0053** — `orchestrator` v1.3.0 → v1.4.0: output-field pruning (Step 3b/b2) and
  `compress_after_handoff` (Step 3i). Expected 40–60% reduction per inter-skill handoff.
- **TASK-0052** — `opencode.json`: `analyzer`, `impact-analyzer`, `deployer` agents changed to
  `claude-haiku-4.5` for cost optimisation. Safety-critical agents (reviewer, security-specialist,
  recovery) remain on sonnet.
- `skills/index.yaml`: `orchestrator` → 1.4.0.

---

## [1.1.0] — 2026-06-28

### Added

- `feature-planning` v2.1.0: always-on Step 7c — materializes `work-items/features/FEATURE-{NNN}-{slug}/`
  folders (`request.md`, `plan.md`, `tasks.md`, `status.md`) for every requirement; rebuilds
  `work-items/indexes/features.md`; populates `work_items.items[]` in state with FEATURE entries.
- `feature_folders[]` and `feature_count` fields added to `feature-planning` output schema (required).
- Enhancement roadmap documented in `docs/enhancements/` — 3-phase plan (v1.1.0 → v2.0.0).

### Changed

- `opencode.json`: `planner` agent `edit` permission changed `deny` → `ask` to allow Step 7c file writes.
- `full-pipeline.json`: `feature-planning` minimum version pinned from `^2.0.0` → `^2.1.0`.
- `skills/index.yaml`: `feature-planning` version updated to `2.1.0`.

### Fixed

- Step 7c `file_path` in state entry corrected: now points to `request.md` (was directory path),
  preventing spurious "file missing" warnings in `work-item-exporter`.
- Step 7c `features.md` rebuild rewritten as idempotent read→merge→write: existing index rows are
  preserved and merged with new rows on every re-run; no rows are ever dropped.
- `full-pipeline.json` version pin updated so deployments always use Step 7c-capable skill.

---

## [1.0.0] — 2026-06-27

### Added

- Initial public release of the AI Workflow framework
- 101 production-ready skills across 19 domains
- 21 pipeline templates (full pipeline, pre-deploy, quick-review, and more)
- 19 specialized agents with complete instruction sets
- Complete documentation suite: architecture, governance, how-to-use, models, MCP, security, and more
- `scripts/validate-skills.sh` — validates all SKILL.md files and pipeline schemas
- GitHub Actions CI workflow for automated skill validation
- Next.js documentation website with live skill browser, pipeline viewer, and agent explorer
- `work-items/` structure for tracking features, bugs, and tasks
- `graphify` integration for codebase knowledge graph
