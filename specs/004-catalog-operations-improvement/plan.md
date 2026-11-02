# Technical Plan: Catalog, Operations and Controlled Improvement

## Summary

Make catalog and operational surfaces consumers of authoritative events instead of competing authorities. Skill lifecycle automation is deliberately limited to draft/quarantine and validation; a human approves activation. Continuous improvement remains a proposal generator.

## Design

Canonical catalog records include ID, version, hash, source, declared capabilities, compatibility, lifecycle and approval evidence. A resolver consumes only active approved entries. Projection readers consume 001 event/evidence references and 003 budget/usage receipts. The local operations projection contract is v2.0.0: it includes reducer recovery outcomes, evidence references, and a schema-bounded, run-bound budget snapshot; no event payload or unbounded budget object is exposed. The recommendation contract is also v2.0.0 and can be generated deterministically from a validated projection, with aggregate numeric/boolean metrics (the observed baseline), source-run/projection hashes, immutable evidence references, and explicit operator-supplied proposed change, expected benefit, risk, and stop condition. Descriptive recommendation fields are never inferred from metrics or synthesized as factual claims. Both contracts were bumped major because the schemas now require new fields or reject previously accepted shapes; no accepted deployed consumer exists. Recommendations remain approval-required and non-executable.

## Catalog namespace compatibility — 3 November 2026

The read-only catalog now uses contract v2.0.0. Every entry requires `namespace`, either `portable-skill` or `integration-workflow`; 123 indexed portable skills and ten explicitly declared Spec Kit workflows share discovery without sharing a format or dispatch contract. Imported workflows are hash/format validated through `skills/integrations.json` and remain non-dispatchable. The retired task-to-issues command is a declared disabled tombstone. Regenerate v1 catalog projections from canonical sources; do not infer a namespace for persisted unvalidated records. This shape change does not authenticate lifecycle history or enable runtime loading. See `docs/skill-integrations.md`.

## Dependencies and non-goals

001 establishes events/grants and 003 establishes cost/context receipts. This feature ships after their stable read contracts. It selects neither a database nor a frontend framework. It does not auto-install providers, auto-approve skills, mutate policy, merge code, or deploy.
