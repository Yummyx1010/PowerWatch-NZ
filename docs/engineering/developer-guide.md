# Developer Guide

## Start locally

```bash
python -m pip install -r requirements.txt
npm install
npm run dev
```

Use hash routes such as `#/overview`, `#/lab`, `#/clusters`.

## Data and model refreshes

```bash
python -m pipeline.cli run
python -m pipeline.cli forecast infer
python -m pipeline.browser_model
```

`pipeline run` downloads large official datasets. Do not run it in CI.

## Quality checks

```bash
python -m pytest -q
npm test
npm run typecheck
npm run build
```

## Where to make changes

- New payload: `src/data/paths.ts`, `src/data/contracts.ts`, then a repository.
- New route: `src/lib/router.ts`; navigation groups derive from it.
- Reusable loading state: `src/app/useAsyncResource.ts`.
- Statistics/date logic: `src/domain/`.
- Shared visual primitives: `src/components/`.
- Visual system: `src/styles/m9.css`.
- Python shared helpers: `pipeline/common/`.

## Rules

- Do not edit generated model cards by hand.
- Do not change feature order without a scientific decision.
- Do not weaken numerical tolerances.
- Do not add backend services for static UI features.
- Do not redesign page layouts when fixing architecture.
