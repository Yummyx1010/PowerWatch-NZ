import { useEffect, useMemo, useState } from "react";
import { usePowerWatchData } from "../components/DataProvider";
import { FEATURE_GROUPS, FORECAST_NUMERIC_FEATURES, type ForecastFeatureName } from "../lib/forecastFeatures";
import { loadForecastData, type ForecastPayload, type ForecastRecord } from "../lib/forecast";
import {
  loadBrowserForecastModel,
  predictWithBundle,
  type BrowserPrediction,
  type BrowserForecastBundle,
} from "../lib/browserForecast";
import { formatNzd } from "../lib/format";

const PRIMARY_FIELDS: Array<{ key: ForecastFeatureName; label: string; hint: string }> = [
  { key: "lag_1", label: "Yesterday mean", hint: "Primary anchor price" },
  { key: "lag_7", label: "Same weekday", hint: "Weekly seasonal anchor" },
  { key: "rolling_mean_7", label: "7-day mean", hint: "Recent price level" },
  { key: "rolling_std_7", label: "7-day volatility", hint: "Recent price spread" },
  { key: "cross_median", label: "Market median", hint: "Same-day cross-node level" },
];

function shiftDate(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function statistics(values: number[]) {
  const finite = values.filter((value) => Number.isFinite(value));
  if (!finite.length) return { mean: null, median: null, std: null, min: null, max: null };
  const mean = finite.reduce((total, value) => total + value, 0) / finite.length;
  const sorted = [...finite].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const variance = finite.length > 1
    ? finite.reduce((total, value) => total + (value - mean) ** 2, 0) / (finite.length - 1)
    : 0;
  return { mean, median, std: Math.sqrt(variance), min: sorted[0], max: sorted[sorted.length - 1] };
}

function buildDefaults(records: ForecastRecord[], node: string, featureDate: string): Record<string, string> {
  const actuals = new Map<string, number>();
  const cross = new Map<string, number[]>();
  records.forEach((record) => {
    if (record.actual === null || !Number.isFinite(record.actual)) return;
    if (record.node === node) actuals.set(record.targetDate, record.actual);
    const list = cross.get(record.targetDate) ?? [];
    list.push(record.actual);
    cross.set(record.targetDate, list);
  });

  const lag = (days: number) => actuals.get(shiftDate(featureDate, -days)) ?? null;
  const previous = (days: number) => {
    const values: number[] = [];
    for (let offset = 1; offset <= days; offset += 1) {
      const value = actuals.get(shiftDate(featureDate, -offset));
      if (value !== undefined) values.push(value);
    }
    return values;
  };
  const s7 = statistics(previous(7));
  const s14 = statistics(previous(14));
  const s30 = statistics(previous(30));
  const crossStats = statistics(cross.get(featureDate) ?? []);
  const lag1 = lag(1);
  const lag7 = lag(7);
  const day = new Date(`${featureDate}T00:00:00Z`);
  const weekday = day.getUTCDay();
  const month = day.getUTCMonth() + 1;
  const seasonCode = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0][month - 1];
  const anchor = lag1 ?? s7.mean ?? crossStats.median;

  const defaults: Record<string, string> = {};
  FORECAST_NUMERIC_FEATURES.forEach((name) => { defaults[name] = ""; });
  const set = (name: string, value: number | null | undefined) => {
    if (value !== null && value !== undefined && Number.isFinite(value)) defaults[name] = String(value);
  };
  set("lag_1", lag1); set("lag_2", lag(2)); set("lag_3", lag(3));
  set("lag_7", lag7); set("lag_14", lag(14)); set("lag_28", lag(28));
  set("lag_1_change", lag1 !== null && lag(2) !== null ? lag1 - (lag(2) as number) : null);
  set("rolling_mean_7", s7.mean); set("rolling_mean_14", s14.mean); set("rolling_mean_30", s30.mean);
  set("rolling_median_30", s30.median); set("rolling_std_7", s7.std); set("rolling_std_14", s14.std);
  set("rolling_std_30", s30.std); set("rolling_min_7", s7.min); set("rolling_max_7", s7.max);
  set("rolling_count_30", previous(30).length);
  set("cross_median", crossStats.median); set("cross_mean", crossStats.mean); set("cross_std", crossStats.std);
  set("cross_min", crossStats.min); set("cross_max", crossStats.max);
  set("cross_spread", crossStats.min != null && crossStats.max != null ? crossStats.max - crossStats.min : null);
  set("node_relative_to_market", lag1 !== null && crossStats.median != null ? lag1 - crossStats.median : null);
  set("baseline_persistence", lag1); set("baseline_lag7", lag7); set("baseline_rolling7", s7.mean);
  set("residual_anchor", anchor); set("baseline_anchor", anchor);
  set("weekday", weekday); set("month", month); set("day_of_month", day.getUTCDate());
  set("season_code", seasonCode); set("expected_periods", 48);
  set("is_weekend", weekday === 0 || weekday === 6 ? 1 : 0);
  set("is_dst_period_day", 0); set("feature_is_interim", 0);
  return defaults;
}

export function LabPage() {
  const { data } = usePowerWatchData();
  const [forecast, setForecast] = useState<ForecastPayload | null>(null);
  const [bundle, setBundle] = useState<BrowserForecastBundle | null>(null);
  const [node, setNode] = useState("");
  const [featureDate, setFeatureDate] = useState("");
  const [features, setFeatures] = useState<Record<string, string>>({});
  const [prediction, setPrediction] = useState<BrowserPrediction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const nodes = data.regional?.nodes ?? [];
  const availableNodes = useMemo(() => {
    const codes = new Set((forecast?.nodes ?? []).map((item) => item.node));
    return nodes.filter((item) => codes.has(item.code));
  }, [nodes, forecast]);
  const nodeMeta = availableNodes.find((item) => item.code === node);

  useEffect(() => {
    loadBrowserForecastModel().then(setBundle).catch((caught) => setError(String(caught)));
  }, []);

  useEffect(() => {
    loadForecastData().then((payload) => {
      setForecast(payload);
      const codes = new Set((payload?.nodes ?? []).map((item) => item.node));
      const preferred = data.regional?.representativeNodes.find((code) => codes.has(code));
      const canonical = preferred ?? (data.regional?.nodes ?? []).find((item) => codes.has(item.code))?.code;
      const first = (payload?.nodes ?? []).filter((item) => item.node === canonical).sort((a, b) => b.featureDate.localeCompare(a.featureDate))[0];
      if (first) {
        setNode(first.node);
        setFeatureDate(first.featureDate);
        setFeatures(buildDefaults(payload?.nodes ?? [], first.node, first.featureDate));
      }
    });
  }, [data.regional]);

  const dates = useMemo(() => {
    if (!forecast || !node) return [];
    return Array.from(new Set(forecast.nodes.filter((item) => item.node === node).map((item) => item.featureDate))).sort();
  }, [forecast, node]);

  const history = useMemo(() => {
    if (!forecast || !node || !featureDate) return [];
    return forecast.nodes
      .filter((item) => item.node === node && item.actual !== null && item.targetDate <= featureDate)
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
      .slice(-12);
  }, [forecast, node, featureDate]);

  const resetFor = (code: string, date: string) => {
    setNode(code);
    setFeatureDate(date);
    setFeatures(buildDefaults(forecast?.nodes ?? [], code, date));
    setPrediction(null);
    setError(null);
  };

  const updateFeature = (name: string, value: string) => {
    setFeatures((current) => {
      const next = { ...current, [name]: value };
      if (["lag_1", "rolling_mean_7", "cross_median"].includes(name) && value !== "" && Number.isFinite(Number(value))) {
        next.residual_anchor = value;
        next.baseline_anchor = value;
      }
      return next;
    });
  };

  const run = async () => {
    if (!bundle) {
      setError("Forecast model is still loading.");
      return;
    }
    if (!nodeMeta) {
      setError("Select a valid pricing node.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const numeric = FORECAST_NUMERIC_FEATURES.map((name) => {
        const raw = features[name];
        return raw === undefined || raw === "" ? null : Number(raw);
      });
      const categoryMaps = bundle.categoryMaps;
      const row = [
        ...numeric,
        categoryMaps.node?.[node] ?? -1,
        categoryMaps.island?.[nodeMeta.island] ?? -1,
        categoryMaps.region?.[nodeMeta.region] ?? -1,
      ];
      setPrediction(predictWithBundle(bundle, row));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Inference failed");
    } finally {
      setLoading(false);
    }
  };

  const fan = useMemo(() => {
    const width = 600;
    const height = 220;
    const left = 44;
    const right = 16;
    const top = 16;
    const bottom = 28;
    const values = [...history.map((item) => item.actual as number), ...(prediction ? [prediction.p10, prediction.p50, prediction.p90] : [])];
    if (!values.length) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const x = (index: number) => left + (index / Math.max(1, history.length)) * (width - left - right);
    const y = (value: number) => top + (1 - (value - min) / span) * (height - top - bottom);
    return {
      width, height, left, right, top, bottom, min, max, x, y,
      line: history.map((item, index) => `${x(index)},${y(item.actual as number)}`).join(" "),
      lastX: x(history.length),
      prevX: x(Math.max(0, history.length - 1)),
    };
  }, [history, prediction]);

  return (
    <div className="lab-page lab-page--browser">
      <header className="lab-page__header lab-hero">
        <div>
          <p className="overview-v3__eyebrow">Machine Learning · Interactive research</p>
          <h1>Forecast Lab</h1>
          <p>Explore the frozen M7-A model in your browser. Adjust a few meaningful inputs; the rest stay tied to the published snapshot.</p>
        </div>
        <div className="lab-hero__stats">
          <div><span>{bundle?.modelVersion ?? "Loading model"}</span><small>frozen model</small></div>
          <div><span>{bundle?.featureVersion ?? "Loading features"}</span><small>feature contract</small></div>
          <div><span>{FORECAST_NUMERIC_FEATURES.length + 3}</span><small>features · 5 editable</small></div>
        </div>
      </header>

      <div className="lab-workspace">
        <section className="lab-inputs">
          <div className="lab-inputs__head">
            <div><span>Scenario</span><strong>Set the context</strong></div>
            <span className="lab-badge">REAL SNAPSHOT</span>
          </div>

          <div className="lab-inputs__context">
            <label>Pricing node
              <select value={node} onChange={(event) => resetFor(event.target.value, featureDate)}>
                {availableNodes.map((item) => <option key={item.code} value={item.code}>{item.label} · {item.code}</option>)}
              </select>
            </label>
            <label>Feature date
              <select value={featureDate} onChange={(event) => resetFor(node, event.target.value)}>
                {dates.map((date) => <option key={date} value={date}>{date}</option>)}
              </select>
            </label>
          </div>

          <div className="lab-inputs__primary">
            {PRIMARY_FIELDS.map((field) => (
              <label key={field.key}>
                <span>{field.label}</span>
                <input
                  value={features[field.key] ?? ""}
                  inputMode="decimal"
                  aria-label={field.label}
                  onChange={(event) => updateFeature(field.key, event.target.value)}
                />
                <small>{field.hint}</small>
              </label>
            ))}
          </div>

          <details className="lab-advanced">
            <summary>Advanced features · {FORECAST_NUMERIC_FEATURES.length - PRIMARY_FIELDS.length} derived fields</summary>
            <p>These values are derived from the real forecast snapshot. They remain editable for diagnostic use.</p>
            {FEATURE_GROUPS.map((group) => (
              <fieldset key={group.label}>
                <legend>{group.label}</legend>
                <div className="lab-inputs__grid">
                  {group.features.filter((name) => !PRIMARY_FIELDS.some((field) => field.key === name)).map((name) => (
                    <label key={name}>{name.replaceAll("_", " ")}
                      <input value={features[name] ?? ""} inputMode="decimal" onChange={(event) => updateFeature(name, event.target.value)} />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </details>

          <div className="lab-inputs__actions">
            <button type="button" onClick={run} disabled={!bundle || loading}>{loading ? "Running…" : "Run forecast"}</button>
            <span>{bundle ? "Model ready · runs locally in the browser" : "Loading frozen model…"}</span>
          </div>
          {error ? <div className="lab-error" role="alert">{error}</div> : null}
        </section>

        <section className="lab-output">
          {prediction ? (
            <>
              <div className="lab-output__head">
                <div><span>Predicted daily mean</span><strong>{formatNzd(prediction.p50)}</strong><small>target {shiftDate(featureDate, 1)}</small></div>
                <div className="lab-output__interval"><span>Calibrated 80% interval</span><strong>{formatNzd(prediction.p10)} – {formatNzd(prediction.p90)}</strong></div>
              </div>

              {fan ? (
                <svg className="lab-fan" viewBox={`0 0 ${fan.width} ${fan.height}`} role="img" aria-label="Historical observed prices and predicted interval">
                  {[0, 0.5, 1].map((ratio) => {
                    const y = fan.top + (fan.height - fan.top - fan.bottom) * ratio;
                    return <line key={ratio} className="grid" x1={fan.left} x2={fan.width - fan.right} y1={y} y2={y} />;
                  })}
                  <text className="axis" x={fan.left - 6} y={fan.top + 4} textAnchor="end">{Math.round(fan.max)}</text>
                  <text className="axis" x={fan.left - 6} y={fan.height - fan.bottom} textAnchor="end">{Math.round(fan.min)}</text>
                  {history.length > 0 ? (
                    <>
                      <polyline className="line" points={fan.line} />
                      <polygon className="band" points={`${fan.prevX},${fan.y(prediction.p50)} ${fan.lastX},${fan.y(prediction.p10)} ${fan.lastX},${fan.y(prediction.p90)} ${fan.prevX},${fan.y(prediction.p50)}`} />
                      <circle className="point" cx={fan.lastX} cy={fan.y(prediction.p50)} r={4} />
                    </>
                  ) : null}
                  <text className="axis" x={fan.left} y={fan.height - 8}>{history[0]?.targetDate ?? ""}</text>
                  <text className="axis" x={fan.lastX} y={fan.height - 8} textAnchor="end">{shiftDate(featureDate, 1)}</text>
                </svg>
              ) : null}

              <div className="lab-output__meta">
                <span>Anchor {formatNzd(prediction.anchor)}</span>
                <span>{prediction.modelVersion}</span>
                <span>{prediction.featureVersion}</span>
                <span>Browser inference</span>
              </div>
              <div className="lab-limit">
                Research output only. Development holdout informed model selection; extreme-price interval coverage is zero in the published evaluation. Do not use for operational alerts or trading.
              </div>
            </>
          ) : (
            <div className="lab-output__empty">
              <div className="lab-output__orb" aria-hidden="true"><span>P50</span></div>
              <h2>Run a scenario</h2>
              <p>Choose a node and date, adjust the five meaningful inputs, then run the frozen model. The remaining features are derived from real published records.</p>
              <dl>
                <div><dt>Node</dt><dd>{nodeMeta?.label ?? "—"}</dd></div>
                <div><dt>Feature date</dt><dd>{featureDate || "—"}</dd></div>
                <div><dt>Editable inputs</dt><dd>{PRIMARY_FIELDS.length}</dd></div>
                <div><dt>Derived inputs</dt><dd>{FORECAST_NUMERIC_FEATURES.length - PRIMARY_FIELDS.length}</dd></div>
              </dl>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
