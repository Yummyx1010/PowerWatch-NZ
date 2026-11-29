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

let historyPromise: Promise<HistoryV1 | null> | null = null;

export function loadHistoryData(): Promise<HistoryV1 | null> {
  if (!historyPromise) {
    historyPromise = fetch(`${import.meta.env.BASE_URL}data/v1/history.json`)
      .then((response) => (response.ok ? (response.json() as Promise<HistoryV1>) : null))
      .catch(() => null);
  }
  return historyPromise;
}

export function resetHistoryData(): void {
  historyPromise = null;
}

export function decodeBits(encoded: string, length: number): boolean[] {
  try {
    const binary = atob(encoded);
    return Array.from({ length }, (_, index) => ((binary.charCodeAt(index >> 3) >> (index & 7)) & 1) === 1);
  } catch {
    return Array.from({ length }, () => false);
  }
}

export function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

export function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const average = mean(values) ?? 0;
  return Math.sqrt(values.reduce((total, value) => total + (value - average) ** 2, 0) / (values.length - 1));
}

export function quantile(values: number[], ratio: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, ratio));
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function weekKey(date: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  const weekday = (value.getUTCDay() + 6) % 7;
  value.setUTCDate(value.getUTCDate() - weekday);
  return value.toISOString().slice(0, 10);
}

export function seasonKey(date: string): string {
  const month = Number(date.slice(5, 7));
  const year = date.slice(0, 4);
  const season = month >= 12 || month <= 2 ? "Summer" : month <= 5 ? "Autumn" : month <= 8 ? "Winter" : "Spring";
  const seasonYear = month === 12 ? Number(year) + 1 : Number(year);
  return `${seasonYear} ${season}`;
}

export function seasonFromMonth(monthIndex: number): string {
  return monthIndex === 11 || monthIndex <= 1 ? "Summer" : monthIndex <= 4 ? "Autumn" : monthIndex <= 7 ? "Winter" : "Spring";
}
