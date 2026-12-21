# NZ PowerWatch Engineering Architecture

This document describes the implemented architecture after M9.

## 1. System shape

NZ PowerWatch remains a static React application with a deterministic Python data pipeline. There is no database, no production backend and no deployed inference service.

```mermaid
flowchart LR
  EA[Electricity Authority files] --> P[Python pipeline]
  P --> PROC[processed Parquet/CSV gitignored]
  P --> J[(public/data/v1 JSON)]
  P --> A[(artifacts model files)]

  J --> DC[src/data client + repositories]
  DC --> HOOK[src/app/useAsyncResource]
  HOOK --> PAGES[src/pages]
  A --> BM[pipeline/browser_model.py]
  BM --> BJSON[(forecast-model.json)]
  BJSON --> BF[src/lib/browserForecast.ts]
  BF --> LAB[LabPage]

  PAGES --> DOMAIN[src/domain pure helpers]
  PAGES --> COMP[src/components]
  COMP --> VIZ[DataViz]
  PAGES --> CSS[src/styles/m9.css]
```

## 2. Frontend layers

### Presentation

`src/pages/` contains route composition. Pages own analytical state and event handlers but no longer implement raw fetching or retry-by-reload.

`src/components/` contains reusable presentational components: shell, maps, charts, tables, tooltips and data visualizations.

### Application

`src/app/`:

- `useAsyncResource.ts` — one loading/error/loading/retry lifecycle.
- `modelRegistry.ts` — facade for the four ML payloads.

`src/lib/router.ts` is the single source for routes and route groups.

### Domain

`src/domain/`:

- `stats.ts` — mean, median, stdDev, quantile.
- `dates.ts` — shiftDays, monthKey, weekKey, seasonKey, seasonFromMonth.
- `forecast.ts` — named anchor resolution and feature-row construction.

These functions are pure and independently tested.

### Data access

`src/data/`:

- `client.ts` — fetch, URL resolution, structured errors.
- `paths.ts` — all static JSON paths.
- `contracts.ts` — minimal runtime payload validation.
- `repositories/index.ts` — request deduplication, cache reset and domain-oriented repositories.

Compatibility wrappers remain in `src/lib/{forecast,risk,clusters,lstm,history}.ts`.

## 3. Python layers

```text
pipeline/
  common/       shared paths, IO, metrics, versioning, feature helpers, logging
  forecast.py   M7-A forecasting domain
  spike_risk.py M7-C research classifier
  node_clusters.py M7-D clustering
  lstm_benchmark.py M7-F benchmark
  browser_model.py browser model export and parity helper
  build.py      dataset and JSON publication
  cli.py        command tree
```

Scientific algorithms remain distinct. They are not forced into a common model interface because their targets, validation protocols and acceptance criteria differ.

`pipeline/common/` provides the public infrastructure boundary: paths, IO, metrics, versioning, feature helpers and structured logging. ML modules no longer import private helpers from `forecast.py`. Browser model export and inference resolve anchor features by name instead of positional indices.

## 4. Design patterns in use

| Pattern | Where | Reason |
|---|---|---|
| Repository | `src/data/repositories` | remove five duplicated loaders |
| Facade | `src/app/modelRegistry.ts` | aggregate four ML payloads with error awareness |
| Pipeline | `pipeline/` | preserve deterministic data and model stages |
| Dependency Injection | repositories and hooks accept fetch/reset functions | testability without network |
| Observer / reactive state | React hooks and props | linked maps/charts/tables |
| Registry | router groups, browser model bundle | avoid factory hierarchies |

No Strategy or Factory abstraction was added to force unrelated scientific models into one contract.

## 5. Static deployment

- Vite `base: "./"`
- hash routing
- versioned JSON under `public/data/`
- browser-side LightGBM inference
- `dist/` is a pure static artifact

Future CI, scheduled data refresh and deployment must remain separate responsibilities.
