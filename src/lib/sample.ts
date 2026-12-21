import { fetchJson } from "../data/client";
import { DATA_PATHS } from "../data/paths";
import { validatorFor } from "../data/contracts";

export interface SampleNode {
  code: string;
  label: string;
  area: string;
  island: string;
}

export interface SampleSeriesPoint {
  period: number;
  price: number;
}

export interface SampleSummary {
  sampleDate: string | null;
  source: string;
  attribution: string;
  licence: string;
  rows: number;
  nodes: SampleNode[];
  priceMinNzdPerMwh: number;
  priceMaxNzdPerMwh: number;
  periodsPerDay: number;
  series: SampleSeriesPoint[];
}

export async function loadSampleSummary(): Promise<SampleSummary> {
  const result = await fetchJson<SampleSummary>(DATA_PATHS.sample, fetch, validatorFor("sample"));
  if (!result.value) throw new Error(result.error?.message ?? "Sample summary could not be loaded");
  return result.value;
}
