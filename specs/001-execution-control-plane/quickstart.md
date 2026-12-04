# Local Validation Guide: Execution Control Plane

This guide describes local acceptance checks for the active Feature 001 implementation. The user has authorized local implementation work; this guide does not authorize provider activation, permission/route changes, installed-host mutation, deployment, merge, or external mutation. The current OpenCode hook is deny-only, so no successful live runtime scenario is expected yet. FR-002 read-only live dispatch is conditional compatibility and remains blocked until the exact installed host and effect limits are independently verified and accepted; explicit read-only CLI arguments are not sufficient.

## Preconditions

1. The sibling candidate remains unchanged and recoverable. Snapshot ref `codex/001-snapshot-sibling-20261017` and clean review worktree `/private/tmp/aiw-candidate-review-20261017` preserve its Git-visible state; ignored runtime/cache state remains in the untouched source worktree.
2. Canonical Feature 001 code is uncommitted in a pre-existing dirty worktree; review the exact diff and do not include unrelated user changes.
3. All fixtures use local files only and no credential, provider, deployment, merge, or external-write action.

## Validation scenarios

1. **Candidate reproducibility**: Run the selected local control-plane suites from the clean preserved candidate snapshot and record all outcomes, including nondeterminism or failures. The snapshot is preserved on `codex/001-snapshot-sibling-20261017`.
2. **Flow behavior**: Run compiler/reducer and scheduler fixtures for DAG validation, gates, dependencies, cancellation, bounded retry, interruption/restart, verified checkpoint resume, and deterministic replay. Prove a dependent node never starts early and every transition is reducer-backed.
3. **Normal behavior**: Run the persisted single-task lifecycle. Its first event must be `NORMAL_TASK_SUBMITTED`, followed by a correlated route and decision/denial event without compiling a workflow or invoking the Flow scheduler. The current route remains blocked, with no grant consumption or receipt; a successful receipt scenario is deferred until the same host interposer is independently accepted.
4. **Boundary denial**: Run route-policy, legacy-entrypoint, and OpenCode hook-handler tests, then a controlled installed-host no-effect test. Prove plugin load, deny-before-execution, and zero file/network/process effects for native, MCP, dynamic-MCP, agent-adapter, and legacy routes. Do not edit permissions or use a live mutation/provider call. If host loading/no-effect cannot be proved, keep that route blocked.
5. **Grant binding**: Run missing, malformed, forged, future/expired, stale, replayed, revoked, wrong host/identity, wrong run/task/lease/SHA/runtime/model/route/adapter, tool/path/network/effect-scope, mutation-approval, concurrent-consumption, and separation-of-duties fixtures. Invalid cases must be denied before any effect.
6. **Recovery and evidence**: Run timeout, cancellation, policy denial, adapter failure, stale evidence, retry exhaustion, checkpoint compatibility, projection, subject/freshness/content-hash, and receipt/event-link fixtures. Prove both attempts and token usage cannot be reset by a checkpoint; bind proof to the exact protected journal head, run/task/SHA, freshness, and nonce. Tests may use ephemeral keys only; production trust stays disabled.

## Required evidence

Store snapshot provenance/hashes, compiled-DAG hashes, host identity and effect observations, transition ledgers, grant/decision/consumption references, route dispositions, event-linked runtime receipts or denial events, replay/budget comparisons, and an independent security review against [security.md](security.md). Current local results are recorded in [verification.md](verification.md); unit fixtures and CLI arguments are not acceptance evidence for a live host allow path. See [verification-plan.md](verification-plan.md) for the acceptance matrix.
