export const DATA_PATHS = {
  sample: "data/sample-summary.json",
  manifest: "data/v1/manifest.json",
  coverage: "data/v1/coverage.json",
  quality: "data/v1/quality.json",
  priceSummary: "data/v1/price-summary.json",
  overview: "data/v1/overview.json",
  regional: "data/v1/regional.json",
  coastline: "data/geo/nz-coastline.json",
  anomalies: "data/v1/anomalies.json",
  history: "data/v1/history.json",
  forecasts: "data/v1/forecasts.json",
  forecastModel: "data/v1/forecast-model.json",
  risk: "data/v1/spike-risk.json",
  clusters: "data/v1/node-clusters.json",
  lstm: "data/v1/lstm-benchmark.json",
} as const;

export type DataPathKey = keyof typeof DATA_PATHS;
