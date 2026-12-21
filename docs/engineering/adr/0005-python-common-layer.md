# ADR-0005 — Python Common Layer and Named Feature Contract

Status: Accepted

## Context

ML modules imported private helpers from `forecast.py`, making it both a scientific domain module and a de-facto utility layer. Browser and Python anchor resolution also used positional feature indices `31`, `0` and `20`, which depended on unstated feature order.

## Decision

Create `pipeline/common/` for public shared infrastructure:

- `paths.py` — project-root and cwd-independent defaults
- `io.py` — JSON and artifact writing
- `metrics.py` — reusable scientific calculations
- `versioning.py` — data version and staleness helpers
- `features.py` — feature list and named anchor helpers
- `logging.py` — structured stdlib logging
- `__init__.py` — public API

ML modules now import shared helpers from `pipeline.common`. `forecast.py` retains backward-compatible private aliases. Browser model export and inference use named feature lookups for anchor resolution.

## Consequences

- `forecast.py` is no longer the only shared utility boundary.
- Feature-order changes no longer silently alter anchor selection.
- CLI defaults remain compatible.
- Structured logging is available without changing normal command output.
- No model artifacts or scientific results were regenerated.

## Alternatives

Moving all scientific models into one framework was rejected because their contracts differ. A dependency-injection container was rejected as unnecessary.
