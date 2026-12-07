"""M7-A next-day nodal daily mean price forecasting with LightGBM.

The module intentionally performs offline training and static inference only.
No M5/M6 features are consumed: those datasets are produced from the full
history and could leak future information if used naively.
"""

from __future__ import annotations

import hashlib
import json
import platform
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

MODEL_VERSION = "m7-lightgbm-residual-v2"
FEATURE_VERSION = "m7-daymean-features-v1"
SCHEMA_VERSION = "1.0"
QUANTILES = [0.1, 0.5, 0.9]
TARGET_QUANTILE = 0.5
LOWER_ALPHA = 0.1
STALE_AFTER_DAYS = 7
DEFAULT_SEED = 42

COLUMNS = [
    "trading_date",
    "trading_period",
    "expected_periods",
    "node",
    "node_label",
    "region",
    "island",
    "price_nzd_per_mwh",
    "price_status",
    "price_type",
]

CATEGORICAL_SOURCES = ["node", "island", "region"]
CATEGORICAL_FEATURES = ["node_code", "island_code", "region_code"]

NUMERIC_FEATURES = [
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_7",
    "lag_14",
    "lag_28",
    "lag_1_min",
    "lag_1_max",
    "lag_1_change",
    "lag_1_negative",
    "rolling_mean_7",
    "rolling_mean_14",
    "rolling_mean_30",
    "rolling_median_30",
    "rolling_std_7",
    "rolling_std_14",
    "rolling_std_30",
    "rolling_min_7",
    "rolling_max_7",
    "rolling_count_30",
    "cross_median",
    "cross_mean",
    "cross_std",
    "cross_min",
    "cross_max",
    "cross_spread",
    "node_relative_to_market",
    "baseline_persistence",
    "baseline_lag7",
    "baseline_rolling7",
    "baseline_seasonal",
    "residual_anchor",
    "baseline_anchor",
    "weekday",
    "month",
    "day_of_month",
    "season_code",
    "expected_periods",
    "is_weekend",
    "is_dst_period_day",
    "feature_is_interim",
]

FEATURE_COLUMNS = NUMERIC_FEATURES + CATEGORICAL_FEATURES

DEFAULT_SPLITS = {
    "train_end": "2025-03-31",
    "validation_start": "2025-04-01",
    "validation_end": "2025-08-31",
    "test_start": "2025-09-01",
}

# Fixed before the walk-forward run; not adjusted after seeing fold results.
WALK_FORWARD_FOLDS = [
    {
        "name": "wf-2025q4",
        "train_end": "2025-03-31",
        "validation_start": "2025-04-01",
        "validation_end": "2025-08-31",
        "test_start": "2025-09-01",
        "test_end": "2025-11-30",
    },
    {
        "name": "wf-2026q1",
        "train_end": "2025-06-30",
        "validation_start": "2025-07-01",
        "validation_end": "2025-09-30",
        "test_start": "2025-10-01",
        "test_end": "2025-12-31",
    },
    {
        "name": "wf-2026q2",
        "train_end": "2025-09-30",
        "validation_start": "2025-10-01",
        "validation_end": "2025-11-30",
        "test_start": "2026-01-01",
        "test_end": "2026-03-31",
    },
    {
        "name": "wf-2026q3",
        "train_end": "2025-12-31",
        "validation_start": "2026-01-01",
        "validation_end": "2026-02-28",
        "test_start": "2026-03-01",
        "test_end": "2026-05-31",
    },
    {
        "name": "wf-2026q4",
        "train_end": "2026-03-31",
        "validation_start": "2026-04-01",
        "validation_end": "2026-05-31",
        "test_start": "2026-06-01",
        "test_end": "2026-08-31",
    },
]

INTERVAL_ALPHA = LOWER_ALPHA
FUTURE_EVALUATION_STRATEGY = (
    "Freeze the persisted model and feature schema, collect daily Final prices published after "
    "2026-11-23, and evaluate prospectively via `forecast infer` plus an external score script. "
    "No retraining, threshold tuning or calibration changes are permitted before that read-out."
)

TRAIN_CONFIG = {
    "objective": "quantile",
    "learning_rate": 0.03,
    "num_leaves": 31,
    "min_data_in_leaf": 50,
    "feature_fraction": 0.85,
    "bagging_fraction": 0.85,
    "bagging_freq": 1,
    "num_boost_round": 1200,
    "early_stopping_rounds": 80,
    "num_threads": 4,
    "deterministic": True,
    "force_col_wise": True,
    "verbosity": -1,
    "seed": DEFAULT_SEED,
}


def _shift_days(value: str, days: int) -> str:
    current = date.fromisoformat(value)
    return (current + timedelta(days=days)).isoformat()


def _iso_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _season_code(month: int) -> int:
    return 0 if month in (12, 1, 2) else 1 if month in (3, 4, 5) else 2 if month in (6, 7, 8) else 3


def _write_json(path: Path, payload: dict[str, Any], *, compact: bool = False) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(
        payload,
        separators=(",", ":") if compact else None,
        indent=None if compact else 2,
        ensure_ascii=False,
        sort_keys=True,
        allow_nan=False,
    )
    path.write_text(text, encoding="utf-8")


def _read_json(path: Path) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_daily_frame(processed_dir: Path) -> pd.DataFrame:
    """Aggregate processed half-hourly rows to one final row per node/date."""
    frames = []
    for path in sorted(Path(processed_dir).glob("prices_*.parquet")):
        frame = pd.read_parquet(path, columns=COLUMNS)
        grouped = (
            frame.groupby(["trading_date", "node"], as_index=False)
            .agg(
                mean=("price_nzd_per_mwh", "mean"),
                minimum=("price_nzd_per_mwh", "min"),
                maximum=("price_nzd_per_mwh", "max"),
                status=("price_status", "first"),
                price_type=("price_type", "first"),
                expected_periods=("expected_periods", "first"),
                label=("node_label", "first"),
                region=("region", "first"),
                island=("island", "first"),
            )
        )
        frames.append(grouped)
    if not frames:
        raise ValueError("No processed price records found")
    daily = pd.concat(frames, ignore_index=True)
    daily["date"] = daily["trading_date"].astype(str).str.slice(0, 10)
    return daily.sort_values(["date", "node"]).reset_index(drop=True)


def _node_index(daily: pd.DataFrame) -> dict[str, dict[str, dict[str, Any]]]:
    nodes: dict[str, dict[str, dict[str, Any]]] = {}
    for row in daily.itertuples(index=False):
        nodes.setdefault(str(row.node), {})[str(row.date)] = {
            "mean": float(row.mean),
            "minimum": float(row.minimum),
            "maximum": float(row.maximum),
            "status": str(row.status),
            "price_type": str(row.price_type),
            "expected_periods": int(row.expected_periods),
            "label": str(row.label),
            "region": str(row.region),
            "island": str(row.island),
        }
    return nodes


def _cross_index(daily: pd.DataFrame) -> dict[str, dict[str, float]]:
    grouped = daily.groupby("date", sort=True)["mean"].agg(["mean", "median", "std", "min", "max"])
    result: dict[str, dict[str, float]] = {}
    for day, row in grouped.iterrows():
        spread = float(row["max"] - row["min"])
        result[str(day)] = {
            "cross_mean": float(row["mean"]),
            "cross_median": float(row["median"]),
            "cross_std": float(row["std"]) if pd.notna(row["std"]) else 0.0,
            "cross_min": float(row["min"]),
            "cross_max": float(row["max"]),
            "cross_spread": spread,
        }
    return result


def _value(nodes: dict[str, dict[str, dict[str, Any]]], node: str, day: str, field: str) -> float | None:
    row = nodes.get(node, {}).get(day)
    if row is None:
        return None
    value = row.get(field)
    return float(value) if value is not None and pd.notna(value) else None


def _rolling_stats(
    nodes: dict[str, dict[str, dict[str, Any]]],
    node: str,
    day: str,
    window: int,
) -> dict[str, float | None]:
    values: list[float] = []
    for offset in range(1, window + 1):
        value = _value(nodes, node, _shift_days(day, -offset), "mean")
        if value is not None:
            values.append(value)
    if not values:
        return {"mean": None, "median": None, "std": None, "min": None, "max": None, "count": 0}
    return {
        "mean": float(np.mean(values)),
        "median": float(np.median(values)),
        "std": float(np.std(values, ddof=1)) if len(values) > 1 else 0.0,
        "min": float(np.min(values)),
        "max": float(np.max(values)),
        "count": float(len(values)),
    }


def _seasonal_baseline(nodes: dict[str, dict[str, dict[str, Any]]], node: str, day: str) -> float | None:
    """Same-month baseline from strictly earlier dates only; Final prices only."""
    target = _shift_days(day, 1)
    target_month = target[5:7]
    values = [
        float(row["mean"])
        for prior, row in nodes.get(node, {}).items()
        if prior < target and prior[5:7] == target_month and row["price_type"] == "final"
    ]
    if len(values) < 3:
        return None
    return float(np.median(values))


def build_feature_rows(
    daily: pd.DataFrame,
    *,
    feature_dates: list[str] | None = None,
    include_target: bool = True,
) -> pd.DataFrame:
    """Build one row per node/feature-date using only data available by that date."""
    nodes = _node_index(daily)
    cross = _cross_index(daily)
    dates = feature_dates or sorted(daily["date"].unique().tolist())
    rows: list[dict[str, Any]] = []

    for day in dates:
        cross_stats = cross.get(day)
        if cross_stats is None:
            continue
        for node in sorted(nodes):
            current = nodes[node].get(day)
            if current is None:
                continue
            lag1 = _value(nodes, node, _shift_days(day, -1), "mean")
            lag2 = _value(nodes, node, _shift_days(day, -2), "mean")
            lag1_min = _value(nodes, node, _shift_days(day, -1), "minimum")
            lag1_max = _value(nodes, node, _shift_days(day, -1), "maximum")
            rolling7 = _rolling_stats(nodes, node, day, 7)
            rolling14 = _rolling_stats(nodes, node, day, 14)
            rolling30 = _rolling_stats(nodes, node, day, 30)
            seasonal = _seasonal_baseline(nodes, node, day)
            mean_value = float(current["mean"])
            anchor = lag1 if lag1 is not None and np.isfinite(lag1) else rolling7["mean"]
            if anchor is None or not np.isfinite(anchor):
                anchor = cross_stats["cross_median"]
            target_date = _shift_days(day, 1)
            target_row = nodes[node].get(target_date)

            row: dict[str, Any] = {
                "date": day,
                "target_date": target_date,
                "node": node,
                "label": current["label"],
                "island": current["island"],
                "region": current["region"],
                "lag_1": lag1,
                "lag_2": lag2,
                "lag_3": _value(nodes, node, _shift_days(day, -3), "mean"),
                "lag_7": _value(nodes, node, _shift_days(day, -7), "mean"),
                "lag_14": _value(nodes, node, _shift_days(day, -14), "mean"),
                "lag_28": _value(nodes, node, _shift_days(day, -28), "mean"),
                "lag_1_min": lag1_min,
                "lag_1_max": lag1_max,
                "lag_1_change": (lag1 - lag2) if lag1 is not None and lag2 is not None else None,
                "lag_1_negative": 1.0 if lag1_min is not None and lag1_min < 0 else 0.0,
                "rolling_mean_7": rolling7["mean"],
                "rolling_mean_14": rolling14["mean"],
                "rolling_mean_30": rolling30["mean"],
                "rolling_median_30": rolling30["median"],
                "rolling_std_7": rolling7["std"],
                "rolling_std_14": rolling14["std"],
                "rolling_std_30": rolling30["std"],
                "rolling_min_7": rolling7["min"],
                "rolling_max_7": rolling7["max"],
                "rolling_count_30": rolling30["count"],
                "cross_median": cross_stats["cross_median"],
                "cross_mean": cross_stats["cross_mean"],
                "cross_std": cross_stats["cross_std"],
                "cross_min": cross_stats["cross_min"],
                "cross_max": cross_stats["cross_max"],
                "cross_spread": cross_stats["cross_spread"],
                "node_relative_to_market": mean_value - cross_stats["cross_median"],
                "baseline_persistence": lag1,
                "baseline_lag7": _value(nodes, node, _shift_days(day, -7), "mean"),
                "baseline_rolling7": rolling7["mean"],
                "baseline_seasonal": seasonal if seasonal is not None else rolling30["median"],
                "residual_anchor": float(anchor),
                "baseline_anchor": float(anchor),
                "weekday": float((date.fromisoformat(day).weekday() + 1) % 7),
                "month": float(date.fromisoformat(day).month),
                "day_of_month": float(date.fromisoformat(day).day),
                "season_code": float(_season_code(date.fromisoformat(day).month)),
                "expected_periods": float(current["expected_periods"]),
                "is_weekend": 1.0 if date.fromisoformat(day).weekday() >= 5 else 0.0,
                "is_dst_period_day": 0.0 if int(current["expected_periods"]) == 48 else 1.0,
                "feature_is_interim": 0.0 if current["price_type"] == "final" else 1.0,
            }
            if include_target and target_row is not None and target_row["price_type"] == "final":
                row["target"] = float(target_row["mean"])
                row["target_residual"] = float(target_row["mean"]) - float(anchor)
                row["target_status"] = target_row["status"]
                row["target_price_type"] = target_row["price_type"]
            rows.append(row)
    return pd.DataFrame(rows)


def fit_category_maps(data: pd.DataFrame) -> dict[str, dict[str, int]]:
    maps: dict[str, dict[str, int]] = {}
    for column in CATEGORICAL_SOURCES:
        values = sorted(str(value) for value in data[column].dropna().unique().tolist())
        maps[column] = {value: index for index, value in enumerate(values)}
    return maps


def apply_category_maps(
    data: pd.DataFrame,
    maps: dict[str, dict[str, int]],
) -> pd.DataFrame:
    prepared = data.copy()
    for column in CATEGORICAL_SOURCES:
        encoded = f"{column}_code"
        prepared[encoded] = prepared[column].map(maps.get(column, {})).fillna(-1).astype(int)
    for column in NUMERIC_FEATURES:
        if column not in prepared.columns:
            prepared[column] = np.nan
    return prepared


def _clean_pairs(actual: np.ndarray, predicted: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    y = np.asarray(actual, dtype=float)
    p = np.asarray(predicted, dtype=float)
    mask = np.isfinite(y) & np.isfinite(p)
    return y[mask], p[mask]


def _mae(actual: np.ndarray, predicted: np.ndarray) -> float | None:
    y, p = _clean_pairs(actual, predicted)
    return float(np.mean(np.abs(y - p))) if len(y) else None


def _rmse(actual: np.ndarray, predicted: np.ndarray) -> float | None:
    y, p = _clean_pairs(actual, predicted)
    return float(np.sqrt(np.mean((y - p) ** 2))) if len(y) else None


def _medae(actual: np.ndarray, predicted: np.ndarray) -> float | None:
    y, p = _clean_pairs(actual, predicted)
    return float(np.median(np.abs(y - p))) if len(y) else None


def _round(value: float | None, digits: int = 3) -> float | None:
    return None if value is None or not np.isfinite(value) else round(float(value), digits)


def calibrate_interval(
    actual: np.ndarray,
    raw_lower: np.ndarray,
    raw_upper: np.ndarray,
) -> dict[str, float]:
    """Split-conformal offsets fitted only on the validation split."""
    y = np.asarray(actual, dtype=float)
    mask = np.isfinite(y) & np.isfinite(raw_lower) & np.isfinite(raw_upper)
    if not mask.any():
        return {"lowerOffset": 0.0, "upperOffset": 0.0}
    residual_lower = y[mask] - np.asarray(raw_lower, dtype=float)[mask]
    residual_upper = y[mask] - np.asarray(raw_upper, dtype=float)[mask]
    lower_offset = float(np.quantile(residual_lower, LOWER_ALPHA / 2))
    upper_offset = float(np.quantile(residual_upper, 1 - LOWER_ALPHA / 2))
    return {"lowerOffset": lower_offset, "upperOffset": upper_offset}


def apply_interval(
    raw_lower: np.ndarray,
    raw_upper: np.ndarray,
    calibration: dict[str, float],
) -> tuple[np.ndarray, np.ndarray]:
    lower = np.asarray(raw_lower, dtype=float) + calibration.get("lowerOffset", 0.0)
    upper = np.asarray(raw_upper, dtype=float) + calibration.get("upperOffset", 0.0)
    return lower, np.maximum(lower, upper)


def _point_metrics(actual: np.ndarray, predicted: np.ndarray) -> dict[str, float | None]:
    return {
        "mae": _round(_mae(actual, predicted)),
        "rmse": _round(_rmse(actual, predicted)),
        "medianAbsoluteError": _round(_medae(actual, predicted)),
        "count": int(np.isfinite(np.asarray(actual, dtype=float)).sum()),
    }


def _quantile_loss(actual: np.ndarray, predicted: np.ndarray, quantile: float) -> float | None:
    y, p = _clean_pairs(actual, predicted)
    if not len(y):
        return None
    residual = y - p
    return float(np.mean(np.maximum(quantile * residual, (quantile - 1) * residual)))


def _interval_score(actual: np.ndarray, lower: np.ndarray, upper: np.ndarray, alpha: float) -> float | None:
    y = np.asarray(actual, dtype=float)
    lo = np.asarray(lower, dtype=float)
    hi = np.asarray(upper, dtype=float)
    mask = np.isfinite(y) & np.isfinite(lo) & np.isfinite(hi)
    if not mask.any():
        return None
    y, lo, hi = y[mask], lo[mask], hi[mask]
    width = hi - lo
    penalty = (2 / alpha) * (np.maximum(lo - y, 0) + np.maximum(y - hi, 0))
    return float(np.mean(width + penalty))


def _interval_metrics(
    actual: np.ndarray,
    lower: np.ndarray,
    upper: np.ndarray,
    point: np.ndarray | None = None,
) -> dict[str, float | None]:
    y = np.asarray(actual, dtype=float)
    lo = np.asarray(lower, dtype=float)
    hi = np.asarray(upper, dtype=float)
    mask = np.isfinite(y) & np.isfinite(lo) & np.isfinite(hi)
    if not mask.any():
        return {
            "nominalCoverage": 1 - INTERVAL_ALPHA,
            "empiricalCoverage": None,
            "averageWidth": None,
            "intervalScore": None,
            "quantileLossP10": None,
            "quantileLossP50": None,
            "quantileLossP90": None,
            "quantileConsistency": None,
            "count": 0,
        }
    y, lo, hi = y[mask], lo[mask], hi[mask]
    consistency = None
    if point is not None:
        p = np.asarray(point, dtype=float)[mask]
        finite = np.isfinite(p)
        consistency = float(np.mean((lo[finite] <= p[finite]) & (p[finite] <= hi[finite]))) if finite.any() else None
    return {
        "nominalCoverage": 1 - INTERVAL_ALPHA,
        "empiricalCoverage": _round(float(np.mean((y >= lo) & (y <= hi)))),
        "averageWidth": _round(float(np.mean(hi - lo))),
        "intervalScore": _round(_interval_score(y, lo, hi, INTERVAL_ALPHA)),
        "quantileLossP10": _round(_quantile_loss(y, lo, 0.1)),
        "quantileLossP50": _round(_quantile_loss(y, point, 0.5)) if point is not None else None,
        "quantileLossP90": _round(_quantile_loss(y, hi, 0.9)),
        "quantileConsistency": _round(consistency),
        "count": int(len(y)),
    }


def evaluate_split(
    data: pd.DataFrame,
    predictions: dict[str, np.ndarray],
    *,
    train_data: pd.DataFrame,
    name: str,
) -> dict[str, Any]:
    """Evaluate all metrics on one identical finite sample mask."""
    frame = data.copy()
    frame["prediction"] = np.asarray(predictions["p50"], dtype=float)
    frame["lower"] = np.asarray(predictions["p10"], dtype=float)
    frame["upper"] = np.asarray(predictions["p90"], dtype=float)
    baseline_names = ("persistence", "lag7", "rolling7", "seasonal", "anchor")
    for baseline in baseline_names:
        frame[f"baseline_{baseline}"] = pd.to_numeric(frame[f"baseline_{baseline}"], errors="coerce")

    columns = ["target", "prediction", "lower", "upper", *[f"baseline_{name}" for name in baseline_names]]
    mask = np.isfinite(frame[columns].to_numpy(dtype=float)).all(axis=1)
    frame = frame.loc[mask].reset_index(drop=True)
    result: dict[str, Any] = {
        "name": name,
        "evaluatedSamples": int(len(frame)),
        "models": {},
        "baselines": {},
        "groups": {},
    }
    if frame.empty:
        return result

    actual = frame["target"].to_numpy(dtype=float)
    result["models"]["lightgbm_p50"] = _point_metrics(actual, frame["prediction"].to_numpy(dtype=float))
    result["interval"] = _interval_metrics(
        actual,
        frame["lower"].to_numpy(dtype=float),
        frame["upper"].to_numpy(dtype=float),
        frame["prediction"].to_numpy(dtype=float),
    )
    for baseline in baseline_names:
        result["baselines"][baseline] = _point_metrics(actual, frame[f"baseline_{baseline}"].to_numpy(dtype=float))

    frame["season"] = frame["target_date"].map(
        lambda value: ["Summer", "Autumn", "Winter", "Spring"][_season_code(int(value[5:7]))]
    )
    frame["targetYear"] = frame["target_date"].str.slice(0, 4)
    frame["targetMonth"] = frame["target_date"].str.slice(5, 7)
    thresholds = train_data.groupby("node")["target"].quantile(0.9)
    frame["extremeHigh"] = frame["target"] >= frame["node"].map(thresholds)
    frame["negativeTarget"] = frame["target"] < 0

    groups = (
        ("island", "island"),
        ("season", "season"),
        ("month", "targetMonth"),
        ("targetYear", "targetYear"),
        ("node", "node"),
    )
    for group_name, column in groups:
        grouped: dict[str, Any] = {}
        for key, subset in frame.groupby(column, sort=True):
            grouped[str(key)] = {
                "count": int(len(subset)),
                "model": _point_metrics(subset["target"].to_numpy(), subset["prediction"].to_numpy()),
                "persistence": _point_metrics(subset["target"].to_numpy(), subset["baseline_persistence"].to_numpy()),
                "interval": _interval_metrics(
                    subset["target"].to_numpy(),
                    subset["lower"].to_numpy(),
                    subset["upper"].to_numpy(),
                    subset["prediction"].to_numpy(),
                ),
            }
        result["groups"][group_name] = grouped

    for flag in ("extremeHigh", "negativeTarget"):
        subset = frame[frame[flag]]
        result["groups"][flag] = {
            "model": _point_metrics(subset["target"].to_numpy(), subset["prediction"].to_numpy()),
            "persistence": _point_metrics(subset["target"].to_numpy(), subset["baseline_persistence"].to_numpy()),
            "interval": _interval_metrics(
                subset["target"].to_numpy(),
                subset["lower"].to_numpy(),
                subset["upper"].to_numpy(),
                subset["prediction"].to_numpy(),
            ),
            "count": int(len(subset)),
        }
    return result


def _dataset_fingerprint(processed_dir: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(Path(processed_dir).glob("prices_*.parquet")):
        digest.update(path.name.encode("utf-8"))
        digest.update(str(path.stat().st_size).encode("utf-8"))
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
    return digest.hexdigest()


def _frame_fingerprint(frame: pd.DataFrame) -> str:
    digest = hashlib.sha256()
    for row in frame[["target_date", "node", "target"]].itertuples(index=False, name=None):
        digest.update(f"{row[0]}|{row[1]}|{float(row[2]):.6f};".encode("utf-8"))
    return digest.hexdigest()


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def point_in_time_audit(prepared: pd.DataFrame) -> dict[str, Any]:
    """Record structural checks for publication timing and leakage controls."""
    target_after_feature = bool((prepared["target_date"] > prepared["date"]).all())
    labels_final = bool((prepared["target_price_type"] == "final").all())
    no_target_features = bool(not ({"target", "target_residual"} & set(FEATURE_COLUMNS)))
    gap_lag_policy = "Calendar-day lags; unavailable dates remain NaN and are never filled."
    interim_feature_flag = bool("feature_is_interim" in FEATURE_COLUMNS)
    return {
        "targetDateAfterFeatureDate": target_after_feature,
        "allTrainingLabelsFinal": labels_final,
        "targetsExcludedFromFeatureColumns": no_target_features,
        "interimFeatureFlagPresent": interim_feature_flag,
        "calendarLagPolicy": gap_lag_policy,
        "forecastCutoff": "Features available by end of trading date D; target is trading date D+1.",
        "passed": bool(target_after_feature and labels_final and no_target_features and interim_feature_flag),
    }


def _feature_importance(model: lgb.Booster) -> list[dict[str, Any]]:
    gains = model.feature_importance(importance_type="gain")
    rows = [
        {"feature": name, "gain": _round(float(gain))}
        for name, gain in zip(FEATURE_COLUMNS, gains, strict=False)
    ]
    return sorted(rows, key=lambda row: row["gain"] or 0, reverse=True)


def run_walk_forward_backtest(
    prepared: pd.DataFrame,
    *,
    seed: int,
    folds: list[dict[str, str]] | None = None,
) -> list[dict[str, Any]]:
    """Run the fixed walk-forward protocol without changing model configuration."""
    results: list[dict[str, Any]] = []
    model_params = {
        key: value
        for key, value in TRAIN_CONFIG.items()
        if key not in {"num_boost_round", "early_stopping_rounds"}
    }
    for fold in (folds or WALK_FORWARD_FOLDS):
        started = time.perf_counter()
        train = prepared[prepared["target_date"] <= fold["train_end"]].reset_index(drop=True)
        validation = prepared[
            (prepared["target_date"] >= fold["validation_start"])
            & (prepared["target_date"] <= fold["validation_end"])
        ].reset_index(drop=True)
        test = prepared[
            (prepared["target_date"] >= fold["test_start"])
            & (prepared["target_date"] <= fold["test_end"])
        ].reset_index(drop=True)
        if train.empty or validation.empty or test.empty:
            raise ValueError(f"Walk-forward fold {fold['name']} has an empty split")

        fold_models: dict[float, lgb.Booster] = {}
        for quantile in QUANTILES:
            params = {
                **model_params,
                "objective": "quantile",
                "alpha": quantile,
                "metric": "quantile",
                "seed": seed,
                "bagging_seed": seed,
                "feature_fraction_seed": seed,
                "data_random_seed": seed,
            }
            dtrain = lgb.Dataset(
                train[FEATURE_COLUMNS],
                label=train["target_residual"],
                categorical_feature=CATEGORICAL_FEATURES,
                free_raw_data=False,
            )
            dvalid = lgb.Dataset(
                validation[FEATURE_COLUMNS],
                label=validation["target_residual"],
                categorical_feature=CATEGORICAL_FEATURES,
                reference=dtrain,
                free_raw_data=False,
            )
            fold_models[quantile] = lgb.train(
                params,
                dtrain,
                num_boost_round=int(TRAIN_CONFIG["num_boost_round"]),
                valid_sets=[dvalid],
                valid_names=["validation"],
                callbacks=[lgb.early_stopping(int(TRAIN_CONFIG["early_stopping_rounds"]), verbose=False)],
            )

        raw_validation = {
            str(quantile): fold_models[quantile].predict(validation[FEATURE_COLUMNS]) for quantile in QUANTILES
        }
        calibration = calibrate_interval(
            validation["target_residual"].to_numpy(dtype=float),
            raw_validation["0.1"],
            raw_validation["0.9"],
        )
        raw_test = {
            str(quantile): fold_models[quantile].predict(test[FEATURE_COLUMNS]) for quantile in QUANTILES
        }
        lower, upper = apply_interval(raw_test["0.1"], raw_test["0.9"], calibration)
        anchor = test["residual_anchor"].to_numpy(dtype=float)
        predictions = {
            "p50": raw_test["0.5"] + anchor,
            "p10": lower + anchor,
            "p90": upper + anchor,
        }
        results.append(
            {
                "name": fold["name"],
                "protocol": fold,
                "rows": {"train": len(train), "validation": len(validation), "test": len(test)},
                "seconds": _round(time.perf_counter() - started),
                "evaluation": evaluate_split(test, predictions, train_data=train, name=fold["name"]),
            }
        )
    return results


def _data_version(manifest_path: Path | None) -> str | None:
    if manifest_path is None or not Path(manifest_path).exists():
        return None
    try:
        payload = _read_json(Path(manifest_path))
        return str(payload.get("dataVersion")) if payload.get("dataVersion") else None
    except (OSError, ValueError):
        return None


def _stale_status(data_version: str | None, generated_at: str) -> dict[str, Any]:
    if not data_version:
        return {"isStale": True, "staleReason": "data version unavailable", "ageDays": None}
    try:
        version_date = date.fromisoformat(data_version[:10])
        generated_date = date.fromisoformat(generated_at[:10])
        age = (generated_date - version_date).days
    except ValueError:
        return {"isStale": True, "staleReason": "invalid data version", "ageDays": None}
    return {
        "isStale": age > STALE_AFTER_DAYS,
        "staleReason": None if age <= STALE_AFTER_DAYS else f"data version is {age} days old",
        "ageDays": age,
    }


def build_forecast_payload(
    *,
    daily: pd.DataFrame,
    feature_rows: pd.DataFrame,
    predictions: dict[str, np.ndarray],
    metadata: dict[str, Any],
    generated_at: str,
    model_dir: Path,
    forecast_generation_seconds: float,
) -> dict[str, Any]:
    nodes = _node_index(daily)
    published_dates = sorted(daily["date"].unique().tolist())
    as_of = published_dates[-1] if published_dates else None
    rows: list[dict[str, Any]] = []

    for position, row in enumerate(feature_rows.itertuples(index=False)):
        target_date = str(row.target_date)
        actual_row = nodes.get(str(row.node), {}).get(target_date)
        actual = float(actual_row["mean"]) if actual_row else None
        point = float(predictions["p50"][position])
        if actual_row is not None:
            record_kind = "historical_backtest"
        elif as_of is not None and target_date > as_of:
            record_kind = "operational_forecast"
        else:
            record_kind = "unpublished_target"
        rows.append(
            {
                "node": str(row.node),
                "label": str(row.label),
                "featureDate": str(row.date),
                "targetDate": target_date,
                "forecastDate": target_date,
                "p10": _round(float(predictions["p10"][position])),
                "p50": _round(point),
                "p90": _round(float(predictions["p90"][position])),
                "actual": _round(actual),
                "observedPrice": _round(actual),
                "isObserved": actual is not None,
                "absoluteError": _round(abs(point - actual)) if actual is not None else None,
                "recordKind": record_kind,
                "targetStatus": actual_row["status"] if actual_row else "unpublished",
                "isFuture": record_kind == "operational_forecast",
                "valueKind": "model_output",
                "illustrative": False,
            }
        )

    kinds = [row["recordKind"] for row in rows]
    record_composition = {
        "total": len(rows),
        "historicalBacktest": kinds.count("historical_backtest"),
        "operationalForecast": kinds.count("operational_forecast"),
        "unpublishedTarget": kinds.count("unpublished_target"),
        "distinctNodes": len({row["node"] for row in rows}),
        "distinctTargetDates": len({row["targetDate"] for row in rows}),
    }
    target_dates_valid = all(
        str(row.target_date) == _shift_days(str(row.date), 1)
        for row in feature_rows.itertuples(index=False)
    )
    schema_consistency = {
        "allTargetDatesAreNextCalendarDay": target_dates_valid,
        "allValuesAreModelOutputs": all(row["valueKind"] == "model_output" for row in rows),
        "noIllustrativeValues": all(row["illustrative"] is False for row in rows),
        "allP10LeP90": all(
            row["p10"] is not None and row["p90"] is not None and row["p10"] <= row["p90"]
            for row in rows
        ),
        "asOf": as_of,
    }

    data_version = metadata.get("dataVersion")
    stale = _stale_status(data_version, generated_at)
    model_size = sum(
        path.stat().st_size for path in Path(model_dir).glob("model_*.txt")
    )
    return {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "generatedAt": generated_at,
        "generatedFor": generated_at[:10],
        "asOf": as_of,
        "dataVersion": data_version,
        "staleAfterDays": STALE_AFTER_DAYS,
        "isStale": stale["isStale"],
        "staleReason": stale["staleReason"],
        "dataAgeDays": stale["ageDays"],
        "source": "offline_lightgbm_model",
        "model": {
            "version": metadata.get("modelVersion"),
            "featureVersion": metadata.get("featureVersion"),
            "hashes": metadata.get("modelHashes", {}),
            "calibration": metadata.get("calibration", {}),
            "testSetStatus": metadata.get("testSetStatus"),
            "experimentHistory": metadata.get("experimentHistory", []),
            "futureEvaluationStrategy": metadata.get("futureEvaluationStrategy"),
            "pointInTimeAudit": metadata.get("pointInTimeAudit", {}),
            "featureImportance": metadata.get("featureImportance", []),
            "walkForward": metadata.get("walkForward", []),
            "evaluation": metadata.get("evaluation", {}),
            "limitations": metadata.get("limitations", []),
        },
        "valueKind": "model_output",
        "illustrative": False,
        "forecastGenerationSeconds": _round(forecast_generation_seconds),
        "modelSizeBytes": model_size,
        "trainingTimeSeconds": metadata.get("trainingTimeSeconds"),
        "evaluation": metadata.get("evaluation", {}).get("test", {}).get("models", {}).get("lightgbm_p50", {}),
        "predictionInterval": metadata.get("evaluation", {}).get("test", {}).get("interval", {}),
        "developmentHoldoutNotice": "The 2025-09 onward split was indirectly used for model selection and is not an untouched final test set.",
        "recordComposition": record_composition,
        "schemaConsistency": schema_consistency,
        "nodes": rows,
        "notes": {
            "forecast": "One-step next-day nodal daily mean price in NZ$/MWh. Values are actual model outputs, not illustrative examples.",
            "recordKind": "historical_backtest has observed prices; operational_forecast targets dates after the data cut-off; unpublished_target has no published price.",
            "stale": "Forecasts become stale after the configured data-version age.",
            "interval": "Nominal 90% intervals use LightGBM quantiles with split-conformal calibration on validation only.",
        },
    }


def train_forecast(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    report_path: Path | None = None,
    manifest_path: Path | None = None,
    splits: dict[str, str] | None = None,
    walk_forward_folds: list[dict[str, str]] | None = None,
    history_days: int = 30,
    seed: int = DEFAULT_SEED,
) -> dict[str, Any]:
    """Train the approved LightGBM MVP and persist all artifacts."""
    started = time.perf_counter()
    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    split_config = {**DEFAULT_SPLITS, **(splits or {})}

    daily = load_daily_frame(Path(processed_dir))
    dataset = build_feature_rows(daily, include_target=True)
    dataset = dataset[dataset["target"].notna() & dataset["target_residual"].notna()].reset_index(drop=True)
    if dataset.empty:
        raise ValueError("No training rows with final next-day targets")

    category_maps = fit_category_maps(dataset)
    prepared = apply_category_maps(dataset, category_maps)

    train_mask = prepared["target_date"] <= split_config["train_end"]
    validation_mask = (
        (prepared["target_date"] >= split_config["validation_start"])
        & (prepared["target_date"] <= split_config["validation_end"])
    )
    test_mask = prepared["target_date"] >= split_config["test_start"]
    train_data = prepared[train_mask].reset_index(drop=True)
    validation_data = prepared[validation_mask].reset_index(drop=True)
    test_data = prepared[test_mask].reset_index(drop=True)
    if train_data.empty or validation_data.empty or test_data.empty:
        raise ValueError("Chronological train/validation/test splits must all contain rows")

    models: dict[float, lgb.Booster] = {}
    best_iterations: dict[str, int] = {}
    model_params = {
        key: value
        for key, value in TRAIN_CONFIG.items()
        if key not in {"num_boost_round", "early_stopping_rounds"}
    }
    for quantile in QUANTILES:
        params = {
            **model_params,
            "objective": "quantile",
            "alpha": quantile,
            "metric": "quantile",
            "seed": seed,
            "bagging_seed": seed,
            "feature_fraction_seed": seed,
            "data_random_seed": seed,
        }
        dtrain = lgb.Dataset(
            train_data[FEATURE_COLUMNS],
            label=train_data["target_residual"],
            categorical_feature=CATEGORICAL_FEATURES,
            free_raw_data=False,
        )
        dvalid = lgb.Dataset(
            validation_data[FEATURE_COLUMNS],
            label=validation_data["target_residual"],
            categorical_feature=CATEGORICAL_FEATURES,
            reference=dtrain,
            free_raw_data=False,
        )
        model = lgb.train(
            params,
            dtrain,
            num_boost_round=int(TRAIN_CONFIG["num_boost_round"]),
            valid_sets=[dvalid],
            valid_names=["validation"],
            callbacks=[lgb.early_stopping(int(TRAIN_CONFIG["early_stopping_rounds"]), verbose=False)],
        )
        models[quantile] = model
        best_iterations[str(quantile)] = int(model.best_iteration or model.current_iteration())
        model.save_model(str(model_dir / f"model_{int(quantile * 100):02d}.txt"))

    def predict(frame: pd.DataFrame) -> dict[str, np.ndarray]:
        residual = {
            str(quantile): models[quantile].predict(frame[FEATURE_COLUMNS]) for quantile in QUANTILES
        }
        lower, upper = apply_interval(residual["0.1"], residual["0.9"], calibration)
        anchor = frame["residual_anchor"].to_numpy(dtype=float)
        return {
            "p50": residual["0.5"] + anchor,
            "p10": lower + anchor,
            "p90": upper + anchor,
            "rawP10": residual["0.1"],
            "rawP90": residual["0.9"],
        }

    validation_raw = {
        str(quantile): models[quantile].predict(validation_data[FEATURE_COLUMNS]) for quantile in QUANTILES
    }
    calibration = calibrate_interval(
        validation_data["target_residual"].to_numpy(dtype=float),
        validation_raw["0.1"],
        validation_raw["0.9"],
    )
    validation_predictions = predict(validation_data)
    test_predictions = predict(test_data)

    evaluation = {
        "validation": evaluate_split(validation_data, validation_predictions, train_data=train_data, name="validation"),
        "test": evaluate_split(test_data, test_predictions, train_data=train_data, name="test"),
    }
    training_seconds = time.perf_counter() - started
    point_in_time = point_in_time_audit(prepared)
    feature_importance = _feature_importance(models[TARGET_QUANTILE])
    model_hashes = {
        f"model_{int(quantile * 100):02d}.txt": _sha256_file(
            model_dir / f"model_{int(quantile * 100):02d}.txt"
        )
        for quantile in QUANTILES
    }
    walk_forward_started = time.perf_counter()
    walk_forward = run_walk_forward_backtest(
        prepared,
        seed=seed,
        folds=walk_forward_folds or WALK_FORWARD_FOLDS,
    )
    walk_forward_seconds = time.perf_counter() - walk_forward_started

    feature_definitions = {
        "version": FEATURE_VERSION,
        "numeric": NUMERIC_FEATURES,
        "categoricalSources": CATEGORICAL_SOURCES,
        "categoricalFeatures": CATEGORICAL_FEATURES,
        "categoricalMaps": category_maps,
        "lagPolicy": "Calendar-day lags; missing node-days and the December 2025 gap remain NaN.",
        "targetPolicy": "Label is the residual between next calendar day daily nodal mean and a persistence anchor; only Final target prices are used.",
        "publicationPolicy": "Features use prices published by the feature date, including Interim prices with an explicit flag.",
        "excludedSources": ["M5 anomaly events", "M6 historical aggregates", "weather", "demand", "outages"],
    }
    metadata: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "createdAt": _iso_now(),
        "seed": seed,
        "pythonVersion": platform.python_version(),
        "lightgbmVersion": lgb.__version__,
        "pandasVersion": pd.__version__,
        "numpyVersion": np.__version__,
        "trainingTimeSeconds": _round(training_seconds),
        "walkForwardSeconds": _round(walk_forward_seconds),
        "modelSizeBytes": sum(path.stat().st_size for path in model_dir.glob("model_*.txt")),
        "modelHashes": model_hashes,
        "datasetFingerprint": _dataset_fingerprint(Path(processed_dir)),
        "developmentHoldoutFingerprint": _frame_fingerprint(test_data),
        "dataVersion": _data_version(manifest_path),
        "configuration": TRAIN_CONFIG,
        "splits": split_config,
        "splitCounts": {
            "train": int(len(train_data)),
            "validation": int(len(validation_data)),
            "test": int(len(test_data)),
        },
        "bestIterations": best_iterations,
        "calibration": calibration,
        "featureDefinitions": feature_definitions,
        "evaluation": evaluation,
        "walkForward": walk_forward,
        "featureImportance": feature_importance,
        "pointInTimeAudit": point_in_time,
        "labelPolicy": "Final-only residual labels; Interim prices never used as supervised targets.",
        "targetMode": "residual_vs_persistence_anchor",
        "testSetStatus": "development_holdout_indirectly_used_for_model_selection",
        "experimentHistory": [
            "Direct-target LightGBM was trained first and evaluated on the 2025-09 onward holdout; its MAE was worse than persistence.",
            "That comparison indirectly used the holdout for model selection, so it is not an untouched final test set.",
            "The residual target was then adopted as the fixed architecture; no hyperparameter search was run against the holdout.",
        ],
        "futureEvaluationStrategy": FUTURE_EVALUATION_STRATEGY,
        "intervalPolicy": (
            "Nominal 90% LightGBM quantile intervals with split-conformal offsets calibrated on validation only. "
            "The reused development holdout is reported separately from the prospective future evaluation."
        ),
        "limitations": [
            "Price-only model; no weather, demand, fuel or outage inputs.",
            "Daily means smooth within-day spikes.",
            "Interim feature prices may be revised.",
            "December 2025 is a documented gap and is never filled.",
            "Extreme high-price events are not reliably predicted or covered by the intervals.",
            "The 2025-09 onward holdout was indirectly used for model selection; a prospective future evaluation is still required.",
        ],
    }
    _write_json(model_dir / "metadata.json", metadata)

    published_dates = sorted(daily["date"].unique().tolist())
    recent_dates = published_dates[-history_days:]
    recent_features = build_feature_rows(daily, feature_dates=recent_dates, include_target=False)
    recent_prepared = apply_category_maps(recent_features, category_maps)
    forecast_started = time.perf_counter()
    recent_predictions = predict(recent_prepared)
    forecast_seconds = time.perf_counter() - forecast_started
    payload = build_forecast_payload(
        daily=daily,
        feature_rows=recent_features,
        predictions=recent_predictions,
        metadata=metadata,
        generated_at=_iso_now(),
        model_dir=model_dir,
        forecast_generation_seconds=forecast_seconds,
    )
    _write_json(output_path, payload, compact=True)

    if report_path:
        write_model_report(report_path, metadata, payload)

    return {"metadata": metadata, "payload": payload, "evaluation": evaluation}


def infer_forecast(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    history_days: int = 30,
    manifest_path: Path | None = None,
) -> dict[str, Any]:
    """Generate forecasts from persisted artifacts without retraining."""
    model_dir = Path(model_dir)
    metadata = _read_json(model_dir / "metadata.json")
    feature_definitions = metadata["featureDefinitions"]
    category_maps = feature_definitions["categoricalMaps"]
    calibration = metadata["calibration"]

    model_paths = {
        f"model_{int(quantile * 100):02d}.txt": model_dir / f"model_{int(quantile * 100):02d}.txt"
        for quantile in QUANTILES
    }
    expected_hashes = metadata.get("modelHashes", {})
    for name, path in model_paths.items():
        if name in expected_hashes and _sha256_file(path) != expected_hashes[name]:
            raise ValueError(f"Model artifact hash mismatch for {name}")
    models = {
        quantile: lgb.Booster(model_file=str(model_paths[f"model_{int(quantile * 100):02d}.txt"]))
        for quantile in QUANTILES
    }
    daily = load_daily_frame(Path(processed_dir))
    published_dates = sorted(daily["date"].unique().tolist())
    recent_dates = published_dates[-history_days:]
    features = build_feature_rows(daily, feature_dates=recent_dates, include_target=False)
    prepared = apply_category_maps(features, category_maps)

    raw = {
        str(quantile): models[quantile].predict(prepared[FEATURE_COLUMNS]) for quantile in QUANTILES
    }
    lower, upper = apply_interval(raw["0.1"], raw["0.9"], calibration)
    anchor = prepared["residual_anchor"].to_numpy(dtype=float)
    predictions = {"p50": raw["0.5"] + anchor, "p10": lower + anchor, "p90": upper + anchor}

    started = time.perf_counter()
    payload = build_forecast_payload(
        daily=daily,
        feature_rows=features,
        predictions=predictions,
        metadata=metadata,
        generated_at=_iso_now(),
        model_dir=model_dir,
        forecast_generation_seconds=time.perf_counter() - started,
    )
    if manifest_path is not None and Path(manifest_path).exists():
        payload["dataVersion"] = _data_version(manifest_path)
        stale = _stale_status(payload["dataVersion"], payload["generatedAt"])
        payload["isStale"] = stale["isStale"]
        payload["staleReason"] = stale["staleReason"]
        payload["dataAgeDays"] = stale["ageDays"]
    _write_json(output_path, payload, compact=True)
    return payload


def write_model_report(report_path: Path, metadata: dict[str, Any], payload: dict[str, Any]) -> None:
    """Write a human-readable model card with actual experimental results."""
    holdout = metadata["evaluation"]["test"]
    validation = metadata["evaluation"]["validation"]
    point = holdout["models"]["lightgbm_p50"]
    interval = holdout["interval"]
    node_metrics = holdout["groups"]["node"]
    by_node_mae = {
        key: value["model"]["mae"] for key, value in node_metrics.items() if value["model"]["mae"] is not None
    }
    best_nodes = sorted(by_node_mae.items(), key=lambda item: item[1])[:5]
    worst_nodes = sorted(by_node_mae.items(), key=lambda item: item[1], reverse=True)[:5]

    lines = [
        "# M7-A Forecast Model Card",
        "",
        f"- Model version: `{MODEL_VERSION}`",
        f"- Feature version: `{FEATURE_VERSION}`",
        f"- Target mode: `{metadata.get('targetMode', 'direct')}`",
        f"- Created: `{metadata['createdAt']}`",
        f"- Library versions: LightGBM `{metadata['lightgbmVersion']}`, pandas `{metadata['pandasVersion']}`, numpy `{metadata['numpyVersion']}`",
        f"- Seed: `{metadata['seed']}`",
        "",
        "## Experimental history and test-set status",
        "",
    ]
    lines.extend(f"- {item}" for item in metadata["experimentHistory"])
    lines.extend(
        [
            f"- Test-set status: `{metadata['testSetStatus']}`",
            f"- Future evaluation strategy: {metadata['futureEvaluationStrategy']}",
            "",
            "The 2025-09 onward split is called the development holdout below. It is not an untouched final test set.",
            "",
            "## Objective",
            "",
            "Predict the next calendar day's nodal daily mean price in NZ$/MWh by learning a residual over a persistence anchor, using only information published by the feature date.",
            "",
            "## Data and leakage controls",
            "",
            f"- Training rows: `{metadata['splitCounts']['train']}`",
            f"- Validation rows: `{metadata['splitCounts']['validation']}`",
            f"- Development holdout rows: `{metadata['splitCounts']['test']}`",
            f"- Splits: `{metadata['splits']}`",
            f"- Dataset fingerprint: `{metadata['datasetFingerprint']}`",
            f"- Development holdout fingerprint: `{metadata['developmentHoldoutFingerprint']}`",
            f"- Point-in-time audit: `{metadata['pointInTimeAudit']}`",
            "- Final-only labels; Interim prices are features with an explicit flag only.",
            "- Calendar-aware lags; missing node-days and the December 2025 gap are never filled.",
            "- No M5 anomaly features, M6 aggregates, weather, demand, fuel or outage data are used.",
            "",
            "## Training and artifacts",
            "",
            f"- Actual training time: `{metadata['trainingTimeSeconds']} s`",
            f"- Fixed walk-forward backtest time: `{metadata['walkForwardSeconds']} s`",
            f"- Model size: `{metadata['modelSizeBytes']} bytes`",
            f"- Model hashes: `{metadata['modelHashes']}`",
            f"- Forecast generation time: `{payload['forecastGenerationSeconds']} s`",
            f"- Best iterations: `{metadata['bestIterations']}`",
            "- Persisted artifacts: `model_10.txt`, `model_50.txt`, `model_90.txt`, `metadata.json`.",
            "",
            "## Chronological walk-forward backtesting",
            "",
            "| Fold | Test window | Evaluated samples | Model MAE | Persistence MAE | Lag7 MAE | Anchor MAE | Empirical coverage |",
            "|---|---|---:|---:|---:|---:|---:|---:|",
        ]
    )
    for fold in metadata["walkForward"]:
        evaluation = fold["evaluation"]
        lines.append(
            f"| {fold['name']} | {fold['protocol']['test_start']} → {fold['protocol']['test_end']} | "
            f"{evaluation.get('evaluatedSamples', 0)} | {evaluation['models']['lightgbm_p50']['mae']} | "
            f"{evaluation['baselines']['persistence']['mae']} | {evaluation['baselines']['lag7']['mae']} | "
            f"{evaluation['baselines']['anchor']['mae']} | {evaluation['interval']['empiricalCoverage']} |"
        )
    lines.extend(
        [
            "",
            "The fold protocol was fixed before the run and was not changed after inspecting results.",
            "",
            "## Results on validation and development holdout",
            "",
            "| Split | Samples | Model MAE | Model RMSE | Persistence MAE | Lag7 MAE | Anchor MAE | Rolling7 MAE | Seasonal MAE |",
            "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
        ]
    )
    for label, split in (("Validation", validation), ("Development holdout", holdout)):
        model = split["models"]["lightgbm_p50"]
        baselines = split["baselines"]
        lines.append(
            f"| {label} | {split.get('evaluatedSamples', 0)} | {model['mae']} | {model['rmse']} | "
            f"{baselines['persistence']['mae']} | {baselines['lag7']['mae']} | {baselines['anchor']['mae']} | "
            f"{baselines['rolling7']['mae']} | {baselines['seasonal']['mae']} |"
        )
    lines.extend(
        [
            "",
            "### Development holdout detail",
            "",
            f"- Median absolute error: `{point['medianAbsoluteError']} NZ$/MWh`",
            f"- Nominal interval coverage: `{interval['nominalCoverage']}`",
            f"- Empirical interval coverage: `{interval['empiricalCoverage']}`",
            f"- Mean interval width: `{interval['averageWidth']} NZ$/MWh`",
            f"- Winkler interval score: `{interval['intervalScore']}`",
            f"- Quantile losses: p10 `{interval['quantileLossP10']}`, p50 `{interval['quantileLossP50']}`, p90 `{interval['quantileLossP90']}`",
            f"- Quantile consistency p10 ≤ p50 ≤ p90: `{interval['quantileConsistency']}`",
            "",
            "### Grouped evaluation",
            "",
            f"- Extreme high-price slice: `{holdout['groups']['extremeHigh']}`",
            f"- Negative-price slice: `{holdout['groups']['negativeTarget']}`",
            f"- Seasons: `{holdout['groups']['season']}`",
            f"- Months: `{holdout['groups']['month']}`",
            f"- Target years: `{holdout['groups']['targetYear']}`",
            f"- Best nodes by MAE: `{best_nodes}`",
            f"- Worst nodes by MAE: `{worst_nodes}`",
            "",
            "Full per-node, per-month and per-season results with sample counts are persisted in `metadata.json`.",
            "",
            "## Explainability",
            "",
            "Top p50-model features by LightGBM gain:",
            "",
        ]
    )
    for row in metadata["featureImportance"][:15]:
        lines.append(f"- `{row['feature']}`: {row['gain']}")
    lines.extend(
        [
            "",
            "## Static forecast output",
            "",
            f"- Output: `public/data/v1/forecasts.json`",
            f"- Generated: `{payload['generatedAt']}`",
            f"- Data version: `{payload['dataVersion']}`",
            f"- As of: `{payload['asOf']}`",
            f"- Stale after: `{payload['staleAfterDays']} days`",
            f"- Is stale: `{payload['isStale']}`",
            f"- Record composition: `{payload['recordComposition']}`",
            f"- Schema consistency: `{payload['schemaConsistency']}`",
            "- Every value is `valueKind = model_output` and `illustrative = false`.",
            "- `historical_backtest` rows include observed prices; `operational_forecast` rows target dates after the data cut-off; `unpublished_target` rows have no published price.",
            "",
            "## Limitations",
            "",
        ]
    )
    lines.extend(f"- {item}" for item in metadata["limitations"])
    lines.append("- Results are descriptive forecasts, not trading advice.")
    Path(report_path).parent.mkdir(parents=True, exist_ok=True)
    Path(report_path).write_text("\n".join(lines) + "\n", encoding="utf-8")
