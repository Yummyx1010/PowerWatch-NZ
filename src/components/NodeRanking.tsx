import { useState } from "react";
import type { RegionalNode } from "../lib/data";
import { formatNzd } from "../lib/format";
import { FloatingTooltip } from "./FloatingTooltip";
import { Sparkline } from "./DataViz";

interface NodeRankingProps {
  nodes: RegionalNode[];
  selectedCodes: string[];
  onToggleNode: (code: string) => void;
  limit?: number;
}

interface HoverState {
  node: RegionalNode;
  x: number;
  y: number;
}

export function NodeRanking({ nodes, selectedCodes, onToggleNode, limit = 8 }: NodeRankingProps) {
  const [hovered, setHovered] = useState<HoverState | null>(null);
  const ranked = [...nodes]
    .filter((node) => node.latest !== null)
    .sort((a, b) => (b.latest ?? 0) - (a.latest ?? 0))
    .slice(0, limit);
  const max = Math.max(1, ...ranked.map((node) => node.latest ?? 0));

  return (
    <div className="node-ranking">
      <div className="node-ranking__rows">
        {ranked.map((node) => {
          const selected = selectedCodes.includes(node.code);
          const width = Math.max(4, ((node.latest ?? 0) / max) * 100);
          return (
            <button
              key={node.code}
              type="button"
              className={`node-ranking__row${selected ? " is-selected" : ""}`}
              onClick={() => onToggleNode(node.code)}
              onMouseEnter={(event) => setHovered({ node, x: event.clientX, y: event.clientY })}
              onMouseMove={(event) => setHovered({ node, x: event.clientX, y: event.clientY })}
              onMouseLeave={() => setHovered(null)}
              onFocus={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                setHovered({ node, x: box.right - 120, y: box.top });
              }}
              onBlur={() => setHovered(null)}
            >
              <span className="node-ranking__label"><span>{node.label}</span><Sparkline values={node.means.slice(-20)} width={62} height={16} color={selected ? "#0a5fbd" : "#94a3b8"} label={`${node.label} recent prices`} /></span>
              <span className="node-ranking__bar"><i style={{ width: `${width}%` }} /></span>
              <strong>{formatNzd(node.latest)}</strong>
              <span className={`node-ranking__status${selected ? " is-selected" : ""}`}>{selected ? "In context" : "Add"}</span>
            </button>
          );
        })}
        {!ranked.length ? <p className="node-ranking__empty">No priced nodes in this context.</p> : null}
      </div>

      {hovered ? (
        <FloatingTooltip
          x={hovered.x}
          y={hovered.y}
          title={hovered.node.label}
          subtitle={`${hovered.node.code} · ${hovered.node.region}`}
          rows={[
            { label: "Latest", value: formatNzd(hovered.node.latest), accent: true },
            { label: "7d mean", value: formatNzd(hovered.node.mean7d) },
            { label: "7d σ", value: formatNzd(hovered.node.volatility7d) },
            { label: "30d negative", value: hovered.node.negativeDays30d },
          ]}
        />
      ) : null}
    </div>
  );
}
