export interface LstmMetrics {
  count: number;
  mae: number | null;
  rmse: number | null;
  mape: number | null;
  medianAbsoluteError: number | null;
}

export interface LstmRecord {
  node: string;
  label: string;
  featureDate: string;
  targetDate: string;
  actual: number | null;
  lstm: number;
  lightgbm: number;
  persistence: number;
  anchor: number;
  recordKind: string;
  valueKind: string;
  illustrative: boolean;
}

export interface LstmPayload {
  schemaVersion: string;
  modelVersion: string;
  generatedAt: string;
  dataVersion: string | null;
  isStale: boolean;
  staleReason: string | null;
  status: string;
  targetMode: string;
  modelVersionName: string;
  modelParameters: number;
  trainingSeconds: number;
  acceptance: Record<string, boolean | number | string | null>;
  evaluation: {
    counts: { samples: number; extremeHigh: number; negativeTarget: number };
    overall: Record<string, LstmMetrics>;
    extremeHigh: Record<string, LstmMetrics>;
    negativeTarget: Record<string, LstmMetrics>;
  };
  walkForward: Array<{
    name: string;
    protocol: Record<string, string>;
    metrics: Record<string, LstmMetrics>;
    lightgbm: { mae: number | null; rmse: number | null };
    epochs: number;
  }>;
  complexity: {
    lstmParameters: number;
    lightgbmModelSizeBytes: number | null;
    lightgbmBestIterations: number | null;
  };
  records: LstmRecord[];
  notes: Record<string, string>;
}

let lstmPromise: Promise<LstmPayload | null> | null = null;

export function loadLstmData(): Promise<LstmPayload | null> {
  if (!lstmPromise) {
    lstmPromise = fetch(`${import.meta.env.BASE_URL}data/v1/lstm-benchmark.json`)
      .then((response) => (response.ok ? (response.json() as Promise<LstmPayload>) : null))
      .catch(() => null);
  }
  return lstmPromise;
}

export function resetLstmData(): void {
  lstmPromise = null;
}
