import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StatePanel } from "../components/ui";
import { DonutChart, RadialGauge, Sparkline } from "../components/DataViz";
import { formatCount, formatNzd, formatShortDate } from "../lib/format";
import { formatPercent } from "../lib/forecast";
import { loadRiskData, resetRiskData, type RiskAcceptance, type RiskPayload, type RiskRecord } from "../lib/risk";

type Scope = "all" | RiskRecord["recordKind"];

const SCOPES: Array<{ id: Scope; label: string }> = [
  { id: "historical_backtest", label: "Backtests" },
  { id: "operational_snapshot", label: "Snapshots" },
  { id: "all", label: "All records" },
];

const CHECK_LABELS: Record<string, string> = {
  pointInTimeAudit: "Point-in-time audit",
  developmentEventsSufficient: "Enough independent market events",
  apGainPass: "PR-AUC gain over base rate",
  foldApPass: "PR-AUC gain across walk-forward folds",
  rocAucPass: "ROC-AUC floor",
  foldRocPass: "Walk-forward ROC-AUC floor",
  brierPass: "Brier improvement",
  calibrationPass: "Calibration slope",
  precisionPass: "Precision at alert budget",
  recallPass: "Recall at alert budget",
  eventRecallPass: "Event-level recall",
  beatsRegressionAp: "PR-AUC versus M7-A baseline",
  beatsRegressionBrier: "Brier versus M7-A baseline",
};

function Panel({ title, note, actions, children, className = "" }: {
  title: string;
  note?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`mi-panel workspace-panel ${className}`.trim()}>
      <div className="mi-panel__head workspace-panel__head">
        <div><h2>{title}</h2>{note ? <p>{note}</p> : null}</div>
        {actions ? <div className="mi-panel__actions workspace-panel__actions">{actions}</div> : null}
      </div>
      <div className="mi-panel__body workspace-panel__body">{children}</div>
    </section>
  );
}

function RiskChart({ records, threshold }: { records: RiskRecord[]; threshold: number }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const points = useMemo(() => [...records].sort((a, b) => a.targetDate.localeCompare(b.targetDate)), [records]);
  const width = 720;
  const height = 260;
  const left = 44;
  const right = 16;
  const top = 18;
  const bottom = 32;
  if (!points.length) return <p className="mi-empty">No risk scores for this selection.</p>;
  const xFor = (index: number) => left + (index / Math.max(1, points.length - 1)) * (width - left - right);
  const yFor = (value: number) => top + (1 - Math.min(1, Math.max(0, value))) * (height - top - bottom);
  const active = hoverIndex !== null && hoverIndex < points.length ? hoverIndex : null;

  return (
    <div className="risk-chart">
      {active !== null ? (
        <div className="risk-chart__readout" role="status" aria-live="polite">
          <strong>{formatShortDate(points[active].targetDate)}</strong>
          <span>risk {formatPercent(points[active].riskScore, 2)}</span>
          <span>threshold {formatPercent(points[active].threshold, 2)}</span>
          <span>{points[active].observedOutcome === null ? "no published outcome" : points[active].observedOutcome ? "observed elevated day" : "observed normal day"}</span>
        </div>
      ) : null}
      <svg viewBox={`0 0 ${width} ${height}`} className="risk-chart__svg" role="img" aria-label="Elevated price risk scores by target date" onMouseLeave={() => setHoverIndex(null)}>
        {[0, 0.5, 1].map((ratio, index) => (
          <g key={index}>
            <line x1={left} x2={width - right} y1={top + ratio * (height - top - bottom)} y2={top + ratio * (height - top - bottom)} className="mi-grid" />
            <text x={left - 7} y={21 + ratio * (height - top - bottom)} textAnchor="end" className="mi-axis">{Math.round((1 - ratio) * 100)}%</text>
          </g>
        ))}
        <line x1={left} x2={width - right} y1={yFor(threshold)} y2={yFor(threshold)} className="risk-chart__threshold" />
        <text x={width - right} y={yFor(threshold) - 5} textAnchor="end" className="risk-chart__threshold-label">alert {formatPercent(threshold, 2)}</text>
        <path d={points.map((point, index) => `${index === 0 ? "M" : "L"}${xFor(index).toFixed(1)},${yFor(point.riskScore ?? 0).toFixed(1)}`).join(" ")} className="risk-chart__line" />
        {points.map((point, index) => (
          <g key={`${point.node}-${point.targetDate}`}>
            <circle cx={xFor(index)} cy={yFor(point.riskScore ?? 0)} r={point.alert ? 4.2 : 3} className={point.alert ? "risk-chart__alert" : "risk-chart__point"}>
              <title>{`${formatShortDate(point.targetDate)} · ${formatPercent(point.riskScore, 2)}`}</title>
            </circle>
            {point.observedOutcome !== null ? (
              <rect x={xFor(index) - 2} y={height - bottom + 5} width={4} height={4} className={point.observedOutcome ? "risk-chart__outcome risk-chart__outcome--yes" : "risk-chart__outcome"} />
            ) : null}
          </g>
        ))}
        {active !== null ? <line x1={xFor(active)} x2={xFor(active)} y1={top} y2={height - bottom} className="mi-crosshair" /> : null}
        <rect x={left} y={top} width={width - left - right} height={height - top - bottom} fill="transparent" onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / (rect.width || 1)));
          setHoverIndex(Math.round(ratio * Math.max(0, points.length - 1)));
        }} />
        {[0, 0.5, 1].map((ratio, index) => {
          const point = points[Math.round(ratio * (points.length - 1))];
          return point ? <text key={index} x={xFor(Math.round(ratio * (points.length - 1)))} y={height - 8} textAnchor={index === 0 ? "start" : index === 2 ? "end" : "middle"} className="mi-axis">{point.targetDate.slice(5)}</text> : null;
        })}
      </svg>
      <div className="mi-legend"><span><i className="risk" />risk score</span><span><i className="alert" />alerted</span><span><i className="outcome" />published outcome</span><span>dashed line = decision threshold</span></div>
    </div>
  );
}

export function RiskPage() {
  const [payload, setPayload] = useState<RiskPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedNode, setSelectedNode] = useState("");
  const [scope, setScope] = useState<Scope>("historical_backtest");

  useEffect(() => {
    let active = true;
    loadRiskData().then((result) => { if (!active) return; setPayload(result); setFailed(!result); });
    return () => { active = false; };
  }, []);

  const nodes = useMemo(() => {
    const byCode = new Map<string, string>();
    payload?.records.forEach((record) => byCode.set(record.node, record.label));
    return [...byCode.entries()].map(([code, label]) => ({ code, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [payload]);

  useEffect(() => {
    if (!selectedNode && nodes.length) setSelectedNode(nodes[0].code);
  }, [selectedNode, nodes]);

  const records = useMemo(() => (payload?.records ?? []).filter((record) => record.node === selectedNode && (scope === "all" || record.recordKind === scope)), [payload, selectedNode, scope]);
  const sorted = useMemo(() => [...records].sort((a, b) => a.targetDate.localeCompare(b.targetDate)), [records]);
  const latest = sorted[sorted.length - 1];
  const acceptance: RiskAcceptance = payload?.modelSelection.acceptance ?? {};
  const apMultiple = acceptance.apMultipleOfBaseRate ?? 0;
  const apPercent = acceptance.apRelativeGainPercent ?? 0;

  if (failed) {
    return <StatePanel tone="error" title="Risk data unavailable" message="spike-risk.json could not be loaded. No values are substituted." action={<button className="button button--ghost" type="button" onClick={() => { resetRiskData(); window.location.reload(); }}>Retry</button>} />;
  }
  if (!payload || !selectedNode) {
    return <StatePanel tone="loading" title="Reading research risk artifacts" message="Loading frozen M7-C model outputs…" />;
  }

  const checks = Object.entries(acceptance).filter(([key]) => key.endsWith("Pass") || ["pointInTimeAudit", "developmentEventsSufficient"].includes(key));
  const comparisons = Object.entries(payload.developmentEvaluation ?? {});

  return (
    <div className="page page--mi page--risk">
      <header className="module-header mi-header">
        <div className="shell module-header__inner">
          <div>
            <p className="eyebrow">Machine Learning</p>
            <h1>Elevated Price Risk</h1>
            <p>Research-only classification of unusually high next-day prices.</p>
          </div>
          <span className="module-header__badge module-header__badge--warning">RESEARCH ONLY · NOT PRODUCTION</span>
        </div>
      </header>
      <div className="shell page__body">
        <div className="mi-notice mi-notice--danger" role="alert">
          <strong>This model failed pre-registered acceptance criteria.</strong>
          <span>Do not use it for production alerts, trading decisions, extreme spike prediction, or as a replacement for M7-A forecast intervals.</span>
        </div>
        {payload.isStale ? (
          <div className="mi-notice mi-notice--warning" role="alert">
            <strong>Risk snapshot is stale.</strong>
            <span>Generated {formatShortDate(payload.generatedAt.slice(0, 10))} · data version {payload.dataVersion ?? "—"} · {payload.dataAgeDays ?? "—"} days old. Snapshot records are not current signals.</span>
          </div>
        ) : null}

        <section className="mi-controlbar" aria-label="Risk controls">
          <label><span>Pricing node</span><select value={selectedNode} aria-label="Risk node" onChange={(event) => setSelectedNode(event.target.value)}>{nodes.map((node) => <option key={node.code} value={node.code}>{node.label} · {node.code}</option>)}</select></label>
          <div><span>Record type</span><div className="mi-segmented" role="group" aria-label="Risk record type">{SCOPES.map((item) => <button key={item.id} type="button" aria-pressed={scope === item.id} onClick={() => setScope(item.id)}>{item.label}</button>)}</div></div>
          <div className="mi-controlbar__meta"><span>Scope</span><strong>{nodes.find((node) => node.code === selectedNode)?.label}</strong><small>{formatCount(sorted.length)} records · alert budget {formatPercent(payload.alertRate)}</small></div>
        </section>

        <section className="risk-visual-strip">
          <div className="viz-tile viz-tile--orange">
            <div><span>Selected risk</span><strong>{formatPercent(latest?.riskScore ?? 0, 2)}</strong><small>threshold {formatPercent(payload.decisionThreshold, 2)}</small></div>
            <RadialGauge value={latest?.riskScore ?? 0} target={payload.decisionThreshold} label="Risk score" color="#f97316" />
          </div>
          <div className="viz-tile viz-tile--pink">
            <div><span>Acceptance</span><strong>{checks.filter(([, value]) => value).length} / {checks.length}</strong><small>pre-registered checks passed</small></div>
            <DonutChart centerLabel="Checks" size={116} thickness={13} segments={[
              { label: "Passed", value: checks.filter(([, value]) => value).length, color: "#16a34a" },
              { label: "Failed", value: checks.filter(([, value]) => !value).length, color: "#ef4444" },
            ]} />
          </div>
          <div className="viz-tile viz-tile--blue">
            <div><span>Risk history</span><strong>{formatCount(sorted.length)}</strong><small>records in selected scope</small></div>
            <Sparkline values={sorted.map((record) => record.riskScore)} color="#3b82f6" width={220} height={48} label="Selected node risk score trend" />
          </div>
        </section>

        <section className="mi-focus">
          <Panel title="Risk through time" note="Calibrated probability that the next daily mean exceeds the node's prior-only P95 threshold.">
            <RiskChart records={sorted} threshold={payload.decisionThreshold} />
          </Panel>
          <Panel title="Selected record" note="Latest record in scope.">
            {latest ? (
              <div className="mi-selection">
                <div><span>Risk score</span><strong>{formatPercent(latest.riskScore, 2)}</strong><small>{latest.alert ? "above decision threshold" : "below decision threshold"}</small></div>
                <div><span>P95 threshold</span><strong>{formatNzd(latest.p95Threshold)}</strong><small>strictly prior node history</small></div>
                <div><span>Observed price</span><strong>{latest.observedPrice !== null ? formatNzd(latest.observedPrice) : "Not published"}</strong><small>{latest.observedOutcome === null ? "no outcome available" : latest.observedOutcome ? "elevated outcome" : "normal outcome"}</small></div>
                <div><span>Target date</span><strong>{formatShortDate(latest.targetDate)}</strong><small>features {formatShortDate(latest.featureDate)}</small></div>
                <div><span>Provenance</span><strong>{latest.recordKind.replaceAll("_", " ")}</strong><small>{latest.targetStatus} · {latest.valueKind}</small></div>
              </div>
            ) : <p className="mi-empty">No records match this selection.</p>}
          </Panel>
        </section>

        <section className="mi-summary">
          <Panel title="Research performance" note="Development holdout · not production validation.">
            <div className="mi-stats">
              <div><span>PR-AUC</span><strong>{payload.summary.averagePrecision ?? "—"}</strong><small>{apMultiple.toFixed(2)}× base rate · +{apPercent.toFixed(1)}%</small></div>
              <div><span>ROC-AUC</span><strong>{payload.summary.rocAuc ?? "—"}</strong><small>ranking quality</small></div>
              <div><span>Brier</span><strong>{payload.summary.brier ?? "—"}</strong><small>lower is better</small></div>
              <div><span>Event recall</span><strong>{payload.summary.eventRecall === null ? "n/a" : formatPercent(payload.summary.eventRecall)}</strong><small>no qualifying market events</small></div>
            </div>
          </Panel>
          <Panel title="Acceptance" note="Pre-registered checks · failed overall.">
            <div className="mi-checks">
              {checks.map(([key, value]) => <div key={key} className={value ? "pass" : "fail"}><span>{CHECK_LABELS[key] ?? key}</span><strong>{value ? "PASS" : "FAIL"}</strong></div>)}
            </div>
          </Panel>
        </section>

        <Panel title="Model comparison" note="Development holdout · identical evaluation samples." className="mi-wide">
          <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Model</th><th>n</th><th>Positives</th><th>Base rate</th><th>PR-AUC</th><th>ROC-AUC</th><th>Brier</th><th>Precision</th><th>Recall</th></tr></thead><tbody>
            {comparisons.map(([name, result]) => { const m = result.metrics; return <tr key={name} className={name === payload.modelSelection.selectedModel ? "is-selected" : ""}><td>{name}</td><td>{formatCount(m.samples)}</td><td>{formatCount(m.positives)}</td><td>{formatPercent(m.baseRate, 3)}</td><td>{m.averagePrecision ?? "—"}</td><td>{m.rocAuc ?? "—"}</td><td>{m.brier ?? "—"}</td><td>{m.precision ?? "—"}</td><td>{m.recall ?? "—"}</td></tr>; })}
          </tbody></table></div>
        </Panel>

        <Panel title="Walk-forward evidence" note="Fixed windows · two windows had no positive events." className="mi-wide">
          <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Window</th><th>n</th><th>Positives</th><th>PR-AUC</th><th>ROC-AUC</th><th>Base rate</th></tr></thead><tbody>
            {payload.walkForward.map((fold) => { const m = fold.evaluation[payload.modelSelection.selectedModel]?.metrics; return <tr key={fold.name}><td>{formatShortDate(fold.protocol.test_start)} → {formatShortDate(fold.protocol.test_end)}</td><td>{formatCount(m?.samples)}</td><td>{formatCount(m?.positives)}</td><td>{m?.averagePrecision ?? "n/a"}</td><td>{m?.rocAuc ?? "n/a"}</td><td>{formatPercent(m?.baseRate, 3)}</td></tr>; })}
          </tbody></table></div>
        </Panel>

        <Panel title="Selected node records" note={`Latest ${formatCount(sorted.length)} records in scope.`} className="mi-wide">
          <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Target</th><th>Features</th><th>Risk</th><th>Alert</th><th>P95</th><th>Observed</th><th>Outcome</th><th>Status</th></tr></thead><tbody>
            {sorted.slice(-12).reverse().map((record, index) => <tr key={`${record.node}-${record.targetDate}-${index}`}><td>{formatShortDate(record.targetDate)}</td><td>{formatShortDate(record.featureDate)}</td><td>{formatPercent(record.riskScore, 2)}</td><td>{record.alert ? "ALERT" : "—"}</td><td>{formatNzd(record.p95Threshold)}</td><td>{record.observedPrice !== null ? formatNzd(record.observedPrice) : "—"}</td><td>{record.observedOutcome === null ? "—" : record.observedOutcome ? "elevated" : "normal"}</td><td>{record.targetStatus}</td></tr>)}
          </tbody></table></div>
        </Panel>

        <section className="mi-method"><details><summary>Target, calibration and limitations</summary><div className="mi-method__grid">
          <div><h3>Target</h3><p>{payload.targetDefinition}</p><p>This is elevated-price risk, not extreme spike prediction.</p></div>
          <div><h3>Calibration</h3><p>{payload.calibrationMethod}. Decision threshold {formatPercent(payload.decisionThreshold, 2)} at a {formatPercent(payload.alertRate)} alert budget.</p><h3>Use restrictions</h3><ul>{payload.mustNotBeUsedFor.map((item) => <li key={item}>{item}</li>)}</ul></div>
          <div><h3>Status</h3><p>Selected model: {payload.modelSelection.selectedModel} · {payload.modelVersion}</p><p>{payload.notes.researchOnly}</p></div>
        </div></details></section>
      </div>
    </div>
  );
}
