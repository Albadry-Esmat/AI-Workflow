<!--
Sync Impact Report
Version: 1.1.0 → 1.2.0
Modified principles: Explicit transition from planning-only to user-authorized implementation; bounded runtime tool dispatch.
Added: implementation authorization does not waive checklist, security, or external-action gates.
Source of truth: root CONSTITUTION.md remains authoritative for repository governance.
-->
# AI Workflow Spec Kit Constitution

## Core Principles

### I. Planning Before Execution
Specifications, plans, task lists, checklists, and analysis are planning artifacts, not authorization to mutate a repository, run deployment tooling, or execute a feature. A future implementation requires an explicit user decision and the repository's applicable approval gates.

### II. One Authoritative Policy Boundary
Every future execution path must resolve identity, model, capability, budget, and approval through explicit, versioned policy. Existing fail-closed model resolution, policy gateway, identity, evidence, and gate primitives are reused rather than bypassed.

### III. Evidence, Freshness, and Human Gates
Decisions must be reconstructable from stable artifacts and fresh evidence. The mandatory deployment approval gate after `phase-9-deploy` remains non-bypassable. A timeout, missing authorization, stale evidence, or unavailable verified runtime fails closed.

### IV. Least Privilege and Separation of Duties
Capabilities are scoped to the task and runtime. Read-only analysis may be automated only within an allowed runtime; mutations, secret access, infrastructure actions, merge/release decisions, and externally visible changes require the applicable explicit authorization. No secret is written to artifacts.

### V. Token and Context Efficiency With Fidelity
Context and cost reductions must be measurable, provenance-labelled, and safe. Prefer deterministic retrieval, references and hashes, deduplication, cache eligibility rules, bounded output, and protected-context preservation. Never represent estimates as billed usage or silently discard protected context.

### VI. Incremental, Runtime-Neutral Evolution
Keep the existing Node.js 20, flat-file state, skills, pipelines, and validation foundations unless a separately approved amendment changes them. New execution capabilities must use clear contracts, backwards-compatible migration, deterministic tests, and a capability-verified runtime adapter.

### VII. GitHub-Independent Operation
AI Workflow's installation, configuration, core execution, authorization, persistence, recovery, and required validation must not depend on a GitHub-hosted repository, GitHub account/API/token, GitHub Actions runner, or Marketplace Action. Product workflows must not call GitHub APIs, contain or generate GitHub Actions workflows, or trigger GitHub Actions. Mandatory checks must be locally runnable. Git-hosted distribution or optional model-provider authentication is not a runtime dependency and must not be required by product workflows.

## Operational Constraints

- Root `CONSTITUTION.md` is the repository governance source; this document governs the Spec Kit planning lifecycle and must stay aligned with it.
- Arbitrary generated project code remains outside the runtime scope. Explicitly authorized task-tool dispatch must use Feature 001's single runtime-enforced control plane; absent verified host identity, scoped grant, or effect limits, dispatch stays blocked.
- Flat-file persistence under `.opencode/state/` remains the default. A database requires a root-constitution amendment.
- `specs/TEMPLATE/` is an existing authoritative-history template and must coexist with Spec Kit feature directories; no automatic cutover is authorized.
- Planning may create and revise artifacts under `.specify/` and `specs/`. It must not modify application source code during a planning-only engagement.
- Model selection remains exact and fail-closed. Current implemented resolution is task/agent-specific declaration, then global declaration, then runtime; proposed future precedence must be introduced only through an approved, tested policy migration.

## Planning Workflow and Quality Gates

Every feature directory must contain a testable specification, constitution check, technical plan, dependency-aware task list, and a requirements checklist. Cross-feature analysis must identify duplicate authorities, missing dependencies, untraceable requirements, and any conflict with root governance. Unresolved material decisions are explicit assumptions or blockers, never silently inferred as approval.

## Governance

This constitution applies to Spec Kit artifacts in this repository. Amendments require a documented rationale, impact review of active specifications, and human approval when they alter authority, permissions, data persistence, or gates. During a planning-only engagement, `/speckit.implement` and `/speckit.converge` are prohibited. A direct user instruction can transition that engagement into implementation, but authorizes only the identified active plans and local scope; it does not satisfy reviewer-owned checklist, independent security-review, or external-action gates. For this engagement, the user directed completion of all active Spec Kit plans. Live dispatch, production trust, permission changes, provider activation, deployment, merge, and external mutation remain separately gated.

**Version**: 1.2.0 | **Ratified**: 2026-10-09 | **Last Amended**: 2026-10-17
