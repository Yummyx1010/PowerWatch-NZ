# M7-A Forecast Model Card

- Model version: `m7-lightgbm-residual-v2`
- Feature version: `m7-daymean-features-v1`
- Target mode: `residual_vs_persistence_anchor`
- Created: `2026-12-06T11:36:12+00:00`
- Library versions: LightGBM `4.6.0`, pandas `2.2.2`, numpy `1.26.4`
- Seed: `42`

## Experimental history and test-set status

- Direct-target LightGBM was trained first and evaluated on the 2025-09 onward holdout; its MAE was worse than persistence.
- That comparison indirectly used the holdout for model selection, so it is not an untouched final test set.
- The residual target was then adopted as the fixed architecture; no hyperparameter search was run against the holdout.
- Test-set status: `development_holdout_indirectly_used_for_model_selection`
- Future evaluation strategy: Freeze the persisted model and feature schema, collect daily Final prices published after 2026-11-23, and evaluate prospectively via `forecast infer` plus an external score script. No retraining, threshold tuning or calibration changes are permitted before that read-out.

The 2025-09 onward split is called the development holdout below. It is not an untouched final test set.

## Objective

Predict the next calendar day's nodal daily mean price in NZ$/MWh by learning a residual over a persistence anchor, using only information published by the feature date.

## Data and leakage controls

- Training rows: `124256`
- Validation rows: `36984`
- Development holdout rows: `100997`
- Splits: `{'train_end': '2025-03-31', 'validation_start': '2025-04-01', 'validation_end': '2025-08-31', 'test_start': '2025-09-01'}`
- Dataset fingerprint: `75552ca2bdb1ddc8b94c19e7b33eac7c0362cf0a292cc062c3739abf7795e590`
- Development holdout fingerprint: `95f6e9314f08f054d64b9564ce5979155688fcdf15005fb3d15a40a480c38410`
- Point-in-time audit: `{'targetDateAfterFeatureDate': True, 'allTrainingLabelsFinal': True, 'targetsExcludedFromFeatureColumns': True, 'interimFeatureFlagPresent': True, 'calendarLagPolicy': 'Calendar-day lags; unavailable dates remain NaN and are never filled.', 'forecastCutoff': 'Features available by end of trading date D; target is trading date D+1.', 'passed': True}`
- Final-only labels; Interim prices are features with an explicit flag only.
- Calendar-aware lags; missing node-days and the December 2025 gap are never filled.
- No M5 anomaly features, M6 aggregates, weather, demand, fuel or outage data are used.

## Training and artifacts

- Actual training time: `218.831 s`
- Fixed walk-forward backtest time: `81.233 s`
- Model size: `1341694 bytes`
- Model hashes: `{'model_10.txt': '188e66efab4d6dfd1cbea3ee2fc10387d1360818e63594b8b350dd6b3665836f', 'model_50.txt': 'cc0239e5b047a4906adf322404d612f349a782cebcc832cb5a02dd2a9eccaeec', 'model_90.txt': 'f84f285ea6096bee03f6d9b6153b3f6d4034222bd7ae5ffeb556e928d51da436'}`
- Forecast generation time: `0.039 s`
- Best iterations: `{'0.1': 61, '0.5': 284, '0.9': 99}`
- Persisted artifacts: `model_10.txt`, `model_50.txt`, `model_90.txt`, `metadata.json`.

## Chronological walk-forward backtesting

| Fold | Test window | Evaluated samples | Model MAE | Persistence MAE | Lag7 MAE | Anchor MAE | Empirical coverage |
|---|---|---:|---:|---:|---:|---:|---:|
| wf-2025q4 | 2025-09-01 → 2025-11-30 | 22098 | 25.068 | 33.571 | 45.391 | 33.571 | 0.914 |
| wf-2026q1 | 2025-10-01 → 2025-12-31 | 14823 | 25.375 | 36.364 | 41.848 | 36.364 | 0.937 |
| wf-2026q2 | 2026-01-01 → 2026-03-31 | 19959 | 16.001 | 18.905 | 26.98 | 18.905 | 0.982 |
| wf-2026q3 | 2026-03-01 → 2026-05-31 | 22494 | 21.211 | 26.22 | 40.885 | 26.22 | 0.842 |
| wf-2026q4 | 2026-06-01 → 2026-08-31 | 22601 | 25.45 | 35.212 | 41.494 | 35.212 | 0.838 |

The fold protocol was fixed before the run and was not changed after inspecting results.

## Results on validation and development holdout

| Split | Samples | Model MAE | Model RMSE | Persistence MAE | Lag7 MAE | Anchor MAE | Rolling7 MAE | Seasonal MAE |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Validation | 36977 | 36.883 | 48.774 | 40.491 | 55.75 | 40.491 | 43.718 | 127.766 |
| Development holdout | 99268 | 22.837 | 32.452 | 28.367 | 36.942 | 28.367 | 28.42 | 87.763 |

### Development holdout detail

- Median absolute error: `17.356 NZ$/MWh`
- Nominal interval coverage: `0.9`
- Empirical interval coverage: `0.96`
- Mean interval width: `137.767 NZ$/MWh`
- Winkler interval score: `165.782`
- Quantile losses: p10 `7.742`, p50 `11.418`, p90 `7.436`
- Quantile consistency p10 ≤ p50 ≤ p90: `1.0`

### Grouped evaluation

- Extreme high-price slice: `{'model': {'mae': 296.786, 'rmse': 296.969, 'medianAbsoluteError': 295.688, 'count': 39}, 'persistence': {'mae': 289.418, 'rmse': 289.591, 'medianAbsoluteError': 287.905, 'count': 39}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.0, 'averageWidth': 164.484, 'intervalScore': 4377.513, 'quantileLossP10': 37.514, 'quantileLossP50': 148.393, 'quantileLossP90': 189.586, 'quantileConsistency': 1.0, 'count': 39}, 'count': 39}`
- Negative-price slice: `{'model': {'mae': 17.969, 'rmse': 17.969, 'medianAbsoluteError': 17.969, 'count': 1}, 'persistence': {'mae': 11.134, 'rmse': 11.134, 'medianAbsoluteError': 11.134, 'count': 1}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 1.0, 'averageWidth': 114.339, 'intervalScore': 114.339, 'quantileLossP10': 4.993, 'quantileLossP50': 8.985, 'quantileLossP90': 6.441, 'quantileConsistency': 1.0, 'count': 1}, 'count': 1}`
- Seasons: `{'Autumn': {'count': 22494, 'model': {'mae': 21.781, 'rmse': 28.234, 'medianAbsoluteError': 18.031, 'count': 22494}, 'persistence': {'mae': 26.22, 'rmse': 33.798, 'medianAbsoluteError': 22.362, 'count': 22494}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.973, 'averageWidth': 140.978, 'intervalScore': 153.458, 'quantileLossP10': 8.439, 'quantileLossP50': 10.89, 'quantileLossP90': 6.283, 'quantileConsistency': 1.0, 'count': 22494}}, 'Spring': {'count': 41778, 'model': {'mae': 23.056, 'rmse': 31.302, 'medianAbsoluteError': 17.216, 'count': 41778}, 'persistence': {'mae': 29.206, 'rmse': 40.729, 'medianAbsoluteError': 20.528, 'count': 41778}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.94, 'averageWidth': 135.38, 'intervalScore': 165.172, 'quantileLossP10': 7.47, 'quantileLossP50': 11.528, 'quantileLossP90': 7.558, 'quantileConsistency': 1.0, 'count': 41778}}, 'Summer': {'count': 12395, 'model': {'mae': 16.992, 'rmse': 23.613, 'medianAbsoluteError': 10.741, 'count': 12395}, 'persistence': {'mae': 16.955, 'rmse': 25.738, 'medianAbsoluteError': 8.17, 'count': 12395}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.985, 'averageWidth': 129.934, 'intervalScore': 131.59, 'quantileLossP10': 7.109, 'quantileLossP50': 8.496, 'quantileLossP90': 5.967, 'quantileConsistency': 1.0, 'count': 12395}}, 'Winter': {'count': 22601, 'model': {'mae': 26.687, 'rmse': 41.414, 'medianAbsoluteError': 22.606, 'count': 22601}, 'persistence': {'mae': 35.212, 'rmse': 51.668, 'medianAbsoluteError': 26.784, 'count': 22601}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.969, 'averageWidth': 143.281, 'intervalScore': 197.926, 'quantileLossP10': 7.899, 'quantileLossP50': 13.344, 'quantileLossP90': 9.162, 'quantileConsistency': 1.0, 'count': 22601}}}`
- Months: `{'01': {'count': 5589, 'model': {'mae': 13.04, 'rmse': 16.991, 'medianAbsoluteError': 10.169, 'count': 5589}, 'persistence': {'mae': 4.64, 'rmse': 8.706, 'medianAbsoluteError': 1.39, 'count': 5589}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 1.0, 'averageWidth': 116.848, 'intervalScore': 116.848, 'quantileLossP10': 6.336, 'quantileLossP50': 6.52, 'quantileLossP90': 5.349, 'quantileConsistency': 1.0, 'count': 5589}}, '02': {'count': 6806, 'model': {'mae': 20.237, 'rmse': 27.899, 'medianAbsoluteError': 12.088, 'count': 6806}, 'persistence': {'mae': 27.067, 'rmse': 33.826, 'medianAbsoluteError': 26.794, 'count': 6806}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.973, 'averageWidth': 140.68, 'intervalScore': 143.696, 'quantileLossP10': 7.744, 'quantileLossP50': 10.118, 'quantileLossP90': 6.475, 'quantileConsistency': 1.0, 'count': 6806}}, '03': {'count': 7564, 'model': {'mae': 18.498, 'rmse': 21.968, 'medianAbsoluteError': 19.182, 'count': 7564}, 'persistence': {'mae': 22.102, 'rmse': 27.427, 'medianAbsoluteError': 21.782, 'count': 7564}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.999, 'averageWidth': 141.569, 'intervalScore': 142.649, 'quantileLossP10': 8.487, 'quantileLossP50': 9.249, 'quantileLossP90': 5.724, 'quantileConsistency': 1.0, 'count': 7564}}, '04': {'count': 7335, 'model': {'mae': 25.115, 'rmse': 34.099, 'medianAbsoluteError': 18.532, 'count': 7335}, 'persistence': {'mae': 31.827, 'rmse': 41.348, 'medianAbsoluteError': 24.365, 'count': 7335}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.939, 'averageWidth': 141.284, 'intervalScore': 176.777, 'quantileLossP10': 9.108, 'quantileLossP50': 12.558, 'quantileLossP90': 6.795, 'quantileConsistency': 1.0, 'count': 7335}}, '05': {'count': 7595, 'model': {'mae': 21.83, 'rmse': 27.52, 'medianAbsoluteError': 16.121, 'count': 7595}, 'persistence': {'mae': 24.907, 'rmse': 31.352, 'medianAbsoluteError': 21.762, 'count': 7595}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.981, 'averageWidth': 140.096, 'intervalScore': 141.702, 'quantileLossP10': 7.744, 'quantileLossP50': 10.915, 'quantileLossP90': 6.346, 'quantileConsistency': 1.0, 'count': 7595}}, '06': {'count': 7350, 'model': {'mae': 17.519, 'rmse': 21.911, 'medianAbsoluteError': 13.069, 'count': 7350}, 'persistence': {'mae': 25.221, 'rmse': 30.189, 'medianAbsoluteError': 20.847, 'count': 7350}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.995, 'averageWidth': 134.16, 'intervalScore': 134.192, 'quantileLossP10': 7.216, 'quantileLossP50': 8.76, 'quantileLossP90': 6.202, 'quantileConsistency': 1.0, 'count': 7350}}, '07': {'count': 7625, 'model': {'mae': 30.426, 'rmse': 40.789, 'medianAbsoluteError': 26.582, 'count': 7625}, 'persistence': {'mae': 35.683, 'rmse': 52.476, 'medianAbsoluteError': 32.003, 'count': 7625}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.95, 'averageWidth': 142.317, 'intervalScore': 191.387, 'quantileLossP10': 7.73, 'quantileLossP50': 15.213, 'quantileLossP90': 8.955, 'quantileConsistency': 1.0, 'count': 7625}}, '08': {'count': 7626, 'model': {'mae': 31.785, 'rmse': 54.378, 'medianAbsoluteError': 22.446, 'count': 7626}, 'persistence': {'mae': 44.369, 'rmse': 65.423, 'medianAbsoluteError': 32.328, 'count': 7626}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.964, 'averageWidth': 153.034, 'intervalScore': 265.89, 'quantileLossP10': 8.725, 'quantileLossP50': 15.893, 'quantileLossP90': 12.221, 'quantileConsistency': 1.0, 'count': 7626}}, '09': {'count': 14655, 'model': {'mae': 21.595, 'rmse': 28.553, 'medianAbsoluteError': 16.882, 'count': 14655}, 'persistence': {'mae': 24.532, 'rmse': 34.167, 'medianAbsoluteError': 18.658, 'count': 14655}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.958, 'averageWidth': 135.556, 'intervalScore': 148.27, 'quantileLossP10': 7.152, 'quantileLossP50': 10.798, 'quantileLossP90': 7.04, 'quantileConsistency': 1.0, 'count': 14655}}, '10': {'count': 15159, 'model': {'mae': 20.834, 'rmse': 28.909, 'medianAbsoluteError': 13.053, 'count': 15159}, 'persistence': {'mae': 27.401, 'rmse': 39.654, 'medianAbsoluteError': 18.349, 'count': 15159}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.963, 'averageWidth': 134.789, 'intervalScore': 159.53, 'quantileLossP10': 7.243, 'quantileLossP50': 10.417, 'quantileLossP90': 7.473, 'quantileConsistency': 1.0, 'count': 15159}}, '11': {'count': 11964, 'model': {'mae': 27.661, 'rmse': 36.932, 'medianAbsoluteError': 23.126, 'count': 11964}, 'persistence': {'mae': 37.216, 'rmse': 48.686, 'medianAbsoluteError': 33.666, 'count': 11964}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.889, 'averageWidth': 135.913, 'intervalScore': 193.023, 'quantileLossP10': 8.146, 'quantileLossP50': 13.831, 'quantileLossP90': 8.301, 'quantileConsistency': 1.0, 'count': 11964}}}`
- Target years: `{'2025': {'count': 22098, 'model': {'mae': 25.068, 'rmse': 33.649, 'medianAbsoluteError': 19.258, 'count': 22098}, 'persistence': {'mae': 33.571, 'rmse': 45.78, 'medianAbsoluteError': 24.786, 'count': 22098}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.914, 'averageWidth': 133.81, 'intervalScore': 174.497, 'quantileLossP10': 7.483, 'quantileLossP50': 12.534, 'quantileLossP90': 7.932, 'quantileConsistency': 1.0, 'count': 22098}}, '2026': {'count': 77170, 'model': {'mae': 22.198, 'rmse': 32.101, 'medianAbsoluteError': 16.779, 'count': 77170}, 'persistence': {'mae': 26.877, 'rmse': 38.976, 'medianAbsoluteError': 20.552, 'count': 77170}, 'interval': {'nominalCoverage': 0.9, 'empiricalCoverage': 0.973, 'averageWidth': 138.901, 'intervalScore': 163.286, 'quantileLossP10': 7.816, 'quantileLossP50': 11.099, 'quantileLossP90': 7.293, 'quantileConsistency': 1.0, 'count': 77170}}}`
- Best nodes by MAE: `[('MAN2201', 19.033), ('ROX1101', 19.464), ('CYD0331', 19.47), ('ROX2201', 19.489), ('CYD2201', 19.5)]`
- Worst nodes by MAE: `[('OHG1101', 27.129), ('WEL0331', 26.787), ('MTO0331', 26.655), ('WHU1101', 26.576), ('MPE1101', 26.222)]`

Full per-node, per-month and per-season results with sample counts are persisted in `metadata.json`.

## Explainability

Top p50-model features by LightGBM gain:

- `cross_median`: 72347.276
- `day_of_month`: 68822.774
- `cross_std`: 67955.109
- `cross_min`: 66779.823
- `lag_1_change`: 66578.432
- `weekday`: 62645.348
- `cross_spread`: 62639.413
- `lag_1`: 61486.34
- `lag_1_min`: 55173.834
- `lag_1_max`: 47450.991
- `cross_max`: 46671.071
- `residual_anchor`: 40549.541
- `lag_14`: 35473.453
- `lag_28`: 34784.579
- `lag_3`: 32238.281

## Static forecast output

- Output: `public/data/v1/forecasts.json`
- Generated: `2026-12-06T11:36:21+00:00`
- Data version: `2026-11-23`
- As of: `2026-11-22`
- Stale after: `7 days`
- Is stale: `True`
- Record composition: `{'total': 7380, 'historicalBacktest': 7134, 'operationalForecast': 246, 'unpublishedTarget': 0, 'distinctNodes': 246, 'distinctTargetDates': 30}`
- Schema consistency: `{'allTargetDatesAreNextCalendarDay': True, 'allValuesAreModelOutputs': True, 'noIllustrativeValues': True, 'allP10LeP90': True, 'asOf': '2026-11-22'}`
- Every value is `valueKind = model_output` and `illustrative = false`.
- `historical_backtest` rows include observed prices; `operational_forecast` rows target dates after the data cut-off; `unpublished_target` rows have no published price.

## Limitations

- Price-only model; no weather, demand, fuel or outage inputs.
- Daily means smooth within-day spikes.
- Interim feature prices may be revised.
- December 2025 is a documented gap and is never filled.
- Extreme high-price events are not reliably predicted or covered by the intervals.
- The 2025-09 onward holdout was indirectly used for model selection; a prospective future evaluation is still required.
- Results are descriptive forecasts, not trading advice.
