import type { ReactNode } from "react";

export function Panel({
  title,
  note,
  children,
  className = "",
  flush = false,
}: {
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`panel workspace-panel ${className}`.trim()}>
      <header className="panel__head workspace-panel__head">
        <div>
          <h2>{title}</h2>
          {note ? <p>{note}</p> : null}
        </div>
      </header>
      <div className={`panel__body workspace-panel__body${flush ? " panel__body--flush workspace-panel__body--flush" : ""}`}>{children}</div>
    </section>
  );
}

export function PageIntro({
  eyebrow,
  title,
  accent,
  lede,
  badge,
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  lede: string;
  badge?: string;
}) {
  return (
    <header className="page-intro">
      <div className="page-intro__copy">
        <p className="eyebrow">{eyebrow}</p>
        <h1>
          {title}{" "}
          {accent ? <em>{accent}</em> : null}
        </h1>
        <p className="page-intro__lede">{lede}</p>
      </div>
      {badge ? <span className="page-intro__badge">{badge}</span> : null}
    </header>
  );
}

export function SectionHeading({
  index,
  title,
  note,
}: {
  index?: string;
  title: string;
  note?: string;
}) {
  return (
    <div className="section-heading">
      {index ? <span className="section-heading__index">{index}</span> : null}
      <div>
        <h2>{title}</h2>
        {note ? <p>{note}</p> : null}
      </div>
    </div>
  );
}

export function StatusBadge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "validated" | "research" | "descriptive" | "benchmark" | "warning";
  children: ReactNode;
}) {
  return <span className={`status-badge status-badge--${tone}`}>{children}</span>;
}

export function StatePanel({
  tone = "empty",
  title,
  message,
  action,
}: {
  tone?: "loading" | "error" | "empty" | "stale";
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className={`state-panel unified-state state-panel--${tone}`} role="status">
      <span className="state-panel__mark" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{message}</p>
        {action}
      </div>
    </div>
  );
}
