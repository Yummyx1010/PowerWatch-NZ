# ADR-0004 — Consolidate Visual Layers Without Redesign

Status: Accepted

## Context

Five stylesheets had accumulated from successive redesign phases. Cascade order depended on import order in `global.css`, and the same shell selectors were redefined across layers.

## Decision

Concatenate `redesign.css`, `sales.css`, `m84.css`, `vivid.css` and `identity.css` into `src/styles/m9.css` in the exact original order, then import only `m9.css`. Remove the orphaned `PriceExplorer` component and its CSS. Verify all 11 routes with pixel comparisons against the M9.0 baseline.

## Consequences

- Five style files become one while preserving computed styles.
- Visual regression check reported zero mean absolute RGB difference for all desktop routes.
- Dead code surface is reduced.
- Future visual changes have a single final layer.

## Alternatives

Leaving all layers in place rejected: it preserved ambiguity about cascade ownership. Rewriting the design system rejected: it would risk visual regression.
