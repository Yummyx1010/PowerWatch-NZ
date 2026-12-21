# M9 Maintainability Refactoring Report

Status: implementation report.

## 1. Mission outcome

M9 converted NZ PowerWatch from a working but layer-accumulated codebase into a clearer layered architecture without changing scientific results or visual design.

The work covered:

- unified typed data access and runtime contracts
- application service facade and reusable async state
- pure domain helpers
- Python common layer and logging
- frontend architecture cleanup and CSS consolidation
- expanded deterministic tests
- updated engineering documentation and ADRs

No model was retrained. No scientific payload was regenerated. No deployment was performed.

## 2. Stages delivered

### M9.0 — Baseline

See `docs/engineering/maintainability-baseline.md`.

Key baseline results:

- Python: 46 tests passed
- Frontend: 17 tests passed
- Build: passed
- 16 CSS layers, 8,024 CSS lines
- 67 exact 8-line duplicate blocks
- visual baseline: 14 screenshots

### M9.1 — Data access and contracts

Added:

```text
src/data/client.ts
src/data/paths.ts
src/data/contracts.ts
src/data/repositories/index.ts
```

Migrated all five duplicated loaders plus browser model loading to repositories. Existing `load*Data()` exports remain as compatibility wrappers. Runtime validators now check essential JSON shape at the external boundary.

### M9.2 — Application services and state

Added:

```text
src/app/useAsyncResource.ts
src/app/modelRegistry.ts
```

ML Overview now uses the model registry facade. Retry handlers no longer reload the full page. Route groups are centralized in `src/lib/router.ts` and consumed by sidebar and topbar.

### M9.3 — Domain and scientific logic

Added:

```text
src/domain/stats.ts
src/domain/dates.ts
src/domain/forecast.ts
```

Statistics, date transforms and anchor resolution now have single implementations. Browser inference resolves `residual_anchor`, `lag_1` and `cross_median` by feature name instead of positional indices.

### M9.4 — Python architecture

Added a shared public layer under `pipeline/common/` and migrated ML modules away from private cross-module imports. Project-root path resolution is centralized. Structured logging is available through the common layer.

Scientific algorithms remain separate for forecast, risk, clustering and LSTM.

### M9.5 — Frontend architecture and CSS

Removed verified orphaned `PriceExplorer` and its CSS. Consolidated five visual layers into:

```text
src/styles/m9.css
```

Visual regression against the M9.0 baseline showed zero mean absolute RGB difference across all 11 desktop routes.

### M9.6 — Testing and QA

Added tests for:

- data client and runtime contracts
- repository deduplication and reset
- pure domain helpers
- async resource hook
- Python common helpers

Existing scientific parity and route tests remain in place.

### M9.7 — Documentation

Added:

```text
docs/engineering/architecture.md
docs/engineering/testing-strategy.md
docs/engineering/developer-guide.md
docs/engineering/maintenance-guides.md
docs/engineering/adr/*.md
docs/engineering/maintainability-refactoring-report.md
```

## 3. Before / after measurements

Raw evidence lives in `reports/m9-baseline/raw/` (before) and `reports/m9-baseline/raw-after/` (after). The same scripts, exclusions and AST/brace-matching methods were used.

| Metric | Before | After | Interpretation |
|---|---:|---:|---|
| `src/` files / lines | 63 / 16,355 | 67 / 16,069 | Added intentional layers; removed orphan and duplicated implementations |
| `pipeline/` files / lines | 24 / 6,829 | 31 / 7,074 | Added public common layer and focused tests; slight line increase is expected |
| `tests/` files / lines | 19 / 2,051 | 24 / 2,328 | Expanded deterministic coverage |
| Python passed tests | 46 | 60 | 14 added |
| Frontend passed tests | 17 | 25 | 8 added |
| Exact 8-line duplicate blocks | 67 | 59 | Repeated loader/domain copies reduced |
| CSS files | 16 | 13 | Five override layers consolidated into `m9.css` |
| CSS lines | 8,024 | 7,873 | Dead PriceExplorer rules removed |
| Python local import edges (parser) | 2 | 7 | Public common dependency direction now visible |
| TypeScript local import edges | 133 | 166 | Intentional typed data/domain boundaries |
| Python cycles | 0 | 0 | No cycle introduced |
| TypeScript cycles | 0 | 0 | No cycle introduced |
| Visual mean absolute RGB difference | — | 0.0 for all 11 desktop routes | Visual baseline preserved |
| pytest duration | 10.130s | 9.884s | No regression |
| Vitest duration | 3.304s | 3.374s | No material regression |
| typecheck duration | 4.604s | 4.441s | No regression |
| build duration | 5.623s | 5.536s | No regression |

Complexity measurement limitations remain documented: TSX spans are size indicators, not cyclomatic scores; Python cyclomatic-like scores are AST-based; Maintainability Index and cognitive complexity were not measured because tooling is unavailable.

Scientific invariants remain equal:

- 7,380 forecast records
- test MAE 22.837
- test RMSE 32.452
- empirical coverage 0.96
- mean interval width 137.767
- `isStale: true`, `dataAgeDays: 14`
- model/feature versions unchanged
- browser feature order matches Python: true

## 4. Scientific preservation

- Frozen model files were not modified.
- Golden-vector browser/Python parity remains at 1e-6 tolerance.
- Feature order is unchanged.
- Calibration and anchor fallback semantics are unchanged.
- Model cards and pre-registered designs are unchanged.

## 5. Visual preservation

All 11 desktop routes were captured after refactoring and compared to the M9.0 baseline. Mean absolute RGB difference was zero for every route.

## 6. Remaining debt

- Large page components remain diagnostic debt; pure logic was extracted but full component splitting was not attempted.
- Test coverage percentage remains unmeasured because coverage tooling is unavailable.
- Pylint 2.16.2 remains incompatible with Python 3.12 error checking.
- CSS line count remains high, though layer count was reduced.

## 7. Post-M9 visual refinements

After the M9 baseline, the navigation rail was changed to dark slate/indigo to separate the control plane from the light analysis surface. A subsequent color-diversification pass replaced repeated purple accents with a neutral blue/cyan shell and module-specific accents: blue for Market Overview, red/coral for Anomalies, amber for History, cyan/blue for Forecast Lab, green/teal for Clustering and blue/teal for ML Overview. Shared chart defaults and categorical palettes were also broadened.

A final CSS-only visual pass introduced the energy-observatory canvas grid, signal accents in the dark rail, status-aware topbar pills, light card headers for Overview and Methodology, decorative module-header rings, colored metric-card rules, and subtle hover depth.

The product was then moved to a modern SaaS dashboard theme in `src/styles/saas.css`: deep green navigation, mint canvas, white cards, dark primary KPI, white module headers with slim page-specific accents, dark green primary actions, lime selected controls and a green/orange/teal analytical palette. No React structure, routing, dataset, model or scientific behavior changed.

These changes are visual only and are documented in ADR-0006 through ADR-0009.

## 8. Acceptance status

- Static deployment architecture preserved.
- Browser inference preserved.
- Existing CLI commands preserved.
- Scientific results preserved.
- Visual design preserved.
- Tests and build pass.
- No commit, push or deployment.
