import { loadClusterData, type ClusterPayload } from "../lib/clusters";
import { loadForecastData, type ForecastPayload } from "../lib/forecast";
import { loadLstmData, type LstmPayload } from "../lib/lstm";
import { loadRiskData, type RiskPayload } from "../lib/risk";

export interface ModelRegistry {
  forecast: ForecastPayload | null;
  risk: RiskPayload | null;
  clusters: ClusterPayload | null;
  lstm: LstmPayload | null;
  available: number;
  errors: Record<string, string>;
}

export async function loadModelRegistry(): Promise<ModelRegistry> {
  const entries = await Promise.all([
    loadForecastData(),
    loadRiskData(),
    loadClusterData(),
    loadLstmData(),
  ]);
  const [forecast, risk, clusters, lstm] = entries;
  const payloads = { forecast, risk, clusters, lstm };
  const available = Object.values(payloads).filter(Boolean).length;
  const errors: Record<string, string> = {};
  Object.entries(payloads).forEach(([key, value]) => {
    if (!value) errors[key] = `${key} payload unavailable`;
  });
  return { ...payloads, available, errors };
}
