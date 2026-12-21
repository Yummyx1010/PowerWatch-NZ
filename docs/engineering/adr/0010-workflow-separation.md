# ADR-0010 — Separate CI, Data Refresh and Deployment Workflows

Status: Accepted

## Context

A single workflow that validated code, downloaded data, regenerated artifacts and deployed would be slow, hard to audit and risky: a failed refresh could publish partial data.

## Decision

Create three independent workflows:

- `ci.yml` — deterministic checks for every push and PR
- `data-refresh.yml` — scheduled/manual incremental refresh with staged artifacts, frozen-model inference, validation, atomic publication and commit
- `deploy.yml` — Pages build and deployment only

Data refresh triggers deployment only after successful validation and commit. All workflows support `workflow_dispatch`.

## Consequences

- CI remains fast and reproducible.
- Scheduled data work cannot overwrite valid artifacts on failure.
- Deployment is auditable and independently repeatable.
- No secrets are required beyond the built-in GitHub token.

## Alternatives

A monolithic release workflow was rejected because it mixed concerns and weakened rollback safety.
