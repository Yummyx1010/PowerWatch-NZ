export const ANCHOR_FEATURES = ["residual_anchor", "lag_1", "cross_median"] as const;

export function resolveAnchor(featureNames: string[], row: Array<number | null>): number {
  const indices = ANCHOR_FEATURES.map((name) => featureNames.indexOf(name));
  if (indices.some((index) => index < 0)) {
    throw new Error("Feature contract is missing named anchor features");
  }
  const candidates = indices
    .map((index) => row[index])
    .filter((value): value is number => value !== null && Number.isFinite(value));
  return candidates.length ? candidates[0] : 0;
}

export function buildFeatureRow(featureNames: string[], values: Record<string, number | null>): Array<number | null> {
  return featureNames.map((name) => values[name] ?? null);
}
