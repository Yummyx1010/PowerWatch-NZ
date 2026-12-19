import { useMemo, useState } from "react";
import type { DataFreshness } from "../lib/data";
import { ROUTES, type RouteId } from "../lib/router";
import { Icon } from "./Icon";

interface DashboardTopbarProps {
  route: RouteId;
  navigate: (route: RouteId) => void;
  freshness: DataFreshness;
  statusLabel: string;
  onOpenMobileNav: () => void;
  onReload: () => void;
}

const ML_ROUTES = new Set<RouteId>(["ml", "forecast", "lab", "risk", "clusters", "lstm"]);
const RESOURCE_ROUTES = new Set<RouteId>(["method"]);

function sectionFor(route: RouteId): string {
  if (ML_ROUTES.has(route)) return "Machine Learning";
  if (RESOURCE_ROUTES.has(route)) return "Resources";
  return "Market Intelligence";
}

export function DashboardTopbar({ route, navigate, freshness, statusLabel, onOpenMobileNav, onReload }: DashboardTopbarProps) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const label = ROUTES.find((item) => item.id === route)?.label ?? route;
  const section = sectionFor(route);
  const statusText = freshness === "fresh" ? "Data current" : freshness === "stale" ? "Snapshot stale" : freshness === "error" ? "Data error" : "Reading data";
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return ROUTES.filter((item) => `${item.label} ${sectionFor(item.id)}`.toLowerCase().includes(needle)).slice(0, 6);
  }, [query]);

  const go = (next: RouteId) => {
    navigate(next);
    setQuery("");
    setFocused(false);
  };

  return (
    <header className="dashboard-topbar">
      <button className="topbar-menu" type="button" aria-label="Open navigation" onClick={onOpenMobileNav}>
        <Icon name="menu" size={17} />
      </button>
      <div className="dashboard-breadcrumb" aria-label="Breadcrumb">
        <span>{section}</span>
        <span aria-hidden="true">/</span>
        <strong>{label}</strong>
      </div>

      <div className="topbar-search">
        <Icon name="search" size={15} />
        <input
          value={query}
          aria-label="Jump to workspace"
          placeholder="Jump to workspace…"
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 140)}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && matches[0]) go(matches[0].id);
            if (event.key === "Escape") setFocused(false);
          }}
        />
        {focused && matches.length ? (
          <div className="topbar-search__results" role="listbox" aria-label="Workspace results">
            {matches.map((item) => (
              <button key={item.id} type="button" role="option" onMouseDown={(event) => event.preventDefault()} onClick={() => go(item.id)}>
                <span>{item.label}</span>
                <small>{sectionFor(item.id)}</small>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="dashboard-topbar__right">
        <div className={`topbar-status topbar-status--${freshness}`} title={statusLabel}>
          <span aria-hidden="true" />
          {statusText}
        </div>
        <span className="topbar-date">{statusLabel}</span>
        <button className="topbar-refresh" type="button" aria-label="Reload data" onClick={onReload}>
          <Icon name="refresh" size={15} />
        </button>
      </div>
    </header>
  );
}
