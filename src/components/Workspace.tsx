import type { ReactNode } from "react";
import { Sparkline } from "./DataViz";

export function EnterprisePageHeader({
  title,
  subtitle,
  meta,
  actions,
}: {
  title: string;
  subtitle: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="enterprise-page-header">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="enterprise-page-header__side">
        {meta ? <div className="enterprise-page-meta">{meta}</div> : null}
        {actions ? <div className="enterprise-page-actions">{actions}</div> : null}
      </div>
    </header>
  );
}

export function AnalysisToolbar({ children, summary, onReset }: { children: ReactNode; summary?: string; onReset?: () => void }) {
  return (
    <section className="analysis-toolbar" aria-label="Analysis context">
      <div className="analysis-toolbar__controls">{children}</div>
      <div className="analysis-toolbar__summary">
        {summary ? <span>{summary}</span> : null}
        {onReset ? <button type="button" onClick={onReset}>Reset context</button> : null}
      </div>
    </section>
  );
}

export function WorkspacePanel({
  title,
  subtitle,
  actions,
  children,
  className = "",
  flush = false,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`workspace-panel ${className}`.trim()}>
      <header className="workspace-panel__head">
        <div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>
        {actions ? <div className="workspace-panel__actions">{actions}</div> : null}
      </header>
      <div className={`workspace-panel__body${flush ? " workspace-panel__body--flush" : ""}`}>{children}</div>
    </section>
  );
}

export function MetricStrip({ items }: { items: Array<{ label: string; value: ReactNode; note?: string; tone?: "positive" | "warning" | "critical" | "neutral"; spark?: Array<number | null>; color?: string }> }) {
  return (
    <section className="metric-strip" aria-label="Key metrics">
      {items.map((item) => (
        <div key={item.label} className={`metric-strip__item${item.tone ? ` metric-strip__item--${item.tone}` : ""}`}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
          {item.note ? <small>{item.note}</small> : null}
          {item.spark ? <div className="metric-strip__spark"><Sparkline values={item.spark} color={item.color} label={`${item.label} recent trend`} /></div> : null}
        </div>
      ))}
    </section>
  );
}
