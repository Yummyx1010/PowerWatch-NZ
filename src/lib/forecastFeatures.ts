export const FORECAST_NUMERIC_FEATURES = [
  "lag_1", "lag_2", "lag_3", "lag_7", "lag_14", "lag_28",
  "lag_1_min", "lag_1_max", "lag_1_change", "lag_1_negative",
  "rolling_mean_7", "rolling_mean_14", "rolling_mean_30", "rolling_median_30",
  "rolling_std_7", "rolling_std_14", "rolling_std_30",
  "rolling_min_7", "rolling_max_7", "rolling_count_30",
  "cross_median", "cross_mean", "cross_std", "cross_min", "cross_max", "cross_spread",
  "node_relative_to_market", "baseline_persistence", "baseline_lag7", "baseline_rolling7",
  "baseline_seasonal", "residual_anchor", "baseline_anchor",
  "weekday", "month", "day_of_month", "season_code", "expected_periods",
  "is_weekend", "is_dst_period_day", "feature_is_interim",
] as const;

export type ForecastFeatureName = (typeof FORECAST_NUMERIC_FEATURES)[number];

export const FEATURE_GROUPS: Array<{ label: string; features: ForecastFeatureName[] }> = [
  { label: "Recent prices", features: ["lag_1", "lag_2", "lag_3", "lag_7", "lag_14", "lag_28", "lag_1_min", "lag_1_max", "lag_1_change", "lag_1_negative"] },
  { label: "Rolling context", features: ["rolling_mean_7", "rolling_mean_14", "rolling_mean_30", "rolling_median_30", "rolling_std_7", "rolling_std_14", "rolling_std_30", "rolling_min_7", "rolling_max_7", "rolling_count_30"] },
  { label: "Cross-market", features: ["cross_median", "cross_mean", "cross_std", "cross_min", "cross_max", "cross_spread", "node_relative_to_market"] },
  { label: "Baselines & calendar", features: ["baseline_persistence", "baseline_lag7", "baseline_rolling7", "baseline_seasonal", "residual_anchor", "baseline_anchor", "weekday", "month", "day_of_month", "season_code", "expected_periods", "is_weekend", "is_dst_period_day", "feature_is_interim"] },
];
