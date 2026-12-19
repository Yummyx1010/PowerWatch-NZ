import { useState } from "react";
import type { DataFreshness } from "../lib/data";
import { ROUTES, type RouteId } from "../lib/router";
import { Icon, type IconName } from "./Icon";
import { LogoMark } from "./LogoMark";

interface AppSidebarProps {
  route: RouteId;
  navigate: (route: RouteId) => void;
  freshness: DataFreshness;
  statusLabel: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ML_ROUTES: RouteId[] = ["ml", "forecast", "lab", "risk", "clusters", "lstm"];
const GROUPS: Array<{ label: string; routes: RouteId[] }> = [
  { label: "Market Intelligence", routes: ["overview", "regions", "anomalies", "history"] },
  { label: "Machine Learning", routes: ML_ROUTES },
  { label: "Resources", routes: ["method"] },
];
const ROUTE_ICONS: Record<RouteId, IconName> = {
  overview: "overview",
  regions: "regions",
  anomalies: "anomalies",
  history: "history",
  ml: "ml",
  forecast: "forecast",
  lab: "forecast",
  risk: "risk",
  clusters: "clusters",
  lstm: "lstm",
  method: "method",
};

function routeLabel(id: RouteId): string {
  return ROUTES.find((route) => route.id === id)?.label ?? id;
}

function statusText(freshness: DataFreshness): string {
  if (freshness === "fresh") return "Data current";
  if (freshness === "stale") return "Snapshot stale";
  if (freshness === "error") return "Data error";
  return "Reading data";
}

export function AppSidebar({
  route,
  navigate,
  freshness,
  statusLabel,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
}: AppSidebarProps) {
  const [mlOpen, setMlOpen] = useState(true);
  const go = (next: RouteId) => {
    navigate(next);
    onCloseMobile();
  };

  return (
    <>
      <aside
        className={`app-sidebar${collapsed ? " app-sidebar--collapsed" : ""}${mobileOpen ? " app-sidebar--open" : ""}`}
        aria-label="Primary dashboard navigation"
      >
        <div className="app-sidebar__brand">
          <a href="#/overview" aria-label="NZ PowerWatch home" onClick={(event) => { event.preventDefault(); go("overview"); }}>
            <LogoMark size={30} className="app-sidebar__mark" />
            <span className="app-sidebar__wordmark">
              <strong>NZ PowerWatch</strong>
              <small>Energy intelligence</small>
            </span>
          </a>
        </div>

        <div className="app-sidebar__workspace">
          <span>Workspace</span>
          <strong>NZEM · Nodal market</strong>
        </div>

        <nav className="app-sidebar__nav">
          {GROUPS.map((group) => {
            const isMl = group.label === "Machine Learning";
            return (
              <div className="sidebar-group" key={group.label}>
                {isMl ? (
                  <button className="sidebar-group__toggle" type="button" aria-expanded={mlOpen} onClick={() => setMlOpen((open) => !open)}>
                    <span>Machine Learning</span>
                    <Icon name="chevron" size={13} className={`sidebar-chevron${mlOpen ? " is-open" : ""}`} />
                  </button>
                ) : (
                  <div className="sidebar-group__label">{group.label}</div>
                )}
                {isMl && !mlOpen ? (
                  <a
                    className={`sidebar-link sidebar-link--summary${route === "ml" ? " is-active" : ""}`}
                    href="#/ml"
                    aria-label="ML Overview"
                    aria-current={route === "ml" ? "page" : undefined}
                    onClick={(event) => { event.preventDefault(); go("ml"); }}
                  >
                    <Icon name="ml" size={16} />
                    <span className="sidebar-link__text">ML Overview</span>
                    <span className="sidebar-link__count">5</span>
                  </a>
                ) : null}
                {(isMl ? (mlOpen ? group.routes : []) : group.routes).map((id) => (
                  <a
                    key={id}
                    href={`#/${id}`}
                    className={`sidebar-link${id === route ? " is-active" : ""}`}
                    aria-current={id === route ? "page" : undefined}
                    aria-label={routeLabel(id)}
                    onClick={(event) => { event.preventDefault(); go(id); }}
                  >
                    <Icon name={ROUTE_ICONS[id]} size={16} />
                    <span className="sidebar-link__text">{routeLabel(id)}</span>
                  </a>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="app-sidebar__footer">
          <div className="sidebar-status" title={statusLabel}>
            <span className={`sidebar-status__dot sidebar-status__dot--${freshness}`} aria-hidden="true" />
            <span className="sidebar-status__text">{statusText(freshness)}</span>
          </div>
          <button className="sidebar-collapse" type="button" onClick={onToggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <Icon name={collapsed ? "expand" : "collapse"} size={15} />
            <span className="sidebar-collapse__text">{collapsed ? "Expand" : "Collapse"}</span>
          </button>
        </div>
      </aside>
      {mobileOpen ? <button className="sidebar-overlay" type="button" aria-label="Close navigation" onClick={onCloseMobile} /> : null}
    </>
  );
}
