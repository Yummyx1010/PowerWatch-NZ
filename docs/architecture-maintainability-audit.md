# NZ PowerWatch — Architecture & Maintainability Audit

Status: pre-launch audit. This report is based on direct inspection of the repository. It does not change source code, models, data or scientific results.

## 1. Executive summary

NZ PowerWatch is a static, backend-free React application backed by a deterministic Python data pipeline and frozen machine-learning artifacts. The product architecture is fundamentally sound for its deployment target: hash routing, committed versioned JSON, no database, no paid API and no production inference service.

The main maintainability risk is not the overall shape but accumulated layering:

- 16 CSS stylesheets, 8,024 CSS lines, with five shell implementations layered on top of each other.
- Several 200–600 line React page components mixing data loading, derived state, presentation and export logic.
- Five duplicated frontend data-loader / cache / retry implementations.
- Python ML modules importing private helpers from `forecast.py`, making that module a de-facto utility layer.
- Two staleness clocks: shell data freshness uses 30 days, ML payloads use 7 days.
- Two product orphans: `pipeline/inference_api.py` and `src/components/PriceExplorer.tsx`.

The recommended programme is incremental: introduce a single data-access layer, one async-resource hook, pure domain helpers, a shared Python common layer, then collapse CSS layers and split large orchestrators. No new backend, database, framework or model family is required.

## 2. Current architecture diagram

```mermaid
flowchart LR
  EA[Electricity Authority CSV] --> P[Python pipeline]
  P --> RAW[data/raw gitignored]
  P --> PROC[data/processed gitignored]
  P --> JSON[public/data/v1/*.json]
  P --> ART[artifacts/* model cards + boosters]

  ART --> F[forecast.py]
  ART --> R[spike_risk.py]
  ART --> C[node_clusters.py]
  ART --> L[lstm_benchmark.py]

  JSON --> DP[DataProvider + ad-hoc loaders]
  JSON --> BL[browserForecast.ts]
  ART --> BM[browser_model.py]
  BM --> BJSON[forecast-model.json]
  BJSON --> BL

  DP --> PAGES[React pages]
  BL --> LAB[LabPage]
  PAGES --> VIZ[DataViz + SVG charts]
  PAGES --> CSS[16 layered stylesheets]
  LAB --> CSS
```

## 3. Current module dependency analysis

### Measured inventory

| Area | Measurement |
|---|---|
| `src/` | 16,355 lines across 62 TS/TSX/CSS files |
| CSS | 8,024 lines across 16 stylesheets |
| `pipeline/` | 6,829 lines across 24 modules |
| `tests/` | 2,050 lines; 47 Python `def test_` declarations; 14 frontend `it()` declarations |
| Largest frontend file | `src/pages/HistoryPage.tsx` — 1,057 lines |
| Largest Python file | `pipeline/forecast.py` — 1,354 lines |
| Git-tracked `artifacts/` | 23 MB |
| Git-tracked `public/` | 17 MB |

### Notable dependency hotspots

- `pipeline/forecast.py` is both a domain model and the shared utility bin for ML modules.
  - `spike_risk.py`, `lstm_benchmark.py` and `node_clusters.py` import private helpers such as `_write_json`, `_round`, `_sha256_file`, `_data_version` and `_iso_now`.
- `pipeline/cli.py` orchestrates all commands and repeats hardcoded paths such as `artifacts/forecast`.
- `src/App.tsx` constructs all page elements on every render, although only one is displayed.
- `src/pages/MlOverviewPage.tsx` directly aggregates four concrete loaders.
- `src/pages/LabPage.tsx` depends on both `forecast.ts` defaults and `browserForecast.ts` inference.

### Architectural strengths

- Static `dist/` deployment contract with `vite.config.ts` `base: "./"` and hash routing.
- Strict TypeScript with `noUnusedLocals`, `noUnusedParameters` and typed payload contracts.
- Strong isolated utilities: `pipeline/timeutil.py`, `pipeline/geo.py`, `pipeline/config.py`.
- SHA-256 download reuse and model hashes in metadata.
- Pre-registered scientific designs and generated model cards.
- Python↔browser inference parity test.

## 4. Maintainability assessment

### Comprehensibility

**Moderate.** Data contracts and model cards are explicit, but the code story is harder to follow than the documentation story.

Evidence:

- `README.md` previously described five pages; router now has eleven.
- `src/styles/global.css` imports 16 stylesheets. Shell selectors are redefined across `dashboard.css`, `enterprise.css`, `unified.css`, `redesign.css`, `sales.css` and `m84.css`.
- Five data loaders repeat the same cache/fetch pattern: `forecast.ts`, `lstm.ts`, `clusters.ts`, `risk.ts`, `history.ts`.

### Alterability

**Weak to moderate.** Page-local state and orchestration make changes high-impact.

Evidence:

- `HistoryPage` function spans 615 lines and contains 14 `useState` hooks, four `useEffect` hooks, derived transforms, charts and CSV export.
- `AnomaliesPage` function spans 456 lines.
- `train_forecast` spans 218 lines; `train_risk` 208; `build_anomaly_payload` 251.
- Adding a new model route requires touching router, sidebar, topbar, App page map and ML Overview registry.

### Testability

**Moderate.** Critical invariants are covered, but isolation is inconsistent.

Evidence:

- Module-level cached promises are not reset in `tests/App.test.tsx`, limiting independent loader tests.
- Five retry handlers use `window.location.reload()`, coupling pages to browser remount.
- Complex ML modules have few direct tests relative to size.
- `tests/browserForecast.test.ts` provides genuine cross-language scientific parity and should be preserved.

## 5. Prioritized technical debt register

| ID | Debt | Severity | Evidence | Recommended action |
|---|---|---|---|---|
| D01 | Two staleness clocks | Critical | `src/lib/data.ts:311-321` 30 days; `pipeline/forecast.py:28` 7 days | Define one freshness contract per payload; render domain-specific labels |
| D02 | Anchor feature indices duplicated | Critical | `browserForecast.ts:89`, `browser_model.py:81` use `row[31/0/20]` | Generate named anchor fields in model bundle; remove positional magic numbers |
| D03 | CSS layer accumulation | High | 16 stylesheets, 8,024 lines | Collapse after visual regression baseline |
| D04 | Five loader/cache implementations | High | five `src/lib/*.ts` loaders | One `fetchJson` client + `useAsyncResource` |
| D05 | Private-helper coupling in ML | High | three ML modules import `forecast.py` `_helpers` | Create `pipeline/common/` public utilities |
| D06 | Large page components | High | `HistoryPage`, `AnomaliesPage`, `ForecastPage` | Extract hooks and pure view components |
| D07 | Orphaned inference API | Medium | `pipeline/inference_api.py` not used by Lab | Delete or explicitly document as optional parity tool |
| D08 | Orphaned PriceExplorer | Medium | no importer; stale test name | Delete component and fix test name |
| D09 | No pipeline logging | Medium | no `logging` imports; only `print()` | Add stdlib logging with levels |
| D10 | Contract version inconsistency | Medium | `browser-forecast-v1` vs `1.0`; missing `dataVersion` fields | Add a payload registry with per-contract versions |
| D11 | `sourceCount` 58 vs 57 | Medium | manifest vs quality report | Document discovered vs processed count or reconcile |
| D12 | Hardcoded cwd paths | Low | `pipeline/cli.py:21-39` | Use project-root paths from `pipeline/common/paths.py` |

## 6. SOLID assessment

| Principle | Assessment | Evidence |
|---|---|---|
| SRP | Mixed | Large page and training orchestrators own multiple concerns |
| OCP | Weak in ML and routing | Adding a model requires edits in several registries |
| LSP | Not exercised | `median` returns `null` in one module and `NaN` in another |
| ISP | Reasonable | Shared primitives are small and focused |
| DIP | Weak | Pages depend on concrete loaders and `window.location.reload()` |
| DRY | Materially violated | loaders, retries, date helpers, JSON writers, feature lists |
| KISS | Mixed | Static deployment is simple; CSS cascade and loader duplication are not |
| YAGNI | Violated locally | orphaned API, orphaned component, redundant CSS layers |

## 7. Design pattern suitability matrix

| Pattern | Problem | Verdict | Notes |
|---|---|---|---|
| Strategy | Multiple model algorithms with separate contracts | Optional | Useful only after a shared inference interface exists; do not force forecast/risk/cluster into one abstraction |
| Factory | Model construction in CLI and browser bundle loading | Optional | A small registry is enough; full factory is unnecessary |
| Repository | Frontend data access duplication | Necessary | A single typed data client/path registry solves real duplication |
| Adapter | External EA sources and heterogeneous payloads | Optional | Pipeline already has adapters; formalise only if adding sources |
| Pipeline | Data processing and model workflows | Already present | Preserve; split stages rather than add a framework |
| Facade | Four ML loaders in ML Overview | Useful | One `modelRegistry` service can aggregate errors and metadata |
| Observer / reactive state | Linked map/chart/table selection | Already present via React state | No external state library needed |
| Dependency Injection | Testability of loaders and inference | Selective | Inject fetch/client into loaders; do not add a DI container |

## 8. Target architecture

```mermaid
flowchart TB
  subgraph Presentation
    Pages[pages: composition only]
    Components[components: reusable views]
  end
  subgraph Application
    Provider[DataProvider]
    Registry[route + payload registry]
    Hook[useAsyncResource]
  end
  subgraph Domain
    Prices[prices.ts]
    History[history.ts]
    Anomalies[anomalies.ts]
    Forecast[forecast.ts]
  end
  subgraph DataAccess
    Client[fetchJson<T>]
    Contracts[payload contracts]
    Paths[data paths]
  end
  subgraph Python
    Common[common: paths/io/features/metrics/versioning]
    Models[forecast/risk/clusters/lstm]
    Build[build + CLI orchestration]
  end

  Pages --> Provider --> Hook --> Client
  Pages --> Components
  Pages --> Domain
  Domain --> Contracts
  Client --> Paths
  Build --> Common
  Models --> Common
  Build --> JSON[(public/data/v1)]
  Models --> Artifacts[(artifacts)]
```

## 9. Proposed repository structure

```text
src/
  app/            DataProvider, registry, useAsyncResource
  data/           client.ts, contracts.ts, paths.ts
  domain/         prices.ts, history.ts, anomalies.ts, forecast.ts
  components/     shared view components, DataViz, shell
  features/       optional feature-scoped components
  pages/          route composition only
  styles/         tokens.css + consolidated per-concern stylesheets

pipeline/
  common/         paths.py, io.py, features.py, metrics.py, versioning.py
  forecast.py     domain algorithm only
  spike_risk.py
  node_clusters.py
  lstm_benchmark.py
  browser_model.py
  build.py        orchestration
  cli.py          command tree

docs/
  README.md
  data-dictionary.md
  data-sources.md
  pipeline.md
  anomaly-methodology.md
  history-analytics.md
  forecast-model.md
  spike-risk-design.md
  spike-risk-model.md
  node-clustering.md
  lstm-benchmark-design.md
  lstm-benchmark.md
  architecture-maintainability-audit.md
```

## 10. Testing strategy and baseline

### Current measured baseline

- 47 Python test declarations.
- 14 frontend test declarations.
- 3 frontend test files after browser parity test.
- Critical scientific tests exist for time correctness, feature encoding, model artifacts and browser parity.
- Coverage percentage, cyclomatic complexity and duplication percentage were not measured.

### Priority order

1. Scientific regression: point-in-time, leakage, feature order, calibration, artifact hashes.
2. Data-contract tests: required fields, version, staleness, source count semantics.
3. Pure domain helpers: mean, median, quantile, shiftDays, anchor resolution.
4. Loader tests: success, HTTP error, timeout, cache reset and retry without reload.
5. Interaction tests: node selection, filters, pagination, chart/detail linkage.
6. Production build test: static `dist/` paths and hash routes.

### Acceptance criteria

- No test relies on `window.location.reload()`.
- All scientific payloads have explicit `dataVersion`, `generatedFor` and contract version.
- Anchor resolution uses named features, not positional indices.
- Browser parity test remains at 1e-6 tolerance.
- Every loader has error and reset tests.

## 11. Refactoring roadmap

### Stage 1 — Data access unification

- Add `src/data/client.ts`, `paths.ts`, `contracts.ts`.
- Replace five loader fetch bodies; keep exported loader signatures.
- Add `resetAllData()`.

Acceptance: all pages render unchanged; loader error tests pass.

### Stage 2 — Application state and retry

- Add `useAsyncResource`.
- Replace five reset/reload handlers.
- Migrate `MlOverviewPage` aggregate loading.

Acceptance: retry preserves route-local state; no full reload.

### Stage 3 — Pure domain helpers

- Extract date, statistics and anchor helpers.
- Add unit tests.
- Remove local copies.

Acceptance: no duplicated `shiftDays`, `median` or anchor resolution.

### Stage 4 — Python common layer

- Move shared IO, versioning, metrics and paths into `pipeline/common/`.
- Replace private imports from `forecast.py`.

Acceptance: each ML module imports only public helpers; scientific outputs byte-identical.

### Stage 5 — Orphan and CSS decisions

- Delete or document `inference_api.py` and `PriceExplorer.tsx`.
- Consolidate CSS layers using screenshot regression.

Acceptance: identical screenshots for all key routes; no orphaned source.

### Stage 6 — Split large orchestrators

- Split page hooks and Python training stages.
- Preserve public function signatures.

Acceptance: no function/component over 250 lines without explicit exception.

## 12. Risks, trade-offs and rollback

- CSS collapse is visually risky: do it with screenshots and one layer at a time.
- Python common extraction must preserve JSON byte formatting to avoid false scientific diffs.
- Data contract changes must be additive first; remove fields only after UI migration.
- Deleting orphans must be verified against grep and test names.
- Rollback strategy: each stage is a separate commit with tests and screenshots; revert one commit, not a batch.

## 13. Acceptance criteria for the whole initiative

- Static-only deployment remains.
- No retraining or scientific result changes.
- All model cards and pre-registered designs remain intact.
- Staleness meaning is unambiguous.
- Data loading has one implementation.
- Anchor resolution has one named implementation.
- CSS has no superseded shell layers.
- Large components are split into composable units.
- GitHub Actions can run `pytest`, `npm test`, `npm run build` and contract checks deterministically.

## 14. GitHub Actions implications

Recommended checks:

```yaml
pytest
npm test
npm run build
python -m pipeline.cli status
```

Do **not** run `pipeline run` in CI: it downloads ~370 MB and rewrites data. CI should verify committed artifacts and contracts, not rebuild scientific outputs.

Add a deployment job only after the above checks pass and after an explicit release decision. The static `dist/` output is suitable for GitHub Pages with `base: "./"` and hash routes.
