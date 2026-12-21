# ADR-0002 — Async Resource Hook and Model Registry Facade

Status: Accepted

## Context

Page components repeated loader state, error state and retry logic. Retrying used `window.location.reload()`, losing route-local state. ML Overview directly orchestrated four concrete loaders and discarded errors.

## Decision

Add `useAsyncResource` in `src/app/` and a focused `loadModelRegistry` facade. Retry calls an injected reset function and refetches in place. Route groups are centralized in `src/lib/router.ts`.

## Consequences

- Failed requests can be retried without losing filters or selections.
- Loader errors remain distinguishable from loading and empty states.
- Adding a route requires one registry change for navigation grouping.
- No global state library was introduced.

## Alternatives

A global store was rejected: the product has route-local analytical state and did not need shared cross-page mutable state.
