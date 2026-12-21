# ADR-0003 — Pure Domain Helpers

Status: Accepted

## Context

Statistics, date transformations and forecast anchor resolution were duplicated across pages and between Python and browser inference. Anchor resolution used positional indices `31`, `0` and `20`.

## Decision

Add `src/domain/stats.ts`, `dates.ts` and `forecast.ts`. Existing loaders re-export compatibility symbols. Browser inference resolves anchor features by name from the model contract.

## Consequences

- Statistical semantics have one implementation.
- Date helper behavior is deterministic and independently testable.
- Feature order changes no longer silently alter anchor selection.
- Browser/Python parity remains covered by golden-vector tests.

## Alternatives

A shared generated schema package was rejected as unnecessary for the current static deployment.
