import { useCallback, useEffect, useState } from "react";

export const ROUTES = [
  { id: "overview", path: "#/overview", label: "Market Overview", short: "Overview" },
  { id: "regions", path: "#/regions", label: "Regional Intelligence", short: "Regions" },
  { id: "anomalies", path: "#/anomalies", label: "Price Anomalies", short: "Anomalies" },
  { id: "history", path: "#/history", label: "Historical Analytics", short: "History" },
  { id: "ml", path: "#/ml", label: "ML Overview", short: "ML" },
  { id: "forecast", path: "#/forecast", label: "Price Forecast", short: "Forecast" },
  { id: "lab", path: "#/lab", label: "Forecast Lab", short: "Lab" },
  { id: "risk", path: "#/risk", label: "Elevated Price Risk", short: "Risk" },
  { id: "clusters", path: "#/clusters", label: "Node Clustering", short: "Clusters" },
  { id: "lstm", path: "#/lstm", label: "LSTM Benchmark", short: "LSTM" },
  { id: "method", path: "#/method", label: "Methodology", short: "Method" },
] as const;

export type RouteId = (typeof ROUTES)[number]["id"];

export const ROUTE_GROUPS: ReadonlyArray<{ label: string; routes: readonly RouteId[] }> = [
  { label: "Market Intelligence", routes: ["overview", "regions", "anomalies", "history"] },
  { label: "Machine Learning", routes: ["ml", "forecast", "lab", "risk", "clusters", "lstm"] },
  { label: "Resources", routes: ["method"] },
];

export const ML_ROUTE_IDS: readonly RouteId[] = ROUTE_GROUPS[1].routes;

const VALID_ROUTES = new Set<string>(ROUTES.map((route) => route.id));

export function currentRouteId(): RouteId {
  const hash = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  return VALID_ROUTES.has(hash) ? (hash as RouteId) : "overview";
}

export function useHashRoute(): { route: RouteId; navigate: (route: RouteId) => void } {
  const [route, setRoute] = useState<RouteId>(() => currentRouteId());

  useEffect(() => {
    const onChange = () => setRoute(currentRouteId());
    window.addEventListener("hashchange", onChange);
    if (!window.location.hash) window.history.replaceState(null, "", ROUTES[0].path);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const navigate = useCallback((next: RouteId) => {
    const path = ROUTES.find((item) => item.id === next)?.path ?? ROUTES[0].path;
    if (window.location.hash !== path) window.location.hash = path;
    setRoute(next);
  }, []);

  return { route, navigate };
}
