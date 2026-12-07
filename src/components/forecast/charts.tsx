import { useMemo, useState } from "react";
import { formatCount, formatNzd, formatShortDate } from "../../lib/format";
import {
  formatPercent,
  type ForecastGroupMetrics,
  type ForecastPointMetrics,
  type ForecastRecord,
  type ForecastWalkFold,
} from "../../lib/forecast";
import { describeFeature } from "./featureInfo";

function shortDate(value: string): string {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year.slice(2)}`;
}

function finiteValue(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && Number.isFinite(value) ? value : null;
}

export function ForecastChart({ records, stale }: { records: ForecastRecord[]; stale: boolean }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const points = useMemo(() => [...records].sort((a, b) => a.targetDate.localeCompare(b.targetDate)), [records]);
  const width = 720;
  const height = 290;
  const left = 52;
  const right = 18;
  const top = 22;
  const bottom = 34;
  const allValues = points.flatMap((point) =>
    [point.p10, point.p50, point.p90, point.actual].filter((value): value is number => finiteValue(value) !== null),
  );
  if (!allValues.length) return <p className="forecast-empty">No forecast values for this selection.</p>;

  const low = Math.min(...allValues);
  const high = Math.max(...allValues);
  const span = high - low || Math.max(20, Math.abs(high) * 0.15);
  const yMin = low - span * 0.14;
  const yMax = high + span * 0.14;
  const count = Math.max(1, points.length - 1);
  const xFor = (index: number) => left + (index / count) * (width - left - right);
  const yFor = (value: number) => top + (1 - (value - yMin) / Math.max(1e-6, yMax - yMin)) * (height - top - bottom);
  const activeIndex = hoverIndex !== null && hoverIndex < points.length ? hoverIndex : null;
  const historical = points.map((point, index) => ({ point, index })).filter(({ point }) => point.recordKind === "historical_backtest");
  const operational = points.map((point, index) => ({ point, index })).filter(({ point }) => point.recordKind !== "historical_backtest");
  const firstOperationalIndex = operational[0]?.index ?? points.length;

  const bandPath = (key: "p10" | "p90", reverse: boolean) => {
    const selected = historical
      .map(({ point, index }) => ({ value: finiteValue(point[key]), index }))
      .filter((item): item is { value: number; index: number } => item.value !== null);
    const ordered = reverse ? [...selected].reverse() : selected;
    return ordered.map((item, position) => `${position === 0 ? "M" : "L"}${xFor(item.index).toFixed(1)},${yFor(item.value).toFixed(1)}`).join(" ");
  };
  const linePath = historical
    .map(({ point, index }, position) => {
      const value = finiteValue(point.p50);
      return value === null ? "" : `${position === 0 ? "M" : "L"}${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="forecast-chart">
      {activeIndex !== null ? (
        <div className="forecast-chart__readout" role="status" aria-live="polite">
          <strong>{formatShortDate(points[activeIndex].targetDate)}</strong>
          <span className="forecast-chart__pred">
            P50 {formatNzd(points[activeIndex].p50)} · interval {formatNzd(points[activeIndex].p10)}–{formatNzd(points[activeIndex].p90)}
          </span>
          <span className={points[activeIndex].isObserved ? "forecast-chart__observed" : "forecast-chart__stale"}>
            {points[activeIndex].isObserved
              ? `Observed ${formatNzd(points[activeIndex].actual)}`
              : stale
                ? "Stale operational snapshot"
                : "No published price"}
          </span>
        </div>
      ) : null}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="forecast-chart__svg"
        role="img"
        aria-label="Actual and predicted nodal daily mean prices"
        onMouseLeave={() => setHoverIndex(null)}
      >
        <text x={left} y={top - 7} className="forecast-chart__unit">NZ$/MWh</text>
        {[0, 0.5, 1].map((ratio, index) => {
          const y = top + ratio * (height - top - bottom);
          const value = yMax - ratio * (yMax - yMin);
          return (
            <g key={index}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="forecast-chart__grid" />
              <text x={left - 8} y={y + 3} textAnchor="end" className="forecast-chart__axis">{formatNzd(value)}</text>
            </g>
          );
        })}
        {[0, 0.5, 1].map((ratio, index) => {
          const sample = points[Math.round(ratio * count)];
          return sample ? (
            <text
              key={index}
              x={left + ratio * (width - left - right)}
              y={height - 9}
              textAnchor={index === 0 ? "start" : index === 2 ? "end" : "middle"}
              className="forecast-chart__axis"
            >
              {shortDate(sample.targetDate)}
            </text>
          ) : null;
        })}
        {operational.length && historical.length ? (
          <line
            x1={xFor(firstOperationalIndex) - 6}
            x2={xFor(firstOperationalIndex) - 6}
            y1={top}
            y2={height - bottom}
            className="forecast-chart__divider"
          />
        ) : null}
        {historical.length > 1 ? (
          <path d={`${bandPath("p90", false)} ${bandPath("p10", true).replace(/^M/, "L")} Z`} className="forecast-chart__band" />
        ) : null}
        {points.map((point, index) => {
          const p10 = finiteValue(point.p10);
          const p90 = finiteValue(point.p90);
          const isOperational = point.recordKind !== "historical_backtest";
          return (
            <g key={`${point.node}-${point.targetDate}`}>
              {p10 !== null && p90 !== null ? (
                <line
                  x1={xFor(index)}
                  x2={xFor(index)}
                  y1={yFor(p10)}
                  y2={yFor(p90)}
                  className={isOperational ? "forecast-chart__whisker forecast-chart__whisker--stale" : "forecast-chart__whisker"}
                />
              ) : null}
              {point.actual !== null ? (
                <circle cx={xFor(index)} cy={yFor(point.actual)} r={3.6} className="forecast-chart__actual">
                  <title>{`${formatShortDate(point.targetDate)} · observed ${formatNzd(point.actual)}`}</title>
                </circle>
              ) : null}
            </g>
          );
        })}
        {linePath ? <path d={linePath} className="forecast-chart__line" /> : null}
        {operational.map(({ point, index }) => {
          const value = finiteValue(point.p50);
          return value === null ? null : (
            <g key={`op-${point.targetDate}`}>
              <circle cx={xFor(index)} cy={yFor(value)} r={5.2} className="forecast-chart__operational" />
              {stale ? <text x={xFor(index)} y={yFor(value) - 10} textAnchor="middle" className="forecast-chart__stale-label">stale</text> : null}
            </g>
          );
        })}
        {activeIndex !== null ? <line x1={xFor(activeIndex)} x2={xFor(activeIndex)} y1={top} y2={height - bottom} className="forecast-chart__crosshair" /> : null}
        <rect
          x={left}
          y={top}
          width={width - left - right}
          height={height - top - bottom}
          fill="transparent"
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / (rect.width || 1)));
            setHoverIndex(Math.round(ratio * count));
          }}
        />
      </svg>
      <div className="forecast-chart__legend">
        <span><i className="observed" />observed price</span>
        <span><i className="predicted" />predicted daily mean</span>
        <span><i className="interval" />calibrated P10–P90 interval</span>
        <span><i className="snapshot" />operational snapshot only</span>
      </div>
    </div>
  );
}

export function ErrorDistribution({ records }: { records: ForecastRecord[] }) {
  const errors = records.map((record) => finiteValue(record.absoluteError)).filter((value): value is number => value !== null);
  if (!errors.length) return <p className="forecast-empty">No observed backtest errors for this selection.</p>;
  const sorted = [...errors].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const size = (max - min) / 10 || 1;
  const bins = Array.from({ length: 10 }, () => 0);
  errors.forEach((error) => { bins[Math.min(9, Math.floor((error - min) / size))] += 1; });
  const peak = Math.max(...bins);
  const mae = errors.reduce((total, value) => total + value, 0) / errors.length;
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];

  return (
    <div className="forecast-error">
      <div className="forecast-error__stats">
        <div><span>MAE</span><strong>{formatNzd(mae)}</strong></div>
        <div><span>Median error</span><strong>{formatNzd(median)}</strong></div>
        <div><span>P95 error</span><strong>{formatNzd(p95)}</strong></div>
      </div>
      <svg viewBox="0 0 420 150" className="forecast-error__svg" role="img" aria-label="Absolute error distribution">
        {[0, 0.5, 1].map((ratio, index) => (
          <g key={index}>
            <line x1={36} x2={410} y1={18 + ratio * 100} y2={18 + ratio * 100} className="forecast-chart__grid" />
            <text x={30} y={21 + ratio * 100} textAnchor="end" className="forecast-chart__axis">{Math.round(peak * (1 - ratio))}</text>
          </g>
        ))}
        {bins.map((count, index) => {
          const barHeight = (count / peak) * 100;
          const x = 40 + index * 37;
          return (
            <g key={index}>
              <rect x={x} y={118 - barHeight} width={27} height={barHeight} rx={3} className="forecast-error__bar" />
              <text x={x + 13.5} y={114 - barHeight} textAnchor="middle" className="forecast-error__count">{count || ""}</text>
            </g>
          );
        })}
        <text x={36} y={140} className="forecast-chart__axis">{formatNzd(min)}</text>
        <text x={410} y={140} textAnchor="end" className="forecast-chart__axis">{formatNzd(max)}</text>
      </svg>
      <p>{formatCount(errors.length)} out-of-sample records · NZ$/MWh absolute error</p>
    </div>
  );
}

const BASELINE_LABELS: Record<string, string> = {
  lightgbm: "This model",
  persistence: "Yesterday's price",
  lag7: "Same weekday last week",
  rolling7: "Seven-day mean",
  anchor: "Uncorrected anchor",
  seasonal: "Seasonal median",
};

export function BaselineComparisonChart({
  baselines,
  model,
}: {
  baselines: Record<string, ForecastPointMetrics>;
  model: ForecastPointMetrics;
}) {
  const rows = [
    { key: "lightgbm", metrics: model },
    ...Object.entries(baselines).map(([key, metrics]) => ({ key, metrics })),
  ].filter((row) => finiteValue(row.metrics.mae) !== null);
  if (!rows.length) return <p className="forecast-empty">No baseline metrics available.</p>;
  const max = Math.max(...rows.map((row) => row.metrics.mae ?? 0));
  const persistence = baselines.persistence?.mae;

  return (
    <div className="forecast-baselines">
      {rows.map((row) => {
        const value = row.metrics.mae ?? 0;
        const delta = persistence && row.key !== "lightgbm" ? (value - persistence) / persistence : null;
        return (
          <div key={row.key} className={row.key === "lightgbm" ? "is-model" : ""}>
            <div className="forecast-baselines__label">
              <span>{BASELINE_LABELS[row.key] ?? row.key}</span>
              {delta !== null && Number.isFinite(delta) ? (
                <small className={delta > 0 ? "is-worse" : "is-better"}>{delta > 0 ? "+" : ""}{formatPercent(delta, 1)} vs yesterday</small>
              ) : null}
            </div>
            <div className="forecast-baselines__bar"><i style={{ width: `${(value / max) * 100}%` }} /></div>
            <strong>{formatNzd(value)}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function WalkForwardChart({ folds }: { folds: ForecastWalkFold[] }) {
  if (!folds.length) return <p className="forecast-empty">No walk-forward results available.</p>;
  const max = Math.max(...folds.flatMap((fold) => [fold.evaluation.models.lightgbm_p50.mae ?? 0, fold.evaluation.baselines.persistence.mae ?? 0]));
  return (
    <div className="forecast-walkforward">
      {folds.map((fold) => {
        const modelMae = fold.evaluation.models.lightgbm_p50.mae ?? 0;
        const persistence = fold.evaluation.baselines.persistence.mae ?? 0;
        const worse = modelMae > persistence;
        return (
          <div key={fold.name} className="forecast-walkforward__row">
            <div className="forecast-walkforward__label">
              <strong>{formatShortDate(fold.protocol.test_start)} → {formatShortDate(fold.protocol.test_end)}</strong>
              <small>{formatCount(fold.evaluation.evaluatedSamples)} samples</small>
            </div>
            <div className="forecast-walkforward__bars">
              <div><i style={{ width: `${(modelMae / max) * 100}%` }} /><span>{formatNzd(modelMae)}</span></div>
              <div className="is-baseline"><i style={{ width: `${(persistence / max) * 100}%` }} /><span>{formatNzd(persistence)}</span></div>
            </div>
            <span className={worse ? "forecast-flag is-worse" : "forecast-flag is-better"}>
              {worse ? "below baseline" : formatPercent(fold.evaluation.interval.empiricalCoverage)}
            </span>
          </div>
        );
      })}
      <div className="forecast-chart__legend">
        <span><i className="predicted" />model MAE</span>
        <span><i className="baseline" />yesterday baseline</span>
        <span>right badge: interval coverage or underperformance</span>
      </div>
    </div>
  );
}

export function GroupedPerformanceChart({ groups }: { groups: Record<string, ForecastGroupMetrics> }) {
  const rows = Object.entries(groups);
  if (!rows.length) return <p className="forecast-empty">No grouped results available.</p>;
  const max = Math.max(...rows.flatMap(([, metrics]) => [metrics.model.mae ?? 0, metrics.persistence.mae ?? 0]));
  return (
    <div className="forecast-groups">
      {rows.map(([name, metrics]) => {
        const model = metrics.model.mae ?? 0;
        const baseline = metrics.persistence.mae ?? 0;
        const worse = model > baseline;
        return (
          <div key={name} className={worse ? "is-worse" : ""}>
            <div className="forecast-groups__label"><strong>{name}</strong><small>{formatCount(metrics.count)} days</small></div>
            <div className="forecast-groups__bar"><i style={{ width: `${(model / max) * 100}%` }} /><b style={{ left: `${Math.min(99, (baseline / max) * 100)}%` }} /></div>
            <span>{formatNzd(model)}</span>
            <small>{worse ? "behind baseline" : formatPercent(metrics.interval.empiricalCoverage)}</small>
          </div>
        );
      })}
      <div className="forecast-chart__legend"><span><i className="predicted" />model MAE</span><span><b className="marker" />yesterday baseline</span></div>
    </div>
  );
}

export function FeatureImportanceChart({ features }: { features: Array<{ feature: string; gain: number | null }> }) {
  if (!features.length) return <p className="forecast-empty">No feature importance available.</p>;
  const top = features.slice(0, 10);
  const max = Math.max(...top.map((item) => item.gain ?? 0));
  return (
    <div className="forecast-features">
      {top.map((item) => {
        const info = describeFeature(item.feature);
        return (
          <div key={item.feature}>
            <div className="forecast-features__label">
              <strong>{info.label}</strong>
              <span>{info.group}</span>
            </div>
            <p>{info.description}</p>
            <div className="forecast-features__bar"><i style={{ width: `${((item.gain ?? 0) / max) * 100}%` }} /></div>
            <small>{formatCount(item.gain ?? 0)} gain</small>
          </div>
        );
      })}
    </div>
  );
}
