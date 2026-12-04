# Verification and Acceptance Evidence Plan: Execution Control Plane

| Acceptance gate | Requirement / criterion | Required automated scenario | Required evidence |
|---|---|---|---|
| DAG validity and replay | FR-001, SC-001 | Valid DAG; cycle; missing producer/gate; retryable failure; restart/resume replay | Compiled-DAG hash, append-only event sequence, identical replay result |
| Dispatch authorization | FR-002–FR-003, SC-002 | Harmless, isolated fixture invocation with a valid exact-scope grant; expired/replayed grant; wrong SHA/model/runtime/tool/path | Grant and capability decision, receipt/trace, consumed-grant state or denial code. This does not enable a live CLI route; FR-002 live read-only dispatch remains blocked until separate installed-host acceptance. |
| Final host boundary | FR-002–FR-003, FR-009, SC-004 | In an installed-host no-effect harness, prove the boundary is loaded; allow only a valid exact-scope grant, deny missing/forged/expired/stale/replayed grants, and deny wrong host identity, run/task/lease, SHA, model/runtime, route, tool/path/network/effect scope | Host identity/adapter attestation; before/after no-effect evidence for every denial; atomic one-time consumption; event-linked decision/receipt. CLI sandbox flags and declarative permissions do not count as proof. |
| Delegation and denial | FR-004, SC-003 | Over-depth worker; producer=reviewer; unknown role; absent approval | Lease/identity lineage, SoD result, structured denial event |
| Evidence integrity | FR-005, SC-002 | Stale/malformed/subject-mismatched evidence; projection reconstruction | Freshness result, immutable reference/hash, reconstructed read projection |
| Recovery and retry | FR-001, FR-004, FR-007 | Timeout, adapter failure, policy denial, cancellation, retry exhaustion, checkpoint recovery; attempt/token budget underflow and attempted reset | Recovery decision, replayed attempt/token consumption, preserved run/task/SHA/identity, protected journal head, freshness/nonce and escalation record |
| Event-to-execution lineage | FR-005, FR-009, SC-002 | Successful, denied, failed, and interrupted tool invocation; simulated event-store failure before and after tool effect | One normalized decision/consumption/receipt-or-denial lineage bound to exact run/task/grant/route/tool/input; no execution when pre-effect evidence cannot be durably accepted; uncertain post-effect result is reconciled without automatic replay |
| Normal/Flow behavior | FR-001, FR-010, SC-005 | Flow DAG with predecessor, gate, retry, cancellation, checkpoint resume; Normal single task with persisted disposition and no compiled workflow | Reducer replay proves no early dependent start; Flow uses only the single scheduler/interposer; Normal emits one durable route/receipt correlation without DAG state |
| Mutating-operation boundary | FR-006, SC-003 | Write/shell/git/deploy/network/secrets request with no valid scoped grant | Fail-closed broker decision and trace; no external-write receipt |
| Conditional read-only compatibility | FR-002 | Each read-only live-dispatch route remains blocked unless and until its exact installed host and effect limits pass independent verification | Route remains `blocked` in current baseline; separately reviewable proof and explicit acceptance are required before any route disposition change |
| Independent acceptance review | SC-004, SC-006 | Reviewer checks the exact preserved snapshot, complete route inventory, host interposer, grant/effect limits, event lineage, recovery budget, Flow/Normal behavior, and evidence | Independent report linked from `verification.md`; no unresolved activation-blocking finding; reviewer does not rely only on author-provided test claims |

## Fixture standards

Fixtures must be deterministic, local, credential-free, and include both success and negative cases. A failing validation, policy denial, or unavailable adapter is a successful security test only when the result is structured, evidence-bearing, and causes no external mutation.

## Completion evidence

Feature-001 completion requires the contract fixtures in `tests/control-plane/`, successful replay and deny-path suites, migration compatibility evidence, an independent security review against `security.md`, and a verification record linked from the existing execution-history template. Passing tests alone do not authorize release or deployment.
