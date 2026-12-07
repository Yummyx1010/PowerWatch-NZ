export interface FeatureInfo {
  label: string;
  description: string;
  group: "Market" | "Recent price" | "Calendar" | "Node";
}

export const FEATURE_INFO: Record<string, FeatureInfo> = {
  cross_median: { label: "Market median", description: "Median price across priced nodes on the feature date", group: "Market" },
  cross_std: { label: "Cross-node spread", description: "Dispersion of node prices on the feature date", group: "Market" },
  cross_min: { label: "Lowest node price", description: "Cheapest priced node on the feature date", group: "Market" },
  cross_max: { label: "Highest node price", description: "Most expensive priced node on the feature date", group: "Market" },
  cross_spread: { label: "Market range", description: "Difference between highest and lowest node price", group: "Market" },
  cross_mean: { label: "Market mean", description: "Mean price across priced nodes on the feature date", group: "Market" },
  node_relative_to_market: { label: "Node vs market", description: "Selected node's price relative to the market median", group: "Node" },
  lag_1: { label: "Latest price", description: "Daily mean from the previous published date", group: "Recent price" },
  lag_2: { label: "Two-day lag", description: "Daily mean from two calendar days earlier", group: "Recent price" },
  lag_3: { label: "Three-day lag", description: "Daily mean from three calendar days earlier", group: "Recent price" },
  lag_7: { label: "Previous week", description: "Daily mean from the same weekday one week earlier", group: "Recent price" },
  lag_14: { label: "Two-week lag", description: "Daily mean from fourteen calendar days earlier", group: "Recent price" },
  lag_28: { label: "Four-week lag", description: "Daily mean from twenty-eight calendar days earlier", group: "Recent price" },
  lag_1_min: { label: "Latest daily minimum", description: "Lowest half-hour price on the previous published date", group: "Recent price" },
  lag_1_max: { label: "Latest daily maximum", description: "Highest half-hour price on the previous published date", group: "Recent price" },
  lag_1_change: { label: "Latest price change", description: "Change from the previous to the latest daily mean", group: "Recent price" },
  lag_1_negative: { label: "Latest negative price", description: "Whether the previous daily minimum was below zero", group: "Recent price" },
  rolling_mean_7: { label: "7-day mean", description: "Mean price across the last seven calendar days", group: "Recent price" },
  rolling_mean_14: { label: "14-day mean", description: "Mean price across the last fourteen calendar days", group: "Recent price" },
  rolling_mean_30: { label: "30-day mean", description: "Mean price across the last thirty calendar days", group: "Recent price" },
  rolling_median_30: { label: "30-day median", description: "Median price across the last thirty calendar days", group: "Recent price" },
  rolling_std_7: { label: "7-day volatility", description: "Standard deviation of daily means over seven calendar days", group: "Recent price" },
  rolling_std_14: { label: "14-day volatility", description: "Standard deviation of daily means over fourteen calendar days", group: "Recent price" },
  rolling_std_30: { label: "30-day volatility", description: "Standard deviation of daily means over thirty calendar days", group: "Recent price" },
  rolling_min_7: { label: "7-day low", description: "Lowest daily mean in the last seven calendar days", group: "Recent price" },
  rolling_max_7: { label: "7-day high", description: "Highest daily mean in the last seven calendar days", group: "Recent price" },
  rolling_count_30: { label: "30-day coverage", description: "Number of published days available in the last thirty calendar days", group: "Recent price" },
  day_of_month: { label: "Day of month", description: "Calendar day number within the month", group: "Calendar" },
  weekday: { label: "Weekday", description: "Day of week encoded for the model", group: "Calendar" },
  month: { label: "Month", description: "Calendar month encoded for the model", group: "Calendar" },
  season_code: { label: "Season", description: "New Zealand calendar season encoded for the model", group: "Calendar" },
  expected_periods: { label: "Trading periods", description: "Expected 46, 48 or 50 trading periods on the feature date", group: "Calendar" },
  is_weekend: { label: "Weekend", description: "Whether the feature date falls on a weekend", group: "Calendar" },
  is_dst_period_day: { label: "DST transition", description: "Whether the feature date has a non-standard period count", group: "Calendar" },
  feature_is_interim: { label: "Interim feature", description: "Whether the feature-date price was still Interim", group: "Calendar" },
  baseline_persistence: { label: "Persistence anchor", description: "Latest published daily mean used as the forecast anchor", group: "Recent price" },
  baseline_lag7: { label: "Same-weekday anchor", description: "Daily mean from the same weekday in the previous week", group: "Recent price" },
  baseline_rolling7: { label: "7-day baseline", description: "Seven-day mean used as a comparison baseline", group: "Recent price" },
  baseline_seasonal: { label: "Seasonal baseline", description: "Prior-year same-month median from strictly earlier dates", group: "Calendar" },
  residual_anchor: { label: "Residual anchor", description: "Robust persistence anchor that the residual model corrects", group: "Recent price" },
  baseline_anchor: { label: "Residual anchor", description: "Uncorrected anchor used in baseline comparison", group: "Recent price" },
  node_code: { label: "Node", description: "Pricing node identity", group: "Node" },
  island_code: { label: "Island", description: "North or South Island grouping", group: "Node" },
  region_code: { label: "Region", description: "Network reporting region", group: "Node" },
};

export function describeFeature(feature: string): FeatureInfo {
  return FEATURE_INFO[feature] ?? {
    label: feature.replaceAll("_", " "),
    description: "Model feature retained in the frozen feature schema",
    group: "Node",
  };
}
