import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export interface TooltipRow {
  label: string;
  value: ReactNode;
  accent?: boolean;
}

interface FloatingTooltipProps {
  x: number;
  y: number;
  title: string;
  subtitle?: string;
  rows: TooltipRow[];
}

export function FloatingTooltip({ x, y, title, subtitle, rows }: FloatingTooltipProps) {
  const left = Math.min(Math.max(12, x + 14), Math.max(12, window.innerWidth - 244));
  const top = Math.min(Math.max(12, y + 14), Math.max(12, window.innerHeight - 150));

  return createPortal(
    <div className="floating-tooltip" role="tooltip" style={{ left, top }}>
      <strong>{title}</strong>
      {subtitle ? <span className="floating-tooltip__subtitle">{subtitle}</span> : null}
      {rows.map((row) => (
        <div key={row.label}>
          <span><i className={row.accent ? "is-accent" : ""} />{row.label}</span>
          <b>{row.value}</b>
        </div>
      ))}
    </div>,
    document.body,
  );
}
