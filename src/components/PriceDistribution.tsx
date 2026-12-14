import { useMemo, useState } from "react";
import type { RegionalNode } from "../lib/data";
import { colorForPrice } from "../lib/nodeColors";
import { formatCount, formatNzd } from "../lib/format";

const VIEW_W = 600;
const VIEW_H = 240;
const LEFT = 42;
const RIGHT = 12;
const TOP = 18;
const BOTTOM = 34;
const BINS = 12;

interface PriceDistributionProps {
  nodes: RegionalNode[];
  onSelectBin: (codes: string[]) => void;
}

export function PriceDistribution({ nodes, onSelectBin }: PriceDistributionProps) {
  const [hovered, setHovered] = useState<number | null>(null);

  const distribution = useMemo(() => {
    const priced = nodes.filter((node) => node.latest !== null);
    const values = priced.map((node) => node.latest as number);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    const span = max - min || 1;
    const bins = Array.from({ length: BINS }, (_, index) => ({
      index,
      min: min + (span * index) / BINS,
      max: min + (span * (index + 1)) / BINS,
      nodes: [] as RegionalNode[],
    }));
    priced.forEach((node) => {
      const value = node.latest as number;
      const index = Math.min(BINS - 1, Math.max(0, Math.floor(((value - min) / span) * BINS)));
      bins[index].nodes.push(node);
    });
    return { bins, min, max, span };
  }, [nodes]);

  const maxCount = Math.max(1, ...distribution.bins.map((bin) => bin.nodes.length));
  const plotW = VIEW_W - LEFT - RIGHT;
  const plotH = VIEW_H - TOP - BOTTOM;
  const barW = plotW / BINS - 5;
  const yFor = (count: number) => TOP + plotH - (count / maxCount) * (plotH - 8);
  const active = hovered === null ? null : distribution.bins[hovered];

  const selectBin = (index: number) => {
    onSelectBin(distribution.bins[index].nodes.map((node) => node.code));
  };

  return (
    <section className="price-distribution" aria-label="Latest price distribution">
      <div className="price-distribution__chart">
        <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="Histogram of latest node prices grouped into twelve price bins">
          {[0, 0.5, 1].map((ratio) => {
            const y = TOP + plotH * ratio;
            return (
              <g key={ratio}>
                <line x1={LEFT} x2={VIEW_W - RIGHT} y1={y} y2={y} className="price-distribution__grid" />
                <text x={LEFT - 8} y={y + 4} textAnchor="end" className="price-distribution__axis">{formatCount(Math.round(maxCount * (1 - ratio)))}</text>
              </g>
            );
          })}
          {distribution.bins.map((bin) => {
            const height = Math.max(2, TOP + plotH - yFor(bin.nodes.length));
            const x = LEFT + bin.index * (plotW / BINS) + 2.5;
            const color = colorForPrice((bin.min + bin.max) / 2, distribution.min, distribution.max);
            return (
              <g key={bin.index}>
                <rect
                  x={x}
                  y={yFor(bin.nodes.length)}
                  width={barW}
                  height={height}
                  rx={5}
                  fill={color}
                  opacity={hovered === null || hovered === bin.index ? 0.95 : 0.42}
                  className="price-distribution__bar"
                  role="button"
                  tabIndex={0}
                  aria-label={`${formatNzd(bin.min)} to ${formatNzd(bin.max)}, ${bin.nodes.length} nodes`}
                  onMouseEnter={() => setHovered(bin.index)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(bin.index)}
                  onBlur={() => setHovered(null)}
                  onClick={() => selectBin(bin.index)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      selectBin(bin.index);
                    }
                  }}
                />
              </g>
            );
          })}
          {[0, 0.5, 1].map((ratio) => (
            <text key={ratio} x={LEFT + plotW * ratio} y={VIEW_H - 10} textAnchor={ratio === 0 ? "start" : ratio === 1 ? "end" : "middle"} className="price-distribution__axis">
              {formatNzd(distribution.min + distribution.span * ratio)}
            </text>
          ))}
        </svg>
      </div>
      <div className="price-distribution__foot" role="status">
        {active ? (
          <>
            <strong>{formatNzd(active.min)} – {formatNzd(active.max)}</strong>
            <span>{formatCount(active.nodes.length)} nodes · click to select</span>
          </>
        ) : (
          <span>Hover a bar for its price range; click to select all nodes in the bin.</span>
        )}
      </div>
    </section>
  );
}
