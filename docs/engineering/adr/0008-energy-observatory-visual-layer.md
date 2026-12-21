# ADR-0008 — Energy Observatory Visual Layer

Status: Accepted

## Context

After M9 and the color-diversification pass, the application was functionally clear but visually flat in several areas: the canvas was a flat grey, navigation and topbar surfaces were separate from the page system, and many page headers shared little visual language.

## Decision

Add a final CSS-only visual layer, without changing React structure, data flow, routing, charts or scientific content:

- subtle grid and radial-gradient canvas behind the workspace
- dark navigation rail with signal-line accent and dot texture
- status-aware topbar pills and unified focus treatment
- light card treatment for the Overview and Methodology headers
- decorative signal rings in colored module headers
- colored metric-card top rules and gentle hover depth
- grid-pattern treatment in the Forecast Lab hero
- final palette reconciliation for ML, Lab and LSTM surfaces

All changes live at the end of `src/styles/m9.css` so they are isolated from the scientific and architectural refactoring.

## Consequences

- The product reads as one deliberate energy-intelligence workspace.
- Page identity is preserved through distinct accents rather than repeated decoration.
- CSS is the only layer changed for this pass, keeping functional and scientific behavior untouched.
- Motion respects `prefers-reduced-motion`.

## Alternatives

Rebuilding pages with a new component framework was rejected: it would risk breaking linked charts, exports and established analytical flows.
