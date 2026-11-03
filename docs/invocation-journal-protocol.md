# Invocation journal protocol

**State:** implemented component foundation, not an accepted host integration. Completion TASK-1033/TASK-1034 and Feature 001 T019/T023 remain open.

The existing signed run journal now records invocation intent, dispatch, observation and receipt settlement. It remains the only run-transition authority. No second scheduler or authoritative event store is introduced, and these APIs invoke no tool or model.

## Identity and transitions

The registered `invocation-intent` v1 contract binds the exact recorded grant and capability decision by complete canonical SHA-256 digests. It also binds the adapter, route, tool, safe relative path and canonical digest of actual tool arguments. Its deterministic invocation ID covers every field. Arguments are bounded JSON data; the intent stores their digest rather than their contents. Creating an intent grants no authority.

The run-event contract advances additively to v1.1.0. Explicit v1 schemas and fixtures remain available for signed historical replay; old events cannot carry the new lifecycle transitions, and unknown versions reject.

| Event | Required state | Durable result / recovery |
| --- | --- | --- |
| `INVOCATION_PREPARED` | Running task, its consumed grant and exact prior allowed decision | One intent binds that grant permanently; preparation is not effect permission |
| `INVOCATION_DISPATCHED` | Prepared intent, running run and current grant/lease | Records the point before a future adapter may perform an effect; duplicate dispatch rejects |
| `INVOCATION_ABORTED` | Prepared, never dispatched | Terminal pre-dispatch failure; consumed grant remains consumed |
| `INVOCATION_UNCERTAIN` | Dispatched, outcome unavailable | Possible effect requires reconciliation; cannot be relabelled an abort or blindly repeated |
| `INVOCATION_OBSERVED` | Dispatched with observed outcome, output digest and bounded evidence | One exact content-addressed output reference binds that digest; observation waits for receipt persistence |
| `RUNTIME_RECEIPT_RECORDED` | Observed invocation with exact intent, adapter, decision, outcome and evidence | Settles the invocation and retains its receipt ID |

Only the trusted control-plane event principal may append these lifecycle transitions. Unresolved invocations block task completion, requeue, retry/resume and replacement grant issuance. Once a task uses this protocol, success requires its current grant's settled successful observation and receipt. An aborted, failed, timed-out or cancelled invocation cannot become successful task work. Aborting before dispatch or settling a receipt never releases the original grant for another invocation. Existing historical receipts without an intent remain explicit legacy component data; they are not upgraded into proof of a newly mediated host effect.

Observation evidence requires exactly one output reference with URI `urn:aiw:output:sha256:<output_sha256>` and that same SHA-256. Settlement compares the complete evidence list with the receipt, so changing the output digest changes the required receipt bytes. This binds a claim, not the authenticity or availability of stored output content. The future host/evidence integration must independently verify that content. Event creation, append and reduction reject accessors, custom prototypes, serialization callbacks and other unsafe JSON before they can change persisted meaning.

## Failure handling and evidence limits

Restart classification never returns permission to execute. A prepared record can be aborted before dispatch; dispatched or uncertain records require investigation of a possible effect; observed records require the matching receipt; settled/aborted records cannot repeat. A future interposer must wait for acknowledged durable dispatch persistence before executing, then persist independently observed evidence and the receipt before returning success.

The component suite uses ephemeral signing material and an in-process fixture route that is never written to the route registry. It proves journal transitions, exact receipt binding, cross-process reservation exclusion, historical replay and conservative handling of a disposable effect followed by producer interruption. It does not prove the host obeys those transitions or authenticate a real provider's outputs/usage.

The remaining integration must couple these transitions to protected monotonic state, actual broker-mediated operations, authenticated host/model evidence, approval consumption and one shared Normal/Flow runtime. Flat-file locks and signatures alone do not prevent privileged local rollback, guarantee external transactions, authenticate arbitrary caller observations or recover a partial process-killed append. Unknown outcomes remain blocked until a reviewed independent reconciliation protocol exists. No adapter is registered and no v2 runtime start is enabled by this change.
