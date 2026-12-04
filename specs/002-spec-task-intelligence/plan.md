# Technical Plan: Specification and Task Intelligence

## Summary

Build a planning intelligence layer that turns grounded intake into typed requirements, artifacts, and a validated DAG. It reuses current analyzers/planners and graph-first retrieval but makes dataflow and traceability executable rather than instruction-only.

## Architecture

`RequestEnvelope → EvidenceSet → RequirementSet → ArchitectureDecisionSet → Plan → TaskGraph → ValidationReport`. Records are immutable/versioned and reference repository SHA and source artifact hashes. A planning compiler exports `CompiledWorkflow` input for 001 but does not dispatch it.

## Boundary decisions

- 002 owns planning semantics and validation; 001 owns run execution and authority.
- Existing `specs/TEMPLATE/` remains the future execution-history contract. Spec Kit folders are planning records until an approved bridge/migration plan exists.
- Canonical routing replaces divergent tables only after compatibility tests; current tables remain as input during migration.

## Quality strategy

Fixtures cover incomplete requests, stale evidence, contradicting requirements, duplicate IDs, cycle detection, no-producer task inputs, missing acceptance tests, and root-constitution conflicts. Human clarification is required where a product, security, or persistence decision cannot be safely assumed.
