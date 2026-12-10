export interface ClusterProfile {
  cluster: number;
  count: number;
  share: number;
  islandMix: Record<string, number>;
  regionMix: Record<string, number>;
  profile: Record<string, number>;
  representativeNodes: string[];
}

export interface ClusterNode {
  node: string;
  label: string;
  island: string;
  region: string;
  cluster: number;
  pca1: number;
  pca2: number;
}

export interface ClusterSearchRow {
  k: number;
  quality: {
    silhouette: number | null;
    calinskiHarabasz: number | null;
    daviesBouldin: number | null;
    minClusterSize: number;
    clusterSizes: number[];
  };
  stability: {
    commonNodes: number;
    projectedVsRefitAri: number | null;
    earlyVsRefitAri: number | null;
  };
}

export interface ClusterPayload {
  schemaVersion: string;
  modelVersion: string;
  featureVersion: string;
  generatedAt: string;
  dataVersion: string | null;
  asOf: string | null;
  modelKind: string;
  valueKind: string;
  illustrative: boolean;
  selectedK: number;
  pcaExplainedVariance: number[];
  pcaExplainedVarianceTotal: number;
  clusterSearch: ClusterSearchRow[];
  selectionQuality: ClusterSearchRow["quality"];
  selectionStability: ClusterSearchRow["stability"];
  clusters: ClusterProfile[];
  nodes: ClusterNode[];
  notes: Record<string, string>;
}

let clusterPromise: Promise<ClusterPayload | null> | null = null;

export function loadClusterData(): Promise<ClusterPayload | null> {
  if (!clusterPromise) {
    clusterPromise = fetch(`${import.meta.env.BASE_URL}data/v1/node-clusters.json`)
      .then((response) => (response.ok ? (response.json() as Promise<ClusterPayload>) : null))
      .catch(() => null);
  }
  return clusterPromise;
}

export function resetClusterData(): void {
  clusterPromise = null;
}
