# M8 Phase 1 — Enterprise Energy Intelligence Design Research

This note records patterns researched before redesigning the NZ PowerWatch shell, Market Overview and Regional Intelligence. It is a design synthesis, not a copy of any commercial product.

## Research sources

- Wood Mackenzie Lens — supplied product screenshot and public product description
- Grid Status Live — supplied product screenshot and public live page
- Modo Energy — supplied product screenshot and public product description
- Yes Energy PowerSignals — public product description
- CARTO — public product description
- Electricity Maps — public map entry point

## Patterns adopted

### Workspace before narrative

Enterprise energy products open directly into a working surface: navigation, context controls, data panels and analysis views. Large marketing headlines and decorative storytelling are secondary.

### Compact, light navigation

The sidebar is a dense hierarchy with short labels, strong active state, collapsible groups and minimal visual weight. It should not compete with the data canvas.

### Persistent analysis context

Time range, market scope, node/region selection, metric and data status stay visible together. Controls should alter multiple linked views rather than only one chart.

### Map and chart as one workspace

Maps are analytical instruments, not illustrations. The map, node list, time series, spread and detail panel should share selection and filters.

### Dense but legible panels

Panels use thin borders, small radii, restrained shadows, compact headers and tabular numerals. The data and controls occupy most of the viewport.

### Explicit data semantics

Status, Final/Interim boundaries, missing values, coordinate proxies and stale snapshots remain visible near the affected data.

## NZ PowerWatch design decisions

- Light neutral application canvas with a compact white sidebar.
- Blue as the primary analytical accent; teal, amber and red reserved for states and price semantics.
- System UI typography with tabular numerals and compact headings.
- Global top bar for workspace navigation, search and data status.
- Page-level analysis toolbar for time, island, region, node and metric context.
- Market Overview: KPI strip, linked time series and node map, node table and selection detail.
- Regional Intelligence: map-first workspace with node explorer, comparison, spread and regional summary.

## Patterns intentionally not copied

- Proprietary branding, logos, exact spacing and visual assets.
- Commercial terminology that does not apply to New Zealand nodal pricing.
- Dense controls that would hide NZ PowerWatch's Final/Interim and coordinate caveats.
