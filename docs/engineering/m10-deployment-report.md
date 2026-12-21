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

Deployment is ready in the repository. Formal publication requires GitHub Pages to be enabled with **Source = GitHub Actions**.

Status at report creation: pending repository settings confirmation.
