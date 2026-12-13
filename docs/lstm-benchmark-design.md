# M7-F LSTM Forecasting Benchmark — Pre-registered Design

This note fixes the benchmark design before training. It is not a claim that LSTM will outperform the frozen LightGBM model.

## 1. Prediction target

The LSTM predicts the same residual as M7-A:

```text
residual = final daily mean price(D+1) - residual_anchor(D)
prediction = residual_anchor(D) + predicted_residual
```

`residual_anchor` is the robust persistence anchor already defined in the frozen feature pipeline. Using the same target keeps the comparison fair and avoids changing the forecasting problem.

## 2. Data and leakage controls

- One row per node and feature date.
- Features use only prices and calendar information available by end of feature date D.
- Targets use Final prices only. Interim targets are excluded.
- Sequence windows contain the most recent `SEQUENCE_LENGTH` published feature rows for the same node, ending at D.
- Scalers are fitted on the training split only.
- The frozen M7-A model is used for prediction only, never retrained.
- No external datasets, M5 event features or M6 aggregates are used.
- The December 2025 gap is preserved; no missing date is interpolated.

## 3. Chronological protocol

```text
Train:        target_date <= 2025-03-31
Validation:   2025-04-01 .. 2025-08-31
Development:  2025-09-01 onward
```

Walk-forward folds match M7-A:

1. 2025-09-01 → 2025-11-30
2. 2025-10-01 → 2025-12-31
3. 2026-01-01 → 2026-03-31
4. 2026-03-01 → 2026-05-31
5. 2026-06-01 → 2026-08-31

Each fold refits the model and scalers using only data before the validation window.

## 4. Models

### LSTM

- Input: sequence of point-in-time price/calendar features.
- Output: scalar residual.
- Loss: Huber loss.
- Optimizer: AdamW.
- Early stopping on validation MAE.
- Deterministic seed.

### Baselines

1. Persistence anchor.
2. Previous-weekday price.
3. Seven-day mean.
4. Seasonal baseline.
5. Frozen M7-A residual LightGBM.

All models are evaluated on the same development samples. Baselines with unavailable values are excluded consistently across models.

## 5. Metrics

- MAE, RMSE and MAPE
- development holdout
- each walk-forward fold
- extreme high-price slice defined by the same train-period node p90 threshold used in M7-A
- training seconds, epochs, parameter count
- inference seconds

Accuracy is the primary comparison. Cost and complexity are reported but do not override scientific correctness.

## 6. Pre-registered retention criteria

LSTM is retained as a formal model only if all conditions hold:

1. Development MAE is at least `10%` lower than persistence.
2. Development MAE is no more than `5%` worse than M7-A.
3. Development RMSE is no more than `10%` worse than M7-A.
4. LSTM beats persistence in at least `4/5` walk-forward folds.
5. Extreme-high MAE is no worse than persistence and no more than `10%` worse than M7-A.
6. No evaluation window is tuned on after development evaluation begins.
7. Artifact hashes, configuration and metrics are reproducible.

If any condition fails, the LSTM remains a deep-learning benchmark only and is not presented as an operational replacement.
