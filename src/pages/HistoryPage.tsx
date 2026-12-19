import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePowerWatchData } from "../components/DataProvider";
import { StatePanel } from "../components/ui";
import { DonutChart, Sparkline } from "../components/DataViz";
import { formatCount, formatMonth, formatNzd, formatNzdPerMwh, formatShortDate } from "../lib/format";
import {
  decodeBits,
  loadHistoryData,
  mean,
  median,
  monthKey,
  quantile,
  resetHistoryData,
  seasonFromMonth,
  seasonKey,
  stdDev,
  weekKey,
  type HistoryV1,
} from "../lib/history";
import type { RouteId } from "../lib/router";

type Granularity = "day" | "week" | "month" | "season" | "year";
type HeatMetric = "price" | "negative";
type PeriodScope = "market" | "nodes";
type LinePoint = { label: string; value: number | null };
type LineSeries = { label: string; color: string; points: LinePoint[] };
type SeriesPoint = { date: string; value: number | null; status: string };
type BarRow = { label: string; value: number };

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SEASON_ORDER = ["Summer", "Autumn", "Winter", "Spring"];
const LINE_COLORS = ["#1765b5", "#0f8f8a", "#bd3f2b", "#b8730b"];
const GRANULARITIES: Array<{ id: Granularity; label: string }> = [
  { id: "day", label: "Daily" },
  { id: "week", label: "Weekly" },
  { id: "month", label: "Monthly" },
  { id: "season", label: "Seasonal" },
  { id: "year", label: "Yearly" },
];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function shiftDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function finite(values: Array<number | null | undefined>): number[] {
  return values.filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value));
}

function orderRows(rows: BarRow[], order: string[]): BarRow[] {
  const lookup = new Map(rows.map((row) => [row.label, row.value]));
  return order.filter((label) => lookup.has(label)).map((label) => ({ label, value: lookup.get(label)! }));
}

function axisLabel(label: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) {
    return `${Number(label.slice(8))} ${MONTH_LABELS[Number(label.slice(5, 7)) - 1]}`;
  }
  if (/^\d{4}-\d{2}$/.test(label)) {
    return `${MONTH_LABELS[Number(label.slice(5, 7)) - 1]} ${label.slice(2, 4)}`;
  }
  return label.replace(/^\d{4} /, "");
}

function seasonRank(label: string): number {
  const [year, season] = label.split(" ");
  return Number(year) * 4 + SEASON_ORDER.indexOf(season);
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function aggregateBy(points: SeriesPoint[], keyFor: (date: string) => string): BarRow[] {
  const groups = new Map<string, number[]>();
  for (const point of points) {
    if (point.value === null || !Number.isFinite(point.value)) continue;
    const key = keyFor(point.date);
    const bucket = groups.get(key) ?? [];
    bucket.push(point.value);
    groups.set(key, bucket);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, values]) => ({ label, value: mean(values) ?? 0 }));
}

function HistoryCard({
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
    <section className={`history-card ${className}`.trim()}>
      <div className="history-card__head">
        <div>
          <h2>{title}</h2>
          {note ? <p>{note}</p> : null}
        </div>
        {actions ? <div className="history-card__actions">{actions}</div> : null}
      </div>
      <div className="history-card__body">{children}</div>
    </section>
  );
}

function Scope({ children }: { children: ReactNode }) {
  return <span className="history-scope">{children}</span>;
}

function MultiLineChart({
  lines,
  ariaLabel,
  valueFormatter = formatNzdPerMwh,
  axisFormatter = (value) => `${value < 0 ? "-" : ""}$${Math.round(Math.abs(value))}`,
  unit = "NZ$/MWh",
}: {
  lines: LineSeries[];
  ariaLabel: string;
  valueFormatter?: (value: number) => string;
  axisFormatter?: (value: number) => string;
  unit?: string;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const width = 600;
  const height = 184;
  const left = 48;
  const right = 14;
  const top = 18;
  const bottom = 28;
  const all = lines.flatMap((line) => finite(line.points.map((point) => point.value)));
  if (!all.length) return <p className="history-empty">No published values in this selection.</p>;

  const low = Math.min(...all);
  const high = Math.max(...all);
  const pad = high - low || Math.max(10, Math.abs(high) * 0.1);
  const yMin = low - pad * 0.1;
  const yMax = high + pad * 0.1;
  const count = Math.max(1, (lines[0]?.points.length ?? 1) - 1);
  const labels = lines[0]?.points.map((point) => point.label) ?? [];
  const activeIndex = hoverIndex !== null && hoverIndex <= count ? hoverIndex : null;
  const xFor = (index: number) => left + (index / count) * (width - left - right);
  const yFor = (value: number) => top + (1 - (value - yMin) / Math.max(1e-6, yMax - yMin)) * (height - top - bottom);

  return (
    <div className="history-chart">
      {activeIndex !== null ? (
        <div className="history-chart__readout" role="status" aria-live="polite">
          <strong>{labels[activeIndex]}</strong>
          {lines.map((line) => {
            const value = line.points[activeIndex]?.value;
            return value === null || value === undefined || !Number.isFinite(value)
              ? null
              : <span key={line.label}><i style={{ background: line.color }} />{line.label} {valueFormatter(value)}</span>;
          })}
        </div>
      ) : null}
      <svg
        className="history-chart__svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        onMouseLeave={() => setHoverIndex(null)}
      >
        <text x={left} y={top - 5} className="history-chart__axis-unit">{unit}</text>
        {[0, 0.5, 1].map((ratio, index) => {
          const y = top + ratio * (height - top - bottom);
          const value = yMax - ratio * (yMax - yMin);
          return (
            <g key={index}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="history-chart__grid" />
              <text x={left - 6} y={y + 3} textAnchor="end" className="history-chart__axis">{axisFormatter(value)}</text>
            </g>
          );
        })}
        {[0, 0.5, 1].map((ratio, index) => {
          const x = left + ratio * (width - left - right);
          const label = labels[Math.round(ratio * count)] ?? "";
          return (
            <text
              key={index}
              x={x}
              y={height - 8}
              textAnchor={index === 0 ? "start" : index === 2 ? "end" : "middle"}
              className="history-chart__axis"
            >
              {axisLabel(label)}
            </text>
          );
        })}
        {lines.map((line) => {
          let path = "";
          let open = false;
          line.points.forEach((point, index) => {
            if (point.value === null || !Number.isFinite(point.value)) {
              open = false;
              return;
            }
            path += `${open ? "L" : "M"}${xFor(index).toFixed(1)},${yFor(point.value).toFixed(1)} `;
            open = true;
          });
          return <path key={line.label} d={path.trim()} fill="none" stroke={line.color} strokeWidth={2.2} strokeLinejoin="round" />;
        })}
        {activeIndex !== null ? (
          <g>
            <line x1={xFor(activeIndex)} x2={xFor(activeIndex)} y1={top} y2={height - bottom} className="history-chart__crosshair" />
            {lines.map((line) => {
              const value = line.points[activeIndex]?.value;
              if (value === null || value === undefined || !Number.isFinite(value)) return null;
              return <circle key={line.label} cx={xFor(activeIndex)} cy={yFor(value)} r={4} fill={line.color} stroke="#fff" strokeWidth={1.5} />;
            })}
          </g>
        ) : null}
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
      <div className="history-chart__footer">
        <div className="history-chart__legend">
          {lines.map((line) => <span key={line.label}><i style={{ background: line.color }} />{line.label}</span>)}
        </div>
        <small>{unit}</small>
      </div>
    </div>
  );
}

function PatternBars({
  title,
  rows,
  color = "#1765b5",
  valueFormatter = formatNzdPerMwh,
}: {
  title: string;
  rows: BarRow[];
  color?: string;
  valueFormatter?: (value: number) => string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="history-pattern-group">
      <strong>{title}</strong>
      {rows.map((row) => (
        <div key={row.label} className="history-pattern-row">
          <span>{row.label}</span>
          <i><b style={{ width: `${(row.value / max) * 100}%`, background: color }} /></i>
          <em>{valueFormatter(row.value)}</em>
        </div>
      ))}
    </div>
  );
}

function CalendarHeatmap({
  month,
  values,
  negativeValues,
  statusByDate,
  knownDates,
  metric,
  scopeLabel,
  onHover,
}: {
  month: string;
  values: Map<string, number | null>;
  negativeValues: Map<string, number | null>;
  statusByDate: Map<string, string>;
  knownDates: Set<string>;
  metric: HeatMetric;
  scopeLabel: string;
  onHover: (text: string) => void;
}) {
  const [year, monthNumber] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const leading = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const source = metric === "negative" ? negativeValues : values;
  const allValues = [...source.entries()]
    .filter(([date, value]) => knownDates.has(date) && value !== null && Number.isFinite(value))
    .map(([, value]) => value as number);
  const low = allValues.length ? Math.min(...allValues) : 0;
  const high = allValues.length ? Math.max(...allValues) : 1;
  const ratioFor = (value: number | null) =>
    value === null || !Number.isFinite(value) ? 0 : (value - low) / Math.max(1e-6, high - low);
  const colorFor = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return "var(--paper-deep)";
    const ratio = ratioFor(value);
    if (metric === "negative") return `rgba(200,50,44,${0.28 + ratio * 0.68})`;
    if (value < 0) return `rgba(107,76,241,${0.55 + ratio * 0.4})`;
    return `rgba(23,156,138,${0.26 + ratio * 0.7})`;
  };

  return (
    <div
      className="calendar-heatmap"
      onMouseLeave={() => onHover("")}
      onBlur={() => onHover("")}
    >
      <div className="calendar-heatmap__weekdays">
        {WEEKDAY_LABELS.map((label) => <span key={label}>{label}</span>)}
      </div>
      <div className="calendar-heatmap__grid">
        {Array.from({ length: leading }, (_, index) => <i key={`blank-${index}`} className="calendar-heatmap__blank" />)}
        {Array.from({ length: days }, (_, index) => {
          const date = `${year}-${pad(monthNumber)}-${pad(index + 1)}`;
          const hasData = knownDates.has(date);
          const value = source.get(date) ?? null;
          const price = values.get(date) ?? null;
          const status = statusByDate.get(date) ?? "Final";
          const label = hasData
            ? `${formatShortDate(date)} · ${scopeLabel} · ${metric === "negative" ? `${value ?? 0} negative node-days` : formatNzdPerMwh(price)} · ${status}`
            : `${formatShortDate(date)} · no published data`;
          return (
            <button
              key={date}
              type="button"
              className={`calendar-heatmap__cell${hasData ? "" : " calendar-heatmap__cell--gap"}`}
              style={{
                background: colorFor(value),
                color: hasData && ratioFor(value) > 0.55 ? "#fff" : undefined,
              }}
              aria-label={label}
              title={label}
              onMouseEnter={() => onHover(label)}
              onFocus={() => onHover(label)}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      <div className="heat-legend">
        <span>{metric === "negative" ? "0" : formatNzdPerMwh(low)}</span>
        <i style={{ background: colorFor(low) }} />
        <i style={{ background: colorFor((low + high) / 2) }} />
        <i style={{ background: colorFor(high) }} />
        <span>{metric === "negative" ? formatCount(high) : formatNzdPerMwh(high)}</span>
        <em>hatched = gap</em>
      </div>
    </div>
  );
}

function PeriodHeatmap({
  rows,
  scopeLabel,
  onHover,
}: {
  rows: Array<{ label: string; values: Array<number | null> }>;
  scopeLabel: string;
  onHover: (text: string) => void;
}) {
  const all = rows.flatMap((row) => finite(row.values));
  if (!all.length) return <p className="history-empty">No trading-period values in this scope.</p>;
  const low = Math.min(...all);
  const high = Math.max(...all);
  const colorFor = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return "var(--paper-deep)";
    const ratio = (value - low) / Math.max(1e-6, high - low);
    if (value < 0) return `rgba(107,76,241,${0.5 + ratio * 0.45})`;
    return `rgba(23,156,138,${0.24 + ratio * 0.72})`;
  };

  return (
    <div
      className="period-heatmap"
      role="img"
      aria-label="Mean price by calendar month and trading period"
      onMouseLeave={() => onHover("")}
      onBlur={() => onHover("")}
    >
      <div className="period-heatmap__head">
        <span>Month</span>
        {Array.from({ length: rows[0]?.values.length ?? 50 }, (_, index) => (
          <span key={index}>{index % 5 === 0 || index === 49 ? index + 1 : ""}</span>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row.label} className="period-heatmap__row">
          <span>{row.label}</span>
          {row.values.map((value, index) => {
            const label = `${row.label} · P${index + 1} · ${scopeLabel} · ${value === null ? "no trading period" : formatNzdPerMwh(value)}`;
            return (
              <button
                key={index}
                type="button"
                style={{ background: colorFor(value) }}
                aria-label={label}
                title={label}
                onMouseEnter={() => onHover(label)}
                onFocus={() => onHover(label)}
              />
            );
          })}
        </div>
      ))}
      <div className="heat-legend">
        <span>{formatNzdPerMwh(low)}</span>
        <i style={{ background: colorFor(low) }} />
        <i style={{ background: colorFor((low + high) / 2) }} />
        <i style={{ background: colorFor(high) }} />
        <span>{formatNzdPerMwh(high)}</span>
        <em>P49–P50 only on 50-period days</em>
      </div>
    </div>
  );
}

export function HistoryPage({ navigate }: { navigate: (route: RouteId) => void }) {
  const { data, loading, freshness, reload } = usePowerWatchData();
  const regional = data.regional;
  const [history, setHistory] = useState<HistoryV1 | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [selectedNodes, setSelectedNodes] = useState<string[]>([]);
  const [nodeQuery, setNodeQuery] = useState("");
  const [granularity, setGranularity] = useState<Granularity>("month");
  const [heatMetric, setHeatMetric] = useState<HeatMetric>("price");
  const [periodScope, setPeriodScope] = useState<PeriodScope>("market");
  const [heatMonth, setHeatMonth] = useState("");
  const [calendarHover, setCalendarHover] = useState("");
  const [periodHover, setPeriodHover] = useState("");
  const [activeGapKey, setActiveGapKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadHistoryData().then((payload) => {
      if (!active) return;
      setHistory(payload);
      setHistoryError(!payload);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!regional || start) return;
    setStart(regional.dates[0]);
    setEnd(regional.dates[regional.dates.length - 1]);
    setHeatMonth(regional.dates[regional.dates.length - 1].slice(0, 7));
  }, [regional, start]);

  useEffect(() => {
    if (start && end && start > end) setEnd(start);
  }, [start, end]);

  useEffect(() => {
    if (!selectedNodes.length && periodScope === "nodes") setPeriodScope("market");
  }, [selectedNodes, periodScope]);

  const nodeMap = useMemo(
    () => new Map((regional?.nodes ?? []).map((node) => [node.code, node])),
    [regional],
  );
  const dateIndex = useMemo(
    () => new Map((regional?.dates ?? []).map((date, index) => [date, index])),
    [regional],
  );
  const negativeBits = useMemo(
    () => new Map((history?.nodes ?? []).map((node) => [node.code, decodeBits(node.negativeBits, history?.dateCount ?? 0)])),
    [history],
  );
  const rangeDates = useMemo(
    () => (regional?.dates ?? []).filter((date) => date >= start && date <= end),
    [regional, start, end],
  );
  const heatMonths = useMemo(() => [...new Set(rangeDates.map(monthKey))].sort(), [rangeDates]);

  useEffect(() => {
    if (heatMonths.length && !heatMonths.includes(heatMonth)) setHeatMonth(heatMonths[heatMonths.length - 1]);
  }, [heatMonths, heatMonth]);

  const series = useMemo<SeriesPoint[]>(() => {
    if (!regional) return [];
    return rangeDates.map((date) => {
      const index = dateIndex.get(date)!;
      let value: number | null;
      if (selectedNodes.length) {
        value = mean(finite(selectedNodes.map((code) => nodeMap.get(code)?.means[index])));
      } else if (history?.marketByDate[index]) {
        value = history.marketByDate[index][1];
      } else {
        value = mean(finite(regional.nodes.map((node) => node.means[index])));
      }
      return { date, value, status: regional.dateStatus[index] ?? "Final" };
    });
  }, [rangeDates, regional, dateIndex, nodeMap, selectedNodes, history]);

  const negativeByDate = useMemo(() => {
    const result = new Map<string, number | null>();
    for (const point of series) {
      const index = dateIndex.get(point.date)!;
      if (selectedNodes.length) {
        const bits = selectedNodes.flatMap((code) => {
          const values = negativeBits.get(code);
          return values ? [values[index] ? 1 : 0] : [];
        });
        result.set(point.date, bits.length ? bits.reduce((total, value) => total + value, 0) : null);
      } else {
        result.set(point.date, history?.marketByDate[index]?.[5] ?? null);
      }
    }
    return result;
  }, [series, dateIndex, selectedNodes, negativeBits, history]);

  const values = useMemo(() => finite(series.map((point) => point.value)), [series]);
  const summary = useMemo(() => {
    const negatives = [...negativeByDate.values()].filter((value): value is number => value !== null);
    const highPoint = series.reduce<SeriesPoint | null>((best, point) => (!best || (point.value ?? -Infinity) > (best.value ?? -Infinity) ? point : best), null);
    const lowPoint = series.reduce<SeriesPoint | null>((best, point) => (!best || (point.value ?? Infinity) < (best.value ?? Infinity) ? point : best), null);
    return {
      mean: mean(values),
      median: median(values),
      p95: quantile(values, 0.95),
      volatility: stdDev(values),
      negativeNodeDays: negatives.reduce((total, value) => total + value, 0),
      highPoint,
      lowPoint,
    };
  }, [values, series, negativeByDate]);

  const granular = useMemo(() => {
    const keyFor = (date: string) => {
      if (granularity === "day") return date;
      if (granularity === "week") return weekKey(date);
      if (granularity === "month") return monthKey(date);
      if (granularity === "season") return seasonKey(date);
      return date.slice(0, 4);
    };
    const rows = aggregateBy(series, keyFor);
    return granularity === "season" ? rows.sort((a, b) => seasonRank(a.label) - seasonRank(b.label)) : rows;
  }, [series, granularity]);

  const patterns = useMemo(() => ({
    month: orderRows(aggregateBy(series, (date) => MONTH_LABELS[Number(date.slice(5, 7)) - 1]), MONTH_LABELS),
    weekday: orderRows(aggregateBy(series, (date) => WEEKDAY_LABELS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7]), WEEKDAY_LABELS),
    season: orderRows(aggregateBy(series, (date) => seasonFromMonth(Number(date.slice(5, 7)) - 1)), SEASON_ORDER),
    year: aggregateBy(series, (date) => date.slice(0, 4)),
  }), [series]);

  const yearOverYear = useMemo(() => {
    const byYear = new Map<string, Map<number, number[]>>();
    for (const point of series) {
      if (point.value === null || !Number.isFinite(point.value)) continue;
      const year = point.date.slice(0, 4);
      const month = Number(point.date.slice(5, 7)) - 1;
      const byMonth = byYear.get(year) ?? new Map<number, number[]>();
      byMonth.set(month, [...(byMonth.get(month) ?? []), point.value]);
      byYear.set(year, byMonth);
    }
    const years = [...byYear.keys()].sort();
    const monthsFor = (year: string) => new Set(byYear.get(year)?.keys() ?? []);
    let bestYears: string[] = [];
    let bestMonths: number[] = [];
    const consider = (candidate: string[]) => {
      const [first, ...rest] = candidate;
      const common = [...monthsFor(first)]
        .filter((month) => rest.every((year) => monthsFor(year).has(month)))
        .sort((a, b) => a - b);
      if (
        common.length >= 6 &&
        (common.length > bestMonths.length ||
          (common.length === bestMonths.length && candidate.length > bestYears.length))
      ) {
        bestYears = candidate;
        bestMonths = common;
      }
    };
    for (let first = 0; first < years.length; first += 1) {
      for (let second = first + 1; second < years.length; second += 1) {
        consider([years[first], years[second]]);
        for (let third = second + 1; third < years.length; third += 1) {
          consider([years[first], years[second], years[third]]);
        }
      }
    }
    if (!bestYears.length) return { lines: [] as LineSeries[], months: [] as number[], years: [] as string[] };
    return {
      years: bestYears,
      months: bestMonths,
      lines: bestYears.map((year, index) => ({
        label: year,
        color: LINE_COLORS[index],
        points: bestMonths.map((month) => ({
          label: MONTH_LABELS[month],
          value: mean(byYear.get(year)?.get(month) ?? []),
        })),
      })),
    };
  }, [series]);

  const distribution = useMemo(() => {
    if (!values.length) return { bins: [] as number[], minimum: 0, maximum: 0, duration: [] as LinePoint[] };
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const size = (maximum - minimum) / 12 || 1;
    const bins = Array.from({ length: 12 }, () => 0);
    for (const value of values) bins[Math.min(11, Math.floor((value - minimum) / size))] += 1;
    const sorted = [...values].sort((a, b) => b - a);
    const duration = Array.from({ length: 60 }, (_, index) => ({
      label: `${Math.round((index / 59) * 100)}%`,
      value: sorted[Math.min(sorted.length - 1, Math.floor((index / 59) * (sorted.length - 1)))],
    }));
    return { bins, minimum, maximum, duration };
  }, [values]);

  const volatility = useMemo<LinePoint[]>(() => series.map((point, index) => {
    const window = series.slice(Math.max(0, index - 29), index + 1).map((item) => item.value);
    return { label: point.date, value: stdDev(finite(window)) };
  }), [series]);

  const nodeComparison = useMemo(() => selectedNodes.map((code) => {
    const node = nodeMap.get(code);
    const nodeValues = finite(rangeDates.map((date) => node?.means[dateIndex.get(date)!]));
    const bits = negativeBits.get(code);
    return {
      code,
      label: node?.label ?? code,
      mean: mean(nodeValues),
      p95: quantile(nodeValues, 0.95),
      volatility: stdDev(nodeValues),
      negativeDays: bits ? rangeDates.reduce((total, date) => total + (bits[dateIndex.get(date)!] ? 1 : 0), 0) : null,
    };
  }), [selectedNodes, nodeMap, rangeDates, dateIndex, negativeBits]);

  const periodRows = useMemo(() => {
    if (!history) return [];
    return MONTH_LABELS.map((label, month) => ({
      label,
      values: Array.from({ length: history.periodCount }, (_, period) => {
        if (periodScope === "nodes") {
          return mean(finite(selectedNodes.flatMap((code) => {
            const profile = history.nodes.find((item) => item.code === code)?.periodProfile;
            return profile ? [profile[month * history.periodCount + period]] : [];
          })));
        }
        return mean(finite(rangeDates
          .filter((date) => Number(date.slice(5, 7)) - 1 === month)
          .map((date) => history.marketPeriodByDate[dateIndex.get(date)!]?.[period])));
      }),
    }));
  }, [history, selectedNodes, rangeDates, dateIndex, periodScope]);

  const anomaliesInRange = useMemo(
    () => (data.anomalies?.events ?? [])
      .filter((event) => event.end >= start && event.start <= end)
      .filter((event) => !selectedNodes.length || selectedNodes.includes(event.node))
      .sort((a, b) => b.severity - a.severity || b.peakDate.localeCompare(a.peakDate))
      .slice(0, 4),
    [data.anomalies, start, end, selectedNodes],
  );

  const calendarValues = useMemo(() => new Map(series.map((point) => [point.date, point.value])), [series]);
  const statusByDate = useMemo(() => new Map(series.map((point) => [point.date, point.status])), [series]);
  const knownDates = useMemo(() => new Set(rangeDates), [rangeDates]);
  const maxBin = Math.max(1, ...distribution.bins);
  const coverage = data.manifest?.coverage;
  const quality = data.quality;
  const months = data.coverage?.months ?? [];
  const monthKeysAll = useMemo(() => {
    if (!coverage) return [];
    const keys: string[] = [];
    const [year, month] = coverage.requestedStart.slice(0, 7).split("-").map(Number);
    const [endYear, endMonth] = coverage.requestedEnd.slice(0, 7).split("-").map(Number);
    let currentYear = year;
    let currentMonth = month;
    while (currentYear < endYear || (currentYear === endYear && currentMonth <= endMonth)) {
      keys.push(`${currentYear}-${pad(currentMonth)}`);
      currentMonth += 1;
      if (currentMonth === 13) { currentYear += 1; currentMonth = 1; }
    }
    return keys;
  }, [coverage]);
  const covered = new Set(months.filter((month) => month.status === "ok").map((month) => month.start.slice(0, 7)));
  const interim = new Set(months.filter((month) => month.status === "interim").map((month) => month.start.slice(0, 7)));
  const gapForMonth = (key: string) => (data.coverage?.gaps ?? []).find((gap) => key >= gap.start.slice(0, 7) && key <= gap.end.slice(0, 7));
  const activeGap = activeGapKey ? gapForMonth(activeGapKey) : undefined;
  const scopeLabel = selectedNodes.length ? selectedNodes.map((code) => nodeMap.get(code)?.label ?? code).join(" + ") : "market aggregate";
  const yoyNote = yearOverYear.lines.length
    ? `${yearOverYear.months.length} shared months · ${yearOverYear.years.join(" vs ")}`
    : "At least two years with six shared months are needed";

  if (loading && !regional) {
    return <StatePanel tone="loading" title="Reading history" message="Loading full nodal price history…" />;
  }
  if (freshness === "error" || !regional || !coverage || !quality) {
    return (
      <StatePanel
        tone="error"
        title="Historical data unavailable"
        message={data.errors.join(" · ") || "Coverage or quality payload is missing."}
        action={<button className="button button--ghost" type="button" onClick={reload}>Retry</button>}
      />
    );
  }

  function addNode(code: string) {
    if (!code || selectedNodes.includes(code) || selectedNodes.length >= 4) return;
    setSelectedNodes([...selectedNodes, code]);
    setNodeQuery("");
  }

  function moveHeatMonth(delta: number) {
    const index = heatMonths.indexOf(heatMonth);
    const next = index < 0 ? heatMonths.length - 1 : Math.min(heatMonths.length - 1, Math.max(0, index + delta));
    if (heatMonths[next]) setHeatMonth(heatMonths[next]);
  }

  function exportDaily() {
    const rows: Array<Array<string | number | null>> = [["date", "status", "node", "label", "dailyMeanNzdPerMwh", "negativeNodeDays"]];
    if (!selectedNodes.length) {
      for (const point of series) rows.push([point.date, point.status, "MARKET", "Market aggregate", point.value, negativeByDate.get(point.date) ?? null]);
    } else {
      for (const date of rangeDates) {
        const index = dateIndex.get(date)!;
        for (const code of selectedNodes) {
          const node = nodeMap.get(code);
          rows.push([date, regional?.dateStatus[index] ?? "Final", code, node?.label ?? code, node?.means[index] ?? null, negativeBits.get(code)?.[index] ? 1 : 0]);
        }
      }
    }
    downloadCsv("powerwatch-history-daily.csv", rows);
  }

  function exportSummary() {
    downloadCsv("powerwatch-history-summary.csv", [
      ["metric", "value"],
      ["start", start],
      ["end", end],
      ["scope", scopeLabel],
      ["meanDailyPriceNzdPerMwh", summary.mean],
      ["medianDailyPriceNzdPerMwh", summary.median],
      ["p95DailyPriceNzdPerMwh", summary.p95],
      ["volatilityStdDevNzdPerMwh", summary.volatility],
      ["negativeNodeDays", summary.negativeNodeDays],
      [],
      ["bucket", "meanDailyPriceNzdPerMwh"],
      ...granular.map((point) => [point.label, point.value]),
    ]);
  }

  return (
    <div className="page page--history-dashboard">
      <header className="module-header history-header">
        <div className="shell module-header__inner">
          <div>
            <p className="eyebrow">Market Intelligence</p>
            <h1>Historical Analytics</h1>
            <p>Trends, seasonality and historical events across every priced node.</p>
          </div>
          <span className="module-header__badge">{formatCount(coverage.finalDays)} final days · {formatCount(regional.nodeCount)} nodes</span>
        </div>
      </header>

      <div className="shell page__body">
        {freshness === "stale" ? <StatePanel tone="stale" title="Static snapshot" message="Check Data & Methodology for the current data version." /> : null}
        {historyError ? (
          <StatePanel
            tone="stale"
            title="Period analytics unavailable"
            message="history.json could not be loaded; daily series, heatmaps and exports still work."
            action={<button className="button button--ghost" type="button" onClick={() => { resetHistoryData(); window.location.reload(); }}>Retry</button>}
          />
        ) : null}

        <section className="history-commandbar" aria-label="Exploration controls">
          <div className="history-commandbar__row">
            <label>From<input type="date" value={start} min={regional.dates[0]} max={end} onChange={(event) => setStart(event.target.value)} /></label>
            <label>To<input type="date" value={end} min={start} max={regional.dates[regional.dates.length - 1]} onChange={(event) => setEnd(event.target.value)} /></label>
            <div className="history-presets" role="group" aria-label="Quick date ranges">
              {[90, 365, 9999].map((days, index) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    setStart(days === 9999 ? regional.dates[0] : shiftDays(regional.dates[regional.dates.length - 1], days - 1));
                    setEnd(regional.dates[regional.dates.length - 1]);
                  }}
                >
                  {["90D", "1Y", "All"][index]}
                </button>
              ))}
            </div>
            <label className="history-commandbar__node">Node
              <select value="" aria-label="Add node to comparison" onChange={(event) => addNode(event.target.value)} disabled={selectedNodes.length >= 4}>
                <option value="">{selectedNodes.length >= 4 ? "Comparison full" : "Add a node"}</option>
                {regional.nodes
                  .filter((node) => `${node.label} ${node.code}`.toLowerCase().includes(nodeQuery.toLowerCase()))
                  .map((node) => <option key={node.code} value={node.code}>{node.label} · {node.code}</option>)}
              </select>
            </label>
            <label className="history-commandbar__search">Search<input type="search" value={nodeQuery} aria-label="Search historical nodes" placeholder="Label or code" onChange={(event) => setNodeQuery(event.target.value)} /></label>
            <div className="history-commandbar__actions">
              <button type="button" onClick={exportDaily}>Export daily CSV</button>
              <button type="button" onClick={exportSummary}>Export summary CSV</button>
            </div>
          </div>
          <div className="history-commandbar__selection">
            <button type="button" className={selectedNodes.length === 0 ? "is-active" : ""} onClick={() => setSelectedNodes([])}>Market aggregate</button>
            {selectedNodes.map((code) => (
              <button key={code} type="button" className="is-active" onClick={() => setSelectedNodes(selectedNodes.filter((item) => item !== code))}>
                {nodeMap.get(code)?.label ?? code} · {code} ×
              </button>
            ))}
            <Scope>{formatShortDate(start)} → {formatShortDate(end)}</Scope>
          </div>
          <div className="history-coverage">
            <strong>Coverage spine</strong>
            <div className="coverage-strip" role="img" aria-label={`Monthly coverage from ${coverage.requestedStart} to ${coverage.requestedEnd}`}>
              {monthKeysAll.map((key) => {
                const tone = covered.has(key) ? "ok" : interim.has(key) ? "interim" : "gap";
                const gap = tone === "gap" ? gapForMonth(key) : undefined;
                if (!gap) return <span key={key} className={`coverage-strip__tick coverage-strip__tick--${tone}`} title={`${formatMonth(key)} · ${tone}`} />;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`coverage-strip__tick coverage-strip__tick--${tone}`}
                    aria-label={`Data gap: ${formatMonth(key)}`}
                    onMouseEnter={() => setActiveGapKey(key)}
                    onMouseLeave={() => setActiveGapKey(null)}
                    onFocus={() => setActiveGapKey(key)}
                    onBlur={() => setActiveGapKey(null)}
                  />
                );
              })}
            </div>
            <span>{formatCount(coverage.gapDays)} gap days · {formatCount(quality.totals.rows)} rows</span>
          </div>
          {activeGap ? (
            <div className="coverage-tooltip" role="status" aria-live="polite">
              <strong>{formatMonth(activeGap.start)} → {formatMonth(activeGap.end)}</strong>
              <span>{formatCount(activeGap.days)} missing days</span>
              <p>{activeGap.reason}</p>
            </div>
          ) : null}
        </section>

        <div className="history-ribbon" aria-label="Current selection summary">
          <div><span>Mean daily price</span><strong>{formatNzdPerMwh(summary.mean)}</strong><small>Mean of selected daily means</small></div>
          <div><span>Median day</span><strong>{formatNzdPerMwh(summary.median)}</strong><small>50th percentile of daily means</small></div>
          <div><span>P95 day</span><strong>{formatNzdPerMwh(summary.p95)}</strong><small>Upper-tail daily mean</small></div>
          <div><span>30-day volatility</span><strong>{formatNzdPerMwh(summary.volatility)}</strong><small>Sample std dev of daily means</small></div>
          <div><span>Negative node-days</span><strong>{formatCount(summary.negativeNodeDays)}</strong><small>Daily minimum below NZ$0</small></div>
        </div>

        <section className="history-visual-strip">
          <div className="viz-tile viz-tile--blue">
            <div><span>Market mean</span><strong>{formatNzdPerMwh(summary.mean)}</strong><small>last 90 published days</small></div>
            <Sparkline values={series.slice(-90).map((point) => point.value)} color="#3b82f6" width={210} height={46} label="Market mean recent trend" />
          </div>
          <div className="viz-tile viz-tile--purple">
            <div><span>Cross-node dispersion</span><strong>{formatNzdPerMwh(history?.marketByDate.at(-1)?.[7] ?? null)}</strong><small>market-wide daily σ</small></div>
            <Sparkline values={(history?.marketByDate ?? []).slice(-90).map((row) => row[7] ?? null)} color="#6b4cf1" width={210} height={46} label="Cross-node standard deviation recent trend" />
          </div>
          <div className="viz-tile viz-tile--green">
            <div><span>Data coverage</span><strong>{formatCount(coverage.finalDays + coverage.interimDays + coverage.gapDays)}</strong><small>days in requested window</small></div>
            <DonutChart
              centerLabel="Days"
              size={116}
              thickness={13}
              segments={[
                { label: "Final", value: coverage.finalDays, color: "#16a34a" },
                { label: "Interim", value: coverage.interimDays, color: "#3b82f6" },
                { label: "Gap", value: coverage.gapDays, color: "#f97316" },
              ]}
            />
          </div>
        </section>

        <div className="history-grid history-grid--trend">
          <HistoryCard
            title="Long-term trend"
            note={`Mean of daily means per ${granularity.toLowerCase()} bucket · ${scopeLabel}`}
            actions={
              <div className="history-segmented" role="group" aria-label="Trend granularity">
                {GRANULARITIES.map((item) => (
                  <button key={item.id} type="button" aria-pressed={granularity === item.id} onClick={() => setGranularity(item.id)}>{item.label}</button>
                ))}
              </div>
            }
          >
            <MultiLineChart
              lines={[{ label: scopeLabel, color: LINE_COLORS[0], points: granular.map((point) => ({ label: point.label, value: point.value })) }]}
              ariaLabel={`Historical price trend by ${granularity}`}
            />
          </HistoryCard>
        </div>

        <div className="history-grid history-grid--patterns">
          <HistoryCard title="Seasonality" note="Mean daily price by calendar bucket in the current range and selection.">
            <div className="history-pattern-grid">
              <PatternBars title="Month" rows={patterns.month} valueFormatter={formatNzd} />
              <PatternBars title="Weekday" rows={patterns.weekday} color="#179c8a" valueFormatter={formatNzd} />
              <PatternBars title="Season" rows={patterns.season} color="#d4941b" valueFormatter={formatNzd} />
            </div>
          </HistoryCard>
          <HistoryCard title="Year over year" note={yoyNote}>
            <MultiLineChart lines={yearOverYear.lines} ariaLabel="Year over year monthly price comparison" />
          </HistoryCard>
        </div>

        <div className="history-grid history-grid--shape">
          {selectedNodes.length ? (
            <HistoryCard title="Node comparison" note={`${selectedNodes.length} selected nodes · current range`}>
              <div className="history-node-compare">
                {nodeComparison.map((node) => (
                  <div key={node.code}>
                    <strong>{node.label} <small>{node.code}</small></strong>
                    <span>{formatNzdPerMwh(node.mean)} mean</span>
                    <span>{formatNzdPerMwh(node.p95)} p95</span>
                    <span>{formatNzdPerMwh(node.volatility)} volatility</span>
                    <span>{node.negativeDays === null ? "—" : formatCount(node.negativeDays)} negative days</span>
                  </div>
                ))}
              </div>
            </HistoryCard>
          ) : null}
          <HistoryCard title="Price shape" note={`Daily means in 12 equal bins · ${formatCount(values.length)} values · ${scopeLabel}`}>
            <div className="history-shape">
              <div className="history-histogram-wrap">
                <div className="history-histogram__scale">peak {formatCount(maxBin)} days</div>
                <div className="history-histogram" role="img" aria-label="Histogram of daily mean prices">
                  {distribution.bins.map((count, index) => (
                    <i key={index} style={{ height: `${Math.max(4, (count / maxBin) * 100)}%` }} title={`${count} days`} />
                  ))}
                </div>
                <div className="history-histogram__axis">
                  <span>{formatNzd(distribution.minimum)}</span>
                  <span>{formatNzd((distribution.minimum + distribution.maximum) / 2)}</span>
                  <span>{formatNzd(distribution.maximum)}</span>
                </div>
              </div>
              <MultiLineChart
                lines={[{ label: "At or above", color: LINE_COLORS[2], points: distribution.duration }]}
                ariaLabel="Price duration curve"
                valueFormatter={(value) => `${value.toFixed(0)}% of days`}
                axisFormatter={(value) => `${Math.round(value)}%`}
                unit="share of days"
              />
            </div>
          </HistoryCard>
          <HistoryCard title="Volatility" note="30-day rolling sample standard deviation of the selected daily series.">
            <MultiLineChart lines={[{ label: "Rolling std dev", color: LINE_COLORS[3], points: volatility }]} ariaLabel="Rolling price volatility" />
          </HistoryCard>
        </div>

        <div className="history-grid history-grid--heatmaps">
          <HistoryCard
            title="Calendar heatmap"
            note="Each cell is a published trading day in the selected range; gaps stay blank."
            actions={
              <div className="history-heatmap-tools">
                <select value={heatMetric} aria-label="Calendar heatmap metric" onChange={(event) => setHeatMetric(event.target.value as HeatMetric)}>
                  <option value="price">Mean price</option>
                  <option value="negative">Negative node-days</option>
                </select>
                <button type="button" aria-label="Previous month" disabled={heatMonths.indexOf(heatMonth) <= 0} onClick={() => moveHeatMonth(-1)}>←</button>
                <strong>{formatMonth(heatMonth)}</strong>
                <button type="button" aria-label="Next month" disabled={heatMonths.indexOf(heatMonth) >= heatMonths.length - 1} onClick={() => moveHeatMonth(1)}>→</button>
              </div>
            }
          >
            <CalendarHeatmap
              month={heatMonth}
              values={calendarValues}
              negativeValues={negativeByDate}
              statusByDate={statusByDate}
              knownDates={knownDates}
              metric={heatMetric}
              scopeLabel={scopeLabel}
              onHover={setCalendarHover}
            />
            <p className="history-readout" role="status" aria-live="polite">{calendarHover || "Hover a day for its published value."}</p>
          </HistoryCard>
          <HistoryCard
            title="Time-of-day heatmap"
            note={periodScope === "nodes" ? "Selected nodes · all-history month-by-period profile" : "Market aggregate · exact selected range"}
            actions={
              <div className="history-segmented" role="group" aria-label="Period heatmap scope">
                <button type="button" aria-pressed={periodScope === "market"} onClick={() => setPeriodScope("market")}>Range market</button>
                <button type="button" aria-pressed={periodScope === "nodes"} disabled={!selectedNodes.length} onClick={() => setPeriodScope("nodes")}>Node profile</button>
              </div>
            }
          >
            <PeriodHeatmap rows={periodRows} scopeLabel={periodScope === "nodes" ? "all-history node profile" : "selected range market"} onHover={setPeriodHover} />
            <p className="history-readout" role="status" aria-live="polite">{periodHover || "Hover a cell for its mean price."}</p>
          </HistoryCard>
        </div>

        <div className="history-grid history-grid--context">
          <HistoryCard title="Historical extremes & negatives" note="High/low daily means and negative node-day frequency in the current selection.">
            <div className="history-extremes">
              {summary.highPoint ? <div><span>High</span><strong>{formatNzdPerMwh(summary.highPoint.value)}</strong><small>{formatShortDate(summary.highPoint.date)}</small></div> : null}
              {summary.lowPoint ? <div><span>Low</span><strong>{formatNzdPerMwh(summary.lowPoint.value)}</strong><small>{formatShortDate(summary.lowPoint.date)}</small></div> : null}
            </div>
            <div className="history-negative">
              <strong>Negative-price frequency</strong>
              {nodeComparison.filter((node) => node.negativeDays !== null).sort((a, b) => (b.negativeDays ?? 0) - (a.negativeDays ?? 0)).slice(0, 5).map((node) => (
                <div key={node.code}><span>{node.label}</span><i style={{ width: `${Math.min(100, ((node.negativeDays ?? 0) / Math.max(1, rangeDates.length)) * 100)}%` }} /><strong>{formatCount(node.negativeDays)}</strong></div>
              ))}
            </div>
          </HistoryCard>
          <HistoryCard title="Anomaly lens" note="M5 events inside this range and node selection.">
            {anomaliesInRange.length ? (
              <ul className="history-anomalies">
                {anomaliesInRange.map((event) => (
                  <li key={event.id}>
                    <button type="button" onClick={() => navigate("anomalies")}>
                      <span>{event.label} · {event.node}</span>
                      <small>{formatShortDate(event.peakDate)} · severity {event.severity}/100</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="history-empty">No anomaly events match this range and selection.</p>}
            <button className="button button--ghost" type="button" onClick={() => navigate("anomalies")}>Open anomaly dashboard</button>
          </HistoryCard>
        </div>
      </div>
    </div>
  );
}
