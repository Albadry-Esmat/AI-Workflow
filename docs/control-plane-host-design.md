# Host boundary completion design

**Version:** 1.1.0. **Started:** 3 November 2026. **Updated:** 4 November 2026. **State:** selected prototype under implementation; not accepted host evidence or activation authorization. **Tasks:** completion TASK-1030–1036 and Feature 001 T017/T019/T023. **Requirements:** 001 FR-002–FR-006, FR-009, FR-011–FR-012.

## Diagnosis

The existing plugin is an additional denial hook, not a mandatory authorization boundary. The installed-host test recorded a native write after OpenCode 1.18.34 plugin initialization failed. The pinned upstream loader catches initialization errors and continues. This agrees with the local observation; a readiness canary cannot repair the direct execution path. [Pinned plugin loader](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/opencode/src/plugin/index.ts#L203-L224).

The host also has separate native/MCP tool wrapping and permission handling. The implementation must cover those actual paths and subagent/dynamic-tool surfaces. Current online documentation includes newer behavior, so the acceptance target remains the installed binary and exact reviewed version, not an inference from current docs. [Pinned tool resolution](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/opencode/src/session/tools.ts), [permission documentation](https://docs.opencode.ai/docs/permissions/).

## Alternatives and proposed choice

The [3 November feasibility record](audits/FEATURE_001_CONFINEMENT_FEASIBILITY_2026-11-03.md) now demonstrates native confinement and matched OpenCode absent/broken-plugin write controls. It also records the system-query confidentiality finding and correction. This narrows the feasibility risk; final tool mediation and acceptance remain open.

| Approach | Useful property | Why it cannot alone close acceptance |
| --- | --- | --- |
| Existing hook plus readiness canary | Detects registration and denies tested calls while loaded | Initialization failure is already proven permissive; registration is not a grant |
| Native permission configuration | Can disable native tools without depending on the custom hook | Configuration is not the required grant/decision/receipt interposer |
| Managed constrained host with broker-mediated tools | Separates untrusted task work from signing state and repository effects | Must prove actual filesystem/process/network containment, authenticated mediation and crash recovery |
| Host/core change with mandatory final-tool mediation | Could make the authorization seam intrinsic to execution | Requires a pinned build, reproducibility and a full independent acceptance matrix; installing a newer version alone is insufficient |

Prototype the managed constrained host first. Keep the current routes blocked throughout the prototype. If it cannot enforce the complete effect boundary, adopt a reviewed host/core change rather than accepting a partial boundary.

## Proposed responsibilities

The existing dispatcher remains the sole scheduling owner. The existing broker verifies exact grants and task identity. The existing reducer/journal remains the run authority. Add host-adapter/confinement components at those existing seams; do not create a second scheduler, grant issuer or event store.

An invocation capsule separates immutable configuration and bounded input snapshots from disposable host state. The host receives neither signing keys, approval-provider authority nor the protected state store. Its native tools, subagent spawning, arbitrary MCP discovery and configuration loading are denied by default. Repository effects occur only through the broker's constrained operation interface. A host-side proxy carries data and has no independent authority to broaden scope.

The final broker boundary must derive the operation from the actual tool name and arguments, normalize paths immediately before use, reject unknown effects and verify the current grant, lease, identity, revision, exact model/runtime, expiry, gate and operation scope. A boolean from the prompt, plugin registration, caller adapter or inferred read-only intent is never sufficient. Alternate configuration, runtime restart and dynamic tools must not create another execution seam.

Operating-system confinement is defense in depth and must actually deny direct repository writes, ungranted reads, sensitive configuration access, process escapes and unapproved network destinations. It must survive a missing/broken plugin. A profile that permits the whole repository or arbitrary subprocess/network access does not satisfy path/effect limits. Unsupported platform or unavailable confinement denies managed execution; it does not fall back silently.

Provider authentication is a separate design constraint: preserve runtime-owned authentication and do not pass provider keys into prompts, tools or AIW state. First prove local acceptance using a disposable loopback provider. Before any real provider path is considered supported, prove that its authentication/transport seam does not expose credentials to task tools or require weakening the effect boundary. Fixture attestations are never production trust.

## Durable invocation protocol

1. Replay and verify authoritative task/run state, journal head and applicable approval evidence. Reserve bounded attempts/usage through the shared state contract.
2. Under protected one-time state, bind the exact invocation digest, grant and expected journal head. Persist the authorization intent/consumption lineage before effects.
3. Evaluate capability and policy using the actual normalized operation. A denial records a decision and performs no effect. Denied decisions cannot enter the producer set as completed or failed work.
4. Execute the operation through the reviewed adapter. Attach independently observed output/effect evidence and authenticated usage provenance to its receipt.
5. Persist the matching receipt and event/head transition before reporting success. Replay verifies exact receipt, grant, decision, identity and source bindings.
6. A lost acknowledgement is reconciled by immutable invocation identity. A crash after a possible effect enters an explicit uncertain/reconciliation state; never blindly repeat that effect.

Flat-file compatibility remains required. Separate file writes are not an atomic external transaction. Select a concrete local protocol with demonstrable concurrency/crash guarantees before registering the adapter; reuse the existing protected-state interfaces rather than claiming a lock alone solves remote effects.

The [invocation journal component protocol](invocation-journal-protocol.md) implements exact intent binding and prepared/dispatched/aborted/uncertain/observed/settled transitions in the existing reducer. Protected reservation and replay verification couple head/event/consumption. The [managed source prototype](managed-source-broker.md) connects one immutable read to confined OpenCode MCP calls and persists observation/receipt before returning content. [Pending-event recovery and independent read audit](protected-journal-recovery.md) restore exact verified data and settle available signed immutable-source observations against approved Git bytes, without repeating the host operation. Actual local API and host checks use separate fixtures, not an activated production provider. Outcome protocols for other supported effects and the complete effect/transport matrix remain open; no host is registered.

## Acceptance sequence

- Prove confinement independently with real sentinels: allowed bounded input, denied outside read/write, symlink traversal, subprocess, network and configuration escape. Observe effects outside the host's returned text.
- Run the pinned installed host with plugin present, absent and initialization broken. Unknown/native/MCP/subagent calls remain blocked; no alternate configuration bypass is permitted.
- Prove one meaningful authorized operation through the final tool boundary, then wrong identity/model/runtime/revision/path/tool, expired/replayed grant and revoked/missing approval denial.
- Exercise two processes racing for one grant and injected failure before consumption, after consumption, after effect and before/after receipt append. Verify restart and reconciliation.
- Route supported AIW entrypoints through that accepted seam; keep other routes explicitly blocked or unmanaged. Do not reopen the legacy fan-out engine.
- Complete Normal and Flow lifecycles, then efficiency and operations integrations, using these actual receipts and shared state.
- Freeze a reproducible candidate, execute the complete quickstart/boundary matrix and obtain the required independent security review. Only then promote the supported route registration.

This document records the next engineering work. It does not mark T017/T019/T023, TASK-1030 or independent acceptance complete.
