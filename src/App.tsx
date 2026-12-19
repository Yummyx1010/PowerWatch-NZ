import { useEffect, useState } from "react";
import { AppSidebar } from "./components/AppSidebar";
import { DashboardTopbar } from "./components/DashboardTopbar";
import { DataProvider, usePowerWatchData } from "./components/DataProvider";
import { SiteFooter } from "./components/SiteFooter";
import { StatePanel } from "./components/ui";
import { useHashRoute } from "./lib/router";
import { AnomaliesPage } from "./pages/AnomaliesPage";
import { ClustersPage } from "./pages/ClustersPage";
import { ForecastPage } from "./pages/ForecastPage";
import { HistoryPage } from "./pages/HistoryPage";
import { LabPage } from "./pages/LabPage";
import { LstmPage } from "./pages/LstmPage";
import { MethodPage } from "./pages/MethodPage";
import { MlOverviewPage } from "./pages/MlOverviewPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RegionsPage } from "./pages/RegionsPage";
import { RiskPage } from "./pages/RiskPage";

function Shell() {
  const { route, navigate } = useHashRoute();
  const { data, loading, freshness, reload } = usePowerWatchData();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const statusLabel = `${data.manifest?.coverage.lastFinalDate ?? "no snapshot"} · ${data.manifest?.sourceCount ?? 0} sources`;

  useEffect(() => {
    setCollapsed(window.localStorage.getItem("pw-sidebar-collapsed") === "true");
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      window.localStorage.setItem("pw-sidebar-collapsed", String(!value));
      return !value;
    });
  };

  const page = {
    overview: <OverviewPage navigate={navigate} />,
    regions: <RegionsPage />,
    anomalies: <AnomaliesPage />,
    history: <HistoryPage navigate={navigate} />,
    ml: <MlOverviewPage navigate={navigate} />,
    forecast: <ForecastPage />,
    lab: <LabPage />,
    risk: <RiskPage />,
    clusters: <ClustersPage />,
    lstm: <LstmPage />,
    method: <MethodPage />,
  }[route];

  return (
    <div id="top" className={`dashboard-shell enterprise-app${collapsed ? " dashboard-shell--collapsed" : ""}`}>
      <AppSidebar
        route={route}
        navigate={navigate}
        freshness={freshness}
        statusLabel={statusLabel}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="dashboard-main">
        <DashboardTopbar
          route={route}
          navigate={navigate}
          freshness={freshness}
          statusLabel={statusLabel}
          onOpenMobileNav={() => setMobileOpen(true)}
          onReload={reload}
        />
        <main className="page-stage" key={route}>
          {loading && freshness === "loading" ? (
            <div className="shell loading-stage" aria-label="Loading application data">
              <div className="skeleton skeleton--wide" />
              <div className="skeleton skeleton--title" />
              <div className="skeleton skeleton--text" />
              <div className="skeleton skeleton--text skeleton--short" />
              <StatePanel tone="loading" title="Loading market data" message="Reading verified snapshots from the static data layer…" />
            </div>
          ) : freshness === "error" ? (
            <div className="shell">
              <StatePanel
                tone="error"
                title="Application data could not be loaded"
                message={data.errors.join(" · ") || "Static JSON payloads are unavailable."}
                action={<button className="button button--primary" type="button" onClick={reload}>Try again</button>}
              />
            </div>
          ) : (
            page
          )}
        </main>
        <SiteFooter data={data} navigate={navigate} />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <DataProvider>
      <Shell />
    </DataProvider>
  );
}
