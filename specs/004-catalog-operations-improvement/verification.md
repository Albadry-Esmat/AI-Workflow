# Feature 004 Verification Record

**Verification date:** 2026-10-18\
**State:** Canonical working tree; uncommitted\
**Purpose:** Record local catalog and operations components without claiming approval for external skill activation or policy/configuration mutation.

## Reproduced checks

| Command / check | Result | Scope proven |
|---|---:|---|
| `rtk node --test --test-reporter=spec tests/operations/operations.test.js` | **7 passed, 0 failed** | Deterministic catalog generation and divergence detection; symlink escape containment; quarantine-by-default lifecycle; authenticated, one-time fixture gate decision; schema-validated read-only projections with reducer recovery outcomes, evidence references, run-bound budgets; deterministic projection-to-proposal metrics/source binding; required explicit operator-supplied change, benefit, risk, and stop condition; recommendation expiry/approval requirement; contract schemas. |
| Read-only forged-lifecycle-state probe | **Returned `status: active`** | A fabricated in-memory prior state (`status: approved`, caller-created approval object) passes the pure `ACTIVATE` transition. No files or runtime were changed; this demonstrates only that the function does not authenticate its input state. |
| Local catalog reconciliation | **123 entries; 0 metadata/registry divergences; ready** | Current local metadata agrees with the checked registry. This is not approval of external skills or runtime loading. |
| Combined Feature 001–004 contract suite (2026-10-18) | **124 passed, 1 skipped, 0 failed (125 total)** | Operations tests pass with all other local contract/component suites; the sole skip is the opt-in installed-host boundary test, whose fresh run is documented in Feature 001 verification. |

## Limits and remaining acceptance condition

### Catalog baseline update — 3 November 2026

The historical 123-entry result above covers the portable namespace only. The reconciled inventory has 123 portable skills plus ten declared integrations (133 discovered directories). Catalog v2 requires explicit per-entry namespace and includes the disabled integration tombstone as deprecated. Inventory/catalog tests reject unknown directories, shadowing, hash changes, traversal/symlink escapes, dispatchable imports, v1 catalog version and missing namespace. This closes discovery ambiguity, not the lifecycle findings below or T005/T006 runtime acceptance.

The approval adapter in tests uses a fixture verifier and nonce store; production identity/trust is not configured. Lifecycle approval changes only a pure state record and does not write files or activate a skill. Improvement proposals remain recommendations and cannot apply themselves.

The local v2 projection validates the registered schema, reuses Feature 001's evidence-reference projection, excludes event payloads, rejects budget snapshots for a different run or with unknown fields, and emits only normalized budget dimensions/reservation identifiers. The v2 proposal generator validates the projection, derives aggregate metrics only as observed baseline, requires caller-supplied proposed change, expected benefit, risk, and stop condition, carries source-run/projection hashes and evidence references, and cannot bypass approval. It does not infer recommendation claims from metrics. These local components do not create a second event store or execution authority.

## T008 security review

**Review date:** 2026-10-18\
**Method:** Author self-review of the local lifecycle/catalog/projection/proposal source, the adaptation-applicator and proposal-generator instructions, the adaptation pipeline gate declarations, and the seven operations tests. This is not an independent review, runtime penetration test, or production authorization verification.

### Verified controls

- Catalog paths are checked for lexical escape and resolved-path/symlink escape; unsafe entries are not reported active. The catalog reads local metadata and does not load or install external skills.
- The executable lifecycle starts in `discovered`, requires quarantine and a passing scan, and accepts approval only through a verified security gate decision bound to the skill digest and execution, authored by someone other than the submitter, then consumed once. Tests use fixture-only verifier and nonce-store implementations.
- Operations projections validate their schema and do not mutate reducer state. Proposal generation requires evidence, emits bounded recommendation-only objects, requires approval, and expires proposals. Neither component writes policy or applies changes.
- These lifecycle transitions are pure in-memory state transformations. The catalog does not consume the lifecycle result, and no verified runtime activation path is present; the controls do not establish safety of actual external skill loading.

### Findings

| ID / severity | Finding and evidence | Classification | Required remediation before mutation is enabled |
|---|---|---|---|
| F004-SR-01 — High, conditional on a host granting the described write access | `adaptation-applicator` accepts `hitl_status: "approved"` as its first authorization check. The pipeline declares a human-approval gate, but neither contract binds a verified decision to the exact proposal digest, execution, scope, reviewer, expiry, or one-time consumption at the write boundary. This is an instruction workflow, not verified executable authorization. | OWASP A01; CWE-862 | Replace the boolean as authority with the shared verified gate-decision path, bind approval to the exact proposed change and execution/scope, consume once immediately before mutation, and deny by default. Keep mutation disabled until production identity/trust and the final tool boundary are independently verified. |
| F004-SR-02 — Medium, conditional | Skill names and mutation targets can be derived from proposal evidence or free-text descriptions. The instructions do not specify canonical identifier validation plus resolved-path containment for every write. | OWASP A01; CWE-22 | Restrict targets to typed canonical IDs and an explicit path allowlist; resolve and verify containment immediately before every write, including symlink checks. Add traversal and symlink-escape denial tests. |
| F004-SR-03 — High, conditional on writes being executed | The rollback snapshot lists only registry, index, graph, and `opencode.json`, while handlers also describe writes to skill files, pipeline JSON, and agent instruction files. The rollback procedure restores only the listed snapshot, and the documented atomicity rule has no executable transaction evidence. A failed multi-file update can therefore leave partial changes. | OWASP A08; CWE-693 | Stage the complete exact write set, record all original bytes, validate the staged result, and atomically promote or restore the entire set. Inject failures after each write in regression tests and prove no partial state remains. |
| F004-SR-04 — Medium, conditional | The proposed new-agent template sets `edit: ask` and `bash: deny` but leaves other runtime permissions and tool surfaces unspecified; the instruction does not prove a least-privilege policy. | OWASP A01; CWE-269 | Use an explicit deny-by-default permission map for every supported tool surface and validate the resulting agent configuration before promotion. Do not change installed-host permissions as part of this review. |
| F004-SR-05 — Medium, conditional on a consumer treating the result as authority | Confirmed by the read-only probe: `transitionSkill` accepts caller-supplied prior state; `ACTIVATE` checks status, digest equality, and presence of an approval object but does not re-load or re-verify the decision. A fabricated `{status: "approved", approval: ...}` state returns in-memory `active`. No current catalog or host consumes that result, so this is not evidence of current external activation. | OWASP A08; CWE-345 | Persist lifecycle state behind a trusted store with validated transition history and decision linkage; re-check authority at the actual activation boundary. Add forged-state, modified-history, digest-mismatch, and replay tests. |

The seven existing operations tests passed, but do not cover the forged-state case, adaptation path traversal, incomplete rollback, omitted permission surfaces, or approval-to-proposal digest binding. Those are required regression cases before any write/activation route is enabled.

### Review disposition

T008 is complete as a documented static security review; findings remain unresolved blockers to mutation or external activation. This disposition does not complete T005/T006, approve external skill loading, or satisfy Feature 001's independent security-review gate. T005/T006 remain gated on accepted Feature 001/003 contracts and runtime projections. No external skill, host, permission, provider, or configuration was activated or changed.
