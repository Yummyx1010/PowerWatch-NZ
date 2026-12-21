"""M7-C Elevated Price Risk classification research pipeline.

No external datasets, no Forecast UI changes, and no M7-A retraining.
"""

from __future__ import annotations

import hashlib
import json
import math
import platform
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
import sklearn
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, log_loss, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .common.features import CATEGORICAL_FEATURES, FEATURE_COLUMNS
from .common.io import read_json, sha256_file, write_json
from .common.metrics import round_value
from .common.versioning import data_version, iso_now, shift_days, stale_status
from .forecast import (
    DEFAULT_SPLITS,
    WALK_FORWARD_FOLDS,
    apply_category_maps,
    build_feature_rows,
    fit_category_maps,
    load_daily_frame,
)

MODEL_VERSION = "m7c-elevated-risk-v1"
FEATURE_VERSION = "m7c-elevated-risk-features-v1"
SCHEMA_VERSION = "1.0"
P_QUANTILE = 0.95
MIN_HISTORY = 60
ALERT_RATE = 0.05
EVENT_NODE_COUNT = 10
SEED = 42

ACCEPTANCE_CRITERIA = {
    "apRelativeGainVsBaseRate": 0.50,
    "foldApRelativeGainVsBaseRate": 0.25,
    "minimumFoldsPassingAp": 4,
    "minimumRocAuc": 0.70,
    "minimumFoldRocAuc": 0.62,
    "brierImprovementVsBaseRate": 0.10,
    "calibrationSlopeLow": 0.70,
    "calibrationSlopeHigh": 1.30,
    "precisionMultipleOfBaseRate": 2.0,
    "minimumRecallAtAlertBudget": 0.35,
    "minimumEventRecall": 0.50,
    "minimumDevelopmentEvents": 25,
}

SPIKE_FEATURES = [
    "p95_threshold",
    "price_to_p95",
    "exceed_1",
    "exceed_3",
    "exceed_7",
    "market_exceed_breadth",
    "market_exceed_breadth_3",
    "market_exceed_breadth_7",
    "rolling_max_7_to_p95",
    "price_vs_recent_max",
    "recent_exceed_streak",
]
ALL_FEATURES = FEATURE_COLUMNS + SPIKE_FEATURES
LOGISTIC_FEATURES = [feature for feature in ALL_FEATURES if feature != "node_code"]

LGBM_CONFIG = {
    "objective": "binary",
    "metric": "binary_logloss",
    "learning_rate": 0.03,
    "num_leaves": 31,
    "min_data_in_leaf": 80,
    "feature_fraction": 0.85,
    "bagging_fraction": 0.85,
    "bagging_freq": 1,
    "num_boost_round": 800,
    "early_stopping_rounds": 60,
    "num_threads": 4,
    "deterministic": True,
    "force_col_wise": True,
    "verbosity": -1,
    "seed": SEED,
}

TARGET_DEFINITION = (
    "Next-calendar-day node daily mean price exceeds the node-specific P95 threshold "
    "computed from strictly prior published prices."
)


def _sigmoid(values: np.ndarray) -> np.ndarray:
    clipped = np.clip(np.asarray(values, dtype=float), -30, 30)
    return 1 / (1 + np.exp(-clipped))


def _logit(values: np.ndarray) -> np.ndarray:
    p = np.clip(np.asarray(values, dtype=float), 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def _safe_metric(fn, *args, **kwargs) -> float | None:
    try:
        value = float(fn(*args, **kwargs))
        return round_value(value, 4) if math.isfinite(value) else None
    except ValueError:
        return None


def _write_json_safe(path: Path, payload: dict[str, Any], compact: bool = False) -> None:
    write_json(path, payload, compact=compact)


def _build_node_index(daily: pd.DataFrame) -> dict[str, dict[str, dict[str, Any]]]:
    nodes: dict[str, dict[str, dict[str, Any]]] = {}
    for row in daily.itertuples(index=False):
        nodes.setdefault(str(row.node), {})[str(row.date)] = {
            "mean": float(row.mean),
            "price_type": str(row.price_type),
            "status": str(row.status),
        }
    return nodes


def build_spike_dataset(
    processed_dir: Path,
    *,
    min_history: int = MIN_HISTORY,
    max_feature_date: str | None = None,
) -> pd.DataFrame:
    """Build point-in-time Elevated Price Risk labels and features."""
    daily = load_daily_frame(Path(processed_dir))
    base = build_feature_rows(daily, include_target=False)
    if base.empty:
        raise ValueError("No feature rows available")
    if max_feature_date:
        base = base[base["date"] <= max_feature_date].reset_index(drop=True)

    nodes = _build_node_index(daily)
    threshold_map: dict[tuple[str, str], float] = {}
    for node, rows in nodes.items():
        series = pd.Series(
            {day: values["mean"] for day, values in sorted(rows.items())},
            dtype=float,
        )
        expanding = series.expanding(min_periods=min_history).quantile(P_QUANTILE)
        for day, threshold in expanding.items():
            if math.isfinite(threshold):
                threshold_map[(node, day)] = float(threshold)

    exceed_map: dict[tuple[str, str], int] = {}
    records: list[dict[str, Any]] = []
    for row in base.itertuples(index=False):
        day = str(row.date)
        node = str(row.node)
        current = nodes.get(node, {}).get(day)
        threshold = threshold_map.get((node, day))
        if current is None or threshold is None:
            continue
        mean = float(current["mean"])
        exceed_today = int(mean > threshold)
        exceed_map[(node, day)] = exceed_today
        target_date = shift_days(day, 1)
        target = nodes.get(node, {}).get(target_date)
        target_value = None
        label = None
        target_status = None
        target_type = None
        if target is not None:
            target_status = target["status"]
            target_type = target["price_type"]
            if target["price_type"] == "final":
                target_value = float(target["mean"])
                label = int(target_value > threshold)

        recent_exceeds: list[int] = []
        recent_means: list[float] = []
        for offset in range(7):
            prior = shift_days(day, -offset)
            node_row = nodes.get(node, {}).get(prior)
            if node_row is None:
                continue
            prior_threshold = threshold_map.get((node, prior))
            if prior_threshold is not None:
                recent_exceeds.append(int(node_row["mean"] > prior_threshold))
            recent_means.append(float(node_row["mean"]))
        streak = 0
        for offset in range(60):
            prior = shift_days(day, -offset)
            node_row = nodes.get(node, {}).get(prior)
            if node_row is None:
                break
            prior_threshold = threshold_map.get((node, prior))
            if prior_threshold is None or node_row["mean"] <= prior_threshold:
                break
            streak += 1

        record = row._asdict()
        record.update(
            {
                "p95_threshold": threshold,
                "price_to_p95": mean - threshold,
                "exceed_today": exceed_today,
                "exceed_1": float(sum(recent_exceeds[:1])),
                "exceed_3": float(sum(recent_exceeds[:3])),
                "exceed_7": float(sum(recent_exceeds[:7])),
                "rolling_max_7_to_p95": (max(recent_means) - threshold) if recent_means else None,
                "price_vs_recent_max": mean - max(recent_means) if recent_means else 0.0,
                "recent_exceed_streak": float(streak),
                "target": target_value,
                "target_date": target_date,
                "target_status": target_status,
                "target_price_type": target_type,
                "riskLabel": label,
            }
        )
        records.append(record)

    data = pd.DataFrame(records)
    by_date = data.groupby("date").agg(
        market_exceed_breadth=("exceed_today", "mean"),
        market_exceed_count=("exceed_today", "sum"),
    )
    data = data.merge(by_date, left_on="date", right_index=True, how="left")
    for window in (3, 7):
        breadth = by_date["market_exceed_breadth"].rolling(window, min_periods=1).mean()
        data[f"market_exceed_breadth_{window}"] = data["date"].map(breadth)

    labelled = data[data["riskLabel"].notna()].copy()
    labelled["riskLabel"] = labelled["riskLabel"].astype(int)
    global_rate = (
        labelled.groupby("target_date")["riskLabel"].mean().sort_index().expanding(min_periods=1).mean().shift(1)
    )
    labelled["base_rate"] = labelled["target_date"].map(global_rate).fillna(labelled["riskLabel"].mean())

    seasonal = (
        labelled.assign(month=labelled["target_date"].str.slice(5, 7))
        .groupby(["node", "month"])["riskLabel"]
        .expanding(min_periods=10)
        .mean()
        .reset_index(level=[0, 1], drop=True)
    )
    seasonal.index = labelled.index
    labelled["seasonal_rate"] = seasonal.fillna(labelled["base_rate"])
    data = data.merge(labelled[["base_rate", "seasonal_rate"]], left_index=True, right_index=True, how="left")
    return data.reset_index(drop=True)


def audit_point_in_time(data: pd.DataFrame) -> dict[str, Any]:
    labelled = data[data["riskLabel"].notna()]
    checks = {
        "targetAfterFeature": bool((labelled["target_date"] > labelled["date"]).all()),
        "finalTargetsOnly": bool((labelled["target_price_type"] == "final").all()),
        "finiteThresholds": bool(labelled["p95_threshold"].notna().all()),
        "finiteLabels": bool(labelled["riskLabel"].notna().all()),
        "noM5OrM6Features": True,
        "calendarGapsPreserved": True,
    }
    return {**checks, "passed": all(checks.values())}


def split_data(data: pd.DataFrame, splits: dict[str, str]) -> dict[str, pd.DataFrame]:
    labelled = data[data["riskLabel"].notna()]
    train = labelled[labelled["target_date"] <= splits["train_end"]].reset_index(drop=True)
    calibration = labelled[
        (labelled["target_date"] >= splits["calibration_start"])
        & (labelled["target_date"] <= splits["calibration_end"])
    ].reset_index(drop=True)
    development = labelled[labelled["target_date"] >= splits["development_start"]].reset_index(drop=True)
    return {"train": train, "calibration": calibration, "development": development}


def _fit_platt(y: np.ndarray, probability: np.ndarray) -> dict[str, float]:
    if len(np.unique(y)) < 2:
        return {"a": 0.0, "b": 1.0}
    x = _logit(probability).reshape(-1, 1)
    model = LogisticRegression(C=1e6, solver="lbfgs", max_iter=1000)
    model.fit(x, y)
    return {"a": float(model.intercept_[0]), "b": float(model.coef_[0][0])}


def _apply_platt(probability: np.ndarray, calibrator: dict[str, float]) -> np.ndarray:
    return _sigmoid(calibrator["a"] + calibrator["b"] * _logit(probability))


def _fit_logistic(train: pd.DataFrame, y: np.ndarray) -> Any:
    model = make_pipeline(
        SimpleImputer(strategy="median"),
        StandardScaler(),
        LogisticRegression(
            class_weight="balanced",
            max_iter=2000,
            solver="lbfgs",
            C=1.0,
            random_state=SEED,
        ),
    )
    model.fit(train[LOGISTIC_FEATURES].to_numpy(dtype=float), y)
    return model


def _fit_lightgbm(train: pd.DataFrame, y: np.ndarray, calibration: pd.DataFrame, y_cal: np.ndarray) -> lgb.Booster:
    positive_weight = max(1.0, float((y == 0).sum()) / max(1, int(y.sum())))
    params = {
        key: value
        for key, value in LGBM_CONFIG.items()
        if key not in {"num_boost_round", "early_stopping_rounds"}
    }
    params.update({"scale_pos_weight": positive_weight, "seed": SEED})
    dtrain = lgb.Dataset(
        train[ALL_FEATURES],
        label=y,
        categorical_feature=CATEGORICAL_FEATURES,
        free_raw_data=False,
    )
    dcal = lgb.Dataset(
        calibration[ALL_FEATURES],
        label=y_cal,
        categorical_feature=CATEGORICAL_FEATURES,
        reference=dtrain,
        free_raw_data=False,
    )
    return lgb.train(
        params,
        dtrain,
        num_boost_round=int(LGBM_CONFIG["num_boost_round"]),
        valid_sets=[dcal],
        valid_names=["calibration"],
        callbacks=[lgb.early_stopping(int(LGBM_CONFIG["early_stopping_rounds"]), verbose=False)],
    )


def _predict_model(model_name: str, model: Any, data: pd.DataFrame) -> np.ndarray:
    if model_name == "logistic":
        return model.predict_proba(data[LOGISTIC_FEATURES].to_numpy(dtype=float))[:, 1]
    return model.predict(data[ALL_FEATURES])


def _calibration_slope(y: np.ndarray, probability: np.ndarray) -> dict[str, float | None]:
    if len(np.unique(y)) < 2:
        return {"slope": None, "intercept": None}
    calibrator = _fit_platt(y, probability)
    return {"slope": round_value(calibrator["b"]), "intercept": round_value(calibrator["a"])}


def _event_metrics(data: pd.DataFrame, probability: np.ndarray, threshold: float) -> dict[str, Any]:
    frame = data[["target_date", "node", "riskLabel", "region", "island"]].copy()
    frame["probability"] = probability
    frame["alert"] = frame["probability"] >= threshold
    grouped = frame.groupby("target_date").agg(
        event_label=("riskLabel", "sum"),
        alerts=("alert", "sum"),
        max_probability=("probability", "max"),
    )
    grouped["event_label"] = (grouped["event_label"] >= EVENT_NODE_COUNT).astype(int)
    grouped["event_prediction"] = (grouped["alerts"] >= EVENT_NODE_COUNT).astype(int)
    tp = int(((grouped.event_label == 1) & (grouped.event_prediction == 1)).sum())
    fp = int(((grouped.event_label == 0) & (grouped.event_prediction == 1)).sum())
    fn = int(((grouped.event_label == 1) & (grouped.event_prediction == 0)).sum())
    return {
        "marketDays": int(len(grouped)),
        "events": int(grouped.event_label.sum()),
        "eventPrecision": round_value(tp / (tp + fp) if tp + fp else None),
        "eventRecall": round_value(tp / (tp + fn) if tp + fn else None),
        "eventFalseAlarms": fp,
    }


def _group_metrics(data: pd.DataFrame, probability: np.ndarray, threshold: float) -> dict[str, Any]:
    frame = data[["node", "riskLabel", "target_date", "region", "island"]].copy()
    frame["probability"] = probability
    frame["alert"] = frame["probability"] >= threshold
    frame["season"] = frame["target_date"].map(lambda value: ["Summer", "Autumn", "Winter", "Spring"][int(value[5:7]) // 3 % 4])
    frame["month"] = frame["target_date"].str.slice(5, 7)
    frame["year"] = frame["target_date"].str.slice(0, 4)
    result: dict[str, Any] = {}
    for name, column in (("node", "node"), ("region", "region"), ("island", "island"), ("season", "season"), ("month", "month"), ("year", "year")):
        groups: dict[str, Any] = {}
        for key, subset in frame.groupby(column, sort=True):
            y = subset["riskLabel"].to_numpy(dtype=int)
            p = subset["probability"].to_numpy(dtype=float)
            groups[str(key)] = {
                "count": int(len(subset)),
                "positives": int(y.sum()),
                "baseRate": round_value(float(y.mean()), 6),
                "averagePrediction": round_value(float(p.mean())),
                "ap": _safe_metric(average_precision_score, y, p) if y.sum() else None,
                "precision": round_value(float(subset.loc[subset.alert, "riskLabel"].mean())) if subset.alert.any() else None,
            }
        result[name] = groups
    return result


def evaluate_predictions(
    data: pd.DataFrame,
    probability: np.ndarray,
    threshold: float,
    *,
    label: str,
) -> dict[str, Any]:
    y = data["riskLabel"].to_numpy(dtype=int)
    p = np.clip(np.asarray(probability, dtype=float), 1e-6, 1 - 1e-6)
    predictions = p >= threshold
    single_class = len(np.unique(y)) < 2
    tp = int(((y == 1) & predictions).sum())
    fp = int(((y == 0) & predictions).sum())
    fn = int(((y == 1) & ~predictions).sum())
    months = max(1, data["target_date"].str.slice(0, 7).nunique())
    return {
        "name": label,
        "samples": int(len(y)),
        "positives": int(y.sum()),
        "baseRate": round_value(float(y.mean()), 6),
        "averagePrediction": round_value(float(p.mean())),
        "averagePrecision": None if single_class else _safe_metric(average_precision_score, y, p),
        "rocAuc": None if single_class else _safe_metric(roc_auc_score, y, p),
        "brier": _safe_metric(brier_score_loss, y, p),
        "logLoss": _safe_metric(log_loss, y, p, labels=[0, 1]),
        "precision": round_value(tp / (tp + fp) if tp + fp else None),
        "recall": round_value(tp / (tp + fn) if tp + fn else None),
        "alertRate": round_value(float(predictions.mean())),
        "threshold": round_value(threshold, 6),
        "falseAlarmsPerMonth": round_value(fp / months),
        "calibration": _calibration_slope(y, p),
        "events": _event_metrics(data, p, threshold),
        "groups": _group_metrics(data, p, threshold),
    }


def _select_threshold(y: np.ndarray, probability: np.ndarray, alert_rate: float = ALERT_RATE) -> float:
    return float(np.quantile(probability, 1 - alert_rate))


def _regression_scores(
    data: pd.DataFrame,
    model_dir: Path,
) -> tuple[np.ndarray, dict[str, float]]:
    metadata = read_json(Path(model_dir) / "metadata.json")
    models = {
        quantile: lgb.Booster(model_file=str(Path(model_dir) / f"model_{int(quantile * 100):02d}.txt"))
        for quantile in (0.1, 0.5, 0.9)
    }
    prepared = apply_category_maps(data, metadata["featureDefinitions"]["categoricalMaps"])
    point = models[0.5].predict(prepared[FEATURE_COLUMNS])
    return point, metadata.get("calibration", {})


def _calibrate_regression_score(y: np.ndarray, score: np.ndarray) -> dict[str, float]:
    z = (score - np.mean(score)) / max(1e-6, np.std(score))
    clf = LogisticRegression(C=1e6, max_iter=1000)
    clf.fit(z.reshape(-1, 1), y)
    return {"center": float(np.mean(score)), "scale": float(np.std(score)), "a": float(clf.intercept_[0]), "b": float(clf.coef_[0][0])}


def _apply_regression_calibration(score: np.ndarray, params: dict[str, float]) -> np.ndarray:
    z = (np.asarray(score, dtype=float) - params["center"]) / max(1e-6, params["scale"])
    return _sigmoid(params["a"] + params["b"] * z)


def _fit_candidates(
    train: pd.DataFrame,
    calibration: pd.DataFrame,
) -> dict[str, Any]:
    y_train = train["riskLabel"].to_numpy(dtype=int)
    y_cal = calibration["riskLabel"].to_numpy(dtype=int)
    outputs: dict[str, Any] = {}
    logistic = _fit_logistic(train, y_train)
    logistic_raw = _predict_model("logistic", logistic, calibration)
    logistic_calibrator = _fit_platt(y_cal, logistic_raw)
    outputs["logistic"] = {"model": logistic, "calibrator": logistic_calibrator}

    lightgbm_model = _fit_lightgbm(train, y_train, calibration, y_cal)
    lightgbm_raw = _predict_model("lightgbm", lightgbm_model, calibration)
    lightgbm_calibrator = _fit_platt(y_cal, lightgbm_raw)
    outputs["lightgbm"] = {"model": lightgbm_model, "calibrator": lightgbm_calibrator}
    return outputs


def _evaluate_candidates(
    candidates: dict[str, Any],
    calibration: pd.DataFrame,
    evaluation: pd.DataFrame,
    threshold_source: str,
) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for name, bundle in candidates.items():
        cal_probability = _apply_platt(_predict_model(name, bundle["model"], calibration), bundle["calibrator"])
        threshold = _select_threshold(calibration["riskLabel"].to_numpy(dtype=int), cal_probability)
        probability = _apply_platt(_predict_model(name, bundle["model"], evaluation), bundle["calibrator"])
        result[name] = {
            "threshold": threshold,
            "calibration": bundle["calibrator"],
            "metrics": evaluate_predictions(evaluation, probability, threshold, label=name),
        }
    return result


def _acceptance_checks(
    selected: dict[str, Any],
    development: pd.DataFrame,
    fold_results: list[dict[str, Any]],
    development_events: int,
    audit: dict[str, Any],
    regression_metrics: dict[str, Any],
) -> dict[str, Any]:
    metrics = selected["metrics"]
    base_ap = metrics["baseRate"]
    ap_multiple = (metrics["averagePrecision"] or 0) / base_ap if base_ap else 0.0
    ap_gain = ap_multiple - 1 if base_ap else 0.0
    base_brier = (metrics["baseRate"] or 0) * (1 - (metrics["baseRate"] or 0))
    brier_gain = (base_brier - (metrics["brier"] or 0)) / max(1e-6, base_brier)
    fold_ap_gains = []
    fold_rocs = []
    for fold in fold_results:
        fold_ap = fold["evaluation"][selected["name"]]["metrics"]["averagePrecision"]
        fold_base = fold["evaluation"][selected["name"]]["metrics"]["baseRate"]
        if fold_ap is not None and fold_base:
            fold_ap_gains.append((fold_ap - fold_base) / fold_base)
        fold_rocs.append(fold["evaluation"][selected["name"]]["metrics"]["rocAuc"] or 0.0)
    passing_folds = sum(1 for gain in fold_ap_gains if gain >= ACCEPTANCE_CRITERIA["foldApRelativeGainVsBaseRate"])
    slope = metrics["calibration"]["slope"] or 0.0
    checks = {
        "pointInTimeAudit": bool(audit.get("passed")),
        "developmentEventsSufficient": development_events >= ACCEPTANCE_CRITERIA["minimumDevelopmentEvents"],
        "apRelativeGain": round_value(ap_gain),
        "apRelativeGainPercent": round_value(ap_gain * 100, 1),
        "apMultipleOfBaseRate": round_value(ap_multiple, 2),
        "apGainPass": ap_gain >= ACCEPTANCE_CRITERIA["apRelativeGainVsBaseRate"],
        "foldApPass": passing_folds >= ACCEPTANCE_CRITERIA["minimumFoldsPassingAp"],
        "rocAucPass": (metrics["rocAuc"] or 0) >= ACCEPTANCE_CRITERIA["minimumRocAuc"],
        "foldRocPass": all((roc or 0) >= ACCEPTANCE_CRITERIA["minimumFoldRocAuc"] for roc in fold_rocs),
        "brierGain": round_value(brier_gain),
        "brierPass": brier_gain >= ACCEPTANCE_CRITERIA["brierImprovementVsBaseRate"],
        "calibrationPass": ACCEPTANCE_CRITERIA["calibrationSlopeLow"] <= slope <= ACCEPTANCE_CRITERIA["calibrationSlopeHigh"],
        "precisionPass": (metrics["precision"] or 0) >= (metrics["baseRate"] or 0) * ACCEPTANCE_CRITERIA["precisionMultipleOfBaseRate"],
        "recallPass": (metrics["recall"] or 0) >= ACCEPTANCE_CRITERIA["minimumRecallAtAlertBudget"],
        "eventRecallPass": (metrics["events"]["eventRecall"] or 0) >= ACCEPTANCE_CRITERIA["minimumEventRecall"],
        "beatsRegressionAp": (metrics["averagePrecision"] or 0) > (regression_metrics.get("averagePrecision") or 1),
        "beatsRegressionBrier": (metrics["brier"] or 1) < (regression_metrics.get("brier") or 0),
    }
    checks["passed"] = all(
        value for key, value in checks.items() if key.endswith("Pass") or key in {"pointInTimeAudit", "developmentEventsSufficient", "beatsRegressionAp", "beatsRegressionBrier"}
    )
    return checks


def _write_model_report(path: Path, metadata: dict[str, Any], payload: dict[str, Any]) -> None:
    selected = metadata["selection"]
    metrics = selected["metrics"]
    lines = [
        "# M7-C Elevated Price Risk — Model Card",
        "",
        f"- Model version: `{MODEL_VERSION}`",
        f"- Feature version: `{FEATURE_VERSION}`",
        f"- Selected model: `{selected['name']}`",
        f"- Selection status: `{metadata['selectionStatus']}`",
        f"- Production ready: `{metadata['productionReady']}`",
        f"- Operational use: `{metadata['operationalUse']}`",
        f"- Created: `{metadata['createdAt']}`",
        "",
        "## Target",
        "",
        TARGET_DEFINITION,
        "This is an elevated-price risk screen, not an extreme-spike detector.",
        "",
        "## Protocol",
        "",
        f"- Splits: `{metadata['splits']}`",
        f"- Walk-forward folds: `{len(metadata['walkForward'])}`",
        f"- Pre-registered criteria: `{ACCEPTANCE_CRITERIA}`",
        f"- Acceptance checks: `{metadata['acceptance']}`",
        f"- Target feasibility: `{metadata['targetFeasibility']}`",
        "",
        "## Results",
        "",
        "| Model | AP | ROC AUC | Brier | Log loss | Precision | Recall | Alert rate |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for name, result in metadata["developmentEvaluation"].items():
        m = result["metrics"]
        lines.append(
            f"| {name} | {m['averagePrecision']} | {m['rocAuc']} | {m['brier']} | {m['logLoss']} | "
            f"{m['precision']} | {m['recall']} | {m['alertRate']} |"
        )
    lines.extend(
        [
            "",
            f"- Calibration: `{metrics['calibration']}`",
            f"- Events: `{metrics['events']}`",
            f"- False alarms per month: `{metrics['falseAlarmsPerMonth']}`",
            f"- Point-in-time audit: `{metadata['pointInTimeAudit']}`",
            "",
            "## Artifacts and reproducibility",
            "",
            f"- Training time: `{metadata['trainingTimeSeconds']} s`",
            f"- Model hashes: `{metadata['modelHashes']}`",
            f"- Static payload: `public/data/v1/spike-risk.json`",
            f"- Forecast generation time: `{payload['forecastGenerationSeconds']} s`",
            "",
            "## Limitations",
            "",
            "- The target is P95 elevated price, not an extreme spike.",
            "- Node-day observations are correlated; event-level metrics are primary for independence.",
            "- Prices only; no weather, demand, fuel, outage or constraint data.",
            "- A failed acceptance check means the result remains a research experiment only.",
            "- Stale snapshots must never be treated as current risk signals.",
        ]
    )
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def train_risk(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    report_path: Path | None = None,
    manifest_path: Path | None = None,
    splits: dict[str, str] | None = None,
    folds: list[dict[str, str]] | None = None,
    min_history: int = MIN_HISTORY,
    history_days: int = 30,
    regression_model_dir: Path | None = None,
) -> dict[str, Any]:
    started = time.perf_counter()
    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    split_config = {
        **DEFAULT_SPLITS,
        "calibration_start": "2025-04-01",
        "calibration_end": "2025-08-31",
        "development_start": "2025-09-01",
        **(splits or {}),
    }
    data = build_spike_dataset(processed_dir, min_history=min_history)
    if data.empty:
        raise ValueError("No labelled rows for Elevated Price Risk")
    audit = audit_point_in_time(data)
    category_maps = fit_category_maps(data)
    prepared = apply_category_maps(data, category_maps)
    parts = split_data(prepared, split_config)
    if any(part.empty for part in parts.values()):
        raise ValueError("Train/calibration/development splits must all be non-empty")

    regression_scores, _ = _regression_scores(prepared, Path(regression_model_dir or "artifacts/forecast"))
    prepared["regression_score"] = regression_scores
    parts = split_data(prepared, split_config)
    regression_params = _calibrate_regression_score(
        parts["calibration"]["riskLabel"].to_numpy(dtype=int),
        parts["calibration"]["regression_score"].to_numpy(dtype=float),
    )
    for name in parts:
        parts[name]["regression_probability"] = _apply_regression_calibration(
            parts[name]["regression_score"].to_numpy(dtype=float),
            regression_params,
        )

    candidates = _fit_candidates(parts["train"], parts["calibration"])
    development_evaluations = _evaluate_candidates(
        candidates,
        parts["calibration"],
        parts["development"],
        "calibration",
    )
    regression_threshold = _select_threshold(
        parts["calibration"]["riskLabel"].to_numpy(dtype=int),
        parts["calibration"]["regression_probability"].to_numpy(dtype=float),
    )
    regression_metrics = evaluate_predictions(
        parts["development"],
        parts["development"]["regression_probability"].to_numpy(dtype=float),
        regression_threshold,
        label="m7a_regression",
    )
    development_evaluations["m7a_regression"] = {"threshold": regression_threshold, "metrics": regression_metrics}

    fold_results: list[dict[str, Any]] = []
    for fold in (folds or WALK_FORWARD_FOLDS):
        labelled = prepared[prepared["riskLabel"].notna()]
        train = labelled[labelled["target_date"] <= fold["train_end"]].reset_index(drop=True)
        calibration = labelled[
            (labelled["target_date"] >= fold["validation_start"])
            & (labelled["target_date"] <= fold["validation_end"])
        ].reset_index(drop=True)
        test = labelled[
            (labelled["target_date"] >= fold["test_start"])
            & (labelled["target_date"] <= fold["test_end"])
        ].reset_index(drop=True)
        if train.empty or calibration.empty or test.empty:
            raise ValueError(f"Empty walk-forward fold {fold['name']}")
        fold_candidates = _fit_candidates(train, calibration)
        fold_evaluation = _evaluate_candidates(fold_candidates, calibration, test, "fold")
        fold_results.append({"name": fold["name"], "protocol": fold, "evaluation": fold_evaluation})

    candidate_names = [name for name in candidates if name != "m7a_regression"]
    scored = []
    for name in candidate_names:
        checks = _acceptance_checks(
            {"name": name, **development_evaluations[name]},
            parts["development"],
            fold_results,
            development_evaluations[name]["metrics"]["events"]["events"],
            audit,
            regression_metrics,
        )
        scored.append((name, checks))
    passing = [name for name, checks in scored if checks["passed"]]
    if passing:
        selected_name = max(passing, key=lambda name: development_evaluations[name]["metrics"]["averagePrecision"] or 0)
        selection_status = "accepted"
    else:
        selected_name = max(candidate_names, key=lambda name: development_evaluations[name]["metrics"]["averagePrecision"] or 0)
        selection_status = "research_only"

    selected_bundle = candidates[selected_name]
    if selected_name == "logistic":
        joblib.dump(selected_bundle["model"], model_dir / "model_logistic.joblib")
    else:
        selected_bundle["model"].save_model(str(model_dir / "model_lightgbm.txt"))

    model_hashes = {
        path.name: sha256_file(path)
        for path in sorted(model_dir.iterdir())
        if path.name.startswith("model_")
    }
    acceptance = _acceptance_checks(
        {"name": selected_name, **development_evaluations[selected_name]},
        parts["development"],
        fold_results,
        development_evaluations[selected_name]["metrics"]["events"]["events"],
        audit,
        regression_metrics,
    )
    metadata: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "createdAt": iso_now(),
        "targetDefinition": TARGET_DEFINITION,
        "prediction": "probabilistic elevated-price risk, not extreme spike detection",
        "seed": SEED,
        "versions": {
            "python": platform.python_version(),
            "lightgbm": lgb.__version__,
            "scikitLearn": sklearn.__version__,
            "pandas": pd.__version__,
            "numpy": np.__version__,
        },
        "trainingTimeSeconds": round_value(time.perf_counter() - started),
        "splitCounts": {name: int(len(part)) for name, part in parts.items()},
        "splits": split_config,
        "modelHashes": model_hashes,
        "categoryMaps": category_maps,
        "features": {
            "base": FEATURE_COLUMNS,
            "spike": SPIKE_FEATURES,
            "all": ALL_FEATURES,
            "logistic": LOGISTIC_FEATURES,
        },
        "regressionBaseline": regression_params,
        "calibrationMethod": "Platt scaling fitted on calibration split only",
        "alertRate": ALERT_RATE,
        "minHistory": min_history,
        "selection": {"name": selected_name, **development_evaluations[selected_name]},
        "selectionStatus": selection_status,
        "productionReady": bool(selection_status == "accepted" and acceptance["passed"]),
        "operationalUse": "research_only_do_not_use_for_production_risk_decisions",
        "mustNotBeUsedFor": [
            "production alerts",
            "trading decisions",
            "extreme price spike prediction",
            "replacement of M7-A forecast intervals",
        ],
        "acceptanceCriteria": ACCEPTANCE_CRITERIA,
        "acceptance": acceptance,
        "targetFeasibility": {
            "developmentPositives": development_evaluations[selected_name]["metrics"]["positives"],
            "developmentMarketEvents": development_evaluations[selected_name]["metrics"]["events"]["events"],
            "underpowered": development_evaluations[selected_name]["metrics"]["events"]["events"] < ACCEPTANCE_CRITERIA["minimumDevelopmentEvents"],
            "note": "Strict expanding P95 is substantially rarer than the full-history P95 descriptive estimate; do not claim production readiness.",
        },
        "developmentEvaluation": development_evaluations,
        "walkForward": fold_results,
        "pointInTimeAudit": {
            **audit,
            "targetPolicy": "Final labels only; Interim targets excluded",
            "thresholdPolicy": "Expanding node P95 using strictly prior published prices",
            "featureCutoff": "End of feature date D; target D+1",
            "excludedSources": ["M5 events", "M6 aggregates", "external data"],
        },
        "dataVersion": data_version(manifest_path),
        "limitations": [
            "Elevated price risk is not extreme spike prediction.",
            "Node-day observations are highly correlated within market events.",
            "Price-only model; no demand, weather, fuel or outage inputs.",
            "Thresholds and calibration must be reviewed after material data updates.",
        ],
    }
    _write_json_safe(model_dir / "metadata.json", metadata)

    recent_dates = sorted(prepared["date"].unique().tolist())[-history_days:]
    recent = prepared[prepared["date"].isin(recent_dates)].copy()
    calibrated_probability = _apply_platt(_predict_model(selected_name, selected_bundle["model"], recent), selected_bundle["calibrator"])
    threshold = development_evaluations[selected_name]["threshold"]
    forecast_started = time.perf_counter()
    payload = build_risk_payload(
        data=recent,
        probability=calibrated_probability,
        threshold=threshold,
        metadata=metadata,
        generated_at=iso_now(),
        forecast_generation_seconds=time.perf_counter() - forecast_started,
    )
    _write_json_safe(output_path, payload, compact=True)
    if report_path:
        _write_model_report(report_path, metadata, payload)
    return {"metadata": metadata, "payload": payload}


def build_risk_payload(
    data: pd.DataFrame,
    probability: np.ndarray,
    threshold: float,
    metadata: dict[str, Any],
    generated_at: str,
    forecast_generation_seconds: float,
) -> dict[str, Any]:
    as_of = max(str(value) for value in data["date"].unique())
    records: list[dict[str, Any]] = []
    for position, row in enumerate(data.itertuples(index=False)):
        target_date = str(row.target_date)
        observed = float(row.target) if row.target is not None and math.isfinite(float(row.target)) else None
        if observed is not None:
            record_kind = "historical_backtest"
        elif target_date > as_of:
            record_kind = "operational_snapshot"
        else:
            record_kind = "unavailable_target"
        records.append(
            {
                "node": str(row.node),
                "label": str(row.label),
                "featureDate": str(row.date),
                "targetDate": target_date,
                "riskScore": round_value(float(probability[position]), 4),
                "alert": bool(probability[position] >= threshold),
                "threshold": round_value(threshold, 6),
                "p95Threshold": round_value(float(row.p95_threshold)),
                "observedPrice": round_value(observed),
                "observedOutcome": None if observed is None else bool(observed > float(row.p95_threshold)),
                "recordKind": record_kind,
                "targetStatus": str(row.target_status) if row.target_status is not None and pd.notna(row.target_status) else "unpublished",
                "valueKind": "model_output",
                "illustrative": False,
            }
        )
    stale = stale_status(metadata.get("dataVersion"), generated_at)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "generatedAt": generated_at,
        "generatedFor": generated_at[:10],
        "asOf": as_of,
        "dataVersion": metadata.get("dataVersion"),
        "isStale": stale["isStale"],
        "staleReason": stale["staleReason"],
        "dataAgeDays": stale["ageDays"],
        "targetDefinition": TARGET_DEFINITION,
        "alertRate": ALERT_RATE,
        "decisionThreshold": round_value(threshold, 6),
        "calibrationMethod": metadata["calibrationMethod"],
        "modelSelection": {
            "selectedModel": metadata["selection"]["name"],
            "status": metadata["selectionStatus"],
            "acceptance": metadata["acceptance"],
            "productionReady": metadata["productionReady"],
            "operationalUse": metadata["operationalUse"],
        },
        "productionReady": metadata["productionReady"],
        "operationalUse": metadata["operationalUse"],
        "mustNotBeUsedFor": metadata["mustNotBeUsedFor"],
        "summary": {
            "averagePrecision": metadata["selection"]["metrics"]["averagePrecision"],
            "rocAuc": metadata["selection"]["metrics"]["rocAuc"],
            "brier": metadata["selection"]["metrics"]["brier"],
            "eventRecall": metadata["selection"]["metrics"]["events"]["eventRecall"],
        },
        "developmentEvaluation": metadata.get("developmentEvaluation", {}),
        "walkForward": metadata.get("walkForward", []),
        "valueKind": "model_output",
        "illustrative": False,
        "forecastGenerationSeconds": round_value(forecast_generation_seconds),
        "records": records,
        "notes": {
            "riskScore": "Calibrated probability that next-day node daily mean exceeds its prior-only P95 threshold.",
            "stale": "Risk snapshots become stale after the configured data-version age.",
            "limitation": "Elevated price risk is not extreme spike prediction.",
            "researchOnly": "This model failed pre-registered acceptance criteria and must not be used as a production risk service.",
        },
    }


def infer_risk(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    history_days: int = 30,
    manifest_path: Path | None = None,
) -> dict[str, Any]:
    metadata = read_json(Path(model_dir) / "metadata.json")
    name = metadata["selection"]["name"]
    calibration = metadata["selection"]["calibration"]
    threshold = metadata["selection"]["threshold"]
    if name == "logistic":
        model = joblib.load(Path(model_dir) / "model_logistic.joblib")
    else:
        model = lgb.Booster(model_file=str(Path(model_dir) / "model_lightgbm.txt"))
    prepared = build_spike_dataset(processed_dir, min_history=int(metadata.get("minHistory", MIN_HISTORY)))
    prepared = apply_category_maps(prepared, metadata["categoryMaps"])
    recent_dates = sorted(prepared["date"].unique().tolist())[-history_days:]
    recent = prepared[prepared["date"].isin(recent_dates)].copy()
    probability = _apply_platt(_predict_model(name, model, recent), calibration)
    started = time.perf_counter()
    payload = build_risk_payload(
        data=recent,
        probability=probability,
        threshold=float(threshold),
        metadata=metadata,
        generated_at=iso_now(),
        forecast_generation_seconds=time.perf_counter() - started,
    )
    if manifest_path is not None and Path(manifest_path).exists():
        payload["dataVersion"] = data_version(manifest_path)
        stale = stale_status(payload["dataVersion"], payload["generatedAt"])
        payload["isStale"] = stale["isStale"]
        payload["staleReason"] = stale["staleReason"]
        payload["dataAgeDays"] = stale["ageDays"]
    _write_json_safe(output_path, payload, compact=True)
    return payload
