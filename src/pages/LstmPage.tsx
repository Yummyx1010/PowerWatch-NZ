import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StatePanel } from "../components/ui";
import { DonutChart, MiniHeatmap, Sparkline } from "../components/DataViz";
import { formatCount, formatNzd, formatShortDate } from "../lib/format";
import { formatPercent } from "../lib/forecast";
import { loadLstmData, resetLstmData, type LstmPayload } from "../lib/lstm";

const MODEL_ORDER = ["lstm", "lightgbm", "persistence", "lag7", "rolling7", "seasonal"];
const MODEL_LABELS: Record<string, string> = {
  lstm: "LSTM residual",
  lightgbm: "Residual LightGBM",
  persistence: "Yesterday's price",
  lag7: "Same weekday",
  rolling7: "7-day mean",
  seasonal: "Seasonal median",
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

function AccuracyChart({ payload }: { payload: LstmPayload }) {
  const rows = MODEL_ORDER.map((name) => ({ name, mae: payload.evaluation.overall[name]?.mae ?? 0 }));
  const max = Math.max(...rows.map((row) => row.mae), 1);
  return (
    <div className="lstm-bars">
      {rows.map((row) => (
        <div key={row.name} className={row.name === "lstm" ? "is-lstm" : row.name === "lightgbm" ? "is-lgbm" : ""}>
          <span>{MODEL_LABELS[row.name]}</span>
          <div className="lstm-bars__track"><i style={{ width: `${(row.mae / max) * 100}%` }} /></div>
          <strong>{formatNzd(row.mae)}</strong>
        </div>
      ))}
      <p>Lower MAE is better. All models use the same development samples.</p>
    </div>
  );
}

function PredictionChart({ payload, node }: { payload: LstmPayload; node: string }) {
  const records = useMemo(
    () => payload.records.filter((record) => record.node === node).slice(-30),
    [payload, node],
  );
  const width = 720;
  const height = 260;
  const left = 48;
  const right = 16;
  const top = 18;
  const bottom = 32;
  const values = records.flatMap((record) => [record.actual, record.lstm, record.lightgbm].filter((value): value is number => value !== null));
  if (!records.length || !values.length) return <p className="mi-empty">No recent predictions for this node.</p>;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const yMin = low - span * 0.1;
  const yMax = high + span * 0.1;
  const xFor = (index: number) => left + (index / Math.max(1, records.length - 1)) * (width - left - right);
  const yFor = (value: number) => top + (1 - (value - yMin) / Math.max(1e-6, yMax - yMin)) * (height - top - bottom);
  const path = (key: "actual" | "lstm" | "lightgbm") => records
    .map((record, index) => record[key] === null ? "" : `${index === 0 ? "M" : "L"}${xFor(index).toFixed(1)},${yFor(record[key] as number).toFixed(1)}`)
    .join(" ");
  return (
    <div className="lstm-chart">
      <svg viewBox={`0 0 ${width} ${height}`} className="lstm-chart__svg" role="img" aria-label="Recent actual and predicted daily prices">
        {[0, 0.5, 1].map((ratio, index) => (
          <g key={index}>
            <line x1={left} x2={width - right} y1={top + ratio * (height - top - bottom)} y2={top + ratio * (height - top - bottom)} className="mi-grid" />
            <text x={left - 7} y={21 + ratio * (height - top - bottom)} textAnchor="end" className="mi-axis">{formatNzd(yMax - ratio * (yMax - yMin))}</text>
          </g>
        ))}
        <text x={left} y={height - 8} className="mi-axis">{records[0].targetDate.slice(5)}</text>
        <text x={width - right} y={height - 8} textAnchor="end" className="mi-axis">{records[records.length - 1].targetDate.slice(5)}</text>
        <path d={path("actual")} className="lstm-line lstm-line--actual" />
        <path d={path("lightgbm")} className="lstm-line lstm-line--lgbm" />
        <path d={path("lstm")} className="lstm-line lstm-line--lstm" />
      </svg>
      <div className="mi-legend"><span><i className="actual" />observed</span><span><i className="lgbm" />LightGBM</span><span><i className="lstm" />LSTM</span></div>
    </div>
  );
}

export function LstmPage() {
  const [payload, setPayload] = useState<LstmPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [node, setNode] = useState("");

  useEffect(() => {
    let active = true;
    loadLstmData().then((result) => { if (!active) return; setPayload(result); setFailed(!result); });
    return () => { active = false; };
  }, []);

  const nodes = useMemo(() => {
    const byCode = new Map<string, string>();
    payload?.records.forEach((record) => byCode.set(record.node, record.label));
    return [...byCode.entries()].map(([code, label]) => ({ code, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [payload]);

  useEffect(() => {
    if (!node && nodes.length) setNode(nodes[0].code);
  }, [node, nodes]);

  if (failed) {
    return <StatePanel tone="error" title="LSTM benchmark unavailable" message="lstm-benchmark.json could not be loaded. No values are substituted." action={<button className="button button--ghost" type="button" onClick={() => { resetLstmData(); window.location.reload(); }}>Retry</button>} />;
  }
  if (!payload || !node) return <StatePanel tone="loading" title="Reading LSTM benchmark artifacts" message="Loading frozen deep-learning comparison…" />;

  const overall = payload.evaluation.overall;
  const extreme = payload.evaluation.extremeHigh;
  const formal = payload.status === "formal_model";
  const acceptanceEntries = Object.entries(payload.acceptance).filter(([key]) => key.endsWith("Pass"));
  const foldCount = typeof payload.acceptance.foldCount === "number" ? payload.acceptance.foldCount : 0;
  const foldsBeating = typeof payload.acceptance.foldsBeatingPersistence === "number" ? payload.acceptance.foldsBeatingPersistence : 0;
  const maeRatio = typeof payload.acceptance.maeVsLightGbm === "number" ? payload.acceptance.maeVsLightGbm : null;

  return (
    <div className="page page--mi page--lstm">
      <header className="module-header mi-header">
        <div className="shell module-header__inner">
          <div>
            <p className="eyebrow">Machine Learning</p>
            <h1>LSTM Benchmark</h1>
            <p>Deep-learning comparison against the frozen LightGBM forecast and baselines.</p>
          </div>
          <span className={`module-header__badge${formal ? "" : " module-header__badge--warning"}`}>
            {formal ? "FORMAL MODEL" : "BENCHMARK ONLY"}
          </span>
        </div>
      </header>
      <div className="shell page__body">
        <div className={`mi-notice ${formal ? "mi-notice--fresh" : "mi-notice--danger"}`}>
          <strong>{formal ? "LSTM met all pre-registered retention criteria." : "LSTM did not meet all pre-registered retention criteria."}</strong>
          <span>{formal ? "It is retained as a formal forecasting model." : "It is retained only as a deep-learning control experiment. Use M7-A for operational forecasts."}</span>
        </div>
        {payload.isStale ? (
          <div className="mi-notice mi-notice--warning"><strong>Benchmark snapshot is stale.</strong><span>Generated {formatShortDate(payload.generatedAt.slice(0, 10))} · data version {payload.dataVersion ?? "—"}.</span></div>
        ) : null}

        <section className="mi-stats mi-stats--wide">
          <div><span>LSTM MAE</span><strong>{formatNzd(overall.lstm?.mae)}</strong><small>development holdout</small></div>
          <div><span>LightGBM MAE</span><strong>{formatNzd(overall.lightgbm?.mae)}</strong><small>frozen M7-A</small></div>
          <div><span>Persistence MAE</span><strong>{formatNzd(overall.persistence?.mae)}</strong><small>statistical baseline</small></div>
          <div><span>LSTM RMSE</span><strong>{formatNzd(overall.lstm?.rmse)}</strong><small>development holdout</small></div>
          <div><span>Training cost</span><strong>{payload.trainingSeconds.toFixed(1)}s</strong><small>CPU · {formatCount(payload.modelParameters)} parameters</small></div>
          <div><span>Status</span><strong>{formal ? "FORMAL" : "BENCHMARK"}</strong><small>{payload.modelVersion}</small></div>
        </section>

        <section className="lstm-visual-strip">
          <div className="viz-tile viz-tile--green">
            <div><span>Fold wins</span><strong>{foldsBeating} / {foldCount}</strong><small>beating persistence</small></div>
            <DonutChart centerLabel="Folds" size={116} thickness={13} segments={[
              { label: "Beat persistence", value: foldsBeating, color: "#16a34a" },
              { label: "Did not beat", value: Math.max(0, foldCount - foldsBeating), color: "#f97316" },
            ]} />
          </div>
          <div className="viz-tile viz-tile--purple">
            <div><span>Fold stability</span><strong>MAE by model</strong><small>same windows, same units</small></div>
            <MiniHeatmap label="Walk-forward MAE by model" columns={["LSTM", "LightGBM", "Persistence"]} rows={payload.walkForward.map((fold) => ({
              label: fold.name.replace("wf-", ""),
              cells: [
                { value: fold.metrics.lstm?.mae ?? null, label: `${fold.name} · LSTM · ${formatNzd(fold.metrics.lstm?.mae)}` },
                { value: fold.lightgbm?.mae ?? null, label: `${fold.name} · LightGBM · ${formatNzd(fold.lightgbm?.mae)}` },
                { value: fold.metrics.persistence?.mae ?? null, label: `${fold.name} · Persistence · ${formatNzd(fold.metrics.persistence?.mae)}` },
              ],
            }))} />
          </div>
          <div className="viz-tile viz-tile--blue">
            <div><span>Model gap</span><strong>{formatPercent(maeRatio, 2)}</strong><small>LSTM / LightGBM MAE</small></div>
            <Sparkline values={payload.walkForward.map((fold) => typeof fold.metrics.lstm?.mae === "number" ? fold.metrics.lstm.mae : null)} color="#3b82f6" width={220} height={48} label="LSTM MAE across folds" />
          </div>
        </section>

        <section className="mi-focus">
          <Panel title="Forecast accuracy" note="Development holdout · identical evaluation samples.">
            <AccuracyChart payload={payload} />
          </Panel>
          <Panel title="Extreme high-price slice" note={`${formatCount(payload.evaluation.counts.extremeHigh)} node-days above train-period node p90.`}>
            <div className="lstm-extreme">
              <div><span>LSTM MAE</span><strong>{formatNzd(extreme.lstm?.mae)}</strong></div>
              <div><span>LightGBM MAE</span><strong>{formatNzd(extreme.lightgbm?.mae)}</strong></div>
              <div><span>Persistence MAE</span><strong>{formatNzd(extreme.persistence?.mae)}</strong></div>
              <p>Extreme performance is reported separately, not hidden inside the average.</p>
            </div>
          </Panel>
        </section>

        <Panel title="Recent predictions" note={`Observed versus predicted daily means for ${nodes.find((item) => item.code === node)?.label ?? node}.`} className="mi-wide"
          actions={<label className="lstm-select"><span>Node</span><select value={node} aria-label="Forecast node" onChange={(event) => setNode(event.target.value)}>{nodes.map((item) => <option key={item.code} value={item.code}>{item.label} · {item.code}</option>)}</select></label>}>
          <PredictionChart payload={payload} node={node} />
        </Panel>

        <Panel title="Time stability" note="Fixed walk-forward windows · frozen protocol from M7-A." className="mi-wide">
          <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Window</th><th>n</th><th>LSTM MAE</th><th>LightGBM MAE</th><th>Persistence MAE</th><th>LSTM epochs</th></tr></thead><tbody>
            {payload.walkForward.map((fold) => <tr key={fold.name}><td>{formatShortDate(fold.protocol.test_start)} → {formatShortDate(fold.protocol.test_end)}</td><td>{formatCount(fold.metrics.lstm?.count)}</td><td>{formatNzd(fold.metrics.lstm?.mae)}</td><td>{formatNzd(fold.lightgbm?.mae)}</td><td>{formatNzd(fold.metrics.persistence?.mae)}</td><td>{fold.epochs}</td></tr>)}
          </tbody></table></div>
        </Panel>

        <section className="mi-summary">
          <Panel title="Acceptance" note="Pre-registered decision rule.">
            <div className="mi-checks">{acceptanceEntries.map(([key, value]) => <div key={key} className={value ? "pass" : "fail"}><span>{key.replace(/([A-Z])/g, " $1")}</span><strong>{value ? "PASS" : "FAIL"}</strong></div>)}</div>
          </Panel>
          <Panel title="Cost and complexity" note="Deep learning is not free.">
            <div className="lstm-cost">
              <div><span>Training seconds</span><strong>{payload.trainingSeconds.toFixed(1)}</strong></div>
              <div><span>LSTM parameters</span><strong>{formatCount(payload.modelParameters)}</strong></div>
              <div><span>LightGBM size</span><strong>{payload.complexity.lightgbmModelSizeBytes ? `${(payload.complexity.lightgbmModelSizeBytes / 1024).toFixed(0)} KB` : "—"}</strong></div>
              <div><span>LightGBM trees</span><strong>{formatCount(payload.complexity.lightgbmBestIterations)}</strong></div>
              <p>Accuracy, stability, extreme behaviour, training cost and complexity are reviewed together.</p>
            </div>
          </Panel>
        </section>

        <Panel title="Full metric table" note="All baseline comparisons on identical samples." className="mi-wide">
          <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Model</th><th>n</th><th>MAE</th><th>RMSE</th><th>MAPE</th><th>Median AE</th></tr></thead><tbody>
            {MODEL_ORDER.map((name) => { const m = overall[name]; return <tr key={name} className={name === "lstm" ? "is-selected" : ""}><td>{MODEL_LABELS[name]}</td><td>{formatCount(m?.count)}</td><td>{formatNzd(m?.mae)}</td><td>{formatNzd(m?.rmse)}</td><td>{formatPercent(m?.mape, 1)}</td><td>{formatNzd(m?.medianAbsoluteError)}</td></tr>; })}
          </tbody></table></div>
        </Panel>

        <Panel title="Recent node records" note={`Latest ${formatCount(payload.records.length)} records in the static benchmark payload.`} className="mi-wide">
          <div className="mi-table-wrap"><table className="mi-table"><thead><tr><th>Target</th><th>Node</th><th>Observed</th><th>LSTM</th><th>LightGBM</th><th>Persistence</th><th>Status</th></tr></thead><tbody>
            {payload.records.slice(-12).reverse().map((record, index) => <tr key={`${record.node}-${record.targetDate}-${index}`}><td>{formatShortDate(record.targetDate)}</td><td>{record.node}</td><td>{record.actual !== null ? formatNzd(record.actual) : "—"}</td><td>{formatNzd(record.lstm)}</td><td>{formatNzd(record.lightgbm)}</td><td>{formatNzd(record.persistence)}</td><td>{record.targetDate}</td></tr>)}
          </tbody></table></div>
        </Panel>

        <section className="mi-method"><details><summary>Benchmark protocol and limitations</summary><div className="mi-method__grid">
          <div><h3>Target</h3><p>{payload.targetMode}: the LSTM predicts the same residual as M7-A, then adds the frozen residual anchor.</p></div>
          <div><h3>Controls</h3><p>Train, validation and development windows match M7-A. Scalers are fitted on train only. Targets use Final prices only.</p></div>
          <div><h3>Purpose</h3><p>{payload.notes.purpose}</p><p>No external data. No M7-A retraining. No operational replacement unless all acceptance checks pass.</p></div>
        </div></details></section>
      </div>
    </div>
  );
}
