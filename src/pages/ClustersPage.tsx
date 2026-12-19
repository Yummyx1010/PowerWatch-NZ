import { useEffect, useMemo, useState } from "react";
import { StatePanel, StatusBadge } from "../components/ui";
import { DonutChart, RadialGauge, Sparkline } from "../components/DataViz";
import { formatCount, formatShortDate } from "../lib/format";
import { formatPercent } from "../lib/forecast";
import { loadClusterData, resetClusterData, type ClusterPayload } from "../lib/clusters";

const PROFILE_LABELS: Record<string, string> = {
  log_median_price: "Median price (log)",
  daily_volatility: "Daily volatility",
  relative_volatility: "Relative volatility",
  mean_relative_to_market: "vs market median",
  market_correlation: "Market correlation",
  spike_rate_300: "$300+ days",
  negative_day_rate: "Negative days",
  intraday_range: "Intraday range",
};
const PROFILE_KEYS = Object.keys(PROFILE_LABELS);
type NodeSortKey = "cluster" | "node" | "label" | "pca1" | "pca2";
const PAGE_SIZE = 12;

function PcaScatter({
  payload,
  activeCluster,
  selectedNode,
  onSelectCluster,
  onSelectNode,
}: {
  payload: ClusterPayload;
  activeCluster: number | null;
  selectedNode: string | null;
  onSelectCluster: (cluster: number | null) => void;
  onSelectNode: (node: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 720;
  const height = 380;
  const left = 46;
  const right = 18;
  const top = 18;
  const bottom = 34;
  const nodes = payload.nodes;
  const xs = nodes.map((node) => node.pca1);
  const ys = nodes.map((node) => node.pca2);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const xFor = (value: number) => left + ((value - xMin) / Math.max(1e-6, xMax - xMin)) * (width - left - right);
  const yFor = (value: number) => top + (1 - (value - yMin) / Math.max(1e-6, yMax - yMin)) * (height - top - bottom);
  const hovered = hover !== null ? nodes[hover] : null;

  return (
    <div className="cluster-scatter">
      {hovered ? (
        <div className="cluster-scatter__readout" role="status" aria-live="polite">
          <strong>{hovered.label}</strong><span>{hovered.node}</span><span>cluster {hovered.cluster}</span><span>PC1 {hovered.pca1.toFixed(2)} · PC2 {hovered.pca2.toFixed(2)}</span>
        </div>
      ) : null}
      <svg viewBox={`0 0 ${width} ${height}`} className="cluster-scatter__svg" role="img" aria-label="Node clusters in PCA space" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((ratio, index) => (
          <g key={`h${index}`}>
            <line x1={left} x2={width - right} y1={top + ratio * (height - top - bottom)} y2={top + ratio * (height - top - bottom)} className="mi-grid" />
            <text x={left - 7} y={21 + ratio * (height - top - bottom)} textAnchor="end" className="mi-axis">{((1 - ratio) * (yMax - yMin) + yMin).toFixed(1)}</text>
          </g>
        ))}
        {[0, 0.5, 1].map((ratio, index) => (
          <text key={`x${index}`} x={left + ratio * (width - left - right)} y={height - 10} textAnchor={index === 0 ? "start" : index === 2 ? "end" : "middle"} className="mi-axis">{((ratio * (xMax - xMin)) + xMin).toFixed(1)}</text>
        ))}
        <text x={4} y={top - 5} className="mi-axis">PC2</text>
        {nodes.map((node, index) => {
          const dimmed = activeCluster !== null && node.cluster !== activeCluster;
          const selected = selectedNode === node.node;
          return (
            <circle
              key={node.node}
              cx={xFor(node.pca1)}
              cy={yFor(node.pca2)}
              r={selected ? 7 : hover === index ? 6 : 4}
              className={`cluster-point cluster-${node.cluster}${dimmed ? " is-dimmed" : ""}${selected ? " is-selected" : ""}`}
              role="button"
              tabIndex={0}
              aria-label={`${node.label}, cluster ${node.cluster}, PC1 ${node.pca1.toFixed(2)}, PC2 ${node.pca2.toFixed(2)}`}
              onClick={() => onSelectNode(node.node)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectNode(node.node);
                }
              }}
            >
              <title>{`${node.label} · ${node.node} · cluster ${node.cluster}`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="mi-legend">
        <button type="button" className={`mi-legend__button${activeCluster === null ? " is-active" : ""}`} onClick={() => onSelectCluster(null)}>All clusters</button>
        {payload.clusters.map((cluster) => (
          <button key={cluster.cluster} type="button" className={`mi-legend__button cluster-${cluster.cluster}${activeCluster === cluster.cluster ? " is-active" : ""}`} onClick={() => onSelectCluster(activeCluster === cluster.cluster ? null : cluster.cluster)}>{cluster.cluster} · {cluster.count}</button>
        ))}
      </div>
    </div>
  );
}

function FeatureProfile({ payload, cluster }: { payload: ClusterPayload; cluster: number }) {
  const current = payload.clusters.find((item) => item.cluster === cluster);
  if (!current) return null;
  const maximum = Math.max(0.001, ...PROFILE_KEYS.flatMap((key) => payload.clusters.map((item) => Math.abs(Number(item.profile[key] ?? 0)))));
  return (
    <div className="cluster-features">
      {PROFILE_KEYS.map((key) => {
        const value = Number(current.profile[key] ?? 0);
        return (
          <div key={key}>
            <span>{PROFILE_LABELS[key]}</span>
            <i><b style={{ width: `${(Math.abs(value) / maximum) * 100}%` }} /></i>
            <strong>{value.toFixed(3)}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function ClustersPage() {
  const [payload, setPayload] = useState<ClusterPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [activeCluster, setActiveCluster] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<NodeSortKey>("cluster");
  const [page, setPage] = useState(1);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadClusterData().then((result) => { if (!active) return; setPayload(result); setFailed(!result); });
    return () => { active = false; };
  }, []);

  const sortedNodes = useMemo(() => {
    if (!payload) return [];
    const text = query.trim().toLowerCase();
    const filtered = payload.nodes.filter((node) =>
      (activeCluster === null || node.cluster === activeCluster) &&
      (!text || `${node.label} ${node.node} ${node.region}`.toLowerCase().includes(text)),
    );
    return [...filtered].sort((a, b) => {
      if (sortKey === "node") return a.node.localeCompare(b.node);
      if (sortKey === "label") return a.label.localeCompare(b.label);
      if (sortKey === "pca1") return b.pca1 - a.pca1;
      if (sortKey === "pca2") return b.pca2 - a.pca2;
      return a.cluster - b.cluster || a.label.localeCompare(b.label);
    });
  }, [payload, activeCluster, query, sortKey]);

  useEffect(() => { setPage(1); }, [activeCluster, query, sortKey]);

  if (failed) {
    return <StatePanel tone="error" title="Cluster data unavailable" message="node-clusters.json could not be loaded. No values are substituted." action={<button className="button button--ghost" type="button" onClick={() => { resetClusterData(); window.location.reload(); }}>Retry</button>} />;
  }
  if (!payload) return <StatePanel tone="loading" title="Reading node clustering artifacts" message="Loading frozen PCA/KMeans outputs…" />;

  const pageCount = Math.max(1, Math.ceil(sortedNodes.length / PAGE_SIZE));
  const pageRows = sortedNodes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const detailNode = payload.nodes.find((node) => node.node === selectedNode) ?? pageRows[0];
  const featureCluster = activeCluster ?? payload.clusters[0]?.cluster ?? 0;

  return (
    <div className="page page--mi page--clusters cluster-workbench">
      <header className="module-header mi-header">
        <div className="shell module-header__inner">
          <div>
            <p className="eyebrow">Machine Learning</p>
            <h1>Node Clustering</h1>
            <p>Interactive behavioural groups derived from historical prices, not geography.</p>
          </div>
          <StatusBadge tone="descriptive">DESCRIPTIVE RESEARCH · {payload.modelVersion}</StatusBadge>
        </div>
      </header>

      <div className="shell page__body">
        <section className="mi-stats mi-stats--wide">
          <div><span>Nodes</span><strong>{formatCount(payload.nodes.length)}</strong><small>full pricing universe</small></div>
          <div><span>Selected k</span><strong>{payload.selectedK}</strong><small>stable silhouette optimum</small></div>
          <div><span>Silhouette</span><strong>{payload.selectionQuality.silhouette ?? "—"}</strong><small>cluster separation</small></div>
          <div><span>PCA variance</span><strong>{formatPercent(payload.pcaExplainedVarianceTotal, 1)}</strong><small>{payload.pcaExplainedVariance.length} components</small></div>
          <div><span>Temporal ARI</span><strong>{payload.selectionStability.projectedVsRefitAri ?? "—"}</strong><small>projected vs refit</small></div>
          <div><span>As of</span><strong>{payload.asOf ? formatShortDate(payload.asOf) : "—"}</strong><small>data {payload.dataVersion ?? "—"}</small></div>
        </section>

        <section className="cluster-visual-strip">
          <div className="viz-tile viz-tile--purple">
            <div><span>Cluster share</span><strong>{formatCount(payload.nodes.length)}</strong><small>nodes by behavioural group</small></div>
            <DonutChart centerLabel="Nodes" size={116} thickness={13} segments={payload.clusters.map((cluster, index) => ({ label: `Cluster ${cluster.cluster}`, value: cluster.count, color: ["#6b4cf1", "#16a34a", "#3b82f6"][index % 3] }))} />
          </div>
          <div className="viz-tile viz-tile--blue">
            <div><span>k sweep</span><strong>Silhouette by k</strong><small>selected k = {payload.selectedK}</small></div>
            <Sparkline values={payload.clusterSearch.map((row) => row.quality.silhouette)} color="#3b82f6" width={220} height={48} label="Silhouette across candidate k values" />
          </div>
          <div className="viz-tile viz-tile--green">
            <div><span>Explained variance</span><strong>{formatPercent(payload.pcaExplainedVarianceTotal, 1)}</strong><small>first 10 components</small></div>
            <RadialGauge value={payload.pcaExplainedVarianceTotal} label="PCA variance" color="#16a34a" />
          </div>
        </section>

        <section className="cluster-workbench__top">
          <div className="mi-panel">
            <div className="mi-panel__head"><div><h2>Behaviour space</h2><p>Click a point for node detail; use the legend to filter clusters.</p></div></div>
            <div className="mi-panel__body"><PcaScatter payload={payload} activeCluster={activeCluster} selectedNode={detailNode?.node ?? null} onSelectCluster={setActiveCluster} onSelectNode={setSelectedNode} /></div>
          </div>
          <div className="mi-panel">
            <div className="mi-panel__head"><div><h2>Cluster feature profile</h2><p>Cluster {featureCluster} · price-derived features.</p></div></div>
            <div className="mi-panel__body"><FeatureProfile payload={payload} cluster={featureCluster} /></div>
          </div>
        </section>

        <section className="mi-panel mi-wide">
          <div className="mi-panel__head"><div><h2>Cluster explorer</h2><p>{formatCount(sortedNodes.length)} matching nodes · page {page} of {pageCount}</p></div></div>
          <div className="mi-panel__body">
            <div className="cluster-toolbar">
              <div className="cluster-chips">
                <button type="button" className={activeCluster === null ? "is-active" : ""} onClick={() => setActiveCluster(null)}>All</button>
                {payload.clusters.map((cluster) => <button key={cluster.cluster} type="button" className={`cluster-${cluster.cluster}${activeCluster === cluster.cluster ? " is-active" : ""}`} onClick={() => setActiveCluster(cluster.cluster)}>{cluster.cluster}</button>)}
              </div>
              <input aria-label="Find clustered node" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find node, label or region" />
              <select aria-label="Sort clustered nodes" value={sortKey} onChange={(event) => setSortKey(event.target.value as NodeSortKey)}>
                <option value="cluster">Sort: cluster</option>
                <option value="label">Sort: label</option>
                <option value="node">Sort: code</option>
                <option value="pca1">Sort: PC1</option>
                <option value="pca2">Sort: PC2</option>
              </select>
            </div>
            <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Cluster</th><th>Node</th><th>Label</th><th>Island</th><th>Region</th><th>PC1</th><th>PC2</th></tr></thead><tbody>
              {pageRows.map((node) => <tr key={node.node} className={detailNode?.node === node.node ? "is-selected" : ""} onClick={() => setSelectedNode(node.node)}><td><span className={`mi-dot cluster-${node.cluster}`} />{node.cluster}</td><td>{node.node}</td><td>{node.label}</td><td>{node.island}</td><td>{node.region}</td><td>{node.pca1.toFixed(2)}</td><td>{node.pca2.toFixed(2)}</td></tr>)}
            </tbody></table></div>
            <div className="pager">
              <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
              <span>{page} / {pageCount}</span>
              <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</button>
            </div>
          </div>
        </section>

        {detailNode ? (
          <section className="mi-panel mi-wide">
            <div className="mi-panel__head"><div><h2>Node detail</h2><p>{detailNode.label} · {detailNode.node}</p></div><StatusBadge tone="descriptive">Cluster {detailNode.cluster}</StatusBadge></div>
            <div className="mi-panel__body cluster-detail">
              <div><span>Region</span><strong>{detailNode.region}</strong></div>
              <div><span>Island</span><strong>{detailNode.island}</strong></div>
              <div><span>PC1</span><strong>{detailNode.pca1.toFixed(3)}</strong></div>
              <div><span>PC2</span><strong>{detailNode.pca2.toFixed(3)}</strong></div>
            </div>
          </section>
        ) : null}

        <section className="mi-panel mi-wide scientific-validation">
          <div className="mi-panel__head"><div><h2>Scientific validation</h2><p>Frozen k search and temporal stability. Cluster IDs are not stable identifiers across refits.</p></div><StatusBadge tone="benchmark">BENCHMARK EVIDENCE</StatusBadge></div>
          <div className="mi-panel__body">
            <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>k</th><th>Silhouette</th><th>Calinski-H</th><th>Davies-B</th><th>Min cluster</th><th>Projected ARI</th><th>Early ARI</th></tr></thead><tbody>
              {payload.clusterSearch.map((row) => <tr key={row.k} className={row.k === payload.selectedK ? "is-selected" : ""}><td>{row.k}</td><td>{row.quality.silhouette ?? "—"}</td><td>{row.quality.calinskiHarabasz ?? "—"}</td><td>{row.quality.daviesBouldin ?? "—"}</td><td>{row.quality.minClusterSize}</td><td>{row.stability.projectedVsRefitAri ?? "—"}</td><td>{row.stability.earlyVsRefitAri ?? "—"}</td></tr>)}
            </tbody></table></div>
            <details className="mi-method"><summary>Method and limitations</summary><p>Price-derived features only; geography is excluded from clustering inputs. KMeans assumes roughly spherical clusters in PCA space. Components are statistical, not causal factors. {payload.notes?.purpose ?? ""}</p></details>
          </div>
        </section>
      </div>
    </div>
  );
}
