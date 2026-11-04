# Managed-source prototype focused review

**Started:** 3 November 2026. **Updated:** 4 November 2026, Africa/Cairo. **Parent checkpoint:** `79b8506389e6399576dc172713213f06521b27a5`. The source manifest in this folder identifies the reviewed implementation and fixtures. This review is not T035 or final release acceptance.

## Correctness

The independent correctness reviewer inspected the four broker/source/artifact/MCP modules and related fixtures. The review found:

1. Runtime/adapter/policy authority was checked before asynchronous journal writes, while the final read only rechecked the grant. A controlled private fixture revoked runtime evidence after dispatch and still obtained source content. A shared full authorization check now runs again immediately before reading and before releasing fresh output; revocation tests cover dispatch, settlement and cached replies.
2. Default UTF-8 decoding stripped a BOM while metadata retained the original byte length and hash. BOM preservation and binary fallback now round-trip exact approved bytes; regressions check both length and digest.
3. The broker discarded the exact signed event after a committed-but-unacknowledged append. It now makes one bounded retry of that same event. Five acknowledgement boundaries pass without repeating the read. Durable recovery after process death remains unfinished.

The reviewer independently reran the expanded 15-test broker/MCP/integrity suite: **15 passed, zero failed**. No remaining actionable finding was reported in that slice.

## Security and final parsing correction

The independent security reviewer inspected the same authority/storage/transport boundaries and ran safe private-temp component tests. An initial 12-test run passed. A final hardening change rejected high-bit Git commit headers/tree modes that ASCII decoding could otherwise normalize into accepted syntax. The reviewer checked this correction and the exact-event repair and independently ran the final suite: **16 passed, zero failed**. No remaining actionable issue was reported in those changes.

## Subsequent bounded-fixture check is not green

After those successes, root observed long elapsed gaps in broad and focused runs. The only later source changes bound two fixture Git helpers to five seconds, SIGKILL and one MiB. The correctness reviewer found no static regression in those limits but its single final 16-test run **failed: 14 passed, two failed, zero skipped**. A broker case took approximately 902 seconds and rejected expired attestation; the promisor positive control took approximately 902 seconds and reported a process timeout. The reviewer did not rerun. The earlier passing review cannot be treated as a green result for this final fixture revision or as release acceptance.

## Review limits

Reviewers made no actual-host, native, system-query, process-environment, Docker, AWS or production-provider probes and made no source edits. Root separately executed the bounded installed-host and native sentinel fixtures. Fixture signatures prove the tested contract bindings, not production launcher/model authenticity. Full host effect/transport/resource coverage, durable process-death recovery, runtime budgets/usage and final exact-candidate acceptance remain open. The host registry is unchanged and empty.
