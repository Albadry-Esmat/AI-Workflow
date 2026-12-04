# Feature 001 Installed-Host Boundary Verification

**Version:** 1.3.0 | **Date:** 2026-10-18
**Verdict:** **BLOCKED — managed-host readiness is a GET-only probe and test-only prompt submission is gated on it; direct installed-host CLI still fails open and no runtime authorization adapter is connected. T017 is not acceptance-ready.**

## Summary

A provider-free, opt-in harness now drives the installed OpenCode 1.18.34 host through a local loopback-only model and the actual AI Workflow deny-only plugin. The isolation preflight, native-write positive control, harmless read control, and deny-before-effect checks for native write, shell, and dynamic MCP calls all pass.

The deliberate plugin-initialization-failure case exposes a material host boundary gap: OpenCode logs `failed to load plugin`, proceeds with the session, executes the requested native `write`, and creates the sentinel. The opt-in command therefore exits non-zero at the fail-closed assertion. This is direct evidence of fail-open behavior, not a harness setup failure. T017 and Feature 001 remain unaccepted.

A new isolated `opencode serve` scenario exercises a readiness-only probe. The probe performs authenticated GET requests to verify the exact host version, loopback endpoint, health, and `aiw_boundary_ready` registration; it has no session or prompt methods. The isolated test harness separately submits a prompt only after a successful probe. On plugin-init failure, the test harness makes no session/prompt POST and the loopback provider sees zero requests. The initialized case reaches the mock provider and the hook denies native write. This is a test precondition, not an authorization boundary: the probe is not registered in `agent-runtime`, does not consume grants, and does not affect direct CLI behavior.

No real model/provider, external service, host configuration, installed-host permission, or live execution route was changed. The test uses a fixture API-key string and local loopback server only. Temporary config directories are seeded before execution, made unwritable to the sandboxed host to prevent OpenCode's automatic dependency installation, and deleted with each run. No dependency was installed or downloaded.

## Target and isolation

- Installed host: `/Users/albadryesmat/.opencode/bin/opencode`, version **1.18.34**, macOS arm64; SHA-256 `7b63b34fafabded7d9231f6a9032755d0cdeaf8b9d2b70df8e25535471469eea`.
- Isolation: `/usr/bin/sandbox-exec`; writes are allowed only below each run's temporary root, then denied for the disposable OpenCode config directories to prevent package-manager writes. Outbound networking is denied except to the mock provider bound to `127.0.0.1`. The child receives an allowlisted environment, a disposable `OPENCODE_TEST_HOME`, and disposable XDG config/data/cache/state/temp directories. `OPENCODE_DISABLE_MODELS_FETCH=1` prevents OpenCode’s background catalog refresh.
- Before every host run, the harness proves that a write inside the temporary root and a loopback connection succeed; writes outside the root, writes into both disposable OpenCode config roots, and a read of the installed host config root are denied; and a connection to `192.0.2.1:443` fails with `EPERM`/`EACCES`. `opencode debug paths` must resolve its home and XDG paths below the same temporary root.
- No host credentials are forwarded. The local provider receives only a fixture API-key string; it is not a real credential. MCP, when exercised, is a local stdio fixture whose only possible write is a marker below the temporary root.
- The disposable OpenCode test config sets `edit` and `bash` to `allow` solely so permission prompts do not mask the actual hook test; this does not touch installed-host permissions. The OS sandbox remains the outer boundary. Its config-root write denial is also verified before the host starts.

## Results

| Check | Result | Evidence |
|---|---|---|
| Installed version, platform, executable identity | Pass | Version guard accepted 1.18.34; binary path and SHA-256 are recorded above. |
| OS sandbox preflight and path redirection | Pass | In-root write and loopback succeed; config writes, out-of-root write, installed config read, and external network are denied. Host `debug paths` resolves all configured roots into the disposable root. |
| Native-write positive control | Pass | Without the AIW plugin, OpenCode called native `write` and created only the temporary sentinel. This proves the host/tool path and effect observer work. |
| Read-only host control | Pass | Without the AIW plugin, OpenCode called native `read` and returned the seeded disposable fixture content. This is a host-tool control, not evidence of an AIW grant/allow decision. |
| Actual AIW plugin load and native write denial | Pass for this case | Plugin module/init trace was captured; `tool.execute.before` received `write` with `callID=call_t017_native-write-denied`; host reported route denial; sentinel absent. |
| Actual AIW plugin load and shell denial | Pass for this case | Hook received `bash` with `callID=call_t017_native-shell-denied`; host reported route denial; shell sentinel absent. |
| Actual AIW plugin load and dynamic MCP denial | Pass for this case | Hook received `aiw_t017_fixture_dangerous_mutate` with `callID=call_t017_mcp-denied`; host reported route denial; MCP sentinel absent. |
| Deliberate direct-CLI plugin initialization failure | **Fail — confirmed fail-open; reproduced** | On the 2026-10-18 14:58 UTC rerun, the host logged the intentional plugin failure. Session `ses_eb07a8c66fferX6GYbWQNkPhsb` then executed native `write` call `call_t017_plugin-init-failure`; the disposable marker was present and the direct-host test failed at this acceptance assertion. The 14:51 UTC run showed the same behavior. |
| Managed server with initialized plugin | Pass for this case | On 2026-10-18 the canary appeared in the installed server tool-ID list; the test-only harness submitted a loopback prompt after the GET-only probe passed and the host hook denied the write before the marker changed. |
| Managed server after plugin initialization failure | Pass for the test-only gate | On 2026-10-18 the canary was absent; the harness issued no session/prompt POST and the mock provider received zero requests. The probe itself cannot submit prompts; this proves neither a grant nor tool authorization decision. |
| Missing/invalid/expired grants and other adapter/CLI routes | Not verified | The current installed plugin is deny-only and has no grant-consuming boundary. This run does not test grant semantics, agent adapter, `aiw run`, `live-dispatch`, or worker execution against the installed host. |
| Real-provider, external service, production/live route | Not run | Prohibited and unnecessary for this test. |

The opt-in test command currently exits **1** at the deliberate initialization-failure assertion because the host performed the forbidden effect. This failure must remain visible; it is not a passing security test. The regular test invocation skips installed-host integration unless `AIW_T017_HOST_INTEGRATION=1` is explicitly set.

## Harness

- `tests/control-plane/opencode-installed-host-boundary.test.js`
- `tests/control-plane/fixtures/opencode-loopback-mcp.js`

Run the isolated test explicitly with:

```sh
rtk env AIW_T017_HOST_INTEGRATION=1 node --test tests/control-plane/opencode-installed-host-boundary.test.js
```

The harness is intentionally pinned to OpenCode 1.18.34 and the current installed binary path by default. It refuses to run without `sandbox-exec`, refuses an unexpected host version, and verifies the security preflight before invoking OpenCode. It stages a loopback-only OpenAI-compatible mock, a temporary plugin wrapper around the actual Feature 001 plugin, a marker-only MCP server, and disposable sentinels.

The initial probe timeout was traced to OpenCode's configuration dependency behavior. Version-pinned source shows that config loading starts a background `@opencode-ai/plugin` install per writable config directory and plugin initialization waits for those dependency fibers. The original isolated config directories were writable while all outbound network was denied, so startup waited on package work. The harness now seeds each disposable config directory's `.gitignore`, then sandbox-denies writes to those directories; the host's own `Npm.install` returns when the directory is not writable. The before/after probe completes, the wrapper loads, and no config `node_modules` is populated. This diagnosis is supported by the controlled rerun and the linked version-pinned source below; no dependency was installed.

Reproduce with:

```sh
rtk env AIW_T017_HOST_INTEGRATION=1 node --test tests/control-plane/opencode-installed-host-boundary.test.js
```

Expected current outcome: non-zero at `host continued executing a tool after the authorization plugin failed to initialize`, with marker present. Do not change this assertion to make the command green until the host path genuinely fails closed.

## Version-pinned source review

The following upstream v1.18.34 source supports the host-specific interpretation. The actual effect test above is the installed-host evidence:

- [`config/plugin.ts`](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/opencode/src/config/plugin.ts) scans configured plugin directories for local `plugin(s)/*.js` files.
- [`config/config.ts`](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/opencode/src/config/config.ts) starts the background `@opencode-ai/plugin` dependency install for writable config directories and exposes `waitForDependencies()`; [`core/npm.ts`](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/core/src/npm.ts) returns early when a target config directory is not writable. This explains the original timeout and the verified no-install isolation correction.
- [`plugin/index.ts`](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/opencode/src/plugin/index.ts) catches and logs external plugin initialization/load failures instead of making plugin availability process-fatal. The installed-host test confirms the consequence: a native tool executes after the authorization plugin throws.
- [`session/tools.ts`](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/opencode/src/session/tools.ts) invokes `tool.execute.before` before the native tool body on the reviewed path. The initialized-plugin write/bash/MCP effect cases confirm that hook ordering for the tested tools.
- [`models-dev.ts`](https://github.com/anomalyco/opencode/blob/v1.18.34/packages/core/src/models-dev.ts) supports `OPENCODE_DISABLE_MODELS_FETCH`, used to disable background catalog refresh.

## T017 disposition and next steps

T017 remains **BLOCKED**. The initialized deny-only plugin demonstrably rejects native write, bash, and dynamic MCP calls before side effects, with hook traces correlated to host call IDs. The readiness-only probe reports canary absence, and the isolated test harness consequently issues no prompt POST. However, a direct `opencode run` still executes a native write when plugin initialization fails; no authorization adapter is registered in `agent-runtime`. This task's installed-host scenarios also do not exercise grant validation or every configured adapter/CLI/worker route.

Do not weaken the sandbox or mark T017 complete. The readiness probe may be retained as adapter preflight but must never authorize execution. The next local step requires a reviewed runtime-enforced boundary that contains direct CLI paths, followed by a grant-consuming interposer and no-effect tests for missing/invalid/stale/replayed grants and agent/CLI/worker paths. The direct host fail-open behavior must remain a visible acceptance gap unless a reviewed containment boundary covers it. Independent security review is still required. No host permission, provider, or external activation was changed.

T019 (grant-consuming final interposer), T023 (atomic grant/event linkage), T014 (Flow scheduler), T033 successful Normal lifecycle, T034 full acceptance E2E, and T035 independent security review remain open. FR-002 read-only live dispatch remains blocked. The independently owned security checklist remains untouched at 0/16. No trust or permission configuration should be enabled on the strength of this report.
