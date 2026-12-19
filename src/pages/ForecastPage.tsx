import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StatePanel } from "../components/ui";
import { DonutChart, RadialGauge, Sparkline } from "../components/DataViz";
import {
  BaselineComparisonChart,
  ErrorDistribution,
  FeatureImportanceChart,
  ForecastChart,
  GroupedPerformanceChart,
  WalkForwardChart,
} from "../components/forecast/charts";
import { formatCount, formatNzd, formatShortDate } from "../lib/format";
import {
  formatPercent,
  loadForecastData,
  resetForecastData,
  type ForecastGroupMetrics,
  type ForecastPayload,
  type ForecastRecord,
  type ForecastRecordKind,
} from "../lib/forecast";

type ScopeFilter = "all" | ForecastRecordKind;

const SCOPES: Array<{ id: ScopeFilter; label: string }> = [
  { id: "historical_backtest", label: "Backtests" },
  { id: "operational_forecast", label: "Snapshot" },
  { id: "all", label: "All records" },
];

function kindLabel(record: ForecastRecord, stale: boolean): string {
  if (record.recordKind === "historical_backtest") return "Out-of-sample backtest";
  if (record.recordKind === "operational_forecast") return stale ? "Stale operational snapshot" : "Operational snapshot";
  return "Unavailable target";
}

function shortHash(value: string): string {
  return value ? `${value.slice(0, 10)}…` : "—";
}

function Panel({
  title,
  note,
  actions,
  children,
  className = "",
}: {
  title: string;
  note?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`forecast-panel workspace-panel ${className}`.trim()}>
      <div className="forecast-panel__head workspace-panel__head">
        <div>
          <h2>{title}</h2>
          {note ? <p>{note}</p> : null}
        </div>
        {actions ? <div className="forecast-panel__actions workspace-panel__actions">{actions}</div> : null}
      </div>
      <div className="forecast-panel__body workspace-panel__body">{children}</div>
    </section>
  );
}

function DataFreshnessBanner({ payload }: { payload: ForecastPayload }) {
  if (!payload.isStale) {
    return (
      <div className="forecast-notice forecast-notice--fresh">
        <strong>Model snapshot is current.</strong>
        <span>
          Generated {formatShortDate(payload.generatedAt.slice(0, 10))} · data version {payload.dataVersion ?? "—"}.
          The site header describes historical data freshness; this banner describes the model snapshot.
        </span>
      </div>
    );
  }
  return (
    <div className="forecast-notice forecast-notice--stale" role="alert">
      <strong>Model snapshot is stale.</strong>
      <span>
        Generated {formatShortDate(payload.generatedAt.slice(0, 10))} · data version {payload.dataVersion ?? "—"} · {payload.dataAgeDays ?? "unknown"} days old.
        Operational records are not current predictions. The site header describes historical data freshness only.
      </span>
    </div>
  );
}

export function ForecastPage() {
  const [payload, setPayload] = useState<ForecastPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedNode, setSelectedNode] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("historical_backtest");
  const [group, setGroup] = useState<"season" | "month">("season");

  useEffect(() => {
    let active = true;
    loadForecastData().then((result) => {
      if (!active) return;
      setPayload(result);
      setFailed(!result);
    });
    return () => { active = false; };
  }, []);

  const nodeOptions = useMemo(() => {
    const byCode = new Map<string, string>();
    payload?.nodes.forEach((record) => byCode.set(record.node, record.label));
    return [...byCode.entries()]
      .map(([code, label]) => ({ code, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [payload]);

  useEffect(() => {
    if (!selectedNode && nodeOptions.length) setSelectedNode(nodeOptions[0].code);
  }, [selectedNode, nodeOptions]);

  const records = useMemo(
    () => (payload?.nodes ?? []).filter(
      (record) => record.node === selectedNode && (scope === "all" || record.recordKind === scope),
    ),
    [payload, selectedNode, scope],
  );
  const sortedRecords = useMemo(
    () => [...records].sort((a, b) => a.targetDate.localeCompare(b.targetDate)),
    [records],
  );
  const latest = sortedRecords[sortedRecords.length - 1];
  const backtestRecords = sortedRecords.filter((record) => record.recordKind === "historical_backtest");
  const evaluation = payload?.model.evaluation?.test;
  const interval = payload?.predictionInterval ?? {};
  const stale = payload?.isStale ?? false;
  const grouped = (evaluation?.groups?.[group] ?? {}) as Record<string, ForecastGroupMetrics>;
  const extreme = evaluation?.groups?.extremeHigh as ForecastGroupMetrics | undefined;

  if (failed) {
    return (
      <StatePanel
        tone="error"
        title="Forecast data unavailable"
        message="forecasts.json could not be loaded. No values are substituted."
        action={<button className="button button--ghost" type="button" onClick={() => { resetForecastData(); window.location.reload(); }}>Retry</button>}
      />
    );
  }
  if (!payload || !selectedNode) {
    return <StatePanel tone="loading" title="Reading forecast artifacts" message="Loading the frozen model outputs…" />;
  }

  const selectedLabel = nodeOptions.find((node) => node.code === selectedNode)?.label ?? selectedNode;
  const modelMae = evaluation?.models.lightgbm_p50.mae ?? null;
  const persistenceMae = evaluation?.baselines.persistence.mae ?? null;
  const improvement = modelMae !== null && persistenceMae ? (persistenceMae - modelMae) / persistenceMae : null;
  const hashes = Object.entries(payload.model.hashes ?? {});
  const groupRows = Object.entries(grouped) as Array<[string, ForecastGroupMetrics]>;

  return (
    <div className={`page page--forecast${stale ? " page--forecast-stale" : ""}`}>
      <header className="module-header forecast-header">
        <div className="shell module-header__inner">
          <div>
            <p className="eyebrow">Machine Learning</p>
            <h1>Price Forecast</h1>
            <p>Next-day nodal forecasts, calibrated intervals and out-of-sample behaviour.</p>
          </div>
          <span className={`module-header__badge${stale ? " module-header__badge--warning" : ""}`}>
            {stale ? "STALE MODEL SNAPSHOT" : "MODEL SNAPSHOT CURRENT"}
          </span>
        </div>
      </header>

      <div className="shell page__body">
        <DataFreshnessBanner payload={payload} />

        <section className="forecast-controlbar" aria-label="Forecast controls">
          <label>
            <span>Pricing node</span>
            <select value={selectedNode} aria-label="Forecast node" onChange={(event) => setSelectedNode(event.target.value)}>
              {nodeOptions.map((node) => <option key={node.code} value={node.code}>{node.label} · {node.code}</option>)}
            </select>
          </label>
          <div className="forecast-controlbar__group">
            <span>Record type</span>
            <div className="forecast-segmented" role="group" aria-label="Record type">
              {SCOPES.map((item) => (
                <button key={item.id} type="button" aria-pressed={scope === item.id} onClick={() => setScope(item.id)}>{item.label}</button>
              ))}
            </div>
          </div>
          <div className="forecast-controlbar__scope">
            <span>Forecast scope</span>
            <strong>{selectedLabel}</strong>
            <small>{formatCount(sortedRecords.length)} records · target dates {sortedRecords.length ? `${formatShortDate(sortedRecords[0].targetDate)} → ${formatShortDate(latest?.targetDate ?? "")}` : "—"}</small>
          </div>
        </section>

        <section className="forecast-visual-strip">
          <div className="viz-tile viz-tile--purple">
            <div><span>Interval coverage</span><strong>{formatPercent(interval.empiricalCoverage)}</strong><small>nominal {formatPercent(interval.nominalCoverage)}</small></div>
            <RadialGauge value={interval.empiricalCoverage ?? 0} target={interval.nominalCoverage ?? 0.9} label="Coverage" color="#6b4cf1" />
          </div>
          <div className="viz-tile viz-tile--blue">
            <div><span>Record provenance</span><strong>{formatCount(payload.recordComposition.total)}</strong><small>forecast and backtest rows</small></div>
            <DonutChart centerLabel="Rows" size={116} thickness={13} segments={[
              { label: "Backtests", value: payload.recordComposition.historicalBacktest, color: "#3b82f6" },
              { label: "Operational", value: payload.recordComposition.operationalForecast, color: "#6b4cf1" },
              { label: "Unpublished", value: payload.recordComposition.unpublishedTarget, color: "#f97316" },
            ]} />
          </div>
          <div className="viz-tile viz-tile--green">
            <div><span>Walk-forward MAE</span><strong>{formatNzd(modelMae)}</strong><small>five fixed windows</small></div>
            <div className="dual-spark">
              <Sparkline values={(payload.model.walkForward ?? []).map((fold) => fold.evaluation.models.lightgbm_p50.mae)} color="#16a34a" width={180} height={40} label="Model MAE across folds" />
              <span>Model</span>
              <Sparkline values={(payload.model.walkForward ?? []).map((fold) => fold.evaluation.baselines.persistence.mae)} color="#f97316" width={180} height={32} label="Persistence MAE across folds" />
              <span>Persistence</span>
            </div>
          </div>
        </section>

        <section className="forecast-focus">
          <Panel
            title="Price forecast"
            note="Observed daily means versus out-of-sample predictions and calibrated P10–P90 intervals."
            className="forecast-panel--chart"
          >
            <ForecastChart records={sortedRecords} stale={stale} />
          </Panel>
          <Panel title="Selected record" note="Latest record in the current scope." className="forecast-panel--selection">
            {latest ? (
              <div className="forecast-selection">
                <div className="forecast-selection__primary">
                  <span>Predicted daily mean</span>
                  <strong>{formatNzd(latest.p50)}</strong>
                  <small>target {formatShortDate(latest.targetDate)}</small>
                </div>
                <div>
                  <span>Calibrated interval</span>
                  <strong className="forecast-selection__range">{formatNzd(latest.p10)} – {formatNzd(latest.p90)}</strong>
                  <small>nominal {formatPercent(interval.nominalCoverage)} · empirical {formatPercent(interval.empiricalCoverage)}</small>
                </div>
                <div>
                  <span>Observed price</span>
                  <strong>{latest.isObserved ? formatNzd(latest.actual) : "Not published"}</strong>
                  <small>{latest.isObserved ? formatShortDate(latest.targetDate) : "no observation available"}</small>
                </div>
                <div>
                  <span>Absolute error</span>
                  <strong>{latest.absoluteError !== null ? formatNzd(latest.absoluteError) : "—"}</strong>
                  <small>feature cut-off {formatShortDate(latest.featureDate)}</small>
                </div>
                <div className="forecast-selection__status">
                  <span>Provenance</span>
                  <strong className={latest.recordKind === "operational_forecast" && stale ? "is-warning" : ""}>
                    {kindLabel(latest, stale)}
                  </strong>
                  <small>{latest.targetStatus} · {latest.valueKind}</small>
                </div>
              </div>
            ) : (
              <p className="forecast-empty">No forecast records match this selection.</p>
            )}
          </Panel>
        </section>

        <section className="forecast-summary">
          <Panel title="Model versus baseline" note="Development holdout · identical evaluation samples.">
            <BaselineComparisonChart baselines={evaluation?.baselines ?? {}} model={evaluation?.models.lightgbm_p50 ?? {}} />
            {improvement !== null ? (
              <p className="forecast-summary__callout">
                {improvement >= 0 ? "Outperforms" : "Trails"} yesterday's price by {formatPercent(Math.abs(improvement), 1)} on MAE.
              </p>
            ) : null}
          </Panel>
          <Panel title="Uncertainty" note="Raw quantiles with validation-only conformal calibration.">
            <div className="forecast-uncertainty">
              <div><span>Empirical coverage</span><strong>{formatPercent(interval.empiricalCoverage)}</strong><small>nominal {formatPercent(interval.nominalCoverage)}</small></div>
              <div><span>Mean interval width</span><strong>{formatNzd(interval.averageWidth)}</strong><small>NZ$/MWh</small></div>
              <div><span>Interval score</span><strong>{interval.intervalScore ?? "—"}</strong><small>lower is better</small></div>
              <div><span>Quantile consistency</span><strong>{formatPercent(interval.quantileConsistency)}</strong><small>p10 ≤ p50 ≤ p90</small></div>
            </div>
          </Panel>
          <Panel title="Extreme price warning" note="The most important limitation for operational use.">
            <div className="forecast-warning">
              <strong>Extreme high-price events are not reliably predicted.</strong>
              <p>
                On the {formatCount(extreme?.count ?? 0)} highest-price development-holdout days,
                model MAE was {formatNzd(extreme?.model.mae ?? null)} versus{" "}
                {formatNzd(extreme?.persistence.mae ?? null)} for yesterday's price,
                and interval coverage was {formatPercent(extreme?.interval.empiricalCoverage ?? null)}.
              </p>
            </div>
          </Panel>
        </section>

        <section className="forecast-evidence">
          <Panel title="Forecast errors" note="Distribution of absolute out-of-sample errors for the selected node.">
            <ErrorDistribution records={backtestRecords} />
          </Panel>
          <Panel title="Walk-forward stability" note="Five fixed windows · no post-hoc tuning.">
            <WalkForwardChart folds={payload.model.walkForward ?? []} />
          </Panel>
          <Panel
            title="Where it varies"
            note="Development holdout · sample counts included."
            actions={
              <div className="forecast-segmented" role="group" aria-label="Grouping">
                <button type="button" aria-pressed={group === "season"} onClick={() => setGroup("season")}>Season</button>
                <button type="button" aria-pressed={group === "month"} onClick={() => setGroup("month")}>Month</button>
              </div>
            }
          >
            <GroupedPerformanceChart groups={grouped} />
          </Panel>
        </section>

        <section className="forecast-explain">
          <Panel title="Model explainability" note="What the frozen model used most, shown in plain language.">
            <FeatureImportanceChart features={payload.model.featureImportance ?? []} />
          </Panel>
        </section>

        <Panel title="Selected node records" note={`${selectedLabel} · latest ${formatCount(sortedRecords.length)} records in scope.`} className="forecast-records">
          <div className="forecast-table-wrap">
            <table className="forecast-table">
              <thead>
                <tr><th>Target date</th><th>Feature date</th><th>Observed</th><th>P50</th><th>Calibrated interval</th><th>Error</th><th>Provenance</th></tr>
              </thead>
              <tbody>
                {sortedRecords.slice(-12).reverse().map((record) => (
                  <tr key={`${record.node}-${record.targetDate}`}>
                    <td>{formatShortDate(record.targetDate)}</td>
                    <td>{formatShortDate(record.featureDate)}</td>
                    <td>{record.isObserved ? formatNzd(record.actual) : "—"}</td>
                    <td>{formatNzd(record.p50)}</td>
                    <td>{formatNzd(record.p10)} – {formatNzd(record.p90)}</td>
                    <td>{record.absoluteError !== null ? formatNzd(record.absoluteError) : "—"}</td>
                    <td><span className={`forecast-tag forecast-tag--${record.recordKind}`}>{kindLabel(record, stale)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <section className="forecast-method">
          <details>
            <summary>Methodology, experiment history and limitations</summary>
            <div className="forecast-method__grid">
              <div>
                <h3>What the numbers mean</h3>
                <p>
                  The chart shows calibrated P10–P90 intervals. Raw LightGBM quantiles are shifted by validation-only
                  conformal offsets of {formatNzd(payload.model.calibration.lowerOffset ?? null)} and{" "}
                  {formatNzd(payload.model.calibration.upperOffset ?? null)}. These are not raw model quantiles.
                </p>
                <h3>Publication timing</h3>
                <ul>
                  <li>Final prices only are used as training labels.</li>
                  <li>Interim prices may appear as features and are explicitly flagged.</li>
                  <li>Feature cut-off is end of trading date D; target is D+1.</li>
                  <li>Point-in-time audit passed: {String(payload.model.pointInTimeAudit?.passed ?? false)}.</li>
                </ul>
              </div>
              <div>
                <h3>Experiment history</h3>
                <ul>{payload.model.experimentHistory.map((item) => <li key={item}>{item}</li>)}</ul>
                <h3>Prospective evaluation</h3>
                <p>{payload.model.futureEvaluationStrategy}</p>
              </div>
              <div>
                <h3>Frozen model</h3>
                <p>{payload.modelVersion} · {payload.featureVersion}</p>
                {hashes.map(([name, hash]) => <div key={name} className="forecast-hash"><span>{name}</span><code title={hash}>{shortHash(hash)}</code></div>)}
                <h3>Limitations</h3>
                <ul>{payload.model.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
                <p className="forecast-method__warning">{payload.developmentHoldoutNotice}</p>
              </div>
            </div>
            <details className="forecast-method__nested">
              <summary>Exact walk-forward values</summary>
              <div className="forecast-table-wrap">
                <table className="forecast-table">
                  <thead><tr><th>Window</th><th>Samples</th><th>Model MAE</th><th>Persistence MAE</th><th>Coverage</th><th>Width</th></tr></thead>
                  <tbody>
                    {(payload.model.walkForward ?? []).map((fold) => (
                      <tr key={fold.name}>
                        <td>{formatShortDate(fold.protocol.test_start)} → {formatShortDate(fold.protocol.test_end)}</td>
                        <td>{formatCount(fold.evaluation.evaluatedSamples)}</td>
                        <td>{formatNzd(fold.evaluation.models.lightgbm_p50.mae ?? null)}</td>
                        <td>{formatNzd(fold.evaluation.baselines.persistence.mae ?? null)}</td>
                        <td>{formatPercent(fold.evaluation.interval.empiricalCoverage ?? null)}</td>
                        <td>{formatNzd(fold.evaluation.interval.averageWidth ?? null)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <details className="forecast-method__nested">
              <summary>Exact grouped values</summary>
              <div className="forecast-table-wrap">
                <table className="forecast-table">
                  <thead><tr><th>Group</th><th>Days</th><th>Model MAE</th><th>Persistence MAE</th><th>Coverage</th></tr></thead>
                  <tbody>
                    {groupRows.map(([name, metrics]) => (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{formatCount(metrics.count)}</td>
                        <td>{formatNzd(metrics.model.mae ?? null)}</td>
                        <td>{formatNzd(metrics.persistence.mae ?? null)}</td>
                        <td>{formatPercent(metrics.interval.empiricalCoverage ?? null)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <details className="forecast-method__nested">
              <summary>Interval and quantile diagnostics</summary>
              <div className="forecast-method__facts">
                <span>Quantile losses · p10 {interval.quantileLossP10 ?? "—"} / p50 {interval.quantileLossP50 ?? "—"} / p90 {interval.quantileLossP90 ?? "—"}</span>
                <span>Interval samples · {formatCount(interval.count ?? 0)}</span>
                <span>Record composition · {formatCount(payload.recordComposition.historicalBacktest)} backtests, {formatCount(payload.recordComposition.operationalForecast)} operational snapshots, {formatCount(payload.recordComposition.unpublishedTarget)} unpublished targets</span>
                <span>Schema checks · target dates {String(payload.schemaConsistency.allTargetDatesAreNextCalendarDay)}, model outputs {String(payload.schemaConsistency.allValuesAreModelOutputs)}, no illustrations {String(payload.schemaConsistency.noIllustrativeValues)}</span>
              </div>
            </details>
          </details>
        </section>
      </div>
    </div>
  );
}
