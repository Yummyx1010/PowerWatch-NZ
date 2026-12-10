# M7-D Node Behaviour Clustering — Model Card

- Model version: `m7d-node-clusters-v1`
- Feature version: `m7d-node-behaviour-features-v1`
- Selected k: `3`
- Created: `2026-12-08T08:29:17+00:00`

## Objective

Group pricing nodes by historical price behaviour using only price data. This is descriptive market intelligence, not forecasting or trading advice.

## Features and protocol

- Node count: `249`
- Analysis window: `{'start': '2023-11-01', 'end': '2026-11-22'}`
- PCA components: `10`
- Explained variance: `[0.40846178717462706, 0.20258768169298483, 0.15639673317351385, 0.08790127836193587, 0.05177006779954575, 0.03771416893857289, 0.021807833625455714, 0.012222237859752641, 0.008270640002874951, 0.004663738396985837]`
- Feature definitions: `{'log_median_price': 'Log median daily mean price', 'log_price_p10': 'Log 10th percentile daily mean price', 'log_price_p90': 'Log 90th percentile daily mean price', 'price_iqr_log': 'Log interquartile range of daily means', 'daily_volatility': 'Standard deviation of daily mean price', 'relative_volatility': 'Volatility after removing the daily market median', 'mean_relative_to_market': 'Average deviation from the daily market median', 'p95_relative_to_market': 'Upper-tail deviation from the daily market median', 'market_correlation': 'Correlation with the daily market median', 'market_beta': 'Sensitivity to the daily market median', 'spike_rate_300': 'Share of days with daily mean at or above $300/MWh', 'spike_rate_500': 'Share of days with daily mean at or above $500/MWh', 'negative_day_rate': 'Share of days with negative daily minimum price', 'intraday_range': 'Difference between highest and lowest average half-hour price', 'peak_period_sin': 'Cyclic encoding of the highest-price trading period', 'peak_period_cos': 'Cyclic encoding of the highest-price trading period', 'evening_share': 'Evening half-hour mean relative to overall node mean', 'weekend_gap': 'Weekday minus weekend mean daily price', 'seasonal_range': 'Monthly mean range relative to node median', 'unexpected_period_rate': 'Share of days without 48 trading periods'}`
- Geography is used only for interpretation, never as a clustering input.

## Cluster search

| k | Silhouette | Calinski-Harabasz | Davies-Bouldin | Min cluster | Projected ARI | Early-vs-refit ARI |
|---:|---:|---:|---:|---:|---:|---:|
| 2 | 0.434 | 87.404 | 0.995 | 82 | 1.0 | 0.95 |
| 3 | 0.491 | 121.701 | 1.085 | 7 | 0.903 | 0.503 |
| 4 | 0.497 | 143.78 | 0.849 | 2 | 0.581 | 0.563 |
| 5 | 0.482 | 146.759 | 0.762 | 2 | 0.807 | 0.663 |
| 6 | 0.484 | 161.234 | 0.615 | 2 | 0.542 | 0.849 |
| 7 | 0.434 | 175.835 | 0.694 | 2 | 0.563 | 0.786 |
| 8 | 0.511 | 197.082 | 0.646 | 2 | 0.58 | 0.64 |
| 9 | 0.51 | 228.622 | 0.493 | 1 | 0.584 | 0.649 |
| 10 | 0.521 | 257.577 | 0.502 | 1 | 0.614 | 0.698 |

## Selected clusters

- Cluster 0: 160 nodes · islands {'NI': 148, 'Unknown': 12} · median log price 4.787 · volatility 122.769
- Cluster 1: 82 nodes · islands {'SI': 71, 'Unknown': 10, 'NI': 1} · median log price 4.747 · volatility 138.221
- Cluster 2: 7 nodes · islands {'NI': 3, 'Unknown': 2, 'SI': 2} · median log price 4.283 · volatility 47.57

## Artefacts

- Training time: `48.825 s`
- Model hashes: `{'model.joblib': 'd425aecdcb3fa11093d92b69367df39545a0bfc831b387b3c439236370002870'}`
- Static payload: `public/data/v1/node-clusters.json`

## Limitations

- Clusters describe historical behaviour and can drift with market structure.
- KMeans assumes roughly spherical clusters in PCA space.
- PCA components are statistical, not causal market factors.
- No external demand, weather, outage or constraint data are used.
- Cluster labels are not stable identifiers across independently refitted models.
