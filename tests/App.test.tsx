import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../src/App";

const summary = {
  sampleDate: "2026-11-19",
  source: "Electricity Authority (New Zealand)",
  attribution: "www.emi.ea.govt.nz provided by the Electricity Authority (New Zealand)",
  licence: "CC BY 4.0 International",
  rows: 144,
  nodes: [
    { code: "OTA2201", label: "Otahuhu", area: "Auckland", island: "NI" },
    { code: "HAY2201", label: "Haywards", area: "Wellington", island: "NI" },
    { code: "ISL2201", label: "Islington", area: "Christchurch", island: "SI" },
  ],
  priceMinNzdPerMwh: 2.83,
  priceMaxNzdPerMwh: 184.66,
  periodsPerDay: 48,
  series: Array.from({ length: 24 }, (_, index) => ({ period: index * 2 + 1, price: 20 + index })),
};

const manifest = {
  schemaVersion: "1.0",
  dataVersion: "2026-11-23",
  sourceCount: 58,
  coverage: {
    requestedStart: "2023-11-01",
    requestedEnd: "2026-11-22",
    firstFinalDate: "2023-11-01",
    lastFinalDate: "2026-11-19",
    lastInterimDate: "2026-11-22",
    finalDays: 1084,
    interimDays: 3,
    gapDays: 31,
    gaps: [{ start: "2025-12-01", end: "2025-12-31" }],
  },
};

const coverage = {
  months: [
    {
      key: "monthly:202311",
      kind: "monthly_final",
      status: "ok",
      start: "2023-11-01",
      end: "2023-11-30",
      rows: 347040,
      priceStatus: "Final",
    },
  ],
  gaps: [
    {
      start: "2025-12-01",
      end: "2025-12-31",
      days: 31,
      reason: "The official monthly file is published as incomplete, so it is excluded to avoid fabricating data.",
    },
  ],
};

const quality = {
  schemaVersion: "1.0",
  sourceCount: 57,
  totals: {
    rows: 12646250,
    duplicateKeys: 0,
    incompleteNodeDays: 7,
    negativePrices: 272,
    zeroPrices: 2982,
  },
  missingByColumn: { node: 0, trading_date: 0, trading_period: 0, price_nzd_per_mwh: 0 },
  priceStatusCounts: { Final: 12610826, Interim: 35424 },
  timeTagDistribution: { normal_nzst: 6080097, normal_nzdt: 6496323 },
  periodCountDays: { "46": 3, "48": 1081, "50": 3 },
  priceMin: -144.93,
  priceMax: 10425.32,
};

const priceSummary = {
  nodes: ["OTA2201", "HAY2201", "ISL2201"],
  points: [
    { month: "2026-09", node: "OTA2201", priceType: "final", meanPrice: 180.2 },
    { month: "2026-10", node: "OTA2201", priceType: "final", meanPrice: 165.4 },
    { month: "2026-10", node: "HAY2201", priceType: "final", meanPrice: 158.1 },
    { month: "2026-10", node: "ISL2201", priceType: "final", meanPrice: 149.7 },
  ],
};

const overviewNodes = [
  { code: "OTA2201", label: "Otahuhu" },
  { code: "HAY2201", label: "Haywards" },
  { code: "ISL2201", label: "Islington" },
];

const overviewRecent = ["2026-11-21", "2026-11-22"].flatMap((date, dayIndex) =>
  overviewNodes.flatMap((node, nodeIndex) =>
    Array.from({ length: 48 }, (_, periodIndex) => {
      const period = periodIndex + 1;
      const hour = String(Math.floor(periodIndex / 2)).padStart(2, "0");
      const minute = periodIndex % 2 === 0 ? "00" : "30";
      return {
        date,
        period,
        local: `${date} ${hour}:${minute}`,
        utc: `${date}T00:00:00Z`,
        node: node.code,
        label: node.label,
        price: 40 + dayIndex * 12 + nodeIndex * 7 + periodIndex * 0.5,
        status: dayIndex === 0 ? "Final" : "Interim",
        type: dayIndex === 0 ? "final" : "interim",
      };
    }),
  ),
);

const overviewDaily = ["2026-11-21", "2026-11-22"].flatMap((date, dayIndex) =>
  overviewNodes.map((node, nodeIndex) => {
    const mean = 60 + dayIndex * 12 + nodeIndex * 7;
    return {
      date,
      node: node.code,
      label: node.label,
      mean,
      min: mean - 10,
      max: mean + 10,
      periods: 48,
      status: dayIndex === 0 ? "Final" : "Interim",
      type: dayIndex === 0 ? "final" : "interim",
    };
  }),
);

const overview = {
  schemaVersion: "1.0",
  generatedFor: "2026-11-22",
  nodes: overviewNodes,
  recent: overviewRecent,
  daily: overviewDaily,
  metrics: {
    latestDate: "2026-11-22",
    latestFinalDate: "2026-11-19",
    latestPrices: overviewNodes.map((node, index) => ({
      node: node.code,
      label: node.label,
      price: 52 + index * 7 + 23.5,
      status: "Interim",
      local: "2026-11-22 23:30",
    })),
    latestDaily: overviewDaily.filter((row) => row.date === "2026-11-22"),
    regionalSpread: {
      date: "2026-11-22",
      highNode: "OTA2201",
      highLabel: "Otahuhu",
      high: 84.5,
      lowNode: "ISL2201",
      lowLabel: "Islington",
      low: 70.5,
      difference: 14,
      status: "Interim",
    },
    volatility7d: { OTA2201: 38.47, HAY2201: 31.65, ISL2201: 10.56 },
    largestMove: {
      node: "OTA2201",
      label: "Otahuhu",
      date: "2026-11-22",
      from: 78.87,
      to: 84.5,
      change: 5.63,
    },
    negativeRecentPrices: 0,
    notable: [],
  },
  definitions: {
    volatility: "Sample standard deviation of half-hourly nodal prices.",
    regionalSpread: "Difference between highest and lowest node daily mean.",
    largestMove: "Largest daily-mean change between consecutive published days.",
    notable: "Transparent 30-day ratio flag.",
    status: "Final vs Interim price status.",
  },
};

const regionalDates = [
  "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19",
  "2026-11-20", "2026-11-21", "2026-11-22",
];

const regionalSeeds = [
  { code: "OTA2201", label: "Otahuhu", region: "Auckland", island: "NI", lat: null, lon: null, mapped: false, base: 70 },
  { code: "HAY2201", label: "Haywards", region: "Wellington", island: "NI", lat: null, lon: null, mapped: false, base: 62 },
  { code: "ISL2201", label: "Islington", region: "Christchurch", island: "SI", lat: null, lon: null, mapped: false, base: 48 },
  { code: "MNG1101", label: "Mangere", region: "Auckland", island: "NI", lat: -36.96, lon: 174.83, mapped: true, base: 74 },
  { code: "ISL0331", label: "Islington 33kV", region: "Christchurch", island: "SI", lat: -43.53, lon: 172.60, mapped: true, base: 52 },
];

const regional = {
  schemaVersion: "1.0",
  dateCount: regionalDates.length,
  dates: regionalDates,
  dateStatus: ["Final", "Final", "Final", "Final", "Interim", "Interim", "Interim"],
  nodeCount: regionalSeeds.length,
  mappedNodeCount: regionalSeeds.filter((seed) => seed.mapped).length,
  representativeNodes: ["OTA2201", "HAY2201", "ISL2201"],
  nodes: regionalSeeds.map((seed) => {
    const means = regionalDates.map((_, index) => seed.base + index * 2);
    return {
      code: seed.code,
      label: seed.label,
      region: seed.region,
      island: seed.island,
      zone: "TEST",
      lat: seed.lat,
      lon: seed.lon,
      easting: null,
      northing: null,
      mappingStatus: seed.mapped ? "nsp_table" : "manual_override",
      hasMapPosition: seed.mapped,
      means,
      latestIndex: means.length - 1,
      latest: means[means.length - 1],
      mean7d: means[means.length - 1] - 6,
      volatility7d: 4.2,
      min30d: seed.base,
      max30d: means[means.length - 1],
      negativeDays30d: 0,
      coverageDays: means.length,
      finalDays: 4,
      interimDays: 3,
      observedPeriods: means.length * 48,
    };
  }),
  notes: {},
};

const coastline = {
  source: "Natural Earth 110m admin-0 countries (public domain)",
  polygons: [
    [[172.7, -40.5], [174.3, -41.2], [172.0, -41.0]],
    [[172.7, -34.4], [174.3, -35.8], [172.1, -35.8]],
  ],
};

const anomalies = {
  schemaVersion: "1.0",
  nodeCount: regionalSeeds.length,
  dateCount: regionalDates.length,
  coverage: { start: "2023-11-01", end: "2026-11-22", dateStatus: ["Final", "Interim"] },
  thresholds: { spikeDropLocalZ: 4 },
  methods: { scope: "Daily nodal prices from the full dataset." },
  summary: {
    eventCount: 3,
    statisticalCount: 2,
    marketEventCount: 1,
    byType: { price_spike: 1, negative_price: 1, volatility: 1 },
    byTier: { high: 1, medium: 1, low: 1 },
    byMonth: { "2026-01": 1, "2026-11": 2 },
    simultaneousClusters: 1,
    clustersByClass: { mixed: 1 },
  },
  events: [
    {
      id: "price_spike:MNG1101:2026-11-20:2026-11-20",
      type: "price_spike",
      classification: "statistical_anomaly",
      node: "MNG1101",
      label: "Mangere",
      region: "Auckland",
      island: "NI",
      start: "2026-11-20",
      end: "2026-11-20",
      duration: 1,
      peakDate: "2026-11-20",
      severity: 72,
      tier: "high",
      score: 6.4,
      price: 180.5,
      dailyMin: 120.2,
      status: "Interim",
      stats: { price: 180.5, dailyMin: 120.2, rollingMedian: 70.1, seasonalMedian: 80.2, localZ: 6.4, seasonalZ: 4.1, divergenceZ: 3.2, volatilityRatio: 1.4 },
      reasons: ["Local robust z-score 6.4", "Duration 1 published day"],
    },
    {
      id: "negative_price:AVI2201:2026-11-21:2026-11-21",
      type: "negative_price",
      classification: "market_event",
      node: "AVI2201",
      label: "Aviemore",
      region: "Otago",
      island: "SI",
      start: "2026-11-21",
      end: "2026-11-21",
      duration: 1,
      peakDate: "2026-11-21",
      severity: 24,
      tier: "low",
      score: -0.2,
      price: 12.4,
      dailyMin: -0.2,
      status: "Interim",
      stats: { price: 12.4, dailyMin: -0.2, rollingMedian: 40, seasonalMedian: 42, localZ: -2, seasonalZ: -2, divergenceZ: -1, volatilityRatio: 1 },
      reasons: ["Daily minimum -$0.20/MWh below zero"],
    },
    {
      id: "volatility:OTA2201:2026-01-15:2026-01-17",
      type: "volatility",
      classification: "statistical_anomaly",
      node: "OTA2201",
      label: "Old Event",
      region: "Auckland",
      island: "NI",
      start: "2026-01-15",
      end: "2026-01-17",
      duration: 3,
      peakDate: "2026-01-15",
      severity: 48,
      tier: "medium",
      score: 5.2,
      price: 110.4,
      dailyMin: 88.2,
      status: "Final",
      stats: { price: 110.4, dailyMin: 88.2, rollingMedian: 72.1, seasonalMedian: 76.2, crossMedian: 90.1, localZ: 5.2, seasonalZ: 3.1, divergenceZ: 1.4, volatilityRatio: 5.4 },
      reasons: ["14-day volatility ratio 5.4× this node's typical dispersion", "Duration 3 published days"],
    },
  ],
  clusters: [
    { date: "2026-11-20", nodeCount: 2, typeCount: 2, eventCount: 2, maxSeverity: 72, statisticalCount: 1, marketEventCount: 1, classification: "mixed", dominantType: "price_spike", nodes: ["MNG1101", "AVI2201"], types: ["price_spike", "negative_price"], eventIds: ["price_spike:MNG1101:2026-11-20:2026-11-20", "negative_price:AVI2201:2026-11-21:2026-11-21"] },
  ],
  patterns: [{ node: "MNG1101", type: "price_spike", count: 1 }],
};

const history = {
  schemaVersion: "1.0",
  dateCount: regionalDates.length,
  dates: regionalDates,
  dateStatus: regional.dateStatus,
  periodCount: 50,
  monthCount: 12,
  nodes: regionalSeeds.map((seed) => ({
    code: seed.code,
    negativeBits: "AA==",
    periodProfile: Array.from({ length: 600 }, (_, index) => seed.base + (index % 12)),
  })),
  marketByDate: regionalDates.map((_, index) => [index, 60 + index * 4, 58 + index * 4, 48 + index * 4, 72 + index * 4, 0, regionalSeeds.length, 8.4]),
  marketPeriodByDate: regionalDates.map((_, index) => Array.from({ length: 50 }, (_, period) => (period === 49 ? null : 40 + index * 3 + period))),
  notes: { marketByDate: "test fixture" },
};

const forecasts = {
  schemaVersion: "1.0",
  modelVersion: "m7-test-residual-v2",
  featureVersion: "m7-test-features-v1",
  generatedAt: "2026-12-06T00:00:00+00:00",
  generatedFor: "2026-12-06",
  asOf: "2026-11-22",
  dataVersion: "2026-11-23",
  staleAfterDays: 7,
  isStale: true,
  staleReason: "data version is 13 days old",
  dataAgeDays: 13,
  source: "offline_lightgbm_model",
  model: {
    version: "m7-test-residual-v2",
    featureVersion: "m7-test-features-v1",
    hashes: { "model_50.txt": "abcdef1234567890" },
    calibration: { lowerOffset: -2, upperOffset: 3 },
    testSetStatus: "development_holdout_indirectly_used_for_model_selection",
    experimentHistory: ["direct target rejected", "residual target adopted"],
    futureEvaluationStrategy: "prospective frozen evaluation",
    pointInTimeAudit: { passed: true },
    featureImportance: [{ feature: "lag_1", gain: 100 }, { feature: "cross_median", gain: 80 }],
    walkForward: [{
      name: "wf-test",
      protocol: { test_start: "2026-01-01", test_end: "2026-03-31" },
      rows: {},
      seconds: 1,
      evaluation: {
        evaluatedSamples: 10,
        models: { lightgbm_p50: { mae: 12 } },
        baselines: { persistence: { mae: 14 } },
        interval: { empiricalCoverage: 0.9 },
      },
    }],
    evaluation: {
      test: {
        evaluatedSamples: 10,
        models: { lightgbm_p50: { mae: 12 } },
        baselines: {
          lag7: { mae: 20 }, anchor: { mae: 14 }, rolling7: { mae: 15 },
          seasonal: { mae: 30 }, persistence: { mae: 14 },
        },
        groups: {
          season: { Summer: { count: 10, model: { mae: 12 }, persistence: { mae: 14 }, interval: { empiricalCoverage: 0.9 } } },
          month: { "01": { count: 10, model: { mae: 12 }, persistence: { mae: 14 }, interval: { empiricalCoverage: 0.9 } } },
        },
      },
    },
    limitations: ["extreme events are not reliably predicted"],
  },
  evaluation: {
    test: {
      evaluatedSamples: 10,
      models: { lightgbm_p50: { mae: 12 } },
      baselines: {
        lag7: { mae: 20 }, anchor: { mae: 14 }, rolling7: { mae: 15 },
        seasonal: { mae: 30 }, persistence: { mae: 14 },
      },
      groups: {
        season: { Summer: { count: 10, model: { mae: 12 }, persistence: { mae: 14 }, interval: { empiricalCoverage: 0.9 } } },
        month: { "01": { count: 10, model: { mae: 12 }, persistence: { mae: 14 }, interval: { empiricalCoverage: 0.9 } } },
      },
    },
  },
  predictionInterval: {
    nominalCoverage: 0.9,
    empiricalCoverage: 0.92,
    averageWidth: 20,
    intervalScore: 24,
    quantileLossP10: 4,
    quantileLossP50: 6,
    quantileLossP90: 5,
    quantileConsistency: 1,
    count: 10,
  },
  developmentHoldoutNotice: "development holdout only",
  recordComposition: {
    total: 3,
    historicalBacktest: 2,
    operationalForecast: 1,
    unpublishedTarget: 0,
    distinctNodes: 2,
    distinctTargetDates: 2,
  },
  schemaConsistency: { allTargetDatesAreNextCalendarDay: true, allValuesAreModelOutputs: true, noIllustrativeValues: true },
  nodes: [
    { node: "MNG1101", label: "Mangere", featureDate: "2026-11-19", targetDate: "2026-11-20", forecastDate: "2026-11-20", p10: 40, p50: 50, p90: 60, actual: 52, observedPrice: 52, isObserved: true, absoluteError: 2, recordKind: "historical_backtest", targetStatus: "Final", isFuture: false, valueKind: "model_output", illustrative: false },
    { node: "MNG1101", label: "Mangere", featureDate: "2026-11-22", targetDate: "2026-11-23", forecastDate: "2026-11-23", p10: 44, p50: 55, p90: 66, actual: null, observedPrice: null, isObserved: false, absoluteError: null, recordKind: "operational_forecast", targetStatus: "unpublished", isFuture: true, valueKind: "model_output", illustrative: false },
    { node: "OTA2201", label: "Otahuhu", featureDate: "2026-11-19", targetDate: "2026-11-20", forecastDate: "2026-11-20", p10: 48, p50: 58, p90: 68, actual: 60, observedPrice: 60, isObserved: true, absoluteError: 2, recordKind: "historical_backtest", targetStatus: "Final", isFuture: false, valueKind: "model_output", illustrative: false },
  ],
  notes: {},
};

const risk = {
  schemaVersion: "1.0",
  modelVersion: "m7c-test",
  featureVersion: "m7c-test-features",
  generatedAt: "2026-12-06T00:00:00+00:00",
  generatedFor: "2026-12-06",
  asOf: "2026-11-22",
  dataVersion: "2026-11-23",
  isStale: true,
  staleReason: "old data",
  dataAgeDays: 13,
  targetDefinition: "Next-day node daily mean exceeds prior-only P95 threshold",
  alertRate: 0.05,
  decisionThreshold: 0.02,
  calibrationMethod: "Platt",
  modelSelection: { selectedModel: "lightgbm", status: "research_only", acceptance: { passed: false, apMultipleOfBaseRate: 360.74, apRelativeGainPercent: 35974.3, apGainPass: true, foldApPass: false, pointInTimeAudit: true }, productionReady: false, operationalUse: "research_only_do_not_use_for_production_risk_decisions" },
  productionReady: false,
  operationalUse: "research_only_do_not_use_for_production_risk_decisions",
  mustNotBeUsedFor: ["production alerts", "trading decisions"],
  summary: { averagePrecision: 0.136, rocAuc: 0.9495, brier: 0.0004, eventRecall: null },
  developmentEvaluation: {
    lightgbm: { metrics: { samples: 100, positives: 5, baseRate: 0.05, averagePrecision: 0.136, rocAuc: 0.9495, brier: 0.0004, logLoss: 0.003, precision: 0.052, recall: 0.526, alertRate: 0.004 } },
    logistic: { metrics: { samples: 100, positives: 5, baseRate: 0.05, averagePrecision: 0.116, rocAuc: 0.97, brier: 0.0006, logLoss: 0.002, precision: 0.06, recall: 0.789, alertRate: 0.005 } },
  },
  walkForward: [{ name: "w1", protocol: { test_start: "2026-01-01", test_end: "2026-03-31" }, evaluation: { lightgbm: { metrics: { samples: 50, positives: 2, averagePrecision: 0.5, rocAuc: 0.9, baseRate: 0.04 } } } }],
  valueKind: "model_output",
  illustrative: false,
  forecastGenerationSeconds: 0.1,
  records: [
    { node: "MNG1101", label: "Mangere", featureDate: "2026-11-19", targetDate: "2026-11-20", riskScore: 0.03, alert: true, threshold: 0.02, p95Threshold: 120, observedPrice: 140, observedOutcome: true, recordKind: "historical_backtest", targetStatus: "Final", valueKind: "model_output", illustrative: false },
    { node: "MNG1101", label: "Mangere", featureDate: "2026-11-22", targetDate: "2026-11-23", riskScore: 0.01, alert: false, threshold: 0.02, p95Threshold: 125, observedPrice: null, observedOutcome: null, recordKind: "operational_snapshot", targetStatus: "unpublished", valueKind: "model_output", illustrative: false },
  ],
  notes: { researchOnly: "research only" },
};

const clusters = {
  schemaVersion: "1.0",
  modelVersion: "m7d-test",
  featureVersion: "m7d-test-features",
  generatedAt: "2026-12-07T00:00:00+00:00",
  dataVersion: "2026-11-23",
  asOf: "2026-11-22",
  modelKind: "descriptive_node_behaviour_clustering",
  valueKind: "model_output",
  illustrative: false,
  selectedK: 2,
  pcaExplainedVariance: [0.6, 0.3],
  pcaExplainedVarianceTotal: 0.9,
  clusterSearch: [
    { k: 2, quality: { silhouette: 0.49, calinskiHarabasz: 120, daviesBouldin: 1.1, minClusterSize: 1, clusterSizes: [1, 1] }, stability: { commonNodes: 2, projectedVsRefitAri: 0.9, earlyVsRefitAri: 0.5 } },
  ],
  selectionQuality: { silhouette: 0.49, calinskiHarabasz: 120, daviesBouldin: 1.1, minClusterSize: 1, clusterSizes: [1, 1] },
  selectionStability: { commonNodes: 2, projectedVsRefitAri: 0.9, earlyVsRefitAri: 0.5 },
  clusters: [
    { cluster: 0, count: 1, share: 0.5, islandMix: { NI: 1 }, regionMix: { A: 1 }, profile: { log_median_price: 4.7, daily_volatility: 100, relative_volatility: 8, mean_relative_to_market: -0.5, market_correlation: 0.99, spike_rate_300: 0.1, negative_day_rate: 0, intraday_range: 120 }, representativeNodes: ["MNG1101"] },
    { cluster: 1, count: 1, share: 0.5, islandMix: { SI: 1 }, regionMix: { B: 1 }, profile: { log_median_price: 4.8, daily_volatility: 130, relative_volatility: 25, mean_relative_to_market: 1.7, market_correlation: 0.98, spike_rate_300: 0.12, negative_day_rate: 0, intraday_range: 150 }, representativeNodes: ["OTA2201"] },
  ],
  nodes: [
    { node: "MNG1101", label: "Mangere", island: "NI", region: "A", cluster: 0, pca1: -1.2, pca2: 0.4 },
    { node: "OTA2201", label: "Otahuhu", island: "SI", region: "B", cluster: 1, pca1: 1.4, pca2: -0.3 },
  ],
  notes: { purpose: "descriptive research" },
};

const lstm = {
  schemaVersion: "1.0",
  modelVersion: "m7f-test",
  generatedAt: "2026-12-08T00:00:00+00:00",
  dataVersion: "2026-11-23",
  isStale: false,
  staleReason: null,
  status: "deep_learning_benchmark_only",
  targetMode: "residual_next_day_daily_mean",
  modelVersionName: "LSTM residual benchmark",
  modelParameters: 12345,
  trainingSeconds: 42.5,
  acceptance: { persistenceImprovementPass: false, maeVsLightGbmPass: false, rmseVsLightGbmPass: true, foldsPass: false, extremePass: false },
  evaluation: {
    counts: { samples: 100, extremeHigh: 10, negativeTarget: 2 },
    overall: {
      lstm: { count: 100, mae: 34, rmse: 46, mape: 0.2, medianAbsoluteError: 25 },
      lightgbm: { count: 100, mae: 30, rmse: 42, mape: 0.18, medianAbsoluteError: 22 },
      persistence: { count: 100, mae: 39, rmse: 50, mape: 0.23, medianAbsoluteError: 28 },
      lag7: { count: 100, mae: 45, rmse: 58, mape: 0.3, medianAbsoluteError: 35 },
      rolling7: { count: 100, mae: 41, rmse: 53, mape: 0.26, medianAbsoluteError: 31 },
      seasonal: { count: 100, mae: 47, rmse: 60, mape: 0.32, medianAbsoluteError: 37 },
    },
    extremeHigh: {
      lstm: { count: 10, mae: 300, rmse: 340, mape: 0.5, medianAbsoluteError: 280 },
      lightgbm: { count: 10, mae: 290, rmse: 330, mape: 0.48, medianAbsoluteError: 275 },
      persistence: { count: 10, mae: 289, rmse: 328, mape: 0.47, medianAbsoluteError: 270 },
    },
    negativeTarget: {},
  },
  walkForward: [{ name: "w1", protocol: { test_start: "2026-01-01", test_end: "2026-03-31" }, metrics: { lstm: { count: 50, mae: 34, rmse: 46, mape: 0.2, medianAbsoluteError: 25 }, persistence: { count: 50, mae: 39, rmse: 50, mape: 0.23, medianAbsoluteError: 28 } }, lightgbm: { mae: 30, rmse: 42 }, epochs: 6 }],
  complexity: { lstmParameters: 12345, lightgbmModelSizeBytes: 815134, lightgbmBestIterations: 600 },
  records: [
    { node: "MNG1101", label: "Mangere", featureDate: "2026-11-19", targetDate: "2026-11-20", actual: 82, lstm: 80, lightgbm: 78, persistence: 79, anchor: 79, recordKind: "historical_backtest", valueKind: "model_output", illustrative: false },
    { node: "MNG1101", label: "Mangere", featureDate: "2026-11-22", targetDate: "2026-11-23", actual: null, lstm: 81, lightgbm: 80, persistence: 79, anchor: 79, recordKind: "unavailable_target", valueKind: "model_output", illustrative: false },
  ],
  notes: { purpose: "deep learning benchmark" },
};

const payloads: Record<string, unknown> = {
  "data/sample-summary.json": summary,
  "data/v1/manifest.json": manifest,
  "data/v1/coverage.json": coverage,
  "data/v1/quality.json": quality,
  "data/v1/price-summary.json": priceSummary,
  "data/v1/overview.json": overview,
  "data/v1/regional.json": regional,
  "data/geo/nz-coastline.json": coastline,
  "data/v1/anomalies.json": anomalies,
  "data/v1/history.json": history,
  "data/v1/forecasts.json": forecasts,
  "data/v1/spike-risk.json": risk,
  "data/v1/node-clusters.json": clusters,
  "data/v1/lstm-benchmark.json": lstm,
};

function clickNav(name: string) {
  const links = screen.getAllByRole("link", { name });
  fireEvent.click(links[0]);
}

function mockFetch(url: string) {
  const path = String(url).replace(/^\.\//, "");
  const value = payloads[path] ?? payloads[path.replace(/^\//, "")];
  if (value === undefined) return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  return Promise.resolve({ ok: true, status: 200, json: async () => value });
}

describe("PowerWatch frontend foundation", () => {
  beforeEach(() => {
    window.location.hash = "";
    vi.stubGlobal("fetch", vi.fn(mockFetch));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders the overview with real sample and manifest data", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: /Market Overview/i })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Regional Intelligence" }).length).toBeGreaterThan(0);
    expect(await screen.findByText("Price comparison")).toBeTruthy();
    expect(screen.getByText("Node universe")).toBeTruthy();
    expect(screen.getByText("Selection detail")).toBeTruthy();
    expect(screen.getByText("Market signals")).toBeTruthy();
    expect(screen.getAllByText(/19 Nov 2026/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/CC BY 4.0/).length).toBeGreaterThan(0);
    expect(document.querySelectorAll(".metric-strip__item").length).toBe(6);
  });

  it("supports price explorer range and all-node selection", async () => {
    render(<App />);
    await screen.findByText("Price comparison");

    const monthRange = screen.getByRole("button", { name: "30D" });
    fireEvent.click(monthRange);
    expect(monthRange.getAttribute("aria-pressed")).toBe("true");

    fireEvent.change(screen.getByLabelText("Search market nodes"), { target: { value: "Mangere" } });
    fireEvent.click(screen.getAllByRole("button", { name: /Mangere/ })[0]);
    expect(screen.getByRole("button", { name: "Remove Mangere" })).toBeTruthy();
  });

  it("links overview filters, map metric and node context", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: /Market Overview/i });

    const summary = screen.getByText(/nodes in context/);
    const before = summary.textContent;
    fireEvent.change(screen.getByLabelText("Island"), { target: { value: "NI" } });
    expect(screen.getByText(/nodes in context/).textContent).not.toBe(before);

    fireEvent.change(screen.getByLabelText("Map metric"), { target: { value: "mean7d" } });
    expect(screen.getAllByText(/7-day mean/).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Search market nodes"), { target: { value: "Mangere" } });
    expect(screen.getAllByRole("button", { name: /Mangere/ }).length).toBeGreaterThan(0);
  });

  it("navigates to all ten page foundations", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: /Market Overview/i });

    clickNav("Regions");
    expect(await screen.findByText("Node map")).toBeTruthy();
    expect(screen.getByText("Node explorer")).toBeTruthy();
    expect(screen.getByText("Selected node comparison")).toBeTruthy();
    expect(screen.getByText("Spread analysis")).toBeTruthy();
    expect(screen.getByText("Regional summary")).toBeTruthy();
    expect(document.querySelectorAll(".nz-map__land").length).toBe(2);

    fireEvent.change(screen.getByLabelText("Search nodes"), { target: { value: "Mangere" } });
    expect(screen.getAllByText("Mangere").length).toBeGreaterThan(0);

    const mangereMarker = screen.getByRole("button", { name: /Mangere, MNG1101/ });
    expect(mangereMarker.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(mangereMarker);
    expect(mangereMarker.getAttribute("aria-pressed")).toBe("true");

    clickNav("Anomalies");
    expect(await screen.findByRole("heading", { name: "Price Anomalies" })).toBeTruthy();
    expect(screen.getByText("Event timeline")).toBeTruthy();
    expect(screen.getByText("Detected events")).toBeTruthy();
    expect(screen.getByText("Event detail")).toBeTruthy();
    expect(screen.getByText("Full-history summary")).toBeTruthy();
    expect(screen.getAllByText(/Currently filtered/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/NZ\$/).length).toBeGreaterThan(0);

    clickNav("History");
    expect(await screen.findByRole("heading", { name: /Historical analytics/i })).toBeTruthy();
    expect(screen.getByText("Coverage spine")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Exploration controls" })).toBeTruthy();
    expect(screen.getByText("Long-term trend")).toBeTruthy();
    expect(screen.getByText("Calendar heatmap")).toBeTruthy();
    expect(screen.getByText("Time-of-day heatmap")).toBeTruthy();

    clickNav("ML");
    expect(await screen.findByRole("heading", { name: /Model Registry/i })).toBeTruthy();
    expect(screen.getByText("What is in production, and what is not")).toBeTruthy();
    expect(screen.getByText("Clear operating rules")).toBeTruthy();

    clickNav("History");
    expect(await screen.findByRole("heading", { name: /Historical analytics/i })).toBeTruthy();

    fireEvent.mouseEnter(screen.getByRole("button", { name: "Data gap: Dec 25" }));
    expect(await screen.findByText(/31 missing days/)).toBeTruthy();
    expect(screen.getByText(/published as incomplete/)).toBeTruthy();

    clickNav("Forecast");
    expect((await screen.findAllByRole("heading", { name: /Price Forecast/i })).length).toBeGreaterThan(0);
    expect(screen.getByText(/stale model snapshot/i)).toBeTruthy();
    expect(screen.getByRole("img", { name: /Actual and predicted nodal daily mean prices/i })).toBeTruthy();

    clickNav("Forecast Lab");
    expect(await screen.findByRole("heading", { name: /Forecast Lab/i })).toBeTruthy();

    clickNav("Risk");
    expect(await screen.findByRole("heading", { name: /Elevated Price Risk/i })).toBeTruthy();
    expect(screen.getByText(/failed pre-registered acceptance criteria/i)).toBeTruthy();
    expect(screen.getByRole("img", { name: /Elevated price risk scores by target date/i })).toBeTruthy();

    clickNav("Clusters");
    expect(await screen.findByRole("heading", { name: /Node Clustering/i })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Node clusters in PCA space/i })).toBeTruthy();
    expect(screen.getByText("Cluster explorer")).toBeTruthy();

    clickNav("LSTM");
    expect(await screen.findByRole("heading", { name: /LSTM benchmark/i })).toBeTruthy();
    expect(screen.getByText(/did not meet all pre-registered retention criteria/i)).toBeTruthy();
    expect(screen.getByRole("img", { name: /Recent actual and predicted daily prices/i })).toBeTruthy();

    clickNav("Method");
    expect(await screen.findByRole("heading", { name: /Data & Methodology/i })).toBeTruthy();
    expect(screen.getByText("Quality checks actually run")).toBeTruthy();
  });

  it("supports sidebar collapse and machine-learning submenu toggle", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: /Market Overview/i });

    const collapse = screen.getByRole("button", { name: "Collapse sidebar" });
    fireEvent.click(collapse);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();

    const submenu = screen.getByRole("button", { name: "Machine Learning" });
    expect(submenu.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(submenu);
    expect(submenu.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getAllByRole("link", { name: "ML Overview" }).length).toBeGreaterThan(0);
  });

  it("separates all-history totals from filtered events and opens price context", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: /Market Overview/i });
    clickNav("Anomalies");
    expect(await screen.findByText("Event timeline")).toBeTruthy();

    expect(screen.getByText("Full-history summary")).toBeTruthy();
    expect(screen.getByText("Price context unavailable")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText(/3 events across 3 dates/)).toBeTruthy();
    expect(screen.getAllByText("Old Event").length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole("button", { name: /Mangere/ })[0]);
    expect(await screen.findByRole("img", { name: /Price context for Mangere/ })).toBeTruthy();
    expect(screen.getAllByText(/NZ\$/).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Filter severity"), { target: { value: "low" } });
    expect(screen.getByText(/1 matching/)).toBeTruthy();
    expect(screen.getByText("Price context unavailable")).toBeTruthy();
  });

  it("explores historical ranges, compares nodes and exposes exports", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: /Market Overview/i });
    clickNav("History");
    expect(await screen.findByText("Long-term trend")).toBeTruthy();

    expect(await screen.findByRole("img", { name: /Historical price trend by month/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    expect(screen.getByRole("img", { name: /Historical price trend by day/ })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Add node to comparison"), { target: { value: "MNG1101" } });
    expect(screen.getByText(/1 selected nodes/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Mean price by calendar month and trading period" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Calendar heatmap metric"), { target: { value: "negative" } });
    expect(screen.getAllByText(/negative node-days/i).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-20" } });
    expect(screen.getByText(/3 values/)).toBeTruthy();

    const calendarCell = document.querySelector(".calendar-heatmap__cell") as HTMLElement;
    const periodCell = document.querySelector(".period-heatmap__row button") as HTMLElement;
    const readouts = document.querySelectorAll(".history-readout");
    fireEvent.mouseEnter(calendarCell);
    expect(readouts[0].textContent).not.toContain("Hover a day");
    expect(readouts[1].textContent).toContain("Hover a cell");
    fireEvent.mouseEnter(periodCell);
    expect(readouts[1].textContent).not.toContain("Hover a cell");
    fireEvent.mouseLeave(document.querySelector(".calendar-heatmap") as HTMLElement);
    expect(readouts[0].textContent).toContain("Hover a day");

    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const createObjectURL = vi.fn(() => "blob:test");
    const revokeObjectURL = vi.fn();
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    fireEvent.click(screen.getByRole("button", { name: "Export daily CSV" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Export summary CSV" }));
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    anchorClick.mockRestore();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: originalCreate });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: originalRevoke });

    fireEvent.click(screen.getByRole("button", { name: /Mangere · MNG1101 ×/ }));
    expect(screen.queryByText(/1 selected nodes/)).toBeNull();
    expect(screen.getByText("Anomaly lens")).toBeTruthy();
  });

  it("explores forecast records, freshness and provenance", async () => {
    render(<App />);
    await screen.findByRole("heading", { name: /Market Overview/i });
    clickNav("Forecast");
    expect((await screen.findAllByRole("heading", { name: /Price Forecast/i })).length).toBeGreaterThan(0);

    expect(screen.getByRole("alert").textContent).toMatch(/stale/i);
    expect(screen.getByText("Walk-forward stability")).toBeTruthy();
    expect(screen.getByText("Uncertainty")).toBeTruthy();
    expect(screen.getByText("Model explainability")).toBeTruthy();
    expect(screen.getByText("Same weekday last week")).toBeTruthy();
    expect(screen.getAllByText("Summer").length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /Actual and predicted nodal daily mean prices/i })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Forecast node"), { target: { value: "OTA2201" } });
    expect(screen.getByText(/Otahuhu · latest/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Backtests" }));
    expect(screen.getAllByText("Out-of-sample backtest").length).toBeGreaterThan(0);
    expect(screen.queryByText("Stale operational snapshot")).toBeNull();

    expect(screen.getByText(/Methodology, experiment history and limitations/i)).toBeTruthy();
  });
});
