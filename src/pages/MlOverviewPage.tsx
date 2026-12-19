import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StatePanel, StatusBadge } from "../components/ui";
import { RadialGauge } from "../components/DataViz";
import { formatCount, formatNzd, formatShortDate } from "../lib/format";
import { formatPercent } from "../lib/forecast";
import { loadForecastData, type ForecastPayload } from "../lib/forecast";
import { loadRiskData, type RiskPayload } from "../lib/risk";
import { loadClusterData, type ClusterPayload } from "../lib/clusters";
import { loadLstmData, type LstmPayload } from "../lib/lstm";
import type { RouteId } from "../lib/router";

interface MlOverviewPageProps {
  navigate: (route: RouteId) => void;
}

interface Registry {
  forecast: ForecastPayload | null;
  risk: RiskPayload | null;
  clusters: ClusterPayload | null;
  lstm: LstmPayload | null;
}

const STATUS = {
  operational: { label: "Validated forecast model", className: "operational" },
  research: { label: "Research only", className: "research" },
  descriptive: { label: "Descriptive research", className: "descriptive" },
  benchmark: { label: "Deep-learning benchmark", className: "benchmark" },
} as const;

function ModelCard({
  index,
  title,
  subtitle,
  status,
  metric,
  evidence,
  limitation,
  route,
  navigate,
  accent,
  progress,
}: {
  index: string;
  title: string;
  subtitle: string;
  status: keyof typeof STATUS;
  metric: Array<{ label: string; value: string; note?: string }>;
  evidence: string;
  limitation: string;
  route: RouteId;
  navigate: (route: RouteId) => void;
  accent: string;
  progress?: { value: number; target?: number; label: string; color?: string };
}) {
  const state = STATUS[status];
  return (
    <article className={`ml-card ml-card--${state.className}`} style={{ "--ml-accent": accent } as React.CSSProperties}>
      <div className="ml-card__top">
        <span className="ml-card__index">{index}</span>
        <StatusBadge tone={status === "operational" ? "validated" : status === "research" ? "research" : status === "descriptive" ? "descriptive" : "benchmark"}>{state.label}</StatusBadge>
      </div>
      <h2>{title}</h2>
      <p className="ml-card__subtitle">{subtitle}</p>
      <div className="ml-card__metrics">
        {metric.map((item) => (
          <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong>{item.note ? <small>{item.note}</small> : null}</div>
        ))}
      </div>
      <div className="ml-card__notes">
        <div><strong>What it establishes</strong><p>{evidence}</p></div>
        <div><strong>What it does not</strong><p>{limitation}</p></div>
      </div>
      {progress ? <div className="ml-card__progress"><RadialGauge value={progress.value} target={progress.target} label={progress.label} color={progress.color ?? accent} size={86} /></div> : null}
      <button className="ml-card__action" type="button" onClick={() => navigate(route)}>
        Open workspace <span aria-hidden="true">→</span>
      </button>
    </article>
  );
}

function RegistryRow({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return <tr><td>{label}</td><td>{value}</td><td>{note}</td></tr>;
}

export function MlOverviewPage({ navigate }: MlOverviewPageProps) {
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "operational" | "research" | "descriptive" | "benchmark">("all");

  useEffect(() => {
    let active = true;
    Promise.all([
      loadForecastData().catch(() => null),
      loadRiskData().catch(() => null),
      loadClusterData().catch(() => null),
      loadLstmData().catch(() => null),
    ]).then(([forecast, risk, clusters, lstm]) => {
      if (active) setRegistry({ forecast, risk, clusters, lstm });
    });
    return () => { active = false; };
  }, []);

  const available = useMemo(() => {
    if (!registry) return 0;
    return Object.values(registry).filter(Boolean).length;
  }, [registry]);

  if (!registry) {
    return <StatePanel tone="loading" title="Reading the model registry" message="Loading forecast, risk, clustering and benchmark artifacts…" />;
  }

  const { forecast, risk, clusters, lstm } = registry;
  const riskAcceptance = risk?.modelSelection.acceptance;
  const apMultiple = riskAcceptance?.apMultipleOfBaseRate;
  const acceptanceValues = Object.values(riskAcceptance ?? {}).filter((value): value is boolean => typeof value === "boolean");
  const acceptancePass = acceptanceValues.length ? acceptanceValues.filter(Boolean).length / acceptanceValues.length : 0;
  const clusterIsStable = (clusters?.selectionStability.projectedVsRefitAri ?? 0) >= 0.8;
  const lstmFormal = lstm?.status === "formal_model";
  const lstmFoldCount = typeof lstm?.acceptance.foldCount === "number" ? lstm.acceptance.foldCount : 0;
  const lstmFoldWins = typeof lstm?.acceptance.foldsBeatingPersistence === "number" ? lstm.acceptance.foldsBeatingPersistence : 0;

  return (
    <div className="page page--ml-home">
      <div className="shell page__body ml-workspace">
        <header className="ml-workspace-header">
          <div>
            <p className="eyebrow">Machine Learning</p>
            <h1>Model Registry</h1>
            <p><span>What is in production, and what is not</span> — four frozen models, one validated forecast.</p>
          </div>
          <div className="ml-workspace-actions">
            <StatusBadge tone="validated">{available}/4 artifacts loaded</StatusBadge>
            <button className="button button--primary" type="button" onClick={() => navigate("lab")}>Open Forecast Lab</button>
          </div>
        </header>

        <section className="ml-primary">
          <div className="ml-primary__copy">
            <StatusBadge tone="validated">PRIMARY MODEL</StatusBadge>
            <h2>Price Forecast</h2>
            <p>Next-day nodal price with calibrated 80% intervals. Use the frozen model for analysis; run the Lab for validated what-if inputs.</p>
            <div className="ml-primary__actions">
              <button type="button" onClick={() => navigate("forecast")}>Explore forecast →</button>
              <button type="button" onClick={() => navigate("lab")}>Run inference →</button>
            </div>
          </div>
          <div className="ml-primary__metrics">
            <div><span>MAE</span><strong>{formatNzd(forecast?.model.evaluation.test?.models.lightgbm_p50.mae)}</strong></div>
            <div><span>Backtests</span><strong>{formatCount(forecast?.model.evaluation.test?.models.lightgbm_p50.count)}</strong></div>
            <div><span>As of</span><strong>{formatShortDate(forecast?.asOf ?? "")}</strong></div>
          </div>
        </section>

        <div className="ml-filter">
          {(["all", "operational", "research", "descriptive", "benchmark"] as const).map((status) => (
            <button key={status} type="button" className={statusFilter === status ? "is-active" : ""} onClick={() => setStatusFilter(status)}>
              {status === "all" ? "All models" : STATUS[status].label}
            </button>
          ))}
        </div>

        <div className={`ml-card-grid ml-card-grid--${statusFilter}`}>
          <ModelCard
            index="01"
            title="Price Forecast"
            subtitle="Next-day nodal daily-mean price with calibrated 80% intervals."
            status="operational"
            metric={[
              { label: "MAE", value: formatNzd(forecast?.model.evaluation.test?.models.lightgbm_p50.mae) },
              { label: "RMSE", value: formatNzd(forecast?.model.evaluation.test?.models.lightgbm_p50.rmse) },
              { label: "Backtests", value: formatCount(forecast?.model.evaluation.test?.models.lightgbm_p50.count) },
            ]}
            evidence="Frozen LightGBM residual model with point-in-time features, walk-forward validation and interval calibration."
            limitation="A forecast distribution, not an alert, risk score or trading instruction."
            route="forecast"
            navigate={navigate}
            accent="#6b4cf1"
            progress={{ value: forecast?.predictionInterval.empiricalCoverage ?? 0, target: forecast?.predictionInterval.nominalCoverage ?? undefined, label: "Interval coverage", color: "#6b4cf1" }}
          />
          <ModelCard
            index="02"
            title="Elevated Price Risk"
            subtitle="Probability that tomorrow's daily mean exceeds a node's prior-only P95."
            status="research"
            metric={[
              { label: "PR-AUC", value: String(risk?.summary.averagePrecision ?? "—") },
              { label: "ROC-AUC", value: String(risk?.summary.rocAuc ?? "—") },
              { label: "PR-AUC vs base", value: apMultiple ? `${apMultiple.toFixed(2)}×` : "—" },
            ]}
            evidence="Point-in-time classification with PR-AUC, Brier, calibration, event and walk-forward evaluation."
            limitation="Failed acceptance criteria. Not production alerts, spike prediction or trading decisions."
            route="risk"
            navigate={navigate}
            accent="#e26d5a"
            progress={{ value: acceptancePass, label: "Checks passed", color: "#f97316" }}
          />
          <ModelCard
            index="03"
            title="Node Clustering"
            subtitle="Behavioural grouping of pricing nodes from price-derived features."
            status="descriptive"
            metric={[
              { label: "Nodes", value: formatCount(clusters?.nodes.length) },
              { label: "Selected k", value: String(clusters?.selectedK ?? "—") },
              { label: "Silhouette", value: String(clusters?.selectionQuality.silhouette ?? "—") },
            ]}
            evidence={`PCA explains ${formatPercent(clusters?.pcaExplainedVarianceTotal ?? 0, 1)} of variance; temporal ARI ${clusters?.selectionStability.projectedVsRefitAri ?? "—"}${clusterIsStable ? " indicates stable structure." : " indicates drift."}`}
            limitation="Descriptive market structure. Not a forecast, signal or causal factor model."
            route="clusters"
            navigate={navigate}
            accent="#15989e"
            progress={{ value: clusters?.pcaExplainedVarianceTotal ?? 0, label: "PCA variance", color: "#16a34a" }}
          />
          <ModelCard
            index="04"
            title="LSTM Benchmark"
            subtitle="Residual sequence model compared against the frozen LightGBM and statistical baselines."
            status="benchmark"
            metric={[
              { label: "LSTM MAE", value: formatNzd(lstm?.evaluation.overall.lstm?.mae) },
              { label: "LightGBM MAE", value: formatNzd(lstm?.evaluation.overall.lightgbm?.mae) },
              { label: "Parameters", value: formatCount(lstm?.modelParameters) },
            ]}
            evidence={lstmFormal ? "Met all pre-registered retention criteria and is retained as a formal model." : "Ran identical splits, extreme-price and walk-forward checks; did not beat LightGBM overall."}
            limitation={lstmFormal ? "Still a point forecaster, not an interval or decision system." : "Deep-learning control experiment only. M7-A remains the operational forecast model."}
            route="lstm"
            navigate={navigate}
            accent="#d4941b"
            progress={{ value: lstmFoldCount > 0 ? lstmFoldWins / lstmFoldCount : 0, label: "Folds beat persistence", color: "#f59e0b" }}
          />
        </div>

        <section className="ml-decision">
          <div className="ml-section-head"><div><p className="eyebrow">Use boundaries</p><h2>Clear operating rules</h2></div><p>Each result has an explicit role and a hard boundary.</p></div>
          <div className="ml-table-wrap"><table className="ml-table"><thead><tr><th>Model</th><th>Use for</th><th>Do not use for</th><th>Status</th></tr></thead><tbody>
            <tr><td>Price Forecast</td><td>Operational next-day price expectations and intervals</td><td>Alerts, risk classification, trading instructions</td><td><span className="ml-status ml-status--operational">Validated</span></td></tr>
            <tr><td>Elevated Price Risk</td><td>Research into unusually high next-day prices</td><td>Production alerts, trading, extreme spike prediction</td><td><span className="ml-status ml-status--research">Research only</span></td></tr>
            <tr><td>Node Clustering</td><td>Exploring behavioural node structure</td><td>Forecasting, causal claims, trading signals</td><td><span className="ml-status ml-status--descriptive">Descriptive</span></td></tr>
            <tr><td>LSTM Benchmark</td><td>Comparing deep learning against the formal forecast</td><td>Replacing M7-A without meeting retention rules</td><td><span className="ml-status ml-status--benchmark">Benchmark</span></td></tr>
          </tbody></table></div>
        </section>

        <section className="ml-registry">
          <div className="ml-section-head"><div><p className="eyebrow">Evidence trail</p><h2>Reproducible artifacts</h2></div><p>Models are frozen; pages read static payloads only.</p></div>
          <div className="ml-table-wrap"><table className="ml-table"><thead><tr><th>Model</th><th>Version</th><th>Status</th><th>Evidence</th></tr></thead><tbody>
            <RegistryRow label="Price Forecast" value={forecast?.modelVersion ?? "unavailable"} note="artifacts/forecast · public/data/v1/forecasts.json" />
            <RegistryRow label="Elevated Price Risk" value={risk?.modelVersion ?? "unavailable"} note="artifacts/spike-risk · public/data/v1/spike-risk.json" />
            <RegistryRow label="Node Clustering" value={clusters?.modelVersion ?? "unavailable"} note="artifacts/node-clusters · public/data/v1/node-clusters.json" />
            <RegistryRow label="LSTM Benchmark" value={lstm?.modelVersion ?? "unavailable"} note="artifacts/lstm-benchmark · public/data/v1/lstm-benchmark.json" />
          </tbody></table></div>
        </section>

        <section className="ml-method">
          <details><summary>How model status is decided</summary>
            <div className="ml-method__grid">
              <div><h3>Validation</h3><p>The forecast model uses chronological splits, walk-forward validation and interval coverage checks before being called operational.</p></div>
              <div><h3>Research</h3><p>Risk and LSTM use pre-registered acceptance rules. Failure does not invalidate the study; it limits the claim.</p></div>
              <div><h3>Description</h3><p>Clustering summarizes observed behaviour. It does not predict, warn or assign causality.</p></div>
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}
