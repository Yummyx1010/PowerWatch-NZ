# ADR-0006 — Dark Navigation Rail

Status: Accepted

## Context

The analysis surface is light and dense. The previous white sidebar did not clearly separate the control plane from the analytical workspace, especially in screenshots and at wide viewports.

## Decision

Render the left navigation rail as a dark indigo/slate panel while retaining the light analysis surface. Adjust brand, workspace card, group labels, links, icons, counts, status and collapse controls for contrast. Active navigation uses an indigo/blue gradient with a subtle left accent.

## Consequences

- Menu and analysis areas are immediately distinguishable.
- Existing icons, labels and link structures are unchanged.
- The change is CSS-only and implemented at the end of `src/styles/m9.css` to avoid altering the consolidated cascade.
- This intentionally supersedes the sidebar portion of the M9.0 visual baseline.

## Alternatives

Rebuilding the shell component was rejected because the change is presentational and does not require structural changes.
