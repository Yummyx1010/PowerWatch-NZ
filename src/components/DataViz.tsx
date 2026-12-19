import { useMemo, useState } from "react";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function Sparkline({
  values,
  color = "#6b4cf1",
  width = 120,
  height = 34,
  label = "Trend",
}: {
  values: Array<number | null | undefined>;
  color?: string;
  width?: number;
  height?: number;
  label?: string;
}) {
  const segments = useMemo(() => {
    const finite = values.filter((value): value is number => value !== null && value !== undefined && Number.isFinite(value));
    if (!finite.length) return [];
    const min = Math.min(...finite);
    const max = Math.max(...finite);
    const span = max - min || 1;
    const current: Array<[number, number]> = [];
    const output: Array<Array<[number, number]>> = [];
    values.forEach((value, index) => {
      if (value === null || value === undefined || !Number.isFinite(value)) {
        if (current.length > 1) output.push([...current]);
        current.length = 0;
        return;
      }
      const x = (index / Math.max(1, values.length - 1)) * (width - 4) + 2;
      const y = height - 3 - ((value - min) / span) * (height - 8);
      current.push([x, y]);
    });
    if (current.length > 1) output.push(current);
    return output;
  }, [values, width, height]);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {segments.map((segment, index) => (
        <polyline
          key={index}
          points={segment.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function DonutChart({
  segments,
  centerLabel = "Total",
  centerValue,
  size = 132,
  thickness = 15,
}: {
  segments: DonutSegment[];
  centerLabel?: string;
  centerValue?: string;
  size?: number;
  thickness?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const activeSegment = active === null ? null : segments[active];

  return (
    <div className="donut-viz">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${centerLabel} donut chart`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef0f3" strokeWidth={thickness} />
        {segments.map((segment, index) => {
          const length = total ? (Math.max(0, segment.value) / total) * circumference : 0;
          const dash = `${Math.max(0, length - 2)} ${Math.max(0, circumference - length + 2)}`;
          const currentOffset = -offset;
          offset += length;
          return (
            <circle
              key={segment.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth={active === index ? thickness + 2 : thickness}
              strokeDasharray={dash}
              strokeDashoffset={currentOffset}
              strokeLinecap="round"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              opacity={active === null || active === index ? 1 : 0.4}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
            >
              <title>{`${segment.label}: ${segment.value}`}</title>
            </circle>
          );
        })}
        <text x="50%" y="47%" textAnchor="middle" className="donut-viz__label">{activeSegment?.label ?? centerLabel}</text>
        <text x="50%" y="59%" textAnchor="middle" className="donut-viz__value">{activeSegment ? activeSegment.value : centerValue ?? total}</text>
      </svg>
      <div className="donut-viz__legend">
        {segments.map((segment, index) => (
          <button
            key={segment.label}
            type="button"
            className={active === index ? "is-active" : ""}
            onMouseEnter={() => setActive(index)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
          >
            <i style={{ background: segment.color }} /><span>{segment.label}</span><b>{segment.value}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

export function RadialGauge({
  value,
  label,
  target,
  color = "#6b4cf1",
  size = 112,
}: {
  value: number;
  label: string;
  target?: number;
  color?: string;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(1, value));
  const percent = clamped * 100;
  const display = percent < 10 && Math.abs(percent - Math.round(percent)) > 0.01 ? percent.toFixed(1) : String(Math.round(percent));
  const radius = (size - 14) / 2;
  const circumference = 2 * Math.PI * radius;
  const length = circumference * clamped;
  return (
    <div className="radial-gauge">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${(clamped * 100).toFixed(1)} percent`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef0f3" strokeWidth="10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${length} ${circumference - length}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        {target !== undefined ? (
          <circle
            cx={size / 2 + radius * Math.cos(target * Math.PI * 2 - Math.PI / 2)}
            cy={size / 2 + radius * Math.sin(target * Math.PI * 2 - Math.PI / 2)}
            r="3"
            fill="#111827"
          />
        ) : null}
        <text x="50%" y="53%" textAnchor="middle" className="radial-gauge__value">{display}%</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export interface BubblePoint {
  x: number;
  y: number;
  size: number;
  label: string;
  color: string;
  detail?: string;
}

export function BubbleChart({
  points,
  xLabel,
  yLabel,
  colorLabel,
  width = 600,
  height = 300,
}: {
  points: BubblePoint[];
  xLabel: string;
  yLabel: string;
  colorLabel?: string;
  width?: number;
  height?: number;
}) {
  const [active, setActive] = useState<BubblePoint | null>(null);
  const padding = { left: 52, right: 18, top: 18, bottom: 42 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const maxSize = Math.max(1, ...points.map((point) => point.size));
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const xFor = (value: number) => padding.left + ((value - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const yFor = (value: number) => padding.top + (1 - (value - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;
  const activePoint = active ? points.find((point) => point.label === active.label) : null;

  return (
    <div className="bubble-viz">
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${yLabel} versus ${xLabel} bubble chart`} onMouseLeave={() => setActive(null)}>
        {[0, 0.5, 1].map((ratio) => {
          const y = padding.top + plotH * ratio;
          const x = padding.left + plotW * ratio;
          return (
            <g key={ratio}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="bubble-viz__grid" />
              <line x1={x} x2={x} y1={padding.top} y2={height - padding.bottom} className="bubble-viz__grid" />
              <text x={padding.left - 8} y={y + 4} textAnchor="end" className="bubble-viz__axis">{(yMax - (yMax - yMin) * ratio).toFixed(1)}</text>
              <text x={x} y={height - 18} textAnchor={ratio === 0 ? "start" : ratio === 1 ? "end" : "middle"} className="bubble-viz__axis">{(xMin + (xMax - xMin) * ratio).toFixed(1)}</text>
            </g>
          );
        })}
        <text x={width / 2} y={height - 2} textAnchor="middle" className="bubble-viz__axis">{xLabel}</text>
        <text x={12} y={height / 2} textAnchor="middle" transform={`rotate(-90 12 ${height / 2})`} className="bubble-viz__axis">{yLabel}</text>
        {points.map((point) => {
          const radius = 4 + Math.sqrt(Math.max(0, point.size) / maxSize) * 13;
          return (
            <circle
              key={point.label}
              cx={xFor(point.x)}
              cy={yFor(point.y)}
              r={radius}
              fill={point.color}
              opacity={!active || active.label === point.label ? 0.76 : 0.24}
              stroke={active?.label === point.label ? "#111827" : "#fff"}
              strokeWidth={active?.label === point.label ? 2 : 1}
              className="bubble-viz__point"
              onMouseEnter={() => setActive(point)}
              onFocus={() => setActive(point)}
              tabIndex={0}
            >
              <title>{`${point.label}: ${point.detail ?? `${point.x.toFixed(1)}, ${point.y.toFixed(1)}`}`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="bubble-viz__readout" role="status">
        {activePoint ? <><strong>{activePoint.label}</strong><span>{activePoint.detail ?? `${activePoint.x.toFixed(1)} · ${activePoint.y.toFixed(1)}`}</span></> : <span>{colorLabel ?? "Hover a bubble to inspect a node"}</span>}
      </div>
    </div>
  );
}

export interface HeatRow {
  label: string;
  cells: Array<{ value: number | null; label: string }>;
}

export function MiniHeatmap({ rows, columns, label = "Heatmap" }: { rows: HeatRow[]; columns?: string[]; label?: string }) {
  const all = rows.flatMap((row) => row.cells.map((cell) => cell.value)).filter((value): value is number => value !== null && Number.isFinite(value));
  const min = all.length ? Math.min(...all) : 0;
  const max = all.length ? Math.max(...all) : 1;
  const colorFor = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return "#f1f3f5";
    const ratio = (value - min) / Math.max(1e-6, max - min);
    return `rgba(107, 76, 241, ${0.14 + ratio * 0.78})`;
  };
  return (
    <div className="mini-heatmap" role="img" aria-label={label}>
      {columns ? <div className="mini-heatmap__columns"><span />{columns.map((column) => <span key={column}>{column}</span>)}</div> : null}
      {rows.map((row) => (
        <div key={row.label} className="mini-heatmap__row">
          <span>{row.label}</span>
          {row.cells.map((cell, index) => (
            <button
              key={`${row.label}-${index}`}
              type="button"
              style={{ background: colorFor(cell.value) }}
              title={cell.label}
              aria-label={cell.label}
              onFocus={(event) => event.currentTarget.setAttribute("data-active", "true")}
              onBlur={(event) => event.currentTarget.removeAttribute("data-active")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
