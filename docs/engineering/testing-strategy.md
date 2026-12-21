# Testing Architecture

## Layers

| Layer | Tests | Location |
|---|---|---|
| Pure domain | statistics, dates, forecast anchor resolution | `tests/domain.test.ts` |
| Data access | fetch client, runtime contracts, repository cache/reset | `tests/dataAccess.test.ts` |
| Application state | `useAsyncResource` success/error/retry | `tests/useAsyncResource.test.tsx` |
| Scientific parity | Python ↔ browser LightGBM golden vectors | `tests/browserForecast.test.ts` |
| Frontend integration | route navigation, filters, selections, exports | `tests/App.test.tsx` |
| Python pipeline | time rules, clustering, forecast, inference API | `tests/test_*.py` |
| Visual regression | fixed-viewport screenshots | `reports/m9-baseline/visual*` |

## Principles

- Ordinary unit tests must not use live external APIs.
- Scientific tolerances must not be weakened to pass refactoring.
- Golden-vector parity must remain at 1e-6.
- Retry and cache tests must be deterministic.
- CI should verify committed artifacts, not regenerate science.

## Commands

```bash
python -m pytest -q
npm test
npm run typecheck
npm run build
python -m pipeline.cli status
```

Coverage tooling was unavailable in the M9.0 environment and remains a documented limitation.
