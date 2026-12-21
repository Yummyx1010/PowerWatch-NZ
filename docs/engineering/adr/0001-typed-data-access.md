# ADR-0001 — Typed Data Access Layer

Status: Accepted

## Context

Five frontend modules implemented the same fetch/cache/reset pattern independently. Error shapes were inconsistent, runtime JSON validation was absent, and tests could not reset caches deterministically.

## Decision

Introduce `src/data/client.ts`, `paths.ts`, `contracts.ts` and `repositories/`. All payload loads now go through a shared `fetchJson` client, a path registry and minimal runtime validators. Existing `load*Data()` exports remain as compatibility wrappers.

## Consequences

- One place for fetch, error normalization and runtime validation.
- Caches are resettable and request-deduplicated.
- Tests can inject fetch implementations.
- Existing pages required no signature changes.

## Alternatives

Keeping loaders unchanged rejected: duplication directly harmed alterability and testability.
