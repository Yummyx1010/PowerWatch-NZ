# ADR-0009 — Modern SaaS Dashboard Theme

Status: Accepted

## Context

The previous visual pass remained close to the original analytical dashboard. The requested direction was a modern SaaS product similar to contemporary admin templates: a dark green control plane, mint canvas, white cards, generous spacing, strong KPI hierarchy and restrained green accents.

## Decision

Add a dedicated `src/styles/saas.css` layer imported after the consolidated visual layers. It introduces:

- deep green sidebar with lime active navigation
- mint canvas with subtle ambient gradients
- white cards with soft borders and shadows
- one dark primary KPI and five white supporting KPI cards
- white module headers with slim page-specific accent lines
- dark green primary buttons and lime selected controls
- status-aware topbar pills and refreshed focus states
- green/orange/teal analytical palettes while preserving chart readability

The theme is CSS-only. React structure, data access, routes, scientific logic and interactions are unchanged.

## Consequences

- The application now follows a recognizable SaaS dashboard visual language.
- Data density remains intact, but hierarchy and whitespace are clearer.
- The new layer is isolated and can be revised independently of functional code.
- Old palettes remain in source for rollback but are overridden by the final theme.

## Alternatives

A component-library migration was rejected because it would alter the established React architecture and risk the analytical interactions. A new backend or design framework was also unnecessary for a static client.
