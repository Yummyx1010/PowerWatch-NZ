export interface RiskRecord {
  node: string;
  label: string;
  featureDate: string;
  targetDate: string;
  riskScore: number | null;
  alert: boolean;
  threshold: number;
  p95Threshold: number | null;
  observedPrice: number | null;
  observedOutcome: boolean | null;
  recordKind: "historical_backtest" | "operational_snapshot" | "unavailable_target";
  targetStatus: string;
  valueKind: string;
  illustrative: boolean;
}

export interface RiskAcceptance {
  passed?: boolean;
  apRelativeGain?: number;
  apRelativeGainPercent?: number;
  apMultipleOfBaseRate?: number;
  apGainPass?: boolean;
  foldApPass?: boolean;
  rocAucPass?: boolean;
  foldRocPass?: boolean;
  brierPass?: boolean;
  calibrationPass?: boolean;
  precisionPass?: boolean;
  recallPass?: boolean;
  eventRecallPass?: boolean;
  beatsRegressionAp?: boolean;
  beatsRegressionBrier?: boolean;
  developmentEventsSufficient?: boolean;
  pointInTimeAudit?: boolean;
}

export interface RiskPayload {
  schemaVersion: string;
  modelVersion: string;
  featureVersion: string;
  generatedAt: string;
  generatedFor: string;
  asOf: string | null;
  dataVersion: string | null;
  isStale: boolean;
  staleReason: string | null;
  dataAgeDays: number | null;
  targetDefinition: string;
  alertRate: number;
  decisionThreshold: number;
  calibrationMethod: string;
  modelSelection: {
    selectedModel: string;
    status: string;
    acceptance: RiskAcceptance;
    productionReady: boolean;
    operationalUse: string;
  };
  productionReady: boolean;
  operationalUse: string;
  mustNotBeUsedFor: string[];
  summary: {
    averagePrecision: number | null;
    rocAuc: number | null;
    brier: number | null;
    eventRecall: number | null;
  };
  developmentEvaluation: Record<string, {
    metrics: {
      samples: number;
      positives: number;
      baseRate: number | null;
      averagePrecision: number | null;
      rocAuc: number | null;
      brier: number | null;
      logLoss: number | null;
      precision: number | null;
      recall: number | null;
      alertRate: number | null;
    };
  }>;
  walkForward: Array<{
    name: string;
    protocol: Record<string, string>;
    evaluation: Record<string, { metrics: { samples: number; positives: number; averagePrecision: number | null; rocAuc: number | null; baseRate: number | null } }>;
  }>;
  valueKind: string;
  illustrative: boolean;
  forecastGenerationSeconds: number | null;
  records: RiskRecord[];
  notes: Record<string, string>;
}

let riskPromise: Promise<RiskPayload | null> | null = null;

export function loadRiskData(): Promise<RiskPayload | null> {
  if (!riskPromise) {
    riskPromise = fetch(`${import.meta.env.BASE_URL}data/v1/spike-risk.json`)
      .then((response) => (response.ok ? (response.json() as Promise<RiskPayload>) : null))
      .catch(() => null);
  }
  return riskPromise;
}

export function resetRiskData(): void {
  riskPromise = null;
}
