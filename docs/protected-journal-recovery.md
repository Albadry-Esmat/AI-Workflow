# Protected journal recovery after process death

**Date:** 4 November 2026. **State:** implementation under verification, unregistered host prototype. **Tasks:** TASK-1033/TASK-1034. The existing reducer and protected-state provider remain the authority. Recovery never grants permission to repeat a tool operation.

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

Dispatched/uncertain effects still need independent outcome reconciliation. Restoring exact journal bytes does not prove whether an external effect happened. Normal/Flow scheduling, complete host/model transport enforcement, usage/budgets and final acceptance remain open. Pending-event storage and journal recovery have explicit size/count bounds; unavailable bytes are never fabricated.

Old directory-lock writers and new kernel-lock writers must not run together. Before upgrading a state store, stop all writers from the old version. Existing `.lock` directories cause an explicit migration error and are never automatically removed. After quiescence, the owner can remove only the identified legacy lock directories while retaining journals/grants/output. Persistent new lock files are not stale leases and must not be deleted while writers run. No existing user state is migrated by this implementation checkpoint.

The current [progress report](audits/PROJECT_COMPLETION_PROGRESS.md) records verification and unresolved timing evidence. These component and crash tests do not register a host or close independent final acceptance.
