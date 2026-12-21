import { clusterRepository } from "../data/repositories";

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

export function loadClusterData(): Promise<ClusterPayload | null> {
  return clusterRepository.load();
}

export function resetClusterData(): void {
  clusterRepository.reset();
}
