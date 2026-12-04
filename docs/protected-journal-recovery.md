# Protected journal recovery after process death

**Version:** 1.1.0. **Updated:** 4 November 2026. **State:** scoped implementation verified, unregistered host prototype. **Tasks:** TASK-1033/TASK-1034. The existing reducer and protected-state provider remain the authority. Recovery never grants permission to repeat a tool operation.

## Lock ownership

The old directory mutex could survive its owner: a crash left a nonempty `.lock/pid` directory, while stale cleanup attempted `rmdir` and bypassed the deadline on failure. It could spin indefinitely. Age also cannot prove that a writer has died.

The shared `withLock` API now uses a persistent, private regular lock inode. An isolated system Python helper acquires a nonblocking kernel `flock` on a descriptor inherited from Node. The parent retains that same open file description after the helper exits. Closing the parent's descriptor, including process death, releases its reference; there is no stale-age deletion. These descriptor-sharing semantics are documented by [Apple](https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/man/man2/flock.2) and the [Python standard library](https://docs.python.org/3.11/library/fcntl.html).

The backend accepts only administrator-owned `/usr/bin/python3` with a non-writable administrator-controlled directory chain, isolated imports, Python 3.9 or newer and no inherited application environment. It executes a fixed standard-library lock operation; no project executable or PATH entry becomes a trusted backend. Every helper attempt and contention retry stays within the original finite monotonic timeout. Failed or unexpected helpers cannot authorize the callback. A timed-out, confirmed-killed attempt may be retried on the same descriptor within that budget.

Lock files are owner-only `0600`, regular, single-link files opened without following symlinks or truncation. The pathname and open descriptor must still identify the same device/inode after acquisition. The implementation never unlinks its lock file. Tests cover actual separate writers, callback failure, an old live owner that cannot be displaced, and a killed owner followed by acquisition of the same inode. Support is limited to tested local macOS/Linux locking semantics, including Linux under WSL; this is not a claim about arbitrary network filesystems or native Windows.

Supported callers use synchronous critical sections. A returned Promise retains the descriptor until settlement, but another synchronous lock request can block that same process's Promise until timeout. This interface is not a general asynchronous mutex.

Python validation packages remain optional until validation, but governed state writes now require this system locking backend. Generic setup/health can report its absence without enabling writes. No interpreter, permission or global setting is installed or changed by the lock code.

## Exact pending-event protocol

`createProtectedJournalOutbox` owns a private `0700` sibling directory named `<journal>.pending`. Before contacting the provider, it durably stages the exact signed event bytes under the event's sequence/hash. The existing protected append then commits the head/event/consumption linkage and local journal. Under the shared mutex, acknowledgement rechecks that each pending event is still represented, synchronizes journal data and its parent directory, then forgets only those exact records. One bounded exact-event retry handles an ordinary lost acknowledgement.

The pending file is data, not authorization. Recovery reads the independently verified current head and selects only the matching signed hash chain. It preserves the complete local prefix and accepts a torn tail only when its bytes exactly prefix the selected event. Available larger suffixes can be reconstructed; a missing candidate, conflicting tail, invalid signature, wrong run or absent consumption proof denies repair.

The complete proposed journal is replayed through the existing reducer and protected verification, including invocation-consumption checks, before replacement. Under the shared kernel mutex, recovery compares the original bytes again and atomically replaces only that unchanged journal. A concurrent exact repair is idempotent. A different concurrent change cannot be overwritten. Output artifacts and task effects are never executed by this protocol.

Publication uses a fully synchronized staging file and a no-replace hard link. If death occurs between linking and removing the staging name, recovery permits only that single same-inode staging alias inside its private directory. External or additional aliases remain invalid. Aliases are removed only when the corresponding event is represented by the independently verified durable journal. An uncommitted staged event remains data and is never silently appended merely because it exists.

## Recovery and migration limits

Actual test-owned writers are killed at explicit boundaries: after publishing the pending link with zero provider contact, after provider commit, and inside a torn journal append while holding the kernel mutex. The recovered reservation remains `prepared`, with `may_execute: false`; source output is absent and a broker call requires reconciliation. This is stronger than assuming a timer means an effect occurred.

Restoring exact journal bytes does not prove whether an external effect happened. The separately trusted immutable-source audit below can settle available signed read evidence. Other dispatched/uncertain effects still need their own independently verifiable outcome protocol. Normal/Flow scheduling, complete host/model transport enforcement, usage/budgets and final acceptance remain open. Pending-event storage and journal recovery have explicit size/count bounds; unavailable bytes are never fabricated.

Old directory-lock writers and new kernel-lock writers must not run together. Before upgrading a state store, stop all writers from the old version. Existing `.lock` directories cause an explicit migration error and are never automatically removed. After quiescence, the owner can remove only the identified legacy lock directories while retaining journals/grants/output. Persistent new lock files are not stale leases and must not be deleted while writers run. No existing user state is migrated by this implementation checkpoint.

## Independent immutable-source outcome audit

The internal reconciler accepts an exact recorded invocation ID and returns settlement metadata with `may_execute: false`. It exposes no host/MCP method, signing key, source content or dispatch capability. Its only supported profile is `immutable-source-read-v1`. This is automated authority separation, not a human review or Feature 001 T035 acceptance.

| Recorded state | Audit result |
| --- | --- |
| Prepared | Persist a terminal pre-dispatch abort; never dispatch |
| Dispatched/uncertain with no valid signed observation | Remain uncertain; a matching unsigned output blob is insufficient |
| Dispatched/uncertain with available signed observation | Verify its original historical admission and immutable output, then request a separate signed audit decision |
| Observed | Preserve the exact accepted outcome/output; independently verify availability/content before receipt settlement |
| Already reconciled | Resume the matching receipt; recheck output before settlement |
| Settled/aborted | Return terminal metadata; append nothing and permit no execution |

The producer observation must be a correctly signed event at its actual historical prefix of the independently verified journal. That prefix must have permitted the original transition through the same reducer. A timestamp/signature alone cannot turn an observation created after uncertainty into a valid original witness. An already accepted observation cannot be replaced by a different result. Replay retains exact verified prefix states only within that verification pass; it does not recursively revalidate every preceding audit or retain a trust cache across passes.

The audit reads the exact approved commit/path through the hash-pinned Git object reader and compares blob identity, exact bytes, byte count and digest with the private content-addressed output. This extra read verifies evidence; it does not rerun the original host or release source to it. Working-tree replacements have no authority. A failed-result witness must have its exact typed failure artifact; a failed read cannot become successful through reconciliation. Corrupt or unavailable artifacts block settlement, including after an audit was accepted but before its receipt.

The audit signer requires an explicit private Ed25519 key and a current trust record dedicated solely to purpose `reconciliation` and principal `control-plane-reconciler`. Its public-key fingerprint must differ from every event/grant producer key, even if a key is registered under another ID or PEM representation. No production trust registry or key is enrolled by this code. Independent human or organizational control of that key remains a deployment responsibility.

Unanchored producer observations and saved producer receipts additionally require explicit current producer-key policy `allow_unanchored_observation_reconciliation: true`. Revoked, disabled or compromised evidence keys fail closed. A producer's self-reported historical timestamp cannot establish that an unanchored signature predates compromise. This is a narrowly scoped reconciliation permission, not permission to execute or disclose output.

The registered reconciliation certificate binds run/task/grant/invocation, complete intent/grant/decision/dispatch subject, exact current head/status, raw producer witness and optional producer receipt, output/evidence digests and superseded audit candidates. New acceptance requires a current window of at most 60 seconds. Historical replay checks that window at the accepted signed event time. Concurrent head/state changes invalidate a fresh decision; they do not authorize execution or a lease renewal.

## Interrupted audit publication and receipt settlement

Run-event v1.2 adds `INVOCATION_RECONCILED`; explicit v1.0/v1.1 schemas remain historical readers and cannot carry this transition. The complete signed observation, optional producer receipt and independently signed certificate are embedded in the accepted event. Original output evidence stays unchanged; audit references are recorded separately. Unknown model usage remains absent, not zero. No task-success or run-reactivation event is manufactured; cancelled runs remain cancelled.

A still-current unadmitted audit retries the exact staged header/certificate. If it expired or its original head changed, a fresh certificate can explicitly supersede an independently verifiable historical candidate. The new event embeds all raw prior candidate bytes and binds their canonical digest. Historical candidate signatures, original prefix/head/status, certificate window at the claimed event time, and identical producer/invocation evidence are verified without claiming those candidates were admitted. Invalid or conflicting candidates require investigation. Supersession is bounded to depth four, four direct predecessors, sixteen total predecessors and one MiB, subject to the stricter common JSON/outbox limits.

Only after the replacement event is protected, fully represented in the local journal and synchronized under the existing mutex can exact old pending witness/audit files be retired. Nested prior candidates stay embedded and are retired once represented. A saved original producer receipt keeps its exact ID, timing, outcome and tool-only evidence. A new receipt generated after reconciliation reuses its exact pending signed header on restart. Conflicting or stale receipt headers fail closed instead of being silently discarded or rebased.

Twenty-one focused reported tests cover successful/missing/forged evidence, key separation and current trust, historical admission, prepared abort, cancellation, corruption on resume, exact live/expired/repeated-expiry audit retries and protected commit lost acknowledgements. An actual test-owned producer kills itself immediately after publishing its observation link, before contacting the provider for that observation; a fresh service settles verified evidence with one consumption and no second dispatch. Fixture authority is not production or complete arbitrary-effect acceptance.

The [invocation protocol](invocation-journal-protocol.md), [managed source broker](managed-source-broker.md) and [progress report](audits/PROJECT_COMPLETION_PROGRESS.md) record related boundaries, verification and unresolved timing evidence. These component and crash tests do not register a host or close independent final acceptance.
