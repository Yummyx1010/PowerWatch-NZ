import { historyRepository } from "../data/repositories";

export type MarketDay = [
  dateIndex: number,
  mean: number | null,
  median: number | null,
  min: number | null,
  max: number | null,
  negativeNodes: number,
  observedNodes: number,
  std: number | null,
];

export interface HistoryNodeAnalytics {
  code: string;
  negativeBits: string;
  periodProfile: Array<number | null>;
}

export interface HistoryV1 {
  schemaVersion: string;
  dateCount: number;
  dates: string[];
  dateStatus: string[];
  periodCount: number;
  monthCount: number;
  nodes: HistoryNodeAnalytics[];
  marketByDate: MarketDay[];
  marketPeriodByDate: Array<Array<number | null>>;
  notes: Record<string, string>;
}

export function loadHistoryData(): Promise<HistoryV1 | null> {
  return historyRepository.load();
}

export function resetHistoryData(): void {
  historyRepository.reset();
}

export function decodeBits(encoded: string, length: number): boolean[] {
  try {
    const binary = atob(encoded);
    return Array.from({ length }, (_, index) => ((binary.charCodeAt(index >> 3) >> (index & 7)) & 1) === 1);
  } catch {
    return Array.from({ length }, () => false);
  }
}

export { mean, median, stdDev, quantile } from "../domain/stats";
export { monthKey, weekKey, seasonKey, seasonFromMonth } from "../domain/dates";
