# 22-Feature Catalog Evaluation

Classifications are verified against repository code/configuration where material, and treat the supplied reports as evidence rather than authority. **Partial** means useful building blocks exist but the advertised end-to-end behavior is absent.

| # | Feature area | Current status | Disposition / priority | Dependencies and planning target | Security / architecture note |
|---:|---|---|---|---|---|
| 1 | Prompt intake | Partial | P0; extend, do not rebuild | 002; needs canonical request contract | Validate/redact before persistence |
| 2 | Project/repository intelligence | Partial | P0; reuse graphify/retrieval | 002 → 003 | Read-only, SHA-bound evidence |
| 3 | Spec Kit lifecycle | Now initialized; workflow unwired | P0; bridge deliberately deferred | 002 | Preserve `specs/TEMPLATE`; no silent authority migration |
| 4 | Workflow engine/stages | Partial declarative only | P0; build new interpreter | 001 | Compiled DAG, durable gates/resume |
| 5 | Orchestrator | Instruction-level | P0; refactor to control plane | 001 | No prompt-only policy enforcement |
| 6 | Agent management | Partial registry/contracts | P0; build lifecycle service | 001 | Identities, lease/depth/SoD enforcement |
| 7 | Multi-model routing | Partial exact resolver | P0; extend safely | 003 after 001 hooks | Fail closed; verified availability only |
| 8 | Context/memory | Partial deterministic retrieval | P0; build mediated packages | 003 | Provenance, freshness, protected context |
| 9 | Token/cost control | Partial reporting; no meter | P0; build budget manager | 003 | Reservations; estimate/measured labels |
| 10 | Tools/integrations | Partial adapters | P0; normalize behind broker | 001 | Capability-scoped execution tokens |
| 11 | Automation/permission modes | Partial policy gateway | P0; enforce state machine | 001 | Human authorization remains required for mutation |
| 12 | Security/privacy/governance | Partial strong primitives | P0; consolidate, not replace | 001 | Least privilege, secrets never in artifacts |
| 13 | Planning/architecture intelligence | Partial skills/reports | P0; unify outputs | 002 | Evidence freshness and traceability |
| 14 | Task management/DAG | Partial schemas/work-items | P0; compile dependency graph | 002 → 001 | Stable IDs and blocked-task reasons |
| 15 | QA/evaluation | Partial static validators | P0; add behavioral contracts | 002 → 001 | Evidence linked to requirements |
| 16 | Monitoring/observability | Partial traces/checkpoints | P0; unified projections | 001 | Append-only event/evidence ledger |
| 17 | Reusable pipelines | Partial JSON templates | P1; canonicalize after compiler | 002 → 001 | Signed/versioned definitions, no implicit execution |
| 18 | Multi-agent collaboration | Partial delegation instruction | P1; durable delegation | 001 | Depth limits, isolated work, review independence |
| 19 | Skills auto-creation | Missing safe lifecycle | P1; draft/quarantine only | 004 | No automatic activation; review required |
| 20 | Implementation controls/design-only | Local controls implemented; runtime boundary remains incomplete | P1; finish through the sole control plane | 001 | Single-use grants; installed-host authorization and independent review remain blockers |
| 21 | Dashboard/configuration UX | Partial scripts/reports | P1; read-only first | 004 after 001/003 | Must consume projections, not create authority |
| 22 | Autonomous continuous improvement | Missing executable loop | P2; defer to proposals | 004 after all P0/P1 | Recommend-only; controlled experiments and approval |

## Explicit deferrals

Vector/semantic retrieval, autonomous provider installation/authentication, automatic skill activation, autonomous merge/deploy, and a database migration are not prerequisites for the target. They remain deferred until evidence proves a need and root-constitution approval exists.
