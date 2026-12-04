# Deployment — CI/CD & Release Process

**Version:** 1.0.0 | **Last updated:** 2026-06-16

## Environment Model

| Environment | Purpose | Promotion Type | Data |
|-------------|---------|----------------|------|
| `dev` | Active development | Automatic | Synthetic |
| `staging` | Integration testing | Manual gate | Anonymized |
| `pre-prod` | Final validation | Manual gate + security check | Anonymized |
| `production` | Live system | Manual gate + full approval | Real (masked PII) |

## Promotion Flow

```
dev ──(auto: tests pass)──► staging ──(manual gate)──► pre-prod ──(manual+security)──► production
```

### Promotion Rules

| From | To | Gates | Auto? |
|------|----|-------|-------|
| `dev` | `staging` | Unit tests pass, lint passes, coverage ≥ threshold | Yes |
| `staging` | `pre-prod` | Integration tests pass, no critical bugs, HITL approval | No |
| `pre-prod` | `production` | E2E tests pass, security scan clean, manual approval, rollback plan | No |

## Deployment Patterns

| Module Criticality | Pattern | Rationale |
|-------------------|---------|-----------|
| Low (docs, tests) | Rolling | Fast, minimal overhead |
| Medium (planning, analysis) | Blue-green | Zero-downtime, easy rollback |
| High (security, deployment) | Canary | Gradual rollout, traffic monitoring |

### Pattern Definitions

- **Rolling**: Update instances gradually. No full rollback — revert per instance.
- **Blue-green**: Two identical environments. Switch traffic on success. Instant rollback via DNS flip.
- **Canary**: Route small % of traffic to new version. Monitor errors. Gradual increase.

## Rollback Strategy

| Trigger | Metric | Threshold | Procedure |
|---------|--------|-----------|-----------|
| Error rate spike | 5xx rate | > 1% increase | Auto rollback within 60s |
| Latency increase | p99 latency | > 500ms increase | Auto rollback within 120s |
| Health check failure | /health | 3 consecutive failures | Auto rollback immediately |
| Security alert | Critical vulnerability | Any | Manual rollback within 30m |
| Manual intervention | Human decision | N/A | Flag toggle or full revert |

## Feature Flag Governance

| Property | Standard |
|----------|----------|
| Naming pattern | `flag.<domain>.<feature_name>` (e.g., `flag.review.strict_mode`) |
| Lifecycle | `create → activate(staging) → activate(production) → deactivate → retire` |
| Types | `release` (toggle features), `ops` (operational control), `permission` (access control), `experiment` (A/B testing) |
| Ownership | Skill domain owner |
| Retention | Deactivated flags must be retired within 2 releases |

## CI/CD Pipeline

```
[Commit] → Lint → Unit Tests → Build → Schema Validation → [Artifact]
                                                                    │
                                                                    ▼
                                                              [Dev Deploy]
                                                                    │
                                                         (auto if tests pass)
                                                                    ▼
                                                              [Staging Deploy]
                                                                    │
                                                         (manual gate)
                                                                    ▼
                                                              [Pre-prod Deploy]
                                                                    │
                                                         (manual + security)
                                                                    ▼
                                                              [Production Deploy]
```

## Continuous Integration

AI Workflow's required validation is locally runnable and does not require a hosted CI service. This repository also runs an optional, read-only GitHub Actions mirror of `make preflight` for pull requests and pushes to `main`; it uses no repository secrets and does not publish artifacts or deploy. This narrow CI exception mirrors local checks only: product operation and the required validation path remain independently runnable without GitHub. Run `make validate` for the full local validation suite and `make preflight` for the local release-oriented gate.

The website data syncer's `--check` mode is a read-only freshness check. It must not patch source or destination files, create directories, or clean empty directories. A stale/missing mirror or a patcher/check failure returns nonzero; check mode does not suppress errors. Use `make sync` for intentional writes. Both local validation commands operate on the current checkout; hosted results are supplementary, never the only way to validate the product.

See [deterministic toolchain](deterministic-toolchain.md) for host prerequisites and [quality and release gates](quality-and-release-gates.md) for the validation-stage boundaries.

## Deployment Skill

The `deployment-strategy` skill (`skills/deployment/deployment-strategy.md`) generates the deployment plan automatically from architecture and test plan. It outputs promotion rules, rollback criteria, feature flag definitions, and environment topology.

## Deployment Change Rules

- Adding an environment requires updating this file AND `changelog.md`.
- Changing deployment patterns requires updating the deployment skill.
- Rollback criteria changes require updating this file AND the deployment skill.
