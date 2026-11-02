# Feature Specification: Context, Model and Efficiency Mediation

**Feature Branch**: `003-context-model-efficiency`\
**Created**: 2026-10-09\
**Status**: Implementation authorized under the user's 2026-10-17 direction; work must preserve exact model policy, provenance, and protected-context gates, and integrate only through Feature 001's control plane.

## User Scenarios & Testing

### User Story 1 - Bounded, grounded invocation (Priority: P1)
Before an eligible invocation, the system reserves budget, retrieves only relevant evidence, builds a provenance-labelled context package, and blocks rather than silently truncating protected material.

### User Story 2 - Exact model selection (Priority: P1)
For an eligible task, the system selects only an explicitly declared, verified available model/runtime and records why; no heuristic silently changes an exact policy selection.

### User Story 3 - Honest efficiency accounting (Priority: P2)
Operators see provider-reported, measured-local, estimated, and unknown usage as distinct values, with cache savings claimed only when observed.

## Requirements

- **FR-001**: Mediate all future control-plane invocations as reserve → retrieve → package → cache-check → enforce → execute → capture usage → normalize → evidence → reconcile.
- **FR-002**: Build content-addressed `ContextPackage` records with ranked deterministic retrieval, deduplication, freshness, protected-context pins and reference hydration.
- **FR-003**: Implement multi-dimensional budget reserve/consume/release with hard/soft thresholds and a structured escalation result.
- **FR-004**: Preserve current exact, fail-closed model resolution; future task/stage/workflow policy extensions require explicit precedence migration and compatibility tests.
- **FR-005**: Label usage provenance as `estimated`, `measured-local`, `provider-reported`, or `billed`; never infer billed cost.
- **FR-006**: Split caches by purpose and retain SHA, policy, model, context and gate-evidence eligibility in keys.

## Success Criteria

- **SC-001**: Over-budget, protected-context, unavailable-model and stale-cache fixtures fail safely and reproducibly.
- **SC-002**: Equivalent input/evidence produces the same context-package hash and budget decision.
- **SC-003**: Dashboard/reporting cannot present an estimate as provider-reported or billed usage.

## Assumptions

- Existing `retrieve.js`, invocation cache, token policy documents, cost dashboard and live-dispatch usage parsing are starting points, not complete mediation.
- Vector retrieval, provider caching, batch APIs and automatic auth/install are deferred.
