# AI Workflow

**An open framework that takes ideas to production using a pipeline of specialized AI agents.**

AI Workflow provides 133 catalog entries (123 portable skills and 10 integrations), 25 configured agent roles (21 repository instruction files), and 25 pipeline templates. It routes engineering tasks through analysis, architecture, planning, implementation, review, testing, and deployment, with human-in-the-loop gates at critical checkpoints.

---

## Quick Start

```bash
# Obtain an approved local checkout or source archive from any distribution channel.
cd /path/to/AI-Workflow
./aiw setup
```

`./aiw setup` works straight from the local source directory. It checks prerequisites, installs dependencies, creates your `.env`, and adds `aiw` to your PATH. Core setup, operation, and validation do not contact a Git hosting service. Then:

```bash
# No GitHub account or token is required for local AI Workflow use.
aiw health                       # verify everything is configured
aiw start /path/to/your-project  # launch on your project
```

That's it. Type `aiw help` for the full list of available commands.

---

## Use It on Your Own Project

AI Workflow is a tool you run **on top of your existing codebase** — not inside it. After setup, point it at any project on your machine:

```bash
# Option A — run it on another project right now (no copying needed)
aiw start /path/to/your-project

# Option B — install the full workflow into another project permanently
aiw init /path/to/your-project
cd /path/to/your-project
opencode   # project skills and configured agent roles, fully self-contained
```

**Option A** keeps AI Workflow in its own folder. Your project's files are what the agents read and edit.

**Option B** copies `opencode.json`, `.opencode/` (all skills + agents), and `.env` into your project. After that it works standalone — no dependency on the AI-Workflow folder.

---

## What It Does

You describe what you want to build. The pipeline does the rest:

```
Idea → Requirements → Architecture → Plan → Code → Review → Tests → Deploy
```

Each stage is handled by a specialized agent running a defined **skill** — a structured prompt with strict input/output contracts. The orchestrator routes work, validates outputs, and pauses for your approval at HITL gates before irreversible actions.

---

## Key Numbers

| What | Count |
|------|-------|
| Portable skills | 123 |
| Integration workflows | 10 |
| Total catalog entries | 133 |
| Configured agent roles | 25 |
| Repository agent instruction files | 21 |
| Pipeline templates | 25 |

---

## Prerequisites

| Tool | Required | Purpose |
|------|----------|---------|
| Any supported agent runtime (`opencode`, `claude`, `codex`, … — see `aiw agent detect`) | **Yes** | Runs the AI agent runtime (runtime-owned; never installed by AIW) |
| [Node.js](https://nodejs.org) ≥ 20 | **Yes** | Pipeline schema validation + plugin runtime |
| [Python 3](https://python.org) ≥ 3.9 | Validation; governed state updates | Validation packages remain optional until `aiw validate`. State writers use trusted system `/usr/bin/python3` and Unix file locking on supported local macOS/Linux filesystems. Setup and generic health can still run without it; unavailable state locking blocks writes. |
| [Git](https://git-scm.com) | **Yes, ≥ 2.45.0** | Version control and managed immutable reads (`--no-lazy-fetch`) |
| [ripgrep](https://github.com/BurntSushi/ripgrep) | **Yes, ≥ 13.0.0** | Repository evidence collection for planning |
| [ajv-cli](https://github.com/ajv-validator/ajv-cli) | Optional | JSON Schema validation (auto-installed by `aiw setup`) |
| [graphify](https://graphify.ai) | Optional | Knowledge graph queries |

An LLM provider authenticated in your selected runtime (e.g. GitHub Copilot, Anthropic, OpenAI) is also required. Provider auth is runtime-owned — AIW never logs in or handles secrets.

---

## Commands

The `aiw` CLI is the primary interface. Run `aiw help` for the full list.

### Getting Started

| Command | What it does |
|---------|-------------|
| `./aiw setup` | **Start here** — install deps, create `.env`, add `aiw` to PATH |
| `aiw health` | Check tools, `.env`, and configuration — prints PASS/WARN/FAIL |
| `aiw start [path] [--for runtime\|auto]` | Resolve a runtime (OpenCode, Claude, Codex, Cursor, Copilot, Gemini, Cursor IDE, VS Code, …) and launch it — CLI direct, IDE via verified opener — never passes model flags |
| `aiw init <path> [--for ...] [--merge]` | Install the portable core + runtime projections incl. IDE (non-destructive; `--merge` adds/keeps, explains MCP conflicts, never overwrites) |
| `aiw agent list\|detect\|use\|forget\|resolve` | List, probe, select, forget, and resolve runtimes without silent fallback |
| `aiw sync-runtimes [--check] [--skills-only]` | Regenerate runtime adapters + MCP projections (opencode, .mcp.json, .cursor, .vscode) from canonical sources |

### Validation

| Command | What it does |
|---------|-------------|
| `aiw validate` / `make validate` | Run the complete local skill, contract, runtime-parity, governance, and component validation suite |
| `make preflight` | Run the repository preflight, including skill/runtime parity, component tests, documentation links, canonical JSON, and the read-only website mirror check |
| `aiw lint` | Quick YAML + schema syntax check (checks 0-1 only) |
| `aiw doctor` | Comprehensive diagnostic: health + validation + git status |

### Planning

| Command | What it does |
|---------|-------------|
| `aiw plan [request]` | Show a deterministic, side-effect-free execution plan using the default pipeline |
| `aiw plan [request] --pipeline <name>` | Plan a specific pipeline and display its phases, agents, gates, retries, and warnings |
| `aiw plan [request] --json` | Emit the execution manifest for CI, editors, or automation |
| `aiw plan [request] --dry-run` | Explicitly select the same side-effect-free planning behavior |

See [`docs/planning.md`](docs/planning.md) for the manifest contract and safety guarantees.

### Development

| Command | What it does |
|---------|-------------|
| `aiw sync` | Sync `website/data/` from source files after changing skills |
| `aiw graph` | Rebuild the knowledge graph after code changes |
| `aiw update` | Update `.opencode/` plugin dependencies |
| `aiw status` | Show project status (git, sessions, skills, environment) |

### Session Management

| Command | What it does |
|---------|-------------|
| `aiw sessions` | Show expired session files (dry-run) |
| `aiw sessions delete` | Delete expired session files |
| `aiw sessions backup` | Backup current state before cleanup |

### Maintenance

| Command | What it does |
|---------|-------------|
| `aiw clean` | Remove build artifacts and cache files (safe, reversible) |
| `aiw reset` | Reset to clean state — removes `.env`, sessions, artifacts ⚠️ |
| `aiw backup` | Backup `.opencode/state/` to `backups/` directory |

### Website

| Command | What it does |
|---------|-------------|
| `aiw website` | Build and start the website locally |
| `aiw website sync` | Sync website data without starting server |

### Info

| Command | What it does |
|---------|-------------|
| `aiw help` | Show all available commands |
| `aiw version` | Print CLI version |

> **Note:** All commands are also available via `make <command>` for backward compatibility.

---

## Configuration

All configuration lives in `.env`. Copy the template on first setup:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|----------|----------|-------------|
| `CONTEXT7_API_KEY` | No | Context7 library docs in agent context |
| `BRAVE_API_KEY` | No | Brave Search for agent web lookups |
| `VERCEL_TOKEN` | No | Vercel deployment operations |
| `WEBSITE_PORT` | No | Local website port (default: `3000`) |
| `SESSION_RETENTION_DAYS` | No | Session cleanup window in days (default: `30`) |

See `.env.example` for full documentation of every variable.

---

## How It Works

### Skills

A **skill** is a markdown file (`SKILL.md`) with 12 sections that define exactly what an agent does: its purpose, inputs, outputs, quality gates, and composition rules. Skills live in `.agents/skills/<name>/`.

```
.agents/skills/
├── requirement-analyzer/SKILL.md
├── architecture-design/SKILL.md
├── feature-planning/SKILL.md
├── clean-code-review/SKILL.md
├── security-review/SKILL.md
└── ... (123 portable skills)
```

The skill registry (`skills/index.yaml`) is the single source of truth for all skill metadata.

### Pipeline Templates

Pipelines are JSON files that define which skills run in sequence, their dependencies, and where HITL gates appear. Templates live in `skills/pipelines/`.

```
skills/pipelines/
├── full-pipeline.json        ← end-to-end: requirements → deploy
├── quick-review.json         ← code & security review only
├── architecture-only.json    ← requirements + architecture
├── pre-deploy.json           ← testing + deployment strategy
└── ... (25 total)
```

### Agents

The configuration declares 25 agent roles: one primary, 20 repository-defined subagents, and 4 runtime-provided roles. The primary agent orchestrates the subagents, routes inputs, enforces HITL gates, and assembles the final response. Agent config lives in `opencode.json`.

```
Primary agent (orchestrator)
├── analyzer          → requirement-analyzer
├── architect         → architecture-design, frontend-ux-architect, database-architect
├── planner           → feature-planning
├── builder           → code-generator, code-repair, design-system-generator, seo-optimizer
├── reviewer          → clean-code-review, security-review, + 6 governance guards
├── tester            → testing-strategy, test-generator, mutation-test-generator
├── deployer          → deployment-strategy
├── documenter        → documentation-generator
├── doc-maintainer    → doc-maintainer
├── data-engineer     → 5 data platform skills
├── api-designer      → 3 API contract skills
├── distributed-systems → 6 distributed architecture skills
├── cloud-platform    → 3 cloud infrastructure skills
├── security-specialist → 3 security depth skills
└── sre               → 5 reliability engineering skills
```

### HITL Gates

The pipeline pauses for your approval before:
- Committing to an architecture (after requirements analysis)
- Beginning code generation (after planning)
- Deploying to production (after testing)

---

## Running a Pipeline

```bash
aiw start
```

Then type any of the following inside the session:

```
analyze requirements for <your idea>
design the architecture for <system>
full pipeline — build this feature: <description>
review code in <path>
plan this feature: <description>
```

---

## Repository Structure

```
AI-Workflow/
├── aiw                        ← CLI entry point (installed to PATH by setup)
├── opencode.json              ← agent config, model assignments, MCP servers
├── .env.example               ← environment variable template (copy to .env)
├── Makefile                   ← make targets (backward compat with aiw CLI)
├── .agents/
│   └── skills/                ← 123 canonical SKILL.md files (portable Agent Skills)
├── .claude/
│   └── skills/                ← generated symlinks → .agents/skills/* (Claude Code adapter; see `aiw sync-runtimes`)
├── .opencode/
│   └── agent/                 ← per-agent instruction files (21 repository instruction files)
├── skills/
│   ├── index.yaml             ← skill registry (single source of truth)
│   ├── registry.json          ← machine-readable runtime registry
│   ├── pipelines/             ← generated pipeline template JSON files
│   ├── graph/skill-graph.yaml ← generated skill graph
│   └── schema/                ← JSON schemas for pipelines and registry
├── scripts/
│   ├── setup.sh               ← one-command setup (optional Python validation packages)
│   ├── health-check.sh        ← environment validation
│   ├── validate-skills.sh     ← 11-check skill validation suite
│   ├── validate-runtime-parity.sh ← P0 runtime-neutral parity gates
│   ├── sync-runtimes.sh       ← runtime adapter sync (`.claude/skills` links; `--check` for CI)
│   ├── sync-website-data.sh   ← sync website/data/ from source
│   ├── clean.sh               ← remove build artifacts
│   ├── reset.sh               ← reset to clean state
│   ├── cleanup-sessions.sh    ← prune expired session files
│   └── lib/common.sh          ← shared bash utilities
├── docs/                      ← system documentation (52 files)
├── examples/                  ← starter files for new projects
├── work-items/                ← task/feature/bug tracking templates
└── exports/                   ← work item export output
```

---

## Validating Skills

Before committing new or modified skills:

```bash
aiw validate
```

Expected output: `All checks passed — N passed, 0 failed`. All 11 checks must pass.

For a quick syntax check only:

```bash
aiw lint
```

---

## Troubleshooting

### `aiw: command not found`
Run `make install-cli` to symlink the CLI to `/usr/local/bin/`, or use `./aiw` directly from the project root.

### `opencode: command not found`
Install opencode from [opencode.ai](https://opencode.ai).

### `ajv: command not found` during validation
Run: `npm install -g ajv-cli ajv-formats` (or just re-run `aiw setup`).

### `Skill count mismatch` in validation
Every SKILL.md directory under `.agents/skills/` must have a corresponding `- id:` entry in `skills/index.yaml`. Run `aiw validate` for the specific skill that is missing.

### `.opencode/node_modules missing`
Run: `aiw update`.

### Website won't start (`website/package.json not found`)
The `website/data/` directory is a local generated content mirror. AI Workflow does not fetch or publish it to an external repository. The separate website application can be developed only when its source is independently available on the local machine.

To update the data mirror after changing skills or pipelines:
```bash
aiw sync   # updates website/data/ in this repo
```

The live site is at **https://ase-workflow.vercel.app/**.

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full guide on adding skills, pipeline templates, and agents.

---

## Documentation

Full system documentation lives in [`docs/`](docs/):

| File | What it covers |
|------|---------------|
| `docs/system-overview.md` | Goals, scope, key concepts |
| `docs/architecture.md` | Component model and data flow |
| `docs/governance.md` | Approval gates and quality rules |
| `docs/agents.md` | Configured agent roles and repository instruction files |
| `docs/workflows.md` | End-to-end pipeline execution |
| `docs/how-to-use.md` | Step-by-step guides for developers and agents |
| `docs/changelog.md` | Version history |

---

## License

AI Workflow is licensed under the [MIT License](LICENSE).
