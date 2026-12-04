# Runtime discovery checks

**Version:** 1.0.1 | **Last updated:** 2026-12-04

## Current OpenCode CLI evidence (2026-12-04)

The installed OpenCode CLI reports version `2.3.0`. Its public `opencode debug --help`
lists `agents`, `config`, `heap-dump`, and `paths`; it has no `debug skill` subcommand.
Running `opencode debug skill --print-logs` therefore returns an unknown-subcommand
error. It is not a supported skill-discovery API and must not be treated as one.

The parity test now uses the supported `opencode debug agents --standalone` command to
verify that the project configuration loads expected agent roles. It records the
supported debug command set and reports that skill discovery is not exposed by this
CLI. It deliberately does **not** claim a live skill invocation or runtime skill-list
verification.

Skill inventory parity remains deterministically checked from the canonical
`skills/index.yaml`, `skills/integrations.json`, `.agents/skills/`, `opencode.json`,
runtime adapter projections, and the project catalog validator. A future OpenCode
release that exposes a documented skill-listing command may add a separate, version-aware
live probe. The older changelog entry describing `opencode debug skill` is historical
and is superseded by this current evidence.

See [agent definitions](agents.md) for the role-count basis and
[deterministic toolchain](deterministic-toolchain.md) for runtime/prerequisite
separation. The local validation/CI boundary is described in
[deployment](deployment.md).
