# M10 Deployment Readiness Audit

Date: 2026-12-21

## 1. Repository state

- Branch: `main`
- Remote: `https://github.com/Yummyx1010/PowerWatch-NZ.git`
- Remote reachable: yes (`refs/heads/main` returned by `git ls-remote`)
- Last commit: `383d99f Enhance UI design, enrich data visualizations and improve interactive analytics`
- Working tree: 114 modified/deleted/untracked paths from M9/M10 work
- `gh` CLI: not installed locally; GitHub Actions can use `GITHUB_TOKEN`

**Action required:** commit the completed M9/M10 changes before the first automated deployment. No commit was made during this audit.

## 2. Toolchain and dependencies

- Python: 3.12.7
- Node: 24.14.0
- npm: 11.9.0
- Vite: 8.3.8
- `package-lock.json`: present
- `requirements.txt`: present and pinned
- `.github/workflows/`: absent before M10

CI will pin Python 3.12 and Node 24, use `npm ci`, and cache npm/pip.

## 3. Static deployment compatibility

- `vite.config.ts` uses `base: "./"` — compatible with GitHub Pages project sites.
- Routing is hash-based (`#/overview`, etc.) — deep links do not require a 404 fallback.
- `public/` contains static JSON, favicon and illustrations only.
- No backend service is required.
- Browser inference loads `public/data/v1/forecast-model.json` as a static asset.
- Add `public/.nojekyll` to prevent Jekyll processing of static artifacts.

## 4. Data and artifacts

- `public/data`: 15 MB
- `artifacts`: 39 MB, including 78 tracked screenshots
- Largest public payload: `forecasts.json` 3.4 MB
- No `.gitattributes` LFS rules; repository remains under normal GitHub size limits.
- Model artifacts are text/tree files plus PyTorch/joblib binaries; keep them in Git, not generated during CI.
- `manifest.json` has `schemaVersion 1.0`, `dataVersion 2026-11-23`, `sourceCount 58`, but no `generatedAt`.

**Fix:** add a separate `deployment-metadata.json` with generated time, data cutoff, schema version, model versions and SHA-256 hashes. Do not alter scientific payloads.

## 5. Secrets and credentials

- No API keys or tokens in pipeline source.
- Official Electricity Authority endpoints are public.
- GitHub Pages deployment uses `GITHUB_TOKEN` with `pages: write` and `id-token: write`.
- No repository secrets are required for CI, data refresh or deployment.

## 6. Validation and safety

- Existing tests: Python 60 passed, frontend 25 passed.
- Production build passes.
- Need explicit workflows for:
  - CI checks without downloading full history or retraining
  - scheduled data refresh using frozen models and atomic publication
  - GitHub Pages build/deploy with smoke tests
- Need validation script that rejects invalid JSON, NaN/Infinity, missing fields, empty arrays and schema mismatches.
- Data refresh must stage output in a temp directory and replace `public/data` only after validation.

## 7. Runtime limits

- GitHub-hosted Linux runners are sufficient.
- Python dependency installation is the slowest step due to PyTorch; use pip caching.
- Data refresh downloads incremental monthly CSVs only; do not run the full historical backfill.
- GitHub Pages artifact limit is comfortably satisfied by the ~15 MB static data plus ~450 KB JS bundle.

## 8. Release blockers

1. Commit current working tree changes.
2. Verify GitHub Pages is enabled for the repository (Settings → Pages → GitHub Actions).
3. First deployment will run after push to `main` or manual `workflow_dispatch`.
