# Focused reconciliation reviews — 4 November 2026

These correctness and security reviews cover the immutable-source reconciliation changes on the completion branch. They are scoped implementation reviews, not Feature 001 T035, independent human acceptance, production trust enrollment or permission to publish an incomplete candidate.

## Findings corrected

1. An interrupted receipt publication generated another signed header on resume and stranded the first. Resume now reuses the exact pending matching receipt header; conflicting/stale headers deny.
2. An audit interrupted before protected admission generated a new random decision on retry and stranded its old pending event. A live exact candidate is reused. Expired/stale candidates are independently verified at their original prefix and fully embedded under a new certificate before retirement. Repeated interruptions preserve nested originals with explicit bounds.
3. A valid observation signature/header alone did not establish historical reducer admission. A newly signed observation at a prefix already marked uncertain could have been accepted by the audit. Witness verification now invokes the same reducer at the actual protected historical prefix.
4. Naively replaying every historical prefix recursively amplified work through earlier reconciliations. Replay now uses exact sequence/hash prefix states belonging only to that verification pass. No trust cache survives replay.

## Final scoped rechecks

Both existing reviewers independently reported no remaining actionable finding in the corrected scope. Each completed the current 20 reported tests, including live/expired/repeated-expiry audit retries, exact producer-receipt preservation, historical admission, corrupted output, missing witness, current key policy, cancellation and lost protected acknowledgements.

Both reviewers intended to exclude the private producer-death case through a negative test-name pattern, but the actual Node selection still included it. The complete20-test run passed for both; the selection mistake is recorded rather than claiming a narrower run. No installed-host/profile/system-query/process-environment/Docker/AWS diagnostic or live provider was used. The child is an owned disposable component fixture with loopback state transport; it is not an installed host.

Root separately ran the actual producer-death case. Its child kills itself at an explicit observation-publication link boundary, not a timer. Parent verification uses real ephemeral signatures and independently verified protected fixture state. One grant consumption and one dispatch remain after reconciliation; the host receives no source bytes from the audit.

Root then added an explicit string requirement for failed-result codes (regex alone could coerce a one-element array), a negative no-receipt regression, and a typed rejection for malformed superseded candidate objects. The security reviewer statically rechecked those exact additions with no finding and no further probes. Root's final focused run passed 21/21; the earlier independent 20/20 results are not relabelled as 21-test reviews.

## Remaining limits

Only immutable-source reads have this audit protocol. Missing/unavailable/invalid evidence remains uncertain or fails closed. Unsupported arbitrary effects, complete host/model/resource coverage, Normal/Flow scheduling, provider usage attribution, final candidate acceptance and protected-main publication remain open. Separate key material is authority separation, not proof of an independent human operator.
