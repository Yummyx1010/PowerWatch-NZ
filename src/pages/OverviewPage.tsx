import { useMemo, useState } from "react";
import { NZNodeMap, type NodeMapMetric } from "../components/NZNodeMap";
import { NodeTable, sortNodes, type NodeSortKey } from "../components/NodeTable";
import { PriceDistribution } from "../components/PriceDistribution";
import { NodeRanking } from "../components/NodeRanking";
import { DonutChart } from "../components/DataViz";
import { RegionalCompare, type ComparisonRange } from "../components/RegionalCompare";
import { usePowerWatchData } from "../components/DataProvider";
import { AnalysisToolbar, MetricStrip, WorkspacePanel } from "../components/Workspace";
import { StatePanel } from "../components/ui";
import { formatCount, formatNzd, formatShortDate } from "../lib/format";
import { colorForNode } from "../lib/nodeColors";
import type { RegionalNode } from "../lib/data";
import type { RouteId } from "../lib/router";

const RANGES: Array<{ id: ComparisonRange; label: string }> = [
  { id: "7D", label: "7D" },
  { id: "30D", label: "30D" },
  { id: "90D", label: "90D" },
  { id: "ALL", label: "All" },
];

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function OverviewPage({ navigate }: { navigate: (route: RouteId) => void }) {
  const { data, loading, reload } = usePowerWatchData();
  const regional = data.regional;
  const [range, setRange] = useState<ComparisonRange>("30D");
  const [island, setIsland] = useState("ALL");
  const [region, setRegion] = useState("ALL");
  const [metric, setMetric] = useState<NodeMapMetric>("latest");
  const [query, setQuery] = useState("");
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
  }, [regional, island, region, query, sort]);

  if (!regional) {
    return (
      <div className="enterprise-page">
        <StatePanel
          tone={loading ? "loading" : "error"}
          title={loading ? "Reading market snapshot" : "Market snapshot unavailable"}
          message={loading ? "Loading all-node wholesale prices…" : data.errors.join(" · ") || "regional.json could not be loaded."}
          action={loading ? undefined : <button className="button button--ghost" type="button" onClick={reload}>Retry</button>}
        />
      </div>
    );
  }

  const latestIndex = regional.dates.length - 1;
  const latestDate = regional.dates[latestIndex] ?? "—";
  const latestStatus = regional.dateStatus[latestIndex] ?? "—";
  const pricedNodes = filteredNodes.filter((node) => node.latest !== null);
  const marketValues = pricedNodes.map((node) => node.latest as number);
  const marketMean = mean(marketValues);
  const marketMedian = median(marketValues);
  const marketHigh = pricedNodes.reduce<RegionalNode | null>((best, node) => (!best || (node.latest ?? 0) > (best.latest ?? 0) ? node : best), null);
  const marketLow = pricedNodes.reduce<RegionalNode | null>((best, node) => (!best || (node.latest ?? 0) < (best.latest ?? 0) ? node : best), null);
  const marketSpread = marketHigh && marketLow ? (marketHigh.latest ?? 0) - (marketLow.latest ?? 0) : 0;
  const negativeNodes = pricedNodes.filter((node) => (node.latest ?? 0) < 0).length;
  const mappedNodes = filteredNodes.filter((node) => node.hasMapPosition);
  const selectedNodes = filteredNodes.filter((node) => selectedCodes.includes(node.code));
  const selectedValues = selectedNodes.filter((node) => node.latest !== null).map((node) => node.latest as number);
  const selectedMean = mean(selectedValues);
  const selectedSpread = selectedValues.length ? Math.max(...selectedValues) - Math.min(...selectedValues) : 0;
  const selectedVolatility = mean(selectedNodes.map((node) => node.volatility7d).filter((value): value is number => value !== null));
  const selectedAnomalies = (data.anomalies?.events ?? []).filter((event) => selectedCodes.includes(event.node));
  const islandMean = (code: "NI" | "SI") => mean(
    filteredNodes.filter((node) => node.island === code && node.latest !== null).map((node) => node.latest as number),
  );
  const northMean = islandMean("NI");
  const southMean = islandMean("SI");
  const recentDates = regional.dates.slice(-30);
  const seriesFor = (nodes: RegionalNode[]) => recentDates.map((_, offset) => {
    const index = regional.dates.length - recentDates.length + offset;
    return mean(nodes.map((node) => node.means[index] ?? null).filter((value): value is number => value !== null));
  });
  const marketSeries = seriesFor(filteredNodes);
  const selectedSeries = seriesFor(selectedNodes);
  const negativeSeries = recentDates.map((_, offset) => {
    const index = regional.dates.length - recentDates.length + offset;
    return filteredNodes.filter((node) => (node.means[index] ?? 0) < 0).length;
  });

  const toggleNode = (code: string) => {
    setSelectedCodes((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);
  };

  const resetContext = () => {
    setRange("30D");
    setIsland("ALL");
    setRegion("ALL");
    setMetric("latest");
    setQuery("");
    setSort("price");
    setSelectedCodes(regional.representativeNodes);
  };

  return (
    <div className="enterprise-page enterprise-page--overview overview-v3">
      <header className="overview-v3__header">
        <div>
          <p className="overview-v3__eyebrow">Market intelligence · NZEM</p>
          <h1>Market Overview</h1>
          <p>Live nodal prices, geography and linked selection context.</p>
        </div>
        <div className="overview-v3__meta">
          <span>{formatShortDate(latestDate)}</span>
          <span>{latestStatus}</span>
          <span>{formatCount(regional.nodeCount)} nodes</span>
          <button className="enterprise-link-button" type="button" onClick={() => navigate("method")}>Data & methodology</button>
        </div>
      </header>

      <AnalysisToolbar
        summary={`${formatCount(filteredNodes.length)} nodes in context · ${formatCount(selectedNodes.length)} selected`}
        onReset={resetContext}
      >
        <div className="toolbar-group" role="group" aria-label="Time range">
          {RANGES.map((item) => <button key={item.id} type="button" aria-pressed={range === item.id} onClick={() => setRange(item.id)}>{item.label}</button>)}
        </div>
        <label className="toolbar-field"><span>Island</span><select value={island} onChange={(event) => setIsland(event.target.value)}><option value="ALL">All islands</option><option value="NI">North Island</option><option value="SI">South Island</option></select></label>
        <label className="toolbar-field"><span>Region</span><select value={region} onChange={(event) => setRegion(event.target.value)}><option value="ALL">All regions</option>{regions.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        <label className="toolbar-field"><span>Map metric</span><select value={metric} onChange={(event) => setMetric(event.target.value as NodeMapMetric)}><option value="latest">Latest price</option><option value="mean7d">7-day mean</option><option value="volatility7d">7-day volatility</option></select></label>
        <label className="toolbar-search"><span>Node</span><input type="search" value={query} aria-label="Search market nodes" placeholder="Name, code or region" onChange={(event) => setQuery(event.target.value)} /></label>
      </AnalysisToolbar>

      <MetricStrip items={[
        { label: "Market mean", value: formatNzd(marketMean), note: `${formatCount(pricedNodes.length)} priced nodes`, spark: marketSeries, color: "#6b4cf1" },
        { label: "Market median", value: formatNzd(marketMedian), note: "NZ$/MWh", spark: marketSeries, color: "#3b82f6" },
        { label: "Market spread", value: formatNzd(marketSpread), note: `${marketHigh?.label ?? "—"} to ${marketLow?.label ?? "—"}`, tone: marketSpread > 100 ? "warning" : "neutral", spark: marketSeries, color: "#f97316" },
        { label: "Negative nodes", value: formatCount(negativeNodes), note: "latest observation", tone: negativeNodes ? "critical" : "positive", spark: negativeSeries, color: "#16a34a" },
        { label: "Selected mean", value: formatNzd(selectedMean), note: `${formatCount(selectedNodes.length)} nodes`, spark: selectedSeries, color: "#6b4cf1" },
        { label: "Selected 7d σ", value: formatNzd(selectedVolatility), note: "average volatility", spark: selectedSeries, color: "#3b82f6" },
      ]} />

      <div className="overview-v3__grid">
        <WorkspacePanel
          title="Price comparison"
          subtitle="Daily mean prices for selected nodes. Missing node-days remain gaps."
          className="ov3-chart"
          actions={<div className="selection-chips">{selectedNodes.map((node) => <button key={node.code} type="button" onClick={() => toggleNode(node.code)} aria-label={`Remove ${node.label}`}><i style={{ background: colorForNode(node.code) }} />{node.label}<span>×</span></button>)}</div>}
          flush
        >
          {selectedNodes.length ? (
            <RegionalCompare regional={regional} selectedNodes={selectedNodes} range={range} onRangeChange={setRange} showRangeControls={false} />
          ) : (
            <StatePanel tone="empty" title="No nodes selected" message="Select nodes from the map or node table." />
          )}
        </WorkspacePanel>

        <WorkspacePanel title="Price distribution" subtitle="Latest prices by bin. Click a bar to select its nodes." className="ov3-distribution" flush>
          <PriceDistribution nodes={pricedNodes} onSelectBin={(codes) => setSelectedCodes(codes)} />
        </WorkspacePanel>

        <div className="ov3-map">
          <NZNodeMap regional={regional} coastline={data.coastline} nodes={mappedNodes} selectedCodes={selectedCodes} onToggleNode={toggleNode} metric={metric} compact />
        </div>

        <WorkspacePanel title="Top priced nodes" subtitle="Highest latest prices in the active context. Click a row to select." className="ov3-ranking">
          <NodeRanking nodes={filteredNodes} selectedCodes={selectedCodes} onToggleNode={toggleNode} />
          <div className="ov3-ranking__context">
            <span>North <b>{formatNzd(northMean)}</b></span>
            <span>South <b>{formatNzd(southMean)}</b></span>
            <span>Spread <b>{formatNzd(marketSpread)}</b></span>
          </div>
        </WorkspacePanel>

        <WorkspacePanel
          title="Node universe"
          subtitle="Click a node to add or remove it from the linked analysis context."
          className="ov3-table"
          actions={<span className="workspace-count">{formatCount(filteredNodes.length)} rows</span>}
          flush
        >
          <NodeTable nodes={filteredNodes} selectedCodes={selectedCodes} onToggleNode={toggleNode} sort={sort} onSortChange={setSort} />
        </WorkspacePanel>

        <aside className="ov3-side">
          <WorkspacePanel title="Selection detail" subtitle="Latest values for the active selection." className="ov3-selection">
            <div className="selection-detail">
              {selectedNodes.slice(0, 5).map((node) => (
                <div key={node.code}>
                  <span><i style={{ background: colorForNode(node.code) }} /><strong>{node.label}</strong><small>{node.code} · {node.region}</small></span>
                  <b>{formatNzd(node.latest)}</b>
                </div>
              ))}
              {!selectedNodes.length ? <p className="workspace-empty">No nodes selected.</p> : null}
            </div>
            <dl className="detail-grid">
              <div><dt>Selected spread</dt><dd>{formatNzd(selectedSpread)}</dd></div>
              <div><dt>Selected events</dt><dd>{formatCount(selectedAnomalies.length)}</dd></div>
              <div><dt>Mapped</dt><dd>{formatCount(selectedNodes.filter((node) => node.hasMapPosition).length)}</dd></div>
              <div><dt>Final days</dt><dd>{formatCount(selectedNodes.reduce((total, node) => total + node.finalDays, 0))}</dd></div>
            </dl>
          </WorkspacePanel>

          <WorkspacePanel title="Market signals" subtitle="Observed facts only. No cause is inferred." className="ov3-signals">
            <div className="signal-visuals">
              <DonutChart
                centerLabel="Events"
                segments={Object.entries(data.anomalies?.summary.byType ?? {}).map(([label, value], index) => ({
                  label: label.replaceAll("_", " "),
                  value,
                  color: ["#6b4cf1", "#16a34a", "#3b82f6", "#f97316", "#ec4899"][index % 5],
                }))}
              />
              <dl className="detail-grid">
                <div><dt>Highest node</dt><dd>{marketHigh?.label ?? "—"} · {formatNzd(marketHigh?.latest)}</dd></div>
                <div><dt>Lowest node</dt><dd>{marketLow?.label ?? "—"} · {formatNzd(marketLow?.latest)}</dd></div>
                <div><dt>Statistical flags</dt><dd>{formatCount(data.anomalies?.summary.statisticalCount)}</dd></div>
                <div><dt>Simultaneous clusters</dt><dd>{formatCount(data.anomalies?.summary.simultaneousClusters)}</dd></div>
                <div><dt>Source files</dt><dd>{formatCount(data.manifest?.sourceCount)}</dd></div>
                <div><dt>Known gaps</dt><dd>{formatCount(data.manifest?.coverage.gapDays)} days</dd></div>
              </dl>
            </div>
          </WorkspacePanel>
        </aside>
      </div>
    </div>
  );
}
