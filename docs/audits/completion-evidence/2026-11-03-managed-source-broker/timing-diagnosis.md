# Current verification failure: long elapsed gaps

**Updated:** 4 November 2026, Africa/Cairo. **State:** unresolved; no release waiver. Source publication is not ready.

The current checkpoint has focused successes, but broad validation and final preflight failed. The observed timing gaps have appeared in different tests, including pre-existing invocation/runtime/adapter fixtures. They are not proof of a particular operating-system cause.

| Run | Result | Observation |
| --- | --- | --- |
| Initial focused broker/source/MCP | 16 passed, zero failed | Before only the two final fixture command-limit changes |
| Actual confined host | Five reported tests passed | Four granted/denied × absent/broken-plugin scenarios and parent |
| Restricted-PATH full validation | 194 passed, one failed, seven skipped | My command omitted `rg`; repository evidence search could not start |
| Normal-PATH full validation | 192 passed, three failed, seven skipped | Child/readiness timeout and stale signed event after a long elapsed gap |
| Exact failing broker case alone | One passed | Unchanged case completed in approximately 2.4 seconds for the process |
| Final-fixture preflight | 191 passed, four failed, seven skipped | Invocation lease/child timeout, fixture grant expiry, runtime writer lock timeout and source deadline; later preflight stages did not run |
| Final independent focused run | 14 passed, two failed | Approximately 902-second intervals caused expired-attestation rejection and promisor-control process timeout |

Private Node preload traces logged only the disposable test process's own Git and file-sync call timings, with no system queries, environment inspection or secret values. One `fsyncSync` interval recorded **900,535 ms**; a separate fixture `execFileSync` interval recorded **710,313 ms**. Other calls in those traces completed in milliseconds. These are process-recorded elapsed intervals, not an established diagnosis of disk, sleep or host scheduling behavior. Keeping the test process temporarily awake did not eliminate failures.

The broker correctly withheld output or rejected expired authority when the elapsed gap crossed its security windows. Those deadlines were not weakened. Test Git setup calls, previously without explicit bounds, now specify a five-second timeout, SIGKILL and a one-MiB output bound. This improves fixture containment but has not restored the broad gates.

An asynchronous question asks whether the Mac is sleeping or being closed during checks. No response has been assumed. Further investigation should distinguish host interruption, clock behavior, filesystem delay and concurrent workload using bounded private fixtures. Repeated identical broad runs without new evidence are not a remedy. Code completion, durable recovery and the remaining delivery plan still require work; the active goal remains active.

All logs in this folder retain their pass/fail/skip outcomes. `verification.json` identifies source deltas and separates initial successes from later failures. No source was pushed or merged, and the original dirty workspaces remain recovery sources.
