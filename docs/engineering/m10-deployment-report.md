# M10 Deployment & Release Report

## 1. Audit

See `docs/engineering/deployment-readiness-audit.md`.

Key findings:

- `main` branch, remote `Yummyx1010/PowerWatch-NZ`, remote reachable
- Python 3.12.7, Node 24.14.0, npm 11.9.0
- Vite `base: "./"`, hash routing, static-only deployment
- No workflows existed before M10
- 15 MB public data, 39 MB artifacts; no Git LFS required
- No secrets or API credentials required
- GitHub Pages site was not enabled at audit time

## 2. Implemented workflows

### `ci.yml`

Runs on push, PR and manual dispatch. It installs dependencies with caches, runs Python tests, frontend tests, ESLint, TypeScript checks, data contract validation, production build and build smoke test. It does not download full history or retrain models.

### `data-refresh.yml`

Runs daily or manually. It stages current artifacts in a temporary directory, performs incremental sync/build, regenerates inference artifacts from frozen models, writes deployment metadata, validates all payloads, atomically replaces `public/data`, commits with `[skip ci]`, and triggers deployment.

### `deploy.yml`

Runs on push to `main`, manual dispatch or workflow call. It validates committed data, builds the Vite output, smoke-tests static paths, uploads the Pages artifact and deploys with `actions/deploy-pages@v4`.

## 3. Safety tooling

Added:

```text
tools/validate_payloads.py
tools/write_deployment_metadata.py
tools/smoke_test_build.py
public/.nojekyll
```

Added ESLint:

```text
eslint.config.js
package.json lint script
```

Fixed contract validators for real `sample-summary.json` and `overview.json` shapes.

## 4. Validation results

- Python: 60 passed
- Frontend: 25 passed
- ESLint: passed
- TypeScript: passed
- Production build: passed
- Payload validation: 15 payloads passed
- Build smoke test: passed
- Workflow YAML: parsed successfully

## 5. Release status

Live site:

```text
https://yummyx1010.github.io/PowerWatch-NZ/
```

Successful deploy run after Pages was enabled:

```text
50767820086 — Deploy to GitHub Pages — Success
```

Verified live paths:

- `/` → 200, title `NZ PowerWatch — Energy Intelligence`
- `/assets/index-CRnX6nWI.js` → 200, 452,015 bytes
- `/assets/index-D75ye9Fg.css` → 200
- `/data/v1/manifest.json` → 200
- `/data/v1/forecast-model.json` → 200
- `/favicon.svg` → 200

Hash routing means deep routes such as `#/forecast` and `#/clusters` do not require server rewrites.

The initial CI run `50765412873` failed during Python tests. The most likely cause is an unpinned NumPy 2.x resolution on GitHub Actions while the project was developed against NumPy 1.26.4. `requirements.txt` now pins `numpy==1.26.4`; a fresh CI run is required to confirm.

The first deploy run `50765412559` failed only because Pages was not enabled. After enabling Pages, run `50767820086` succeeded without code changes.
