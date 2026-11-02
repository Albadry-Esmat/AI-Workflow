# Technical Plan: Context, Model and Efficiency Mediation

## Summary

Implement the mediation architecture already researched in the preserved token/context audit without changing its authority boundary: 001 authorizes execution; 003 optimizes only within authorized budgets. The detailed evidence and staged rationale remain in `docs/token-context-memory-efficiency-implementation-plan.md`.

## Technical Context and contracts

Node.js 20; flat-file artifacts initially; deterministic retrieval first. Contracts: `BudgetReservation`, `UsageRecord`, `ContextCandidate`, `ContextPackage`, `CacheEligibility`, `ModelResolutionEvidence`, and `MediationReceipt`. Budget reservations enforce per-dimension hard caps and can return a soft-threshold `threshold_decision` with a warning/compression recommendation; recommendations are evidence for the future mediation caller, not an executed compression or pause operation. Hard denials and post-invocation overruns carry structured escalation decisions. The mediation hook is called by 001's broker/adapter path and produces references, not ambient mutable conversation state.

## Guardrails

Reservation happens before retrieval. Invocation memoization happens before package budget enforcement so valid cache hits release reservations. Protected context cannot be silently dropped. Provider cache marking is adapter-capability-gated. Existing `config/token-budget.json` remains proposal-only until its named blocker is resolved. No policy uses tier hints as an execution selector.

## Delivery slices

Meter/provenance and budget state first; deterministic package builder and cache eligibility second; model-policy compatibility and adapter hooks third; reporting/experiments last. Each slice requires deterministic fixtures and regression checks against current read-only live dispatch.
