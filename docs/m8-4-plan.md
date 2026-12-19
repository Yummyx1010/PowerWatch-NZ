# M8.4 implementation plan

## Evidence base

- Forecast artifacts: `artifacts/forecast/model_{10,50,90}.txt`, `metadata.json`; 44 fixed features; LightGBM v4 quantile boosters.
- Inference source of truth: `pipeline/forecast.py` (`build_feature_rows`, `apply_category_maps`, `calibrate_interval`, `infer_forecast`).
- Existing CLI: `python -m pipeline.cli forecast infer` regenerates static forecasts, never retrains.
- Frontend is Vite + React with a custom hash router and static JSON payloads; no runtime backend currently.
- Current shell problem: the sticky topbar is transparent while `page-stage` content scrolls underneath it; sticky table headers use `top: 0` and collide with it.

## Interaction architecture

1. **Global framework**
   - Introduce one final CSS layer (`m84.css`) for shell geometry and interaction states.
   - Make sticky topbar opaque with defined height; offset sticky table headers below it.
   - Portal floating tooltips to `document.body` so the `page-stage` transform cannot trap them.
   - Replace color-monotone cards with restrained purple/green/blue/orange module accents.

2. **Node Clustering workbench**
   - Keep PCA scatter as the primary selector.
   - Add cluster filter chips, node search, sortable columns and pagination.
   - Link scatter hover/click, profile cards and node rows into one selection state.
   - Add a cluster feature comparison chart and a separate scientific validation section for stability metrics and limitations.

3. **ML Overview workspace**
   - Prioritize Price Forecast with a primary action card.
   - Convert model cards into compact actionable tiles with status filters and key metrics.
   - Add direct navigation to Forecast Lab and each model workspace.
   - Keep research-only labels for spike risk, clustering and LSTM benchmark.

4. **Interactive Forecast Lab**
   - Add route `#/lab` under Machine Learning.
   - Add `pipeline/inference_api.py`: stdlib HTTP server, no new runtime dependency, loads the three persisted boosters once, verifies SHA-256 hashes from `metadata.json`, validates the 44-feature vector, applies calibration exactly as `forecast.py`, and returns `p10`, `p50`, `p90`, model version, feature version and limitation flags.
   - Add a Python test using a golden feature vector produced by the existing pipeline helpers to verify API parity and interval ordering.
   - Frontend Lab pre-fills a real node/date feature vector from static forecasts where available, allows editing numeric inputs, calls the local API, and visualizes prediction + interval against historical context.
   - No retraining, no fabricated inputs, no production alerting language.

5. **Other pages**
   - Reuse global search/sort/pagination patterns where long tables exist.
   - Preserve all existing exports, filters, map/chart linkage and scientific caveats.

## Scientific safeguards

- Target date must be strictly after feature date.
- Only the persisted artifact versions and hashes are accepted.
- Unknown categorical values map to `-1`; NaN remains NaN.
- `upper = max(p10, p90)` after calibration.
- Extreme-price and development-holdout limitations remain visible.
- The lab is a research tool, not an operational forecasting service.

## Rollout

Phase one deliverable for review: global framework + Market Overview fixes + Node Clustering + ML Overview + Forecast Lab. Remaining pages inherit the global interaction and visual system; deeper page-specific work follows after approval.
