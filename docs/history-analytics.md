# Historical analytics (M6)

## Scope

M6 turns the existing full-node history into an interactive analytics workspace. The module uses
the same 1,087 published trading dates and 249 priced nodes as the Overview, Regions and Anomaly
modules. Missing node-days and the documented December 2025 gap remain absent; Final/Interim
status is carried through from the source data.

Two static payloads are used:

- `regional.json` already provides each node's full daily mean series and the shared date/status
  arrays. It is loaded once by the app and reused for exact custom-range queries.
- `history.json` is a 1.38 MB lazy-loaded payload containing period profiles, market aggregates,
  negative-day bitsets and period-level cross-node means. It is fetched only when Historical
  Analytics opens.

## Analytical rules

- **Exploration:** any published start/end date; market aggregate or up to four selected nodes.
  A node's daily value is its published daily mean. Missing days are skipped, never filled.
- **Trend:** daily values are aggregated to day, ISO week, calendar month, season or year by
  arithmetic mean. Season groups use NZ-style calendar seasons with December assigned to the
  following summer.
- **Patterns:** mean daily price by month-of-year, weekday, season and year in the selected range.
  Month, weekday and season bars use calendar order rather than alphabetical order.
- **Year over year:** monthly means for the best comparable two- or three-year group in the range.
  Only months shared by every year in the group are compared, and at least six shared months are
  required. The card states the years and shared-month count; partial months such as the December
  2025 gap are not presented as full-year comparisons.
- **Distribution:** histogram of daily means in 12 equal-width bins, plus a 60-point duration
  curve of the share of days at or above each price level.
- **Volatility:** 30-day rolling sample standard deviation of the selected daily series.
- **Negative prices:** a bit is set for each node/date whose daily minimum is below zero.
  The market view sums those bits per date. Negative-price market events from M5 are listed
  separately and remain distinct from statistical anomalies.
- **Calendar heatmap:** exact daily value or negative node-day count for one month at a time.
  Dates with no published file are rendered as hatched gap cells. The legend states the displayed
  low/high values and the meaning of the negative-price colour.
- **Time-of-day heatmap:** the range-market view uses the exact cross-node mean for each date and
  trading period in the selected range. The node-profile view uses an all-history
  month-by-period climatology, because a full date×node×period matrix would be too large for a
  static frontend. Each view carries an explicit scope label so filters are never implied where
  they are not applied. Periods 49–50 are retained for 50-period DST days.
- **Dashboard scope:** every card displays whether it uses the selected range and nodes, the
  selected range only, or all history. Trend, patterns, distributions, volatility, calendar and
  M5 anomaly views all share the same range and node selection.
- **Exports:** daily CSV (date, status, node, label, daily mean, negative flag/count) and summary
  CSV (range, selection, summary metrics and aggregated trend values).

## Database evaluation

| Option | Benefit | Cost | Decision |
|---|---|---|---|
| Server-side DuckDB/SQLite | Fast ad hoc SQL over 12.6M rows | Requires a backend or hosted database; not compatible with static GitHub Pages | Rejected for this milestone |
| Client-side DuckDB-WASM + Parquet | SQL without a server | Large WASM/Parquet download, slower cold start, more complex deployment | Deferred; no measurable benefit at this payload size |
| Static compact JSON + in-memory indexes | No server, deterministic payload, instant.slice/chart rendering | Precomputed views only | **Adopted** |

The current payload is 1.38 MB and lazy-loaded. The daily series is already in memory from
`regional.json`, so range filtering and aggregation are array operations over at most 249×1,087
values. If the data grows by an order of magnitude or ad hoc SQL becomes a requirement, a
server-side analytical database would be the next step.

## Validation

- `history.json` dates and statuses exactly match `regional.json`: 1,087 dates, 1,084 Final and
  3 Interim, zero dates inside the December 2025 gap.
- 249 node negative-day bitsets contain 86 negative node-days; this equals the sum of the
  market `negativeNodes` column for every date.
- Market daily mean ranges from NZ$0.01/MWh (1 Jan 2026) to NZ$883.56/MWh (7 Aug 2024), with an
  overall mean of NZ$143.84/MWh.
- Trading periods 49 and 50 occur on exactly three published days each, matching the documented
  50-period DST days.
- Node period profiles have between 96 and 578 populated month/period cells; empty cells are
  periods that never occurred in the snapshot and are shown blank.
- M5 contributes 1,514 anomaly events; the anomaly lens filters them by the same range and node
  selection.

## Limitations

- Half-hourly extremes are smoothed in daily means. The period heatmap and M5 event detail cover
  selected half-hourly behaviour.
- Node time-of-day profiles are climatologies, not exact custom-range aggregates.
- Interim values may be revised. The calendar and exports keep their source status.
- Thresholds and analytics are descriptive; no causal claim is made.
