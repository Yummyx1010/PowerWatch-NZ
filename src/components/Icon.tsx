import type { SVGProps } from "react";

export type IconName =
  | "overview"
  | "regions"
  | "anomalies"
  | "history"
  | "ml"
  | "forecast"
  | "risk"
  | "clusters"
  | "lstm"
  | "method"
  | "search"
  | "refresh"
  | "menu"
  | "collapse"
  | "expand"
  | "chevron"
  | "filter"
  | "map"
  | "chart"
  | "table"
  | "close"
  | "info"
  | "layers";

const PATHS: Record<IconName, string[]> = {
  overview: ["M4 13h6V4H4v9Z", "M14 20h6v-9h-6v9Z", "M14 9h6V4h-6v5Z", "M4 20h6v-3H4v3Z"],
  regions: ["M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z", "M9 3v15", "M15 6v15"],
  anomalies: ["M12 3 2.8 19h18.4L12 3Z", "M12 9v4", "M12 16.5v.1"],
  history: ["M4 12a8 8 0 1 0 2.5-5.8", "M4 4v5h5", "M12 8v5l3 2"],
  ml: ["M6 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M6 23a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M18 23a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", "M8 5h4a4 4 0 0 1 4 4", "M8 21h4a4 4 0 0 0 4-4V9"],
  forecast: ["M4 19V5", "M4 19h16", "m6 15 4-5 3 2 5-7", "M15 5h3v3"],
  risk: ["M12 3 3 7v5c0 5 3.8 8.2 9 9 5.2-.8 9-4 9-9V7l-9-4Z", "M12 8v5", "M12 16v.1"],
  clusters: ["M7 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", "M17 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", "M8 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", "M18 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", "m8.5 5.5 6 1.5", "m7.5 7.5.5 7.5", "m16.5 9-.8 6"],
  lstm: ["M5 6h4v4H5z", "M15 6h4v4h-4z", "M10 14h4v4h-4z", "M9 8h6", "M7 10v2l5 2", "M17 10v2l-5 2"],
  method: ["M5 3h10l4 4v14H5V3Z", "M15 3v5h5", "M8 12h8", "M8 16h8"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "m21 21-4.4-4.4"],
  refresh: ["M20 12a8 8 0 1 1-2.3-5.7", "M20 4v6h-6"],
  menu: ["M4 6h16", "M4 12h16", "M4 18h16"],
  collapse: ["m15 18-6-6 6-6"],
  expand: ["m9 18 6-6-6-6"],
  chevron: ["m8 10 4 4 4-4"],
  filter: ["M4 5h16l-6 7v6l-4 2v-8L4 5Z"],
  map: ["M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z", "M9 3v15", "M15 6v15"],
  chart: ["M4 19V5", "M4 19h16", "m7 15 3-4 3 2 4-6"],
  table: ["M4 5h16v14H4z", "M4 10h16", "M9 5v14"],
  close: ["m6 6 12 12", "M18 6 6 18"],
  info: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 11v5", "M12 8v.1"],
  layers: ["m12 3 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5", "m3 16 9 5 9-5"],
};

export function Icon({ name, size = 16, className, ...props }: SVGProps<SVGSVGElement> & { name: IconName; size?: number }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {PATHS[name].map((path) => <path key={path} d={path} />)}
    </svg>
  );
}
