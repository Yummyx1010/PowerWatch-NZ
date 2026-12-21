# ADR-0007 — Color Diversification

Status: Accepted

## Context

Purple was used as a global accent across the shell, overview controls, ML actions, Lab, chart defaults and several module headers. This made distinct workspaces feel visually repetitive.

## Decision

Introduce a neutral shell accent (blue/cyan) and module-specific accents:

- Market Overview: blue
- Regional Intelligence: blue / green / orange
- Anomalies: red / coral / amber
- History: amber
- Forecast Lab: cyan / blue / amber
- Clustering: green / teal
- ML Overview: blue / teal

Replace purple defaults in shared visualization primitives with blue, and remove purple from the node palette, anomaly palette and heatmap scale.

## Consequences

- Workspaces are easier to distinguish at a glance.
- Chart series use a broader categorical palette.
- The existing dark navigation rail and light analysis surface remain intact.
- This is a visual refinement only; no data, model or interaction behavior changed.

## Alternatives

Keeping one global purple accent was rejected because it flattened the visual identity of different analytical domains.
