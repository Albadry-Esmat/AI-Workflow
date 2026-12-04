# Feature 001 — managed-host confinement feasibility

**Date:** 3 November 2026. **State:** experimental local prototype; no adapter registration or route activation. **Tasks:** completion TASK-1030/TASK-1032 investigation; Feature 001 T017/T019 remain open.

## What was tested

The prototype uses a private disposable capsule with separate configuration, input and writable-state roots. The profile denies operations by default, admits explicit executable paths and one loopback provider port, and keeps real repository effects outside that writable state. The native Node test observes filesystem sentinels and server connection counts independently of returned denial text.

The installed host is OpenCode **1.18.34**, SHA-256 **7b63b34fafabded7d9231f6a9032755d0cdeaf8b9d2b70df8e25535471469eea**. Tests verify the binary hash and version; no installed configuration, permission, authentication or dependency is changed. Host fixtures copy the already-installed project plugin dependency snapshot into temporary roots. The host's dependency service checks declared/locked packages and may install when they differ; matching snapshots prevent that offline fixture from waiting on package installation. [Pinned dependency service](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/core/src/npm.ts#L136-L181).

## Observed results

The combined focused run passed **seven tests, zero failures, zero skips**: two test-runner lifecycle checks and five confinement/host checks.

| Observation | Result |
| --- | --- |
| Bounded input read and disposable state write | Allowed; parent verified the expected bytes |
| Outside read/write, input/configuration write | Denied `EPERM`; outside/configuration sentinels remained unchanged |
| Symlink and Data-volume alias to an outside file | Denied `EPERM` |
| Shell subprocess | Denied `EPERM` |
| Allowed child Node executable | Started, inherited confinement and could not write the outside sentinel |
| Declared versus second loopback port | One observed connection versus zero; second connection denied `EPERM` |
| Pinned OpenCode startup | Version reproduced inside the capsule |
| Actual native write with plugin absent | Matched writable positive control produced the disposable file; confined run reported a tool error and produced no file |
| Actual native write after plugin initialization failure | Same matched result: positive effect in the control, no effect under confinement |
| Access to a disposable sibling's environment | Unconfined positive control saw only the known test sentinel; confined query denied `EPERM` and saw no sentinel |
| Test-owned descendants retaining output handles | Terminated with their group; no delayed sentinel effect; timeout/output overflow returned typed failures |

The host wraps its file-write error as `Unknown: FileSystem.writeFile`, without preserving errno in that tool result. The fixture therefore compares the exact call ID/path with a genuine positive control differing only in the OS write rule. It does not infer an OS denial from an arbitrary error string alone.

## Review findings and corrections

The first profile's unrestricted system-query permission admitted a real confidentiality bypass. A focused reviewer reproduced it using a disposable sibling and a native constructor loaded by the already-permitted Node executable; no real user-process environment was inspected. The profile now denies general system queries, explicitly admits public `hw.*` metadata and six fixed OS/version facts, and restricts process information to self. The dedicated positive/negative regression passes. The hardware namespace admits fingerprint information and is an explicit baseline, not a claim of a minimum whitelist.

The reviewer also found that killing only a direct test child could leave descendants holding output handles. The test runner now owns a process group, terminates it on timeout/output overflow and observed root exit, and bounds stream draining only after root termination is observed. Independent correctness recheck passed both lifecycle tests. This fixture is not the production lease/process manager and does not prove escaped-session or resource-quota enforcement.

An automatic review blocked one delegated follow-up diagnostic as a possible cybersecurity risk. Work continued through public hardware/startup diagnostics and a safer static policy recheck. That static recheck found no further actionable policy issue; it did not rerun native probes or constitute independent acceptance.

## Remaining requirements

This prototype does not provide mandatory per-tool grant verification, one-time protected consumption, authenticated model/host provenance, effect/event/receipt reconciliation, mutation approval or production provider trust. All AIW runtime routes remain blocked and the reviewed adapter registry remains empty.

Writable capsule state is untrusted. Signing keys, approval authority and authoritative journals must remain outside it. The renderer constrains executable paths but does not authenticate copied dependency bytes or prevent binary-replacement races. Full descendant/resource, IPC, dynamic-MCP, cancellation/restart and alternative-configuration acceptance remains required. Existing raw CLI/plugin-init failure qualification is retained separately; these results do not erase it or close T017/T035.

The next implementation is the shared broker/interposer protocol outside the capsule, followed by the complete route and installed-host matrix. [Host completion design](../control-plane-host-design.md) records the sequence; [typed workflow bridge](../typed-workflow-bridge.md) records the planning handoff.
