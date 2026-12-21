import { useMemo, useState } from "react";
import { NZNodeMap, type NodeMapMetric } from "../components/NZNodeMap";
import { NodeTable, sortNodes, type NodeSortKey } from "../components/NodeTable";
import { RegionalCompare, type ComparisonRange } from "../components/RegionalCompare";
import { SpreadExplorer, type SpreadRange } from "../components/SpreadExplorer";
import { usePowerWatchData } from "../components/DataProvider";
import { AnalysisToolbar, EnterprisePageHeader, MetricStrip, WorkspacePanel } from "../components/Workspace";
import { StatePanel } from "../components/ui";
import { BubbleChart, DonutChart, RadialGauge } from "../components/DataViz";
import { formatCount, formatNzd, formatShortDate } from "../lib/format";

const RANGES: Array<{ id: ComparisonRange; label: string }> = [
  { id: "7D", label: "7D" },
  { id: "30D", label: "30D" },
  { id: "90D", label: "90D" },
  { id: "ALL", label: "All" },
];

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function RegionsPage() {
  const { data, loading, reload } = usePowerWatchData();
  const regional = data.regional;
  const [query, setQuery] = useState("");
  const [island, setIsland] = useState("ALL");
  const [region, setRegion] = useState("ALL");
  const [metric, setMetric] = useState<NodeMapMetric>("latest");
  const [range, setRange] = useState<ComparisonRange>("30D");
  const [sort, setSort] = useState<NodeSortKey>("price");
  const [selectedCodes, setSelectedCodes] = useState<string[]>(regional?.representativeNodes ?? []);

  const regions = useMemo(() => regional ? Array.from(new Set(regional.nodes.map((node) => node.region))).sort() : [], [regional]);

  const filteredNodes = useMemo(() => {
    if (!regional) return [];
    const needle = query.trim().toLowerCase();
    const result = regional.nodes.filter((node) => {
      if (island !== "ALL" && node.island !== island) return false;
      if (region !== "ALL" && node.region !== region) return false;
      if (!needle) return true;
      return node.label.toLowerCase().includes(needle) || node.code.toLowerCase().includes(needle) || node.region.toLowerCase().includes(needle);
    });
    return sortNodes(result, sort);
  }, [regional, query, island, region, sort]);

  if (!regional) {
    return (
      <div className="enterprise-page">
        <StatePanel
          tone={loading ? "loading" : "error"}
          title={loading ? "Reading regional dataset" : "Regional dataset unavailable"}
          message={loading ? "Loading all-node prices and official node coordinates…" : data.errors.join(" · ") || "regional.json could not be loaded."}
          action={loading ? undefined : <button className="button button--ghost" type="button" onClick={reload}>Retry</button>}
        />
      </div>
    );
  }

  const mappedNodes = filteredNodes.filter((node) => node.hasMapPosition);
  const selectedNodes = filteredNodes.filter((node) => selectedCodes.includes(node.code));
  const ranked = filteredNodes.filter((node) => node.latest !== null).sort((a, b) => (b.latest ?? 0) - (a.latest ?? 0));
  const high = ranked[0];
  const low = ranked[ranked.length - 1];
  const spread = high && low ? (high.latest ?? 0) - (low.latest ?? 0) : 0;
  const latestIndex = regional.dates.length - 1;
  const latestDate = regional.dates[latestIndex] ?? "—";
  const latestStatus = regional.dateStatus[latestIndex] ?? "—";
  const volatilityLeaders = [...filteredNodes]
    .filter((node) => node.volatility7d !== null)
    .sort((a, b) => (b.volatility7d ?? 0) - (a.volatility7d ?? 0))
    .slice(0, 6);
  const selectedAnomalies = (data.anomalies?.events ?? [])
    .filter((event) => selectedCodes.includes(event.node))
    .sort((a, b) => b.peakDate.localeCompare(a.peakDate) || b.severity - a.severity);
  const islandStats = (code: "NI" | "SI") => {
    const values = filteredNodes.filter((node) => node.island === code && node.latest !== null).map((node) => node.latest as number);
    return { count: values.length, mean: average(values) };
  };
  const north = islandStats("NI");
  const south = islandStats("SI");
  const spreadRange: SpreadRange = range === "7D" || range === "30D" || range === "90D" ? range : "ALL";
  const islandMix = ["NI", "SI", "Unknown"].map((code, index) => ({
    label: code === "NI" ? "North Island" : code === "SI" ? "South Island" : "Unknown",
    value: filteredNodes.filter((node) => node.island === code).length,
    color: ["#1f6b45", "#65a30d", "#f59e0b"][index],
  }));
  const bubblePoints = filteredNodes
    .filter((node) => node.mean7d !== null && node.volatility7d !== null)
    .map((node) => ({
      x: node.mean7d as number,
      y: node.volatility7d as number,
      size: Math.max(1, node.observedPeriods),
      label: node.label,
      color: node.island === "NI" ? "#1f6b45" : node.island === "SI" ? "#65a30d" : "#f59e0b",
      detail: `${node.code} · ${formatNzd(node.mean7d)} mean · ${formatNzd(node.volatility7d)} σ · ${formatCount(node.observedPeriods)} observations`,
    }));

  const toggleNode = (code: string) => {
    setSelectedCodes((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);
  };

  const resetContext = () => {
    setQuery("");
    setIsland("ALL");
    setRegion("ALL");
    setMetric("latest");
    setRange("30D");
    setSort("price");
    setSelectedCodes(regional.representativeNodes);
  };

  return (
    <div className="enterprise-page enterprise-page--regions">
      <EnterprisePageHeader
        title="Regional Intelligence"
        subtitle="Map-first nodal analysis with linked geography, node selection, price history and spreads."
        meta={<><span>{formatShortDate(latestDate)}</span><span>{latestStatus}</span><span>{formatCount(regional.mappedNodeCount)} mapped</span></>}
      />

      <AnalysisToolbar
        summary={`${formatCount(filteredNodes.length)} nodes · ${formatCount(mappedNodes.length)} mapped · ${formatCount(selectedNodes.length)} selected`}
        onReset={resetContext}
      >
        <div className="toolbar-group" role="group" aria-label="Time range">
          {RANGES.map((item) => <button key={item.id} type="button" aria-pressed={range === item.id} onClick={() => setRange(item.id)}>{item.label}</button>)}
        </div>
        <label className="toolbar-field"><span>Island</span><select value={island} onChange={(event) => setIsland(event.target.value)}><option value="ALL">All islands</option><option value="NI">North Island</option><option value="SI">South Island</option></select></label>
        <label className="toolbar-field"><span>Region</span><select value={region} aria-label="Filter by reporting region" onChange={(event) => setRegion(event.target.value)}><option value="ALL">All regions</option>{regions.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        <label className="toolbar-field"><span>Map metric</span><select value={metric} onChange={(event) => setMetric(event.target.value as NodeMapMetric)}><option value="latest">Latest price</option><option value="mean7d">7-day mean</option><option value="volatility7d">7-day volatility</option></select></label>
        <label className="toolbar-search"><span>Node</span><input type="search" value={query} aria-label="Search nodes" placeholder="Name, code or region" onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="toolbar-group toolbar-group--actions">
          <button type="button" onClick={() => setSelectedCodes(ranked.slice(0, 5).map((node) => node.code))}>Top 5</button>
          <button type="button" onClick={() => setSelectedCodes([])}>Clear</button>
        </div>
      </AnalysisToolbar>

      <MetricStrip items={[
        { label: "Latest spread", value: formatNzd(spread), note: `${high?.label ?? "—"} to ${low?.label ?? "—"}`, tone: spread > 100 ? "warning" : "neutral" },
        { label: "Nodes in view", value: formatCount(filteredNodes.length), note: `${formatCount(mappedNodes.length)} mapped` },
        { label: "Selected", value: formatCount(selectedNodes.length), note: "linked across views" },
        { label: "North Island mean", value: formatNzd(north.mean), note: `${formatCount(north.count)} nodes` },
        { label: "South Island mean", value: formatNzd(south.mean), note: `${formatCount(south.count)} nodes` },
        { label: "Selected events", value: formatCount(selectedAnomalies.length), note: "rule-based flags" },
      ]} />

      <section className="regions-viz-strip">
        <div className="viz-tile viz-tile--purple">
          <div><span>Island mix</span><strong>{formatCount(filteredNodes.length)}</strong><small>nodes in active context</small></div>
          <DonutChart segments={islandMix} centerLabel="Nodes" size={118} thickness={13} />
        </div>
        <div className="viz-tile viz-tile--blue">
          <div><span>Price behaviour</span><strong>Mean vs volatility</strong><small>Bubble size = half-hour observations</small></div>
          <BubbleChart points={bubblePoints} xLabel="7d mean NZ$/MWh" yLabel="7d σ NZ$/MWh" colorLabel="North · South · Unknown" width={560} height={240} />
        </div>
        <div className="viz-tile viz-tile--green">
          <div><span>Map coverage</span><strong>{formatCount(regional.mappedNodeCount)} / {formatCount(regional.nodeCount)}</strong><small>verified or proxy coordinates</small></div>
          <RadialGauge value={regional.mappedNodeCount / regional.nodeCount} label="Mapped nodes" color="#16a34a" />
        </div>
      </section>

      <div className="regions-workspace">
        <div className="regions-workspace__map">
          <NZNodeMap regional={regional} coastline={data.coastline} nodes={mappedNodes} selectedCodes={selectedCodes} onToggleNode={toggleNode} metric={metric} />
        </div>
        <WorkspacePanel
          title="Node explorer"
          subtitle="Click a node to link the map, charts and detail panels."
          className="regions-workspace__table"
          actions={<span className="workspace-count">{formatCount(filteredNodes.length)} rows</span>}
          flush
        >
          <NodeTable nodes={filteredNodes} selectedCodes={selectedCodes} onToggleNode={toggleNode} sort={sort} onSortChange={setSort} compact />
        </WorkspacePanel>
      </div>

      <div className="regions-analytics">
        <WorkspacePanel title="Selected node comparison" subtitle="Daily mean prices. Missing node-days remain gaps." className="regions-analytics__chart" flush>
          {selectedNodes.length ? (
            <RegionalCompare regional={regional} selectedNodes={selectedNodes} range={range} onRangeChange={setRange} showRangeControls={false} />
          ) : (
            <StatePanel tone="empty" title="No nodes selected" message="Select nodes from the map or explorer." />
          )}
        </WorkspacePanel>

        <WorkspacePanel title="Spread analysis" subtitle="Historical difference between two selected nodes." className="regions-analytics__spread" flush>
          {selectedNodes.length >= 2 ? (
            <SpreadExplorer regional={regional} selectedNodes={selectedNodes} range={spreadRange} onRangeChange={setRange} showRangeControls={false} />
          ) : (
            <StatePanel tone="empty" title="Select two nodes" message="Choose at least two nodes to analyse their spread." />
          )}
        </WorkspacePanel>

        <aside className="regions-analytics__side">
          <WorkspacePanel title="Regional summary" subtitle="Filtered node statistics, not official island prices.">
            <div className="island-bars">
              <div><span>North Island</span><strong>{formatNzd(north.mean)}</strong><i><b style={{ width: `${Math.min(100, ((north.mean ?? 0) / Math.max(north.mean ?? 0, south.mean ?? 0, 1)) * 100)}%` }} /></i></div>
              <div><span>South Island</span><strong>{formatNzd(south.mean)}</strong><i><b style={{ width: `${Math.min(100, ((south.mean ?? 0) / Math.max(north.mean ?? 0, south.mean ?? 0, 1)) * 100)}%` }} /></i></div>
            </div>
            <dl className="detail-grid">
              <div><dt>Island difference</dt><dd>{north.mean !== null && south.mean !== null ? formatNzd(Math.abs(north.mean - south.mean)) : "—"}</dd></div>
              <div><dt>Latest node spread</dt><dd>{formatNzd(spread)}</dd></div>
              <div><dt>Negative node-days</dt><dd>{formatCount(filteredNodes.reduce((total, node) => total + node.negativeDays30d, 0))}</dd></div>
              <div><dt>Trading dates</dt><dd>{formatCount(regional.dateCount)}</dd></div>
            </dl>
          </WorkspacePanel>

          <WorkspacePanel title="Volatility leaders" subtitle="Highest 7-day standard deviation in context.">
            <div className="compact-ranking">
              {volatilityLeaders.map((node, index) => (
                <button key={node.code} type="button" onClick={() => toggleNode(node.code)}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{node.label}</strong>
                  <b>{formatNzd(node.volatility7d)}</b>
                </button>
              ))}
            </div>
          </WorkspacePanel>
        </aside>
      </div>

      <div className="regions-notes">
        <WorkspacePanel title="Coverage" subtitle="What this dataset can and cannot support.">
          <dl className="detail-grid">
            <div><dt>Priced nodes</dt><dd>{formatCount(regional.nodeCount)}</dd></div>
            <div><dt>Verified coordinates</dt><dd>{formatCount(regional.mappedNodeCount)}</dd></div>
            <div><dt>Coordinate proxies</dt><dd>{formatCount(regional.nodes.filter((node) => node.coordinateSource === "official_nsp_substation_proxy").length)}</dd></div>
            <div><dt>Latest status</dt><dd>{latestStatus}</dd></div>
          </dl>
        </WorkspacePanel>
        <WorkspacePanel title="Reading rules" subtitle="Nodal prices and map positions require explicit caveats.">
          <ul className="compact-notes">
            <li>Prices belong to individual POC nodes, not cities or regions.</li>
            <li>Unmapped nodes remain in the table and rankings but are not plotted.</li>
            <li>Final and Interim status is preserved; gaps and negative values are not removed.</li>
          </ul>
        </WorkspacePanel>
        <WorkspacePanel title="Selected-node events" subtitle="Rule-based anomaly context for the active selection.">
          <dl className="detail-grid">
            <div><dt>Events</dt><dd>{formatCount(selectedAnomalies.length)}</dd></div>
            <div><dt>Latest flag</dt><dd>{selectedAnomalies[0] ? formatShortDate(selectedAnomalies[0].peakDate) : "—"}</dd></div>
            <div><dt>Highest severity</dt><dd>{selectedAnomalies.length ? Math.max(...selectedAnomalies.map((event) => event.severity)) : "—"}</dd></div>
            <div><dt>Market-wide flags</dt><dd>{formatCount(data.anomalies?.summary.statisticalCount)}</dd></div>
          </dl>
        </WorkspacePanel>
      </div>
    </div>
  );
}
