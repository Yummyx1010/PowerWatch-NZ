"""Compact static payload for the M6 Historical Analytics module."""

from __future__ import annotations

import base64
from pathlib import Path

import pandas as pd

from .regional import write_compact_json

COLUMNS = [
    "trading_date",
    "trading_period",
    "node",
    "price_nzd_per_mwh",
    "price_status",
    "price_type",
]
PERIODS = 50
MONTHS = 12


def _read_frame(processed_dir: Path) -> pd.DataFrame:
    frames = [
        pd.read_parquet(path, columns=COLUMNS)
        for path in sorted(Path(processed_dir).glob("prices_*.parquet"))
    ]
    if not frames:
        raise ValueError("No processed price records found")
    frame = pd.concat(frames, ignore_index=True)
    frame["date"] = frame["trading_date"].astype(str).str.slice(0, 10)
    frame["month"] = pd.to_datetime(frame["date"]).dt.month - 1
    return frame


def _rounded(value, digits: int = 2):
    return None if pd.isna(value) else round(float(value), digits)


def _pack_bits(values: list[bool]) -> str:
    data = bytearray((len(values) + 7) // 8)
    for index, value in enumerate(values):
        if value:
            data[index // 8] |= 1 << (index % 8)
    return base64.b64encode(bytes(data)).decode("ascii")


def build_history_payload(processed_dir: Path) -> dict[str, object]:
    """Build compact period profiles, market aggregates and negative-day bitsets."""
    frame = _read_frame(Path(processed_dir))
    daily = (
        frame.groupby(["date", "node"], as_index=False)
        .agg(
            mean=("price_nzd_per_mwh", "mean"),
            minimum=("price_nzd_per_mwh", "min"),
            price_type=("price_type", "first"),
        )
        .sort_values(["date", "node"])
    )

    dates = sorted(daily["date"].unique().tolist())
    codes = sorted(daily["node"].unique().tolist())
    date_status = (
        daily.groupby("date", sort=True)["price_type"]
        .first()
        .map(lambda value: "Interim" if value == "interim" else "Final")
        .tolist()
    )

    mean_matrix = daily.pivot(index="date", columns="node", values="mean").reindex(
        index=dates, columns=codes
    )
    min_matrix = daily.pivot(index="date", columns="node", values="minimum").reindex(
        index=dates, columns=codes
    )

    market_by_date: list[list[float | int | None]] = []
    for position, day in enumerate(dates):
        means = mean_matrix.iloc[position].dropna().to_numpy(dtype="float64")
        minimums = min_matrix.iloc[position]
        observed = int(len(means))
        negative_nodes = int((minimums < 0).sum())
        market_by_date.append(
            [
                position,
                _rounded(pd.Series(means).mean()),
                _rounded(pd.Series(means).median()),
                _rounded(minimums.min()),
                _rounded(minimums.max()),
                negative_nodes,
                observed,
                _rounded(pd.Series(means).std(ddof=1)) if observed > 1 else None,
            ]
        )

    period_means = frame.groupby(["node", "month", "trading_period"], sort=True)[
        "price_nzd_per_mwh"
    ].mean()
    market_period = frame.groupby(["date", "trading_period"], sort=True)[
        "price_nzd_per_mwh"
    ].mean()

    nodes: list[dict[str, object]] = []
    for code in codes:
        profile: list[float | None] = [None] * (MONTHS * PERIODS)
        for (month, period), value in period_means.loc[code].items():
            if 1 <= int(period) <= PERIODS:
                profile[int(month) * PERIODS + int(period) - 1] = _rounded(value)
        bits = [bool(value is not None and value < 0) for value in min_matrix[code].tolist()]
        nodes.append(
            {
                "code": code,
                "negativeBits": _pack_bits(bits),
                "periodProfile": profile,
            }
        )

    market_period_by_date: list[list[float | None]] = []
    for day in dates:
        row: list[float | None] = [None] * PERIODS
        for period, value in market_period.loc[day].items():
            if 1 <= int(period) <= PERIODS:
                row[int(period) - 1] = _rounded(value)
        market_period_by_date.append(row)

    return {
        "schemaVersion": "1.0",
        "dateCount": len(dates),
        "dates": dates,
        "dateStatus": date_status,
        "periodCount": PERIODS,
        "monthCount": MONTHS,
        "nodes": nodes,
        "marketByDate": market_by_date,
        "marketPeriodByDate": market_period_by_date,
        "notes": {
            "marketByDate": "Columns: dateIndex, mean of node daily means, median of node daily means, minimum node daily mean, maximum node daily mean, node-days with a negative daily minimum, observed nodes, cross-node standard deviation. NZD/MWh for price columns.",
            "negativeBits": "Base64 bitset aligned to dates; one bit per node/date set when the daily minimum was below zero.",
            "periodProfile": "Node mean price by calendar month (12) and trading period (1-50), formed from all published half-hourly observations. Null means that period did not occur in the snapshot.",
            "marketPeriodByDate": "Cross-node mean price for each published date and trading period 1-50. Periods 49-50 only occur on 50-period DST days.",
            "status": "dateStatus is Final or Interim for each published trading day.",
        },
    }


def write_history_payload(processed_dir: Path, output_path: Path) -> dict[str, object]:
    payload = build_history_payload(Path(processed_dir))
    write_compact_json(Path(output_path), payload)
    return payload
