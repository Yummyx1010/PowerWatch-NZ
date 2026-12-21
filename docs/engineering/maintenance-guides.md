# Maintenance Guides

## Adding an analytical feature

1. Add the route to `src/lib/router.ts` if a new page is needed.
2. Add any payload to `DATA_PATHS` and a runtime validator in `src/data/contracts.ts`.
3. Create or reuse a repository in `src/data/repositories/`.
4. Keep page composition in `src/pages/`; put pure calculations in `src/domain/`.
5. Use `useAsyncResource` for loading/error/retry state.
6. Reuse `DataViz` primitives; do not copy chart logic.
7. Add tests for data contracts, domain helpers and critical interactions.

## Adding a model

1. Keep the scientific artifact immutable unless a separately approved training run is performed.
2. Add the model payload to the data contract layer.
3. Add a registry entry in `src/app/modelRegistry.ts` if it appears in ML Overview.
4. Preserve status semantics: validated, research, descriptive or benchmark.
5. Add inference parity tests if the model runs in the browser.
6. Document acceptance criteria and limitations in the model card.

## Adding a data source

1. Add source discovery in `pipeline/sources.py` and URL/config in `pipeline/config.py`.
2. Preserve Final/Interim status and DST period counts.
3. Add validation in `pipeline/quality.py`.
4. Export a versioned JSON payload.
5. Add path, validator and repository on the frontend.
6. Update `docs/data-dictionary.md` and `docs/data-sources.md`.

## Debugging

- Data not loading: check `DATA_PATHS`, validator message and browser Network tab.
- Stale state: reset the relevant repository; do not force a full page reload.
- Forecast mismatch: run browser parity test and verify feature order/hashes.
- Visual drift: compare screenshots in `reports/m9-baseline/visual-after/`.
- Python performance: check pipeline stage boundaries and use structured logs.
