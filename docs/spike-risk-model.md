# M7-C Elevated Price Risk — Model Card

- Model version: `m7c-elevated-risk-v1`
- Feature version: `m7c-elevated-risk-features-v1`
- Selected model: `lightgbm`
- Selection status: `research_only`
- Production ready: `False`
- Operational use: `research_only_do_not_use_for_production_risk_decisions`
- Created: `2026-12-08T07:55:46+00:00`

## Target

Next-calendar-day node daily mean price exceeds the node-specific P95 threshold computed from strictly prior published prices.
This is an elevated-price risk screen, not an extreme-spike detector.

## Protocol

- Splits: `{'calibration_end': '2025-08-31', 'calibration_start': '2025-04-01', 'development_start': '2025-09-01', 'test_start': '2025-09-01', 'train_end': '2025-03-31', 'validation_end': '2025-08-31', 'validation_start': '2025-04-01'}`
- Walk-forward folds: `5`
- Pre-registered criteria: `{'apRelativeGainVsBaseRate': 0.5, 'foldApRelativeGainVsBaseRate': 0.25, 'minimumFoldsPassingAp': 4, 'minimumRocAuc': 0.7, 'minimumFoldRocAuc': 0.62, 'brierImprovementVsBaseRate': 0.1, 'calibrationSlopeLow': 0.7, 'calibrationSlopeHigh': 1.3, 'precisionMultipleOfBaseRate': 2.0, 'minimumRecallAtAlertBudget': 0.35, 'minimumEventRecall': 0.5, 'minimumDevelopmentEvents': 25}`
- Acceptance checks: `{'apGainPass': True, 'apRelativeGain': 359.743, 'beatsRegressionAp': True, 'beatsRegressionBrier': False, 'brierGain': -0.061, 'brierPass': False, 'calibrationPass': False, 'developmentEventsSufficient': False, 'eventRecallPass': False, 'foldApPass': False, 'foldRocPass': False, 'passed': False, 'pointInTimeAudit': True, 'precisionPass': True, 'recallPass': True, 'rocAucPass': True, 'apRelativeGainPercent': 35974.3, 'apMultipleOfBaseRate': 360.74}`
- Target feasibility: `{'developmentMarketEvents': 0, 'developmentPositives': 38, 'note': 'Strict expanding P95 is substantially rarer than the full-history P95 descriptive estimate; do not claim production readiness.', 'underpowered': True}`

## Results

| Model | AP | ROC AUC | Brier | Log loss | Precision | Recall | Alert rate |
|---|---:|---:|---:|---:|---:|---:|---:|
| lightgbm | 0.136 | 0.9495 | 0.0004 | 0.0037 | 0.052 | 0.526 | 0.004 |
| logistic | 0.1161 | 0.9701 | 0.0006 | 0.0027 | 0.06 | 0.789 | 0.005 |
| m7a_regression | 0.0004 | 0.5083 | 0.0004 | 0.0076 | 0.0 | 0.0 | 0.004 |

- Calibration: `{'intercept': -0.184, 'slope': 1.34}`
- Events: `{'eventFalseAlarms': 2, 'eventPrecision': 0.0, 'eventRecall': None, 'events': 0, 'marketDays': 413}`
- False alarms per month: `25.857`
- Point-in-time audit: `{'calendarGapsPreserved': True, 'excludedSources': ['M5 events', 'M6 aggregates', 'external data'], 'featureCutoff': 'End of feature date D; target D+1', 'finalTargetsOnly': True, 'finiteLabels': True, 'finiteThresholds': True, 'noM5OrM6Features': True, 'passed': True, 'targetAfterFeature': True, 'targetPolicy': 'Final labels only; Interim targets excluded', 'thresholdPolicy': 'Expanding node P95 using strictly prior published prices'}`

## Artifacts and reproducibility

- Training time: `403.82 s`
- Model hashes: `{'model_lightgbm.txt': 'd273d3c51de9d7dacf2bdf26ef641412754bacf9857da77eb2555fdd8fae595a'}`
- Static payload: `public/data/v1/spike-risk.json`
- Forecast generation time: `0.0 s`

## Limitations

- The target is P95 elevated price, not an extreme spike.
- Node-day observations are correlated; event-level metrics are primary for independence.
- Prices only; no weather, demand, fuel, outage or constraint data.
- A failed acceptance check means the result remains a research experiment only.
- Stale snapshots must never be treated as current risk signals.
