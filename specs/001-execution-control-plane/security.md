# Security and Capability Readiness: Execution Control Plane

**Status:** Local implementation baseline with acceptance blockers. Canonical route entrypoints and the OpenCode hook deny ungoverned work in handler/entrypoint tests; this document is not proof that the hook was loaded by a live host or that any allow path is safe.

## Trust boundaries and threats

| ID | Boundary / threat | Required control and evidence |
|---|---|---|
| TM-001 | Untrusted pipeline/task input attempts to create an unauthorized transition | Schema validation, DAG compilation, explicit transition table, rejection event with input hash. |
| TM-002 | Agent/runtime impersonation or grant replay | Bind a single-use grant to task, identity, SHA, model/runtime, scope and expiry; record consumed-grant evidence. |
| TM-003 | Adapter attempts a tool/path outside task scope | Broker evaluates capability before dispatch; denial trace contains reason but no secret. |
| TM-004 | Producer reviews or gates its own work | Principal-based separation-of-duties validation before consumption; independent-review evidence. |
| TM-005 | Tampered, stale, or incomplete evidence permits advancement | Append-only event/evidence references, freshness and subject checks, replayable reducer, fail-closed on parse/store errors. |
| TM-006 | Retry/recovery bypasses budgets or approval | Bound retries, preserved execution identity/budget, recovery classification, and escalation on exhaustion. |

## Capability matrix

| Principal/component | Default authority | Explicitly denied or constrained | Required evidence |
|---|---|---|---|
| Orchestrator | Compile, schedule, request dispatch | Cannot self-grant privileged capability or act as independent reviewer/gatekeeper | Run/task identity and route decision |
| Capability broker | Verify a valid grant against policy | Cannot authenticate a human, expand scope, or silently fall back | Capability decision and consumed-grant reference |
| Runtime adapter | Execute only the grant-bound operation | No raw secret handling; unknown capability, unavailable runtime or unsupported tool fails closed | Adapter ID, availability, receipt/trace |
| Worker agent | Lease-bound task work | Delegation depth, paths, tools, model and expiry are bounded | Lease, identity lineage and receipt |
| Reviewer / gatekeeper | Independent review or gate decision | Cannot be producer-equivalent; no self-approval | Principal-based SoD and fresh review/gate record |
| Human approver | Supplies applicable governed decision | `--yes`/intent text alone is insufficient; authenticated production minting is currently absent | Bound, unexpired decision or explicit block |

## Existing controls reused

- `config/policy-gateway.yaml`: deny by default; only read/grep/glob/plan are baseline allowed; privileged tools require single-use scoped approval.
- `config/agent-runtime-policy.json`: no AIW-held secrets, external writes default false, unknown capabilities fail closed, runtime installation requires explicit consent.
- Existing execution kernel: identity, trace, checkpoint, evidence freshness, retry bounds and separation-of-duties primitives.

## Observed runtime-route bypass review

The following routes were inspected in the canonical checkout. “Unmanaged” means a route does not acquire Feature 001 authority; it does not mean the route is safely sandboxed. Privileged work must not be described as governed through these routes until each disposition is enforced at its final tool boundary.

| Route | Current observed path | Current disposition | Remaining proof |
|---|---|---|---|
| `aiw start` | Direct launch is rejected by `scripts/control-plane/route-policy.js`; explicit `AIW_EXEC_DRY_RUN` remains a no-launch path. | Blocked for real launches. | Verify the block against all runtime-catalog choices and preserve the dry-run-only selection tests. |
| `aiw run` / legacy adapters | `scripts/aiw-run.js` checks its per-adapter route before model or adapter contact. | Blocked; deterministic legacy plans are not Feature 001 grants/receipts. | Future governed dispatch must use the shared reducer and host interposer. |
| Worker orchestration | `scripts/orchestrate-workers.js` checks the route before model resolution, checkpoint, or adapter start. | Blocked before fan-out. | Implement Flow scheduling through the reducer; do not revive this fan-out as a second engine. |
| Live dispatch / native review | Both scripts check route disposition before starting a runtime process. | Blocked before CLI spawn. | Add host-bound allow/deny integration and receipt/event linkage before any route is governed. |
| OpenCode native tools and MCP tools | `.opencode/plugins/feature-001-boundary.js` throws from `tool.execute.before` for each native tool and unknown/dynamic MCP tools; the permission configuration was not changed. | Deny-only hook. The handler test passes, but live OpenCode loading and non-OpenCode host behavior are unverified. | Verify in the installed host; add trusted grant/decision/receipt bridge and OS effect limits before allowing any invocation. |
| Other installed CLI adapters / direct invocation | AI Workflow catalog entrypoints are dispositioned and blocked; a user can still launch a runtime outside AI Workflow. | Outside this repository's enforcement scope. | Do not claim those standalone processes are governed; an OS/host-level enforcement strategy and external review are required. |

The machine-readable inventory is `config/execution-contracts/control-plane/routes.json`. Every configured MCP server has a route; tool names are runtime-discovered, so `mcp-default-route` blocks any name not explicitly classified. Current OpenCode documents describe `allow` as execution without approval and provide a pre-execution tool hook; those docs support the design choice, not evidence that this project’s installed runtime loaded the hook: [permissions](https://docs.opencode.ai/docs/permissions/) and [plugins](https://docs.opencode.ai/docs/plugins/).

This inventory is a review artifact, not the machine-readable route registry or host-bound deny-path evidence required by T007/T017/T020–T022.

## Security acceptance gates

Before any adapter can be allowed to execute, the implementation must produce a feature-specific STRIDE review covering every control-plane component, a tested capability contract, live host deny-path evidence for TM-001 through TM-006, OS effect limits, and an independent security review. The current fail-closed route checks are containment, not acceptance evidence for a working allow path. Missing or unverified evidence blocks activation rather than creating a fallback.
