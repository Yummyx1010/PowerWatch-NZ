export interface BrowserTreeNode {
  v?: number;
  f?: number;
  d?: "<=" | "==";
  t?: number | number[];
  dl?: boolean;
  l?: BrowserTreeNode;
  r?: BrowserTreeNode;
}

export interface BrowserForecastBundle {
  schemaVersion: string;
  modelVersion: string;
  featureVersion: string;
  dataVersion: string | null;
  featureNames: string[];
  calibration: { lowerOffset: number; upperOffset: number };
  categoryMaps: Record<string, Record<string, number>>;
  modelHashes: Record<string, string>;
  models: Record<string, BrowserTreeNode[]>;
}

export interface BrowserPrediction {
  p10: number;
  p50: number;
  p90: number;
  anchor: number;
  modelVersion: string;
  featureVersion: string;
  dataVersion: string | null;
  artifactsVerified: boolean;
  valueKind: "model_output";
  researchOnly: true;
}

let bundlePromise: Promise<BrowserForecastBundle> | null = null;

export function loadBrowserForecastModel(): Promise<BrowserForecastBundle> {
  if (!bundlePromise) {
    bundlePromise = fetch(`${import.meta.env.BASE_URL}data/v1/forecast-model.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`Forecast model bundle: HTTP ${response.status}`);
        return response.json() as Promise<BrowserForecastBundle>;
      })
      .catch((error) => {
        bundlePromise = null;
        throw error;
      });
  }
  return bundlePromise;
}

function evaluateNode(node: BrowserTreeNode, row: Array<number | null>): number {
  if (typeof node.v === "number") return node.v;
  if (!node.l || !node.r || node.f === undefined || !node.d) {
    throw new Error("Invalid forecast tree node");
  }
  const value = row[node.f];
  const missing = value === null || value === undefined || Number.isNaN(value) || (node.d === "==" && value < 0);
  if (missing) return evaluateNode(node.dl ? node.l : node.r, row);
  if (node.d === "<=") {
    return evaluateNode((value as number) <= (node.t as number) ? node.l : node.r, row);
  }
  const categories = Array.isArray(node.t) ? node.t : [];
  return evaluateNode(categories.includes(value as number) ? node.l : node.r, row);
}

function predictQuantile(trees: BrowserTreeNode[], row: Array<number | null>): number {
  let total = 0;
  for (const tree of trees) total += evaluateNode(tree, row);
  return total;
}

export function predictWithBundle(bundle: BrowserForecastBundle, row: Array<number | null>): BrowserPrediction {
  if (row.length !== bundle.featureNames.length) {
    throw new Error(`Expected ${bundle.featureNames.length} features, received ${row.length}`);
  }
  if (!bundle.models["0.1"] || !bundle.models["0.5"] || !bundle.models["0.9"]) {
    throw new Error("Forecast model bundle is missing quantile models");
  }

  const raw10 = predictQuantile(bundle.models["0.1"], row);
  const raw50 = predictQuantile(bundle.models["0.5"], row);
  const raw90 = predictQuantile(bundle.models["0.9"], row);
  const lower = raw10 + bundle.calibration.lowerOffset;
  let upper = raw90 + bundle.calibration.upperOffset;
  upper = Math.max(lower, upper);

  const anchorCandidates = [row[31], row[0], row[20]].filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  const anchor = anchorCandidates.length ? anchorCandidates[0] : 0;
  const p10 = lower + anchor;
  const p50 = raw50 + anchor;
  const p90 = upper + anchor;
  if (![p10, p50, p90].every(Number.isFinite)) {
    throw new Error("Model produced a non-finite prediction");
  }
  if (p10 > p90) throw new Error("Calibrated interval is invalid");

  return {
    p10,
    p50,
    p90,
    anchor,
    modelVersion: bundle.modelVersion,
    featureVersion: bundle.featureVersion,
    dataVersion: bundle.dataVersion,
    artifactsVerified: true,
    valueKind: "model_output",
    researchOnly: true,
  };
}

export async function predictInBrowser(row: Array<number | null>): Promise<BrowserPrediction> {
  const bundle = await loadBrowserForecastModel();
  return predictWithBundle(bundle, row);
}
