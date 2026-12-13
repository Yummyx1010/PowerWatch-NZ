# M7-F LSTM Forecasting Benchmark — Model Card

- Model version: `m7f-lstm-benchmark-v1`
- Status: `deep_learning_benchmark_only`
- Created: `2026-12-10T03:06:09+00:00`
- Parameters: `7329`
- Training seconds: `230.641`

## Development results

| Model | MAE | RMSE | MAPE |
|---|---:|---:|---:|
| lstm | 28.468 | 37.955 | 13.833 |
| lightgbm | 22.548 | 32.207 | 2.696 |
| persistence | 27.971 | 40.296 | 1.794 |
| lag7 | 36.938 | 50.2 | 2.737 |
| rolling7 | 28.028 | 38.585 | 2.662 |
| seasonal | 88.843 | 105.289 | 93.719 |

## Extreme high-price slice

- Samples: `35`
- LSTM MAE: `275.788`
- LightGBM MAE: `297.311`
- Persistence MAE: `289.951`

## Acceptance

{
  "persistenceImprovement": -0.018,
  "persistenceImprovementPass": false,
  "maeVsLightGbm": 1.263,
  "maeVsLightGbmPass": false,
  "rmseVsLightGbm": 1.178,
  "rmseVsLightGbmPass": false,
  "foldsBeatingPersistence": 4,
  "foldsPass": true,
  "extremeVsLightGbm": 0.928,
  "extremePass": true,
  "foldCount": 5,
  "passed": false
}

## Limitations

- Price-only sequence model; no external demand, weather or outage data.
- LSTM is a residual forecaster, not an interval model.
- Development evaluation is used once after model selection by early stopping on validation only.
