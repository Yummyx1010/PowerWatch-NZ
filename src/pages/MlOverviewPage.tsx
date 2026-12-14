import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StatePanel, StatusBadge } from "../components/ui";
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
  const clusterIsStable = (clusters?.selectionStability.projectedVsRefitAri ?? 0) >= 0.8;
  const lstmFormal = lstm?.status === "formal_model";

  return (
    <div className="page page--ml-home">
      <header className="ml-hero">
        <div className="ml-hero__glow" aria-hidden="true" />
        <div className="ml-hero__inner">
          <p className="eyebrow">Machine Learning</p>
          <h1>Model Registry</h1>
          <p>Model status, evidence and use boundaries across the machine learning workspace.</p>
          <div className="ml-hero__stats">
            <div><span>{available}/4</span><small>artifact sets loaded</small></div>
            <div><span>1</span><small>validated forecast</small></div>
            <div><span>3</span><small>research or benchmark studies</small></div>
            <div><span>{formatShortDate(forecast?.asOf ?? lstm?.generatedAt.slice(0, 10) ?? "")}</span><small>latest evidence</small></div>
          </div>
        </div>
      </header>

      <div className="shell page__body">
        <section className="ml-section-head">
          <div><p className="eyebrow">Model registry</p><h2>What is in production, and what is not</h2></div>
          <p>Status is set by pre-registered evidence, not by model novelty.</p>
        </section>

        <div className="ml-card-grid">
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
