import { useEffect, useMemo, useState } from "react";
import { StatePanel } from "../components/ui";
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

function PcaScatter({ payload, activeCluster, onSelect }: { payload: ClusterPayload; activeCluster: number | null; onSelect: (cluster: number | null) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 720;
  const height = 400;
  const left = 46;
  const right = 18;
  const top = 18;
  const bottom = 38;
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
        <text x={width - right} y={height - 1} textAnchor="end" className="mi-axis">PC1 · {formatPercent(payload.pcaExplainedVariance[0] ?? 0)} variance</text>
        <text x={4} y={top - 5} className="mi-axis">PC2</text>
        {nodes.map((node, index) => {
          const dimmed = activeCluster !== null && node.cluster !== activeCluster;
          return (
            <circle
              key={node.node}
              cx={xFor(node.pca1)}
              cy={yFor(node.pca2)}
              r={hover === index ? 6 : 4}
              className={`cluster-point cluster-${node.cluster}${dimmed ? " is-dimmed" : ""}`}
              onClick={() => onSelect(activeCluster === node.cluster ? null : node.cluster)}
            >
              <title>{`${node.label} · ${node.node} · cluster ${node.cluster}`}</title>
            </circle>
          );
        })}
        <rect x={left} y={top} width={width - left - right} height={height - top - bottom} fill="transparent" pointerEvents="none" />
        {nodes.map((node, index) => (
          <circle
            key={`hit-${node.node}`}
            cx={xFor(node.pca1)}
            cy={yFor(node.pca2)}
            r={9}
            fill="transparent"
            className="cluster-hit"
            onMouseEnter={() => setHover(index)}
          />
        ))}
      </svg>
      <div className="mi-legend">{payload.clusters.map((cluster) => <button key={cluster.cluster} type="button" className={`mi-legend__button cluster-${cluster.cluster}`} onClick={() => onSelect(activeCluster === cluster.cluster ? null : cluster.cluster)}>{cluster.cluster} · {cluster.count} nodes</button>)}</div>
    </div>
  );
}

export function ClustersPage() {
  const [payload, setPayload] = useState<ClusterPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [activeCluster, setActiveCluster] = useState<number | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    loadClusterData().then((result) => { if (!active) return; setPayload(result); setFailed(!result); });
    return () => { active = false; };
  }, []);

  const filteredNodes = useMemo(() => {
    if (!payload) return [];
    const text = query.trim().toLowerCase();
    return payload.nodes.filter((node) => (activeCluster === null || node.cluster === activeCluster) && (!text || `${node.label} ${node.node} ${node.region}`.toLowerCase().includes(text)));
  }, [payload, activeCluster, query]);

  if (failed) {
    return <StatePanel tone="error" title="Cluster data unavailable" message="node-clusters.json could not be loaded. No values are substituted." action={<button className="button button--ghost" type="button" onClick={() => { resetClusterData(); window.location.reload(); }}>Retry</button>} />;
  }
  if (!payload) return <StatePanel tone="loading" title="Reading node clustering artifacts" message="Loading frozen PCA/KMeans outputs…" />;

  return (
    <div className="page page--mi">
      <header className="module-header mi-header">
        <div className="shell module-header__inner">
          <div>
            <p className="eyebrow">Machine intelligence · market structure</p>
            <h1>Node <em>clusters.</em></h1>
            <p>Explore nodes grouped by historical price behaviour, not geography.</p>
          </div>
          <span className="module-header__badge">DESCRIPTIVE RESEARCH · {payload.modelVersion}</span>
        </div>
      </header>
      <div className="shell page__body">
        <section className="mi-stats mi-stats--wide">
          <div><span>Nodes</span><strong>{formatCount(payload.nodes.length)}</strong><small>full pricing universe</small></div>
          <div><span>Selected k</span><strong>{payload.selectedK}</strong><small>stable silhouette optimum</small></div>
          <div><span>Silhouette</span><strong>{payload.selectionQuality.silhouette ?? "—"}</strong><small>cluster separation</small></div>
          <div><span>PCA variance</span><strong>{formatPercent(payload.pcaExplainedVarianceTotal, 1)}</strong><small>{payload.pcaExplainedVariance.length} components</small></div>
          <div><span>Temporal ARI</span><strong>{payload.selectionStability.projectedVsRefitAri ?? "—"}</strong><small>projected vs refit</small></div>
          <div><span>As of</span><strong>{payload.asOf ? formatShortDate(payload.asOf) : "—"}</strong><small>data version {payload.dataVersion ?? "—"}</small></div>
        </section>

        <section className="mi-focus">
          <div className="mi-panel">
            <div className="mi-panel__head"><div><h2>Behaviour space</h2><p>PCA projection of price behaviour features. Click a cluster to filter.</p></div></div>
            <div className="mi-panel__body"><PcaScatter payload={payload} activeCluster={activeCluster} onSelect={setActiveCluster} /></div>
          </div>
          <div className="mi-panel">
            <div className="mi-panel__head"><div><h2>Cluster profiles</h2><p>Price behaviour, not location labels.</p></div></div>
            <div className="mi-panel__body cluster-profiles">
              {payload.clusters.map((cluster) => (
                <button key={cluster.cluster} type="button" className={`cluster-profile cluster-${cluster.cluster}${activeCluster === cluster.cluster ? " is-active" : ""}`} onClick={() => setActiveCluster(activeCluster === cluster.cluster ? null : cluster.cluster)}>
                  <div className="cluster-profile__head"><strong>Cluster {cluster.cluster}</strong><span>{cluster.count} nodes · {formatPercent(cluster.share)}</span></div>
                  <div className="cluster-profile__islands">{Object.entries(cluster.islandMix).map(([island, count]) => <span key={island}>{island} {count}</span>)}</div>
                  <dl>
                    {Object.entries(cluster.profile).slice(0, 6).map(([key, value]) => <div key={key}><dt>{PROFILE_LABELS[key] ?? key}</dt><dd>{typeof value === "number" ? value.toFixed(3) : value}</dd></div>)}
                  </dl>
                  <small>Representative: {cluster.representativeNodes.slice(0, 4).join(", ")}</small>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="mi-panel mi-wide">
          <div className="mi-panel__head"><div><h2>Cluster selection and stability</h2><p>Fixed k search with temporal ARI. Exact values retained.</p></div></div>
          <div className="mi-panel__body">
            <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>k</th><th>Silhouette</th><th>Calinski-H</th><th>Davies-B</th><th>Min cluster</th><th>Projected ARI</th><th>Early ARI</th></tr></thead><tbody>
              {payload.clusterSearch.map((row) => <tr key={row.k} className={row.k === payload.selectedK ? "is-selected" : ""}><td>{row.k}</td><td>{row.quality.silhouette ?? "—"}</td><td>{row.quality.calinskiHarabasz ?? "—"}</td><td>{row.quality.daviesBouldin ?? "—"}</td><td>{row.quality.minClusterSize}</td><td>{row.stability.projectedVsRefitAri ?? "—"}</td><td>{row.stability.earlyVsRefitAri ?? "—"}</td></tr>)}
            </tbody></table></div>
          </div>
        </section>

        <section className="mi-panel mi-wide">
          <div className="mi-panel__head">
            <div><h2>Node assignments</h2><p>{formatCount(filteredNodes.length)} visible nodes · generated from frozen artifacts.</p></div>
            <div className="mi-controlbar__search"><label htmlFor="cluster-search">Find node</label><input id="cluster-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="label, code or region" /></div>
          </div>
          <div className="mi-panel__body"><div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Cluster</th><th>Node</th><th>Label</th><th>Island</th><th>Region</th><th>PC1</th><th>PC2</th></tr></thead><tbody>
            {filteredNodes.map((node) => <tr key={node.node}><td><span className={`mi-dot cluster-${node.cluster}`} />{node.cluster}</td><td>{node.node}</td><td>{node.label}</td><td>{node.island}</td><td>{node.region}</td><td>{node.pca1.toFixed(2)}</td><td>{node.pca2.toFixed(2)}</td></tr>)}
          </tbody></table></div></div>
        </section>

        <section className="mi-method"><details><summary>Method and limitations</summary><div className="mi-method__grid">
          <div><h3>Method</h3><p>Price-derived features only: level, volatility, cross-market relationship, spike frequency, intraday profile, seasonality and period coverage. Geography is excluded from clustering inputs.</p></div>
          <div><h3>Stability</h3><p>Adjusted Rand Index compares projected labels with an independently refitted model on the later window. Cluster IDs are not stable identifiers across refits.</p></div>
          <div><h3>Limitations</h3><p>{payload.notes?.purpose ?? "Descriptive node behaviour research."}</p><p>KMeans assumes roughly spherical clusters in PCA space; components are statistical, not causal factors.</p></div>
        </div></details></section>
      </div>
    </div>
  );
}
