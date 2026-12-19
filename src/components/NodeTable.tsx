import type { RegionalNode } from "../lib/data";
import { formatCount, formatNzd } from "../lib/format";
import { colorForNode } from "../lib/nodeColors";

export type NodeSortKey = "price" | "volatility" | "name" | "mean7d";

interface NodeTableProps {
  nodes: RegionalNode[];
  selectedCodes: string[];
  onToggleNode: (code: string) => void;
  sort: NodeSortKey;
  onSortChange: (sort: NodeSortKey) => void;
  compact?: boolean;
}

export function NodeTable({ nodes, selectedCodes, onToggleNode, sort, onSortChange, compact = false }: NodeTableProps) {
  const maxVolatility = Math.max(1, ...nodes.map((node) => node.volatility7d ?? 0));
  return (
    <div className={`node-table-wrap${compact ? " node-table-wrap--compact" : ""}`}>
      <table className="node-table">
        <thead>
          <tr>
            <th>Node</th>
            <th>Region</th>
            <th aria-sort={sort === "price" ? "descending" : undefined}><button type="button" onClick={() => onSortChange("price")}>Latest</button></th>
            <th aria-sort={sort === "mean7d" ? "descending" : undefined}><button type="button" onClick={() => onSortChange("mean7d")}>7d mean</button></th>
            <th aria-sort={sort === "volatility" ? "descending" : undefined}><button type="button" onClick={() => onSortChange("volatility")}>7d σ</button></th>
            <th>Neg. days</th>
            <th>Map</th>
          </tr>
        </thead>
        <tbody>
          {nodes.map((node) => {
            const selected = selectedCodes.includes(node.code);
            return (
              <tr
                key={node.code}
                className={selected ? "is-selected" : ""}
                title={`${node.label} · ${formatNzd(node.latest)} · 7d mean ${formatNzd(node.mean7d)} · 7d σ ${formatNzd(node.volatility7d)}`}
              >
                <td>
                  <button className="node-table__select" type="button" aria-pressed={selected} onClick={() => onToggleNode(node.code)}>
                    <i style={{ background: colorForNode(node.code) }} aria-hidden="true" />
                    <span><strong>{node.label}</strong><small>{node.code}</small></span>
                  </button>
                </td>
                <td>{node.region}<small>{node.island}</small></td>
                <td className="is-numeric">{formatNzd(node.latest)}</td>
                <td className="is-numeric">{formatNzd(node.mean7d)}</td>
                <td className="is-numeric">
                  <span className="cell-value">{formatNzd(node.volatility7d)}</span>
                  <span className="mini-bar" aria-hidden="true"><i style={{ width: `${((node.volatility7d ?? 0) / maxVolatility) * 100}%` }} /></span>
                </td>
                <td className="is-numeric">{formatCount(node.negativeDays30d)}</td>
                <td><span className={`node-table__map${node.hasMapPosition ? " is-mapped" : ""}`}>{node.hasMapPosition ? "Mapped" : "Unmapped"}</span></td>
              </tr>
            );
          })}
          {!nodes.length ? <tr><td colSpan={7} className="node-table__empty">No nodes match the current context.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}

export function sortNodes(nodes: RegionalNode[], sort: NodeSortKey): RegionalNode[] {
  return [...nodes].sort((a, b) => {
    if (sort === "name") return a.label.localeCompare(b.label);
    if (sort === "volatility") return (b.volatility7d ?? -Infinity) - (a.volatility7d ?? -Infinity);
    if (sort === "mean7d") return (b.mean7d ?? -Infinity) - (a.mean7d ?? -Infinity);
    return (b.latest ?? -Infinity) - (a.latest ?? -Infinity);
  });
}
