# Managed immutable-source broker prototype

**Version:** 1.1.0. **Started:** 3 November 2026. **Updated:** 4 November 2026, Africa/Cairo. **Status:** internal, unregistered prototype. **Completion tasks:** TASK-1030–1034. This is a scoped implementation checkpoint, not Feature 001 T035 or release acceptance.

The pinned OpenCode host can request one approved file through an external broker and receive its persisted output and runtime receipt. The repository, journal, signing material and output store remain outside its invocation capsule. Plugin absence or initialization failure does not grant repository access.

## Operation and authority

`openManagedSourceBroker` receives explicit trusted-launcher configuration and verifies protected Flow state, the task's grant and signed launcher/model-runtime/adapter evidence. The evidence binds the exact task, source revision, model, runtime, instance and host image. The module does not register a route, schedule tasks or issue grants. Its handle exposes only `call()` and is branded internally; an arbitrary callback cannot become an MCP broker.

Only `read_source` with one safe relative `path` is accepted. Before both the initial decision and the actual read, the broker checks current task state, signed host evidence, grant scope/expiry and current policy. The broker also rechecks authority before releasing newly persisted output. A revoked runtime cannot retain access merely because an earlier decision allowed the call. Current authorization is required for cached replies too.

The existing signed/protected journal records an allowed decision, exact prepared intent, single-use consumption and dispatch before the read. Output is content-addressed in a private store, then linked to an observation and exact receipt before it can be returned. A duplicate exact operation receives the verified stored result; different arguments or an unresolved invocation cannot cause another read. Failed persistence returns no source bytes. One bounded retry retains the exact signed event to repair an ordinary lost acknowledgement; it never reconstructs the event or repeats the operation.

## Source and transport limits

The source reader uses an explicit hash-pinned Git executable and immutable commit/tree/blob objects. It recomputes each object identity, traverses exact filename bytes and accepts regular files only. It ignores working-tree changes and replacement refs, disables lazy fetching, hooks and optional locks, and bounds object sizes, depth and total duration. A positive-control test confirms an ordinary missing promisor read contacts a disposable loopback endpoint while the broker does not. High-bit bytes cannot normalize into accepted Git header or mode syntax. UTF-8 BOMs and binary source bytes round-trip to the declared length and digest.

The optional internal MCP handler accepts authenticated loopback JSON POST requests, one fixed `/mcp` address, explicit supported protocol versions and a bounded body. Browser origins, batches, malformed UTF-8, oversized requests and unknown tools reject. It serializes at most eight tool calls for this job and cannot broaden authority through `_meta`. The launcher owns the listener and private session token. This is not a second task scheduler or general MCP proxy.

## Evidence and remaining work

The [checkpoint evidence](audits/completion-evidence/2026-11-03-managed-source-broker/verification.json) distinguishes component tests, actual installed-host scenarios and focused independent reviews. Actual host cases cover granted/ungranted paths with both absent and intentionally broken plugins, using a disposable loopback model and fixture trust. A separate native hardlink sentinel confirms an outside file cannot be linked into capsule state and read there.

Current full validation and subsequent preflight pass **228 component tests, seven disclosed skips and four Python tests**. The confined-host matrix again passes four scenarios plus parent after reconciliation integration. [Current reconciliation evidence](audits/completion-evidence/2026-11-04-invocation-reconciliation/verification.json) supersedes the broad-gate status of the prior checkpoint; its failed logs and [timing diagnosis](audits/completion-evidence/2026-11-03-managed-source-broker/timing-diagnosis.md) remain historical evidence. Final acceptance is still open.

The broker now uses the [protected pending-event recovery protocol](protected-journal-recovery.md). Exact signed events survive process death and matching partial appends; verified available suffixes can be restored under a kernel mutex. Thirteen focused recovery/lock tests pass, including three actual killed-writer boundaries. Recovery itself never performs a source read or grants execution permission.

The separately keyed [immutable-source outcome audit](protected-journal-recovery.md#independent-immutable-source-outcome-audit) now verifies available signed observations at their original prefix and compares saved output with approved Git object bytes. Twenty-one focused reported tests cover settlement without a second dispatch, missing evidence, exact receipt preservation and interrupted/expired audits. The audit returns metadata only; a later broker reply still requires current authorization.

Remaining acceptance work includes outcome protocols for any additional supported effects, full native/dynamic-tool/subagent/resource/alternate-configuration coverage, trusted launcher/model transport enforcement, runtime usage/budgets, Normal mode and sole Flow scheduling. Missing exact recovery bytes still fail closed. This read-only prototype does not implement mutations or approvals. Tool receipts omit unknown model usage and cannot claim zero cost or complete usage.

The real-host test uses the protected-state memory fixture with cryptographic fixture evidence. The separate DynamoDB Local API tests establish a different component boundary; combining those results does not establish a production database/host deployment. No provider credential, global host permission, route registry or production trust was activated. The historical raw CLI plugin-init write failure remains preserved. All relevant M3 tasks remain in progress or pending until their full criteria pass.
