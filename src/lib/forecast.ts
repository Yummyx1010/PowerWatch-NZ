export type ForecastRecordKind = "historical_backtest" | "operational_forecast" | "unpublished_target";

export interface ForecastRecord {
  node: string;
  label: string;
  featureDate: string;
  targetDate: string;
  forecastDate: string;
  p10: number | null;
  p50: number | null;
  p90: number | null;
  actual: number | null;
  observedPrice: number | null;
  isObserved: boolean;
  absoluteError: number | null;
  recordKind: ForecastRecordKind;
  targetStatus: string;
  isFuture: boolean;
  valueKind: string;
  illustrative: boolean;
}

export interface ForecastPointMetrics {
  count?: number;
  mae?: number | null;
  rmse?: number | null;
  medianAbsoluteError?: number | null;
}

export interface ForecastIntervalMetrics {
  nominalCoverage?: number | null;
  empiricalCoverage?: number | null;
  averageWidth?: number | null;
  intervalScore?: number | null;
  quantileLossP10?: number | null;
  quantileLossP50?: number | null;
  quantileLossP90?: number | null;
  quantileConsistency?: number | null;
  count?: number;
}

export interface ForecastGroupMetrics {
  count: number;
  model: ForecastPointMetrics;
  persistence: ForecastPointMetrics;
  interval: ForecastIntervalMetrics;
}

export interface ForecastWalkFold {
  name: string;
  protocol: Record<string, string>;
  rows: Record<string, number>;
  seconds: number | null;
  evaluation: {
    evaluatedSamples: number;
    models: { lightgbm_p50: ForecastPointMetrics };
    baselines: Record<string, ForecastPointMetrics>;
    interval: ForecastIntervalMetrics;
  };
}

export interface ForecastPayload {
  schemaVersion: string;
  modelVersion: string;
  featureVersion: string;
  generatedAt: string;
  generatedFor: string;
  asOf: string | null;
  dataVersion: string | null;
  staleAfterDays: number;
  isStale: boolean;
  staleReason: string | null;
  dataAgeDays: number | null;
  source: string;
  model: {
    version: string;
    featureVersion: string;
    hashes: Record<string, string>;
    calibration: { lowerOffset?: number; upperOffset?: number };
    testSetStatus: string;
    experimentHistory: string[];
    futureEvaluationStrategy: string;
    pointInTimeAudit: Record<string, boolean | string>;
    featureImportance: Array<{ feature: string; gain: number | null }>;
    walkForward: ForecastWalkFold[];
    evaluation: {
      validation?: {
        evaluatedSamples: number;
        models: { lightgbm_p50: ForecastPointMetrics };
        baselines: Record<string, ForecastPointMetrics>;
      };
      test?: {
        evaluatedSamples: number;
        models: { lightgbm_p50: ForecastPointMetrics };
        baselines: Record<string, ForecastPointMetrics>;
        groups: Record<string, Record<string, ForecastGroupMetrics> | ForecastGroupMetrics>;
      };
    };
    limitations: string[];
  };
  evaluation: {
    validation?: {
      evaluatedSamples: number;
      models: { lightgbm_p50: ForecastPointMetrics };
      baselines: Record<string, ForecastPointMetrics>;
    };
    test?: {
      evaluatedSamples: number;
      models: { lightgbm_p50: ForecastPointMetrics };
      baselines: Record<string, ForecastPointMetrics>;
      groups: Record<string, Record<string, ForecastGroupMetrics>>;
    };
  };
  predictionInterval: ForecastIntervalMetrics;
  developmentHoldoutNotice: string;
  recordComposition: {
    total: number;
    historicalBacktest: number;
    operationalForecast: number;
    unpublishedTarget: number;
    distinctNodes: number;
    distinctTargetDates: number;
  };
  schemaConsistency: Record<string, boolean | string | null>;
  nodes: ForecastRecord[];
  notes: Record<string, string>;
}

let forecastPromise: Promise<ForecastPayload | null> | null = null;

export function loadForecastData(): Promise<ForecastPayload | null> {
  if (!forecastPromise) {
    forecastPromise = fetch(`${import.meta.env.BASE_URL}data/v1/forecasts.json`)
      .then((response) => (response.ok ? (response.json() as Promise<ForecastPayload>) : null))
      .catch(() => null);
  }
  return forecastPromise;
}

export function resetForecastData(): void {
  forecastPromise = null;
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}
