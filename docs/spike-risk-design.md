# M7-C Elevated Price Risk — Pre-registered Design

This note freezes the target, protocol and acceptance criteria **before model training**. It is the scientific contract for the M7-C research experiment. Any later change must be recorded explicitly as a deviation.

## 1. Prediction target

For node `n`, feature date `D` and target date `D+1`:

```text
y(n, D+1) = 1 if daily_mean_price(n, D+1) > P95_threshold(n, D)
```

`P95_threshold(n, D)` is the 95th percentile of strictly prior daily mean prices for node `n`, using only observations published on or before `D`. It is recomputed as a point-in-time expanding statistic. At least 60 prior observations are required; earlier dates have no label.

The product-facing name is **Elevated Price Risk**. It is not an extreme-spike detector and must not be described as one.

## 2. Data and leakage controls

- Labels use **Final** target prices only. Interim target dates are excluded.
- Feature cut-off is end of trading date `D`; target is `D+1`.
- Calendar lags preserve gaps; the December 2025 gap is never filled.
- Percentile thresholds are strictly prior-only.
- No M5 event features, M6 full-history aggregates, weather, demand or outage data are used.
- The frozen M7-A model may be used only as a read-only baseline score generator.
- Calibration and decision-threshold fitting use the calibration split only. The development evaluation split is used once for final reporting.

## 3. Chronological protocol

```text
Train:        target_date <= 2025-03-31
Calibration:  2025-04-01 .. 2025-08-31
Development:  2025-09-01 onward
```

Walk-forward folds use the same fixed windows as M7-A:

1. 2025-09-01 → 2025-11-30
2. 2025-10-01 → 2025-12-31
3. 2026-01-01 → 2026-03-31
4. 2026-03-01 → 2026-05-31
5. 2026-06-01 → 2026-08-31

Each fold trains, calibrates and selects its threshold using only data before its test window.

## 4. Models and baselines

Baselines:

1. Expanding base rate.
2. Prior-only same-month base rate.
3. Previous-day exceedance persistence.
4. Previous-day market exceedance breadth.
5. M7-A regression-derived score, calibrated on the calibration split.

Candidate models:

1. Logistic Regression with standardization.
2. LightGBM binary classifier.

LightGBM is selected only if it materially improves on logistic regression and baselines under the criteria below.

## 5. Evaluation metrics

Primary:

- Average Precision / PR-AUC.

Secondary:

- ROC-AUC
- Brier score
- Log loss
- precision and recall
- precision/recall under a fixed 5% alert budget
- false alarms per node-month
- calibration slope and intercept
- event-level AP/ROC on market days with at least 10 exceeding nodes
- node, region, island, season, month and year groups

Accuracy is not used as a success criterion.

## 6. Pre-registered acceptance criteria

The selected model must satisfy all of the following on the development evaluation split:

1. PR-AUC is at least `50%` higher than the expanding base-rate baseline.
2. PR-AUC is at least `25%` higher than the baseline in at least `4/5` walk-forward folds.
3. ROC-AUC is at least `0.70`, with no walk-forward fold below `0.62`.
4. Brier score is at least `10%` lower than the expanding base-rate baseline.
5. Calibration slope is between `0.7` and `1.3`.
6. At the fixed 5% alert budget, precision is at least `2×` the base rate and recall is at least `0.35`.
7. Event-level recall for market days with at least 10 exceeding nodes is at least `0.50`.
8. The selected model beats the M7-A regression-derived baseline on PR-AUC and Brier score.
9. The development split contains at least `25` independent market events; otherwise the target is considered underpowered.
10. Point-in-time audit passes with no future data in labels, thresholds or features.

If these criteria are not met, the result is retained as a research experiment only. No production risk service is claimed.

## 7. Degenerate-window handling (fixed before final run)

- If a walk-forward calibration window contains fewer than two classes, Platt calibration falls back to the identity map `a=0, b=1`. This is not tuned on the evaluation window.
- If a test window contains no positives, PR-AUC and ROC-AUC are reported as unavailable and that fold is counted as non-evaluable for the fold-level AP criterion.
- These rules prevent accidental fitting on single-class data; they do not relax the acceptance thresholds.
