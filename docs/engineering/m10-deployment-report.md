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

Committed and pushed to `main` as `89670ae feat: add M9 refactoring, SaaS UI and M10 deployment workflows`.

Triggered runs:

- CI: `50765412873`
- Deploy to GitHub Pages: `50765412559`

GitHub Pages was not enabled at audit time (`/pages` API returned 404 and the Pages URL returned 404).

The first deploy run completed its build job successfully and produced a 4.61 MB `github-pages` artifact. The deploy job failed with:

```text
Error: Failed to create deployment (status: 404).
Ensure GitHub Pages has been enabled.
```

Formal publication requires one repository setting:

```text
Settings → Pages → Build and deployment → Source → GitHub Actions
```

After enabling it, rerun `Deploy to GitHub Pages` from the Actions tab. No code change is needed.
