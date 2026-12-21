# M9.0 — Maintainability Baseline

Status: baseline only. Production source, model artifacts, data and UI were not modified.

## 1. Purpose

This document establishes a reproducible pre-refactoring baseline for the M9 programme. It records measured facts, tool limitations, functional results, scientific invariants and visual state. It is not a refactoring proposal.

## 2. Measurement environment

| Tool | Version | Status |
|---|---|---|
| Python | 3.12.7 | measured |
| Node | v24.14.0 | measured |
| npm | 11.9.0 | measured via Bash; Python subprocess PATH unavailable |
| pylint | 2.16.2 / astroid 2.14.2 | measured; error pass crashes on Python 3.12 files |
| radon | unavailable | Maintainability Index not measured |
| pytest-cov | unavailable | Python coverage not measured |
| @vitest/coverage-v8 | absent | frontend coverage not measured |
| Microsoft Edge headless | installed | used for visual baseline |

No new runtime dependency was introduced. Two development-only scripts were added:

```text
tools/m9_baseline.py       structural metrics, complexity, import graph, duplicate blocks
tools/m9_functional.py     functional command timing and raw output capture
tools/m9_scientific.py     read-only scientific hashes and semantic invariants
```

Raw reports are stored under:

```text
reports/m9-baseline/raw/
reports/m9-baseline/visual/
```

## 3. Reproducible commands

```bash
python tools/m9_baseline.py
python tools/m9_functional.py
python tools/m9_scientific.py

npm run preview -- --port 4173 --host 127.0.0.1
# capture screenshots with Microsoft Edge headless, see visual-manifest.json
```

Primary validation commands recorded by `tools/m9_functional.py`:

```bash
python -m pytest -q
npm test
npm run typecheck
npm run build
python -m pylint pipeline --disable=all --enable=E,F --output-format=text
python -m pylint pipeline --disable=all --enable=R0902,R0913,R0914,R0915,R0912 --output-format=text
```

Exclusions: `node_modules`, `.pytest_cache`, `__pycache__`, `dist`.

## 4. Functional baseline

| Command | Result | Duration |
|---|---:|---:|
| `python -m pytest -q` | 46 passed, 1 warning | 10.130 s |
| `npm test` | 3 files passed, 17 tests passed | 3.304 s |
| `npm run typecheck` | passed | 4.604 s |
| `npm run build` | passed | 5.623 s |
| `pylint E,F` | rc=1, invalid due astroid crash on Python 3.12 | 11.581 s |
| `pylint complexity checks` | rc=8, 9.86/10 rating, valid messages | 3.152 s |

The pylint error pass produced `F0002 astroid-error` for several modules because pylint 2.16.2 / astroid 2.14.2 are not fully compatible with Python 3.12. Those results must not be treated as code defects. The complexity pass completed and is usable as a diagnostic.

No test failures or skips were observed in pytest or Vitest.

## 5. Static analysis and type safety

- TypeScript strict checking passed with `noUnusedLocals`, `noUnusedParameters` and `noFallthroughCasesInSwitch`.
- Python type checking was not available as a configured tool.
- Python Maintainability Index was not measured because radon is unavailable.
- Cognitive complexity was not measured because no supported tool is installed.
- Cyclomatic-like complexity was measured with a Python AST script. It is McCabe-style, not a formal radon score.
- TSX function spans were measured by brace matching. They are size indicators, not complexity scores.

## 6. Structural measurements

### File inventory

| Area | Files | Lines | Bytes |
|---|---:|---:|---:|
| `src/` | 63 | 16,355 | 618,238 |
| `pipeline/` | 24 | 6,829 | 274,934 |
| `tests/` | 19 | 2,051 | 83,829 |
| `public/data/v1/` | 13 | 53,105 | 14,882,325 |
| `artifacts/` | 90 | 561,651 | 23,424,640 |

### Large functions and components

Python function span leaders:

| Function | Lines |
|---|---:|
| `build_anomaly_payload` | 249 |
| `train_forecast` | 216 |
| `train_risk` | 206 |
| `train_lstm_benchmark` | 180 |
| `build_history` | 162 |

TSX function span leaders:

| Component | Lines |
|---|---:|
| `AnomaliesPage` | 456 |
| `ForecastPage` | 345 |
| `LabPage` | 252 |
| `RegionsPage` | 228 |
| `LstmPage` | 152 |

File and function length are diagnostic indicators, not absolute acceptance targets.

### Python cyclomatic-like complexity leaders

| Function | Score |
|---|---:|
| `build_overview_payload` | 39 |
| `build_anomaly_payload` | 35 |
| `build_regional_payload` | 34 |
| `_acceptance_checks` | 25 |
| `build_feature_rows` | 21 |

### Coupling and cycles

- Python local import edges detected: 2
- TypeScript local import edges detected: 133
- Python import cycles detected: 0
- TypeScript import cycles detected: 0

The Python import parser is conservative and misses some dynamic or aliased imports; it should be treated as a lower bound, not a complete dependency graph.

### Duplication

Method: exact stripped 8-line blocks across `.py`, `.ts`, `.tsx` source files.

- Duplicate blocks detected: 67
- Top duplicates are concentrated in repeated data loaders, retry handlers and helper patterns.

This is an exact-block indicator, not a token-level duplication percentage.

## 7. Scientific regression baseline

### Byte-level invariants

Recorded in `reports/m9-baseline/raw/scientific-baseline.json`:

- SHA-256 of every frozen forecast booster
- SHA-256 of forecast metadata
- SHA-256 of all committed v1 payloads
- Model hashes recorded in metadata
- Model hashes recorded in browser bundle

These hashes must remain unchanged unless a separately approved scientific run is performed.

### Numerical and semantic invariants

| Area | Baseline |
|---|---|
| Forecast model | `m7-lightgbm-residual-v2` |
| Feature contract | `m7-daymean-features-v1` |
| Forecast records | 7,380 |
| Forecast target range | 2026-10-25 → 2026-11-23 |
| Forecast test MAE | 22.837 |
| Forecast test RMSE | 32.452 |
| Empirical interval coverage | 0.96 |
| Mean interval width | 137.767 |
| Forecast stale flag | true, 14 days |
| Browser feature order matches Python | true |
| Risk status | research only |
| Risk acceptance | recorded in payload, research-only |
| Clustering | selected k and cluster counts recorded |
| LSTM | status, acceptance and fold record recorded |

### Inference parity

- `tests/browserForecast.test.ts` passed with 4 tests.
- It compares browser inference with Python golden vectors at 6-decimal tolerance.
- Browser and Python model feature order are byte-equivalent at the list level.

## 8. Data contract baseline

Contracts recorded for:

```text
manifest, coverage, quality, overview, regional, anomalies, history,
forecasts, spike-risk, node-clusters, lstm-benchmark, forecast-model
```

Observed inconsistency:

- Most payloads use `schemaVersion: "1.0"`.
- `forecast-model.json` uses `browser-forecast-v1`.
- Several payloads omit `dataVersion` or `generatedFor`.
- manifest `sourceCount = 58`, quality report `sourceCount = 57`; semantics are undocumented.

This is recorded, not corrected.

## 9. Freshness threshold investigation

Two policies exist:

- `src/lib/data.ts`: shell freshness is `fresh` when manifest `dataVersion` age is ≤ 30 days.
- `pipeline/forecast.py`: ML staleness uses `STALE_AFTER_DAYS = 7` and compares generated date with data version.

They measure different things: shell dataset age vs model payload age. However, the UI currently presents both as simple “current/stale” signals, which can confuse users. No unified policy is implemented in M9.0. M9.1 should introduce explicit labels such as “dataset age” and “model snapshot age”.

## 10. Visual regression baseline

14 screenshots were captured:

- 11 routes at 1600×1200
- overview, regions and lab at 1280×900

Manifest:

```text
reports/m9-baseline/raw/visual-manifest.json
```

Screenshots:

```text
reports/m9-baseline/visual/*.png
```

Conditions:

- URL template: `http://127.0.0.1:4173/?m9=<viewport>-<route>#/<route>`
- Microsoft Edge headless new
- virtual time budget 12,000 ms
- committed data snapshot
- default route state, no hover or manual filtering

These screenshots are the visual preservation baseline for later M9 stages.

## 11. Refined technical debt register

| ID | Debt | Evidence | M9 stage |
|---|---|---|---|
| TD-01 | Data contract versions inconsistent | `scientific-baseline.json` | M9.1 |
| TD-02 | Five duplicated data loaders | `src/lib/{forecast,lstm,clusters,risk,history}.ts` | M9.1 |
| TD-03 | Retry handlers use full reload | five page components | M9.2 |
| TD-04 | Staleness thresholds ambiguous | `data.ts` 30 days vs `forecast.py` 7 days | M9.2 |
| TD-05 | Anchor resolution uses indices | `row[31/0/20]` | M9.3 |
| TD-06 | Statistics helpers duplicated | mean/median/shiftDays copies | M9.3 |
| TD-07 | Private ML helper coupling | `spike_risk.py`, `lstm_benchmark.py`, `node_clusters.py` | M9.4 |
| TD-08 | Browser model export not in CLI | `pipeline/browser_model.py` | M9.4 |
| TD-09 | Large page components | span table above | M9.5 |
| TD-10 | CSS layer accumulation | 16 stylesheets | M9.5 |
| TD-11 | Coverage unavailable | pytest-cov / vitest coverage absent | M9.6 |
| TD-12 | Pylint incompatible with Python 3.12 | F0002 crash | M9.6 |
| TD-13 | Orphaned API | `pipeline/inference_api.py` unused by Lab | M9.4 decision |
| TD-14 | Orphaned PriceExplorer | no importer in `src/` | M9.5 decision |
| TD-15 | sourceCount mismatch | manifest 58 vs quality 57 | M9.1 |

Orphans were verified by source grep. No deletion was performed in M9.0.

## 12. M9 roadmap refinement and acceptance criteria

| Stage | Scope | Acceptance criteria |
|---|---|---|
| M9.1 | Data access and contracts | one fetch client, one path registry, all loaders migrated; contract tests pass; contract versions explicit |
| M9.2 | Application services | one async-resource hook; retry no longer reloads page; ML aggregation uses one facade |
| M9.3 | Domain and scientific logic | one implementation each for dates, statistics and anchor resolution; browser parity still passes |
| M9.4 | Python architecture | `pipeline/common/` introduced; no ML module imports private forecast helpers; browser model export in CLI |
| M9.5 | Frontend architecture | large components split; CSS layers consolidated; visual screenshots match baseline |
| M9.6 | Testing and QA | coverage tooling available; pinned tooling versions; no invalid pylint crashes; contract and loader tests added |
| M9.7 | Architecture documentation | current/target diagrams, ADRs, developer guide and before/after comparison complete |

## 13. Risks and rollback

- Pylint results must be split into valid and invalid passes until tooling is pinned.
- Visual CSS consolidation must be screenshot-gated.
- Python common-layer extraction must preserve JSON byte formatting.
- Contract changes must be additive before removals.
- Each M9 stage should be independently revertable.

## 14. CI and deployment implications

CI should verify, not regenerate science:

```bash
python -m pytest -q
npm test
npm run typecheck
npm run build
python -m pipeline.browser_model --check  # proposed for M9.4, not implemented in M9.0
```

Do not run `pipeline run` in CI: it downloads ~370 MB and rewrites processed data.

Scheduled data refresh, CI verification and website deployment must remain separate responsibilities.
