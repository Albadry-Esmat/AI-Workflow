# Invocation journal protocol

**Version:** 1.1.0. **Updated:** 4 November 2026. [Protected journal recovery](protected-journal-recovery.md) stages exact signed events, uses owner-death-safe kernel locking and restores verified matching partial/available suffix records. A separately trusted immutable-source audit now verifies available signed read observations against approved Git bytes and settles matching receipts without repeating the host operation. Thirteen lock/recovery tests and twenty-one reconciliation tests pass separately. Arbitrary-effect reconciliation and full runtime acceptance remain open.

**State:** implemented component foundation, not an accepted host integration. Completion TASK-1033/TASK-1034 and Feature 001 T019/T023 remain open.

The existing signed run journal now records invocation intent, dispatch, observation and receipt settlement. It remains the only run-transition authority. No second scheduler or authoritative event store is introduced, and these APIs invoke no tool or model.

## Identity and transitions

The registered `invocation-intent` v1 contract binds the exact recorded grant and capability decision by complete canonical SHA-256 digests. It also binds the adapter, route, tool, safe relative path and canonical digest of actual tool arguments. Its deterministic invocation ID covers every field. Arguments are bounded JSON data; the intent stores their digest rather than their contents. Creating an intent grants no authority.

The run-event contract advances additively to v1.2.0. Explicit v1.0 and v1.1 schemas and fixtures remain available for signed historical replay; v1.0 cannot carry invocation transitions and v1.1 cannot carry certified reconciliation. Unknown versions reject.

| Event | Required state | Durable result / recovery |
| --- | --- | --- |
| `INVOCATION_PREPARED` | Running task, its consumed grant and exact prior allowed decision | One intent binds that grant permanently; preparation is not effect permission |
| `INVOCATION_DISPATCHED` | Prepared intent, running run and current grant/lease | Records the point before a future adapter may perform an effect; duplicate dispatch rejects |
| `INVOCATION_ABORTED` | Prepared, never dispatched | Terminal pre-dispatch failure; consumed grant remains consumed |
| `INVOCATION_UNCERTAIN` | Dispatched, outcome unavailable | Possible effect requires reconciliation; cannot be relabelled an abort or blindly repeated |
| `INVOCATION_OBSERVED` | Dispatched with observed outcome, output digest and bounded evidence | One exact content-addressed output reference binds that digest; observation waits for receipt persistence |
| `INVOCATION_RECONCILED` | Dispatched, uncertain or observed; separate valid certificate for exact head/status and original signed witness | Preserve original facts, embed audit evidence and permit matching receipt settlement; no execution permission |
| `RUNTIME_RECEIPT_RECORDED` | Observed invocation with exact intent, adapter, decision, outcome and evidence | Settles the invocation and retains its receipt ID |

Only the trusted control-plane event principal may append these lifecycle transitions. Unresolved invocations block task completion, requeue, retry/resume and replacement grant issuance. Once a task uses this protocol, success requires its current grant's settled successful observation and receipt. An aborted, failed, timed-out or cancelled invocation cannot become successful task work. Aborting before dispatch or settling a receipt never releases the original grant for another invocation. Existing historical receipts without an intent remain explicit legacy component data; they are not upgraded into proof of a newly mediated host effect.

Observation evidence requires exactly one output reference with URI `urn:aiw:output:sha256:<output_sha256>` and that same SHA-256. Settlement compares the complete evidence list with the receipt, so changing the output digest changes the required receipt bytes. This binds a claim, not arbitrary output authenticity. The immutable-source audit independently verifies its supported Git result; other integrations still need their own evidence protocol. Event creation, append and reduction reject accessors, custom prototypes, serialization callbacks and other unsafe JSON before they can change persisted meaning.

## Failure handling and evidence limits

Restart classification never returns permission to execute. A prepared record can be aborted before dispatch; dispatched or uncertain records require investigation of a possible effect; observed records require the matching receipt; settled/aborted records cannot repeat. A future interposer must wait for acknowledged durable dispatch persistence before executing, then persist independently observed evidence and the receipt before returning success.

The component suite uses ephemeral signing material and an in-process fixture route that is never written to the route registry. It proves journal transitions, exact receipt binding, cross-process reservation exclusion, historical replay and conservative handling of a disposable effect followed by producer interruption. It does not prove the host obeys those transitions or authenticate a real provider's outputs/usage.

The remaining integration must complete authenticated host/model evidence, approval consumption and one shared Normal/Flow runtime. The [managed source broker](managed-source-broker.md) connects one read to protected reservation/receipts. The pending-event protocol extends partial-append recovery, and the separately trusted audit settles available immutable-source evidence. Flat-file locks and signatures alone do not prevent privileged rollback, guarantee external transactions or authenticate arbitrary caller observations. Unknown effects without a supported independent outcome proof remain blocked. No adapter is registered and no v2 runtime start is enabled.

## Protected reservation and exact append repair — 3 November 2026

Protected `INVOCATION_PREPARED` appends now require the provider's dedicated atomic reservation method. The reducer derives consumption from its recorded exact grant/decision and intent digest. The DynamoDB adapter submits head update, immutable event receipt and conditionally absent grant-consumption record in one transaction. Generic head append cannot reserve an invocation. Every protected replay also reads the linked consumption/event proof; a matching head with missing consumption is insufficient. The transaction structure follows [DynamoDB's all-or-nothing transaction API](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html).

Head verification binds the configured authority and declared signer, including reads, extensions and exact retries. A verifier trusting several authorities cannot substitute another owner. The provider distinguishes its transport identifier from its authority identifier. Repeated requests return the original record, while a different operation using the same consumed grant rejects without advancing the head.

If a protected commit succeeds but its acknowledgement or local append is lost, the reducer can repair only the exact next signed event matching the verified current head. This remains possible after the ordinary live-append window or grant lease expires, using the signed acceptance time. A conflicting event, larger missing suffix or unanchored stale append rejects. Repair returns journal state, never permission to repeat an effect. Empty protected replay requires an independently known run ID and rejects complete local truncation when that run already has a protected head.

The local command model tests transaction conditions, races, lost acknowledgements, authority substitution and malformed linkage. It now checks unused expression aliases; focused review found and corrected an inherited alias that the real API would reject on non-initial updates. These fixtures do not establish deployed AWS behavior or production trust.

The opt-in `AIW_DYNAMODB_LOCAL_INTEGRATION=1 node --test tests/control-plane/dynamodb-local.test.js` uses a cached official image pinned by architecture-specific digest in `tests/control-plane/fixtures/dynamodb-local-image.json`. It starts only a randomly named disposable container on an explicit loopback port, uses dummy local API credentials, disables telemetry and removes its own container afterward. It never pulls an image from inside the test or provisions a cloud resource. [AWS local usage notes](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.UsageNotes.html) describe the local service's differences, including consistency and transaction-conflict limitations. The small fixture transport validates actual JSON API requests; it is not an AWS SDK compatibility or credential test. Its current result is recorded in the completion evidence, not assumed from test presence.

The opt-in test passed against actual DynamoDB Local **3.3.2**, reproducing the pinned version and arm64 image digest. The process rejected the invalid unused alias, accepted non-initial and three-item reservation transactions, retained the exact reservation across a dropped acknowledgement, let only one of two separate processes consume a resource, and preserved records through a process restart. The owned container was removed. This establishes local API behavior, not AWS service durability, distributed consistency, credential validation or production trust. [Checkpoint evidence](audits/completion-evidence/2026-11-03-protected-reservation/verification.json) records the command, results and limitations.
