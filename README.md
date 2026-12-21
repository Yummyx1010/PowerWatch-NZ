# NZ PowerWatch

A modern, public-data product for exploring New Zealand's wholesale electricity market.
Current scope: **M0–M8**, including the full-node wholesale history, interactive market and regional workspaces, explainable anomaly detection, historical analytics, an offline LightGBM next-day forecast workspace, a browser-side Forecast Lab using frozen model artifacts, a research-only Elevated Price Risk classifier, offline PCA/KMeans node behaviour clustering and an LSTM deep-learning forecasting benchmark.

## What works

- React + TypeScript + Vite front end with a modern colorful analytics design system and eleven
  responsive workspaces using hash routing (M2–M8).
- Functional Market Overview with a zoomable/filterable real price chart, node comparison,
  transparent Market Story and Final/Interim status handling (M3).
- Regional Intelligence with a Natural Earth basemap, 217 map-eligible nodes, price colouring,
  zoom/pan, search/filters, multi-node comparison, interactive spread analysis, rankings and
  island summaries (M4).
- Market Overview extended to the full node universe with market-wide versus selected-node metrics
  and shared node selection across Overview and Regions.
- Anomaly Intelligence with explainable spike/volatility/divergence detection, separate
  negative-price market events, interactive timeline, filtering, event details, recurring patterns
  and simultaneous clusters; summaries are integrated into Overview and Regions.
- Historical Analytics with custom date/node ranges, trend granularities, repeating patterns,
  year-over-year and node comparisons, distributions, duration/volatility views, calendar and
  time-of-day heatmaps, M5 anomaly filtering and CSV exports (M6).
- Forecast Intelligence workspace with offline LightGBM next-day nodal price forecasts,
  calibrated prediction intervals, out-of-sample backtests, frozen model provenance, baseline and
  walk-forward evaluation, grouped diagnostics and explainability (M7-A/B). No additional model
  families, external datasets or multi-horizon forecasts are included.
- Research-only Elevated Price Risk classifier with point-in-time P95 labels, Logistic Regression
  and LightGBM candidates, calibrated probabilities, event-level evaluation and frozen artifacts
  (M7-C). It did not meet all pre-registered acceptance criteria and is not a production risk service.
- Offline PCA/KMeans node behaviour clustering with price-derived features, k selection, temporal
  stability checks and market-interpretable cluster profiles (M7-D). This is descriptive research,
  not a trading signal.
- LSTM residual forecasting benchmark with identical chronological splits, frozen LightGBM and
  statistical baselines, extreme-price and walk-forward evaluation, training-cost accounting and
  a dedicated comparison page (M7-F). Results determine whether LSTM is formal or benchmark-only.
- Python pipeline with ~3 years of official Electricity Authority price data (M1).
- Incremental, checksummed downloads with an explicit manifest covering 58 source files.
- DST-exact trading-period timestamps (46/48/50 periods), Final vs Interim price status, and
  explicit handling of unmapped pricing nodes.
- CSV + Parquet historical datasets, quality reports and compact versioned JSON for React.
- Automated Python and frontend tests. No database, backend server, paid API or Astro.

## Run the project

### 1. Install dependencies

```bash
python -m pip install -r requirements.txt
npm install
```

### 2. Build the data (first time, or when sources change)

```bash
python -m pipeline.cli run
```

`run` performs `sync` (discover + incremental download + manifest) then `build`
(clean + validate + export). This downloads roughly 370 MB of official CSV files into
`data/raw/` and writes standardised Parquet/gzip-CSV files into `data/processed/`.
Both directories are gitignored. Re-running `run` reuses unchanged files and rebuilds
only revised sources.

Useful variants:

```bash
python -m pipeline.cli sync --start 2023-11-01 --end 2026-11-22
python -m pipeline.cli build --force
python -m pipeline.cli status
python -m pipeline.cli profile data/raw/20261119_FinalEnergyPrices.csv
python -m pipeline.cli download          # M0 small samples only
python -m pipeline.cli export            # M0 committed sample + summary JSON
python -m pipeline.cli forecast train    # train M7 LightGBM + write static forecasts
python -m pipeline.cli forecast infer    # regenerate forecasts from persisted model only
python -m pipeline.browser_model         # refresh browser inference JSON after model changes
python -m pipeline.cli risk train        # train/evaluate M7-C risk classifiers
python -m pipeline.cli risk infer        # regenerate risk scores from persisted artifacts
python -m pipeline.cli cluster train     # fit PCA/KMeans node clusters
python -m pipeline.cli cluster assign    # assign nodes using persisted clustering artifacts
python -m pipeline.cli lstm train        # train/evaluate the LSTM forecasting benchmark
python -m pipeline.cli lstm infer        # regenerate benchmark scores from persisted artifacts
```

### 3. Run the frontend

```bash
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). Navigation uses hash routes:
`#/overview`, `#/regions`, `#/anomalies`, `#/history`, `#/ml`, `#/forecast`, `#/lab`,
`#/risk`, `#/clusters`, `#/lstm` and `#/method`. These work on GitHub Pages without server rewrites.
All pages read committed versioned JSON snapshots; no fabricated prices or insights are rendered.
The Forecast Lab runs frozen LightGBM trees directly in the browser and requires no backend.

### 4. Build and test

```bash
pytest
npm test
npm run build
```

`npm run build` runs TypeScript checking and Vite, producing a fully static `dist/` directory
suitable for GitHub Pages. On Windows, Vitest 4 can fail when launched from a lower-case drive
path; run from an upper-case path, e.g. `cd /d D:\prog\github-files\PowerWatch`.

## Current data coverage

| Item | Value |
|---|---|
| Requested range | 2023-11-01 → 2026-11-22 |
| Final-price days | 1,084 (2023-11-01 → 2026-11-19) |
| Interim-price days | 3 (2026-11-20 → 2026-11-22) |
| Known gap | 2025-12-01 → 2025-12-31 (incomplete official monthly file) |
| Processed rows | 12,646,250 |
| Sources | 58 (35 complete monthly, 1 incomplete monthly, 19 daily final, 3 daily interim) |

See `data/manifest.json`, `data/quality-report.json` and `public/data/v1/` for the full detail.

## Project layout

```text
pipeline/                 Python ingestion, cleaning, validation and export
  common/                 Shared paths, IO, metrics, versioning, features and logging
  config.py               Verified URLs, node definitions, default history range
  sources.py              Official file discovery and gap detection
  download.py             Incremental downloads with SHA-256 and source metadata
  history.py              Manifest, coverage and sync logic
  timeutil.py             Authoritative NZST/NZDT trading-period mapping
  nodes.py                Node-region mapping with explicit overrides
  clean.py                Canonical standardisation preserving originals
  quality.py              Per-source and aggregate validation
  build.py                Dataset and versioned JSON export
  overview.py             Market Overview metrics and compact series
  regional.py             All-node daily matrix and regional metrics
  geo.py                  Official NZTM coordinate conversion
  anomalies.py            Explainable full-node anomaly detection
  cli.py                  python -m pipeline.cli <command>
data/raw/                 Full-size source downloads (gitignored)
data/processed/           Standardised Parquet + gzip CSV (gitignored)
data/manifest.json        Source and coverage manifest (committed)
data/quality-report.json  Aggregate quality report (committed)
data/samples/             Small committed real-data samples
public/data/              Static JSON consumed by React, including v1/
src/pages/                Eleven route-level analytical workspaces
src/app/                  Application services and async-resource hook
src/data/                 Typed data client, contracts, paths and repositories
src/domain/               Pure statistics, date and forecast domain helpers
src/components/           Shared shell, data provider, maps and chart components
src/lib/                  Compatibility loaders, formatting and hash routing helpers
src/styles/               Design tokens, global styles and consolidated visual system
tests/                    Python and Vitest test suites
docs/                     Data-source, data-dictionary and pipeline documentation
```

## Data attribution

Electricity Authority (New Zealand) —
`www.emi.ea.govt.nz provided by the Electricity Authority (New Zealand)`, CC BY 4.0.
See `docs/data-sources.md` for exact URLs, exclusions and platform risk.

## Scope discipline

The product is intentionally static: no database, paid API or deployed inference service.
Machine learning artifacts are frozen and versioned; research models remain clearly labelled
as research or benchmark work. GitHub Actions provides CI, incremental data refresh and GitHub
Pages deployment; see `docs/engineering/deployment.md`.
