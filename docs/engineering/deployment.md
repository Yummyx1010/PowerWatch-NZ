# Deployment Guide

Live site: <https://yummyx1010.github.io/PowerWatch-NZ/>

## Architecture

NZ PowerWatch is a static client. No backend service runs in production.

```text
GitHub repository
  ├── CI workflow        validates code and committed artifacts
  ├── Data Refresh       updates static JSON with frozen models
  └── Deploy workflow    builds and publishes dist/ to GitHub Pages
```

All routes use hash routing, so deep links do not need a server-side 404 fallback. `vite.config.ts` uses `base: "./"`, and `public/.nojekyll` preserves static files.

## Workflows

| Workflow | Trigger | Purpose |
|---|---|---|
| `ci.yml` | push, PR, manual | tests, lint, typecheck, artifact validation, production build |
| `data-refresh.yml` | daily schedule, manual | incremental data sync, build, frozen-model inference, atomic publish |
| `deploy.yml` | push to main, manual, workflow_call | build and GitHub Pages deployment |

Data refresh commits use `[skip ci]` to avoid duplicate CI runs. After a successful data commit, the workflow triggers `deploy.yml`.

## First-time repository setup

1. In GitHub repository settings, open **Pages**.
2. Set **Build and deployment → Source** to **GitHub Actions**.
3. No repository secrets are required. The built-in `GITHUB_TOKEN` is used.
4. Ensure Actions have permission to write Pages (`pages: write`, `id-token: write` are declared in `deploy.yml`).

## Manual deployment

```bash
# from GitHub Actions UI
Actions → Deploy to GitHub Pages → Run workflow
```

Or push to `main`.

## Manual data refresh

```bash
Actions → Data Refresh → Run workflow
```

Optional inputs:

- `force`: reprocess discovered sources
- `start`: override start date
- `end`: override end date

## Local verification

```bash
python -m pytest -q
npm ci
npm test
npm run lint
npm run typecheck
npm run build
python tools/validate_payloads.py --public-dir public/data
python tools/smoke_test_build.py --dist-dir dist
```

## Artifact safety

- Source data: `data/raw/` and `data/processed/`, gitignored
- Frozen models: `artifacts/`, versioned with SHA-256 in `public/data/v1/deployment-metadata.json`
- Published JSON: `public/data/`, versioned in Git
- Data refresh stages output in a temporary directory and only replaces `public/data` after validation
- Research models remain marked `research_only`

## Rollback

GitHub Pages serves the last successful deployment. To roll back source data, revert the latest `chore(data): refresh static artifacts` commit and rerun `deploy.yml`.

## Observability

Each workflow writes:

- stage start/end group logs
- data cutoff and generated time
- model versions and hashes
- published file list and sizes
- a deployment summary in the Actions run
