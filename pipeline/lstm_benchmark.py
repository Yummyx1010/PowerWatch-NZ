"""M7-F LSTM forecasting benchmark against frozen residual LightGBM and baselines."""

from __future__ import annotations

import copy
import json
import platform
import time
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from numpy.lib.stride_tricks import sliding_window_view

from .common.features import FEATURE_COLUMNS
from .common.io import read_json, sha256_file, write_json
from .common.metrics import round_value
from .common.versioning import data_version, iso_now, stale_status
from .forecast import (
    DEFAULT_SPLITS,
    WALK_FORWARD_FOLDS,
    apply_category_maps,
    build_feature_rows,
    load_daily_frame,
)

MODEL_VERSION = "m7f-lstm-benchmark-v1"
FEATURE_VERSION = "m7f-residual-sequence-features-v1"
SCHEMA_VERSION = "1.0"
SEED = 42

SEQUENCE_FEATURES = [
    "lag_1", "lag_2", "lag_3", "lag_7", "lag_14", "lag_28",
    "rolling_mean_7", "rolling_mean_14", "rolling_mean_30",
    "rolling_std_7", "rolling_std_30",
    "cross_median", "cross_std", "node_relative_to_market", "residual_anchor",
    "weekday", "month", "expected_periods", "is_dst_period_day",
]

DEFAULT_CONFIG = {
    "sequenceLength": 14,
    "hiddenSize": 32,
    "numLayers": 1,
    "dropout": 0.1,
    "batchSize": 2048,
    "maxEpochs": 3,
    "patience": 2,
    "learningRate": 0.001,
    "weightDecay": 0.0001,
    "huberDelta": 1.0,
    "seed": SEED,
}

ACCEPTANCE = {
    "minimumPersistenceMaeImprovement": 0.10,
    "maximumMaeVsLightGbm": 1.05,
    "maximumRmseVsLightGbm": 1.10,
    "minimumFoldsBeatingPersistence": 4,
    "maximumExtremeMaeVsLightGbm": 1.10,
}

TARGET_MODE = "residual_next_day_daily_mean"


class LSTMResidual(nn.Module):
    def __init__(self, input_size: int, hidden_size: int, num_layers: int, dropout: float) -> None:
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )
        self.head = nn.Sequential(
            nn.Linear(hidden_size, max(16, hidden_size // 2)),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(max(16, hidden_size // 2), 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        output, _ = self.lstm(x)
        return self.head(output[:, -1, :]).squeeze(-1)


def _set_seed(seed: int) -> None:
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def _finite_mask(*arrays: np.ndarray) -> np.ndarray:
    mask = np.ones(len(arrays[0]), dtype=bool)
    for array in arrays:
        mask &= np.isfinite(np.asarray(array, dtype=float))
    return mask


def _point_metrics(actual: np.ndarray, predicted: np.ndarray) -> dict[str, Any]:
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    mask = _finite_mask(actual, predicted)
    if not mask.any():
        return {"count": 0, "mae": None, "rmse": None, "mape": None, "medianAbsoluteError": None}
    a, p = actual[mask], predicted[mask]
    errors = np.abs(a - p)
    nonzero = np.abs(a) > 1e-6
    return {
        "count": int(mask.sum()),
        "mae": round_value(float(np.mean(errors))),
        "rmse": round_value(float(np.sqrt(np.mean((a - p) ** 2)))),
        "mape": round_value(float(np.mean(errors[nonzero] / np.abs(a[nonzero]))) if nonzero.any() else None),
        "medianAbsoluteError": round_value(float(np.median(errors))),
    }


def build_sequences(
    frame: pd.DataFrame,
    sequence_length: int,
    feature_columns: list[str],
) -> dict[str, Any]:
    ordered = frame.sort_values(["node", "date"]).reset_index(drop=True)
    xs: list[np.ndarray] = []
    metas: list[pd.DataFrame] = []
    feature_frames: list[pd.DataFrame] = []
    for _, group in ordered.groupby("node", sort=True):
        values = group[feature_columns].to_numpy(dtype=np.float32)
        if len(values) < sequence_length:
            continue
        windows = sliding_window_view(values, sequence_length, axis=0).transpose(0, 2, 1)
        meta = group.iloc[sequence_length - 1 :][
            [
                "node", "label", "island", "region", "date", "target_date", "target",
                "target_residual", "residual_anchor", "target_status",
                "baseline_persistence", "baseline_lag7", "baseline_rolling7", "baseline_seasonal",
            ]
        ].reset_index(drop=True)
        features = group.iloc[sequence_length - 1 :].reset_index(drop=True)
        xs.append(np.ascontiguousarray(windows))
        metas.append(meta)
        feature_frames.append(features)
    if not xs:
        raise ValueError("No sequences could be constructed")
    return {
        "X": np.concatenate(xs, axis=0),
        "meta": pd.concat(metas, ignore_index=True),
        "features": pd.concat(feature_frames, ignore_index=True),
    }


def _split_indices(meta: pd.DataFrame, condition: pd.Series, labelled: bool = True) -> np.ndarray:
    mask = condition.to_numpy()
    if labelled:
        mask &= meta["target"].notna().to_numpy()
    return np.flatnonzero(mask)


def _fit_scalers(X: np.ndarray, y: np.ndarray, train_idx: np.ndarray) -> dict[str, Any]:
    train_x = X[train_idx]
    feature_medians = np.nanmedian(train_x, axis=(0, 1))
    feature_medians = np.nan_to_num(feature_medians, nan=0.0, posinf=0.0, neginf=0.0).astype(np.float32)
    train_y = y[train_idx]
    y_mean = float(np.mean(train_y))
    y_std = float(max(1e-6, np.std(train_y)))
    return {"featureMedians": feature_medians, "targetMean": y_mean, "targetStd": y_std}


def _scale_features(X: np.ndarray, stats: dict[str, Any]) -> np.ndarray:
    filled = np.where(np.isfinite(X), X, stats["featureMedians"])
    return np.ascontiguousarray(filled, dtype=np.float32)


def _model_from_config(config: dict[str, Any]) -> LSTMResidual:
    return LSTMResidual(
        input_size=len(SEQUENCE_FEATURES),
        hidden_size=int(config["hiddenSize"]),
        num_layers=int(config["numLayers"]),
        dropout=float(config["dropout"]),
    )


def _fit_lstm(
    X_train: np.ndarray,
    y_train: np.ndarray,
    X_val: np.ndarray,
    y_val: np.ndarray,
    val_actual: np.ndarray,
    val_anchor: np.ndarray,
    config: dict[str, Any],
) -> tuple[LSTMResidual, dict[str, Any], list[dict[str, Any]]]:
    _set_seed(int(config["seed"]))
    stats = _fit_scalers(X_train, y_train, np.arange(len(y_train)))
    Xtr = torch.from_numpy(_scale_features(X_train, stats))
    Xva = torch.from_numpy(_scale_features(X_val, stats))
    ytr = torch.from_numpy(((y_train - stats["targetMean"]) / stats["targetStd"]).astype(np.float32))
    model = _model_from_config(config)
    criterion = nn.HuberLoss(delta=float(config["huberDelta"]))
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=float(config["learningRate"]),
        weight_decay=float(config["weightDecay"]),
    )
    batch_size = int(config["batchSize"])
    best_mae = float("inf")
    best_state = copy.deepcopy(model.state_dict())
    stale = 0
    history: list[dict[str, Any]] = []

    for epoch in range(int(config["maxEpochs"])):
        model.train()
        order = torch.randperm(len(Xtr))
        total_loss = 0.0
        for start in range(0, len(order), batch_size):
            batch = order[start : start + batch_size]
            optimizer.zero_grad()
            prediction = model(Xtr[batch])
            loss = criterion(prediction, ytr[batch])
            loss.backward()
            optimizer.step()
            total_loss += float(loss.detach()) * len(batch)
        model.eval()
        with torch.no_grad():
            scaled = model(Xva).cpu().numpy().astype(float)
        price = val_anchor + scaled * stats["targetStd"] + stats["targetMean"]
        mae = float(np.mean(np.abs(price - val_actual))) if len(price) else float("inf")
        history.append({"epoch": epoch + 1, "loss": round_value(total_loss / max(1, len(order))), "valMae": round_value(mae)})
        if mae < best_mae - 1e-6:
            best_mae = mae
            best_state = copy.deepcopy(model.state_dict())
            stale = 0
        else:
            stale += 1
            if stale >= int(config["patience"]):
                break

    model.load_state_dict(best_state)
    return model, stats, history


def _predict_lstm(
    model: LSTMResidual,
    X: np.ndarray,
    stats: dict[str, Any],
    anchor: np.ndarray,
) -> np.ndarray:
    model.eval()
    tensor = torch.from_numpy(_scale_features(X, stats))
    with torch.no_grad():
        scaled = model(tensor).cpu().numpy().astype(float)
    return np.asarray(anchor, dtype=float) + scaled * stats["targetStd"] + stats["targetMean"]


def _predict_lightgbm(features: pd.DataFrame, model_dir: Path, anchor: np.ndarray) -> np.ndarray:
    metadata = read_json(Path(model_dir) / "metadata.json")
    prepared = apply_category_maps(features, metadata["featureDefinitions"]["categoricalMaps"])
    booster = lgb.Booster(model_file=str(Path(model_dir) / "model_50.txt"))
    return booster.predict(prepared[FEATURE_COLUMNS]) + np.asarray(anchor, dtype=float)


def _model_parameter_count(model: nn.Module) -> int:
    return int(sum(parameter.numel() for parameter in model.parameters()))


def _m7a_fold_metrics(model_dir: Path) -> dict[str, dict[str, Any]]:
    metadata = read_json(Path(model_dir) / "metadata.json")
    result: dict[str, dict[str, Any]] = {}
    for fold in metadata.get("walkForward", []):
        protocol = fold["protocol"]
        key = f"{protocol['test_start']}__{protocol['test_end']}"
        evaluation = fold["evaluation"]
        result[key] = evaluation.get("models", {}).get("lightgbm_p50", {})
    return result


def _extreme_mask(meta: pd.DataFrame, train_idx: np.ndarray) -> pd.Series:
    train = meta.iloc[train_idx]
    thresholds = train.groupby("node")["target"].quantile(0.9)
    return meta["target"] >= meta["node"].map(thresholds)


def _evaluate_all(
    meta: pd.DataFrame,
    predictions: dict[str, np.ndarray],
    thresholds: pd.Series,
) -> dict[str, Any]:
    actual = meta["target"].to_numpy(dtype=float)
    extreme = (meta["target"] >= meta["node"].map(thresholds)).to_numpy()
    negative = actual < 0
    result: dict[str, Any] = {"overall": {}, "extremeHigh": {}, "negativeTarget": {}}
    for name, prediction in predictions.items():
        result["overall"][name] = _point_metrics(actual, prediction)
        result["extremeHigh"][name] = _point_metrics(actual[extreme], np.asarray(prediction)[extreme])
        result["negativeTarget"][name] = _point_metrics(actual[negative], np.asarray(prediction)[negative])
    result["counts"] = {"samples": int(len(meta)), "extremeHigh": int(extreme.sum()), "negativeTarget": int(negative.sum())}
    return result


def _acceptance_checks(evaluation: dict[str, Any], folds: list[dict[str, Any]]) -> dict[str, Any]:
    overall = evaluation["overall"]
    extreme = evaluation["extremeHigh"]
    lstm = overall["lstm"]
    persistence = overall["persistence"]
    lightgbm = overall["lightgbm"]
    values: dict[str, float | None] = {
        "lstmMae": lstm.get("mae"),
        "persistenceMae": persistence.get("mae"),
        "lightgbmMae": lightgbm.get("mae"),
        "lstmRmse": lstm.get("rmse"),
        "lightgbmRmse": lightgbm.get("rmse"),
        "extremeLstm": extreme["lstm"].get("mae"),
        "extremePersistence": extreme["persistence"].get("mae"),
        "extremeLightGbm": extreme["lightgbm"].get("mae"),
    }
    if any(value is None for value in values.values()):
        return {"passed": False, "reason": "missing metrics", "values": values}
    mae_gain = (values["persistenceMae"] - values["lstmMae"]) / max(1e-6, values["persistenceMae"])
    mae_ratio = values["lstmMae"] / max(1e-6, values["lightgbmMae"])
    rmse_ratio = values["lstmRmse"] / max(1e-6, values["lightgbmRmse"])
    extreme_ratio = values["extremeLstm"] / max(1e-6, values["extremeLightGbm"])
    fold_wins = sum(
        1
        for fold in folds
        if fold["metrics"]["lstm"].get("mae") is not None
        and fold["metrics"]["persistence"].get("mae") is not None
        and fold["metrics"]["lstm"]["mae"] < fold["metrics"]["persistence"]["mae"]
    )
    checks = {
        "persistenceImprovement": round_value(mae_gain),
        "persistenceImprovementPass": mae_gain >= ACCEPTANCE["minimumPersistenceMaeImprovement"],
        "maeVsLightGbm": round_value(mae_ratio),
        "maeVsLightGbmPass": mae_ratio <= ACCEPTANCE["maximumMaeVsLightGbm"],
        "rmseVsLightGbm": round_value(rmse_ratio),
        "rmseVsLightGbmPass": rmse_ratio <= ACCEPTANCE["maximumRmseVsLightGbm"],
        "foldsBeatingPersistence": fold_wins,
        "foldsPass": fold_wins >= ACCEPTANCE["minimumFoldsBeatingPersistence"],
        "extremeVsLightGbm": round_value(extreme_ratio),
        "extremePass": values["extremeLstm"] <= values["extremePersistence"] and extreme_ratio <= ACCEPTANCE["maximumExtremeMaeVsLightGbm"],
        "foldCount": len(folds),
    }
    checks["passed"] = all(value for key, value in checks.items() if key.endswith("Pass"))
    return checks


def train_lstm_benchmark(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    report_path: Path | None = None,
    manifest_path: Path | None = None,
    regression_model_dir: Path | None = None,
    config: dict[str, Any] | None = None,
    folds: list[dict[str, str]] | None = None,
    splits: dict[str, str] | None = None,
) -> dict[str, Any]:
    started = time.perf_counter()
    torch.set_num_threads(8)
    cfg = {**DEFAULT_CONFIG, **(config or {})}
    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    regression_dir = Path(regression_model_dir or "artifacts/forecast")

    daily = load_daily_frame(Path(processed_dir))
    frame = build_feature_rows(daily, include_target=True)
    sequences = build_sequences(frame, int(cfg["sequenceLength"]), SEQUENCE_FEATURES)
    X = sequences["X"]
    meta = sequences["meta"]
    features = sequences["features"]
    y = meta["target_residual"].to_numpy(dtype=float)
    anchor = meta["residual_anchor"].to_numpy(dtype=float)
    splits = {**DEFAULT_SPLITS, **(splits or {})}

    train_idx = _split_indices(meta, meta["target_date"] <= splits["train_end"])
    val_idx = _split_indices(
        meta,
        (meta["target_date"] >= splits["validation_start"]) & (meta["target_date"] <= splits["validation_end"]),
    )
    dev_idx = _split_indices(meta, meta["target_date"] >= splits["test_start"])
    train_thresholds = meta.iloc[train_idx].groupby("node")["target"].quantile(0.9)

    model, stats, history = _fit_lstm(
        X[train_idx], y[train_idx], X[val_idx], y[val_idx],
        meta["target"].to_numpy(dtype=float)[val_idx], anchor[val_idx], cfg,
    )
    inference_started = time.perf_counter()
    dev_predictions = {
        "lstm": _predict_lstm(model, X[dev_idx], stats, anchor[dev_idx]),
        "lightgbm": _predict_lightgbm(features.iloc[dev_idx], regression_dir, anchor[dev_idx]),
        "persistence": meta["baseline_persistence"].to_numpy(dtype=float)[dev_idx],
        "lag7": meta["baseline_lag7"].to_numpy(dtype=float)[dev_idx],
        "rolling7": meta["baseline_rolling7"].to_numpy(dtype=float)[dev_idx],
        "seasonal": meta["baseline_seasonal"].to_numpy(dtype=float)[dev_idx],
    }
    inference_seconds = time.perf_counter() - inference_started
    evaluation = _evaluate_all(meta.iloc[dev_idx].reset_index(drop=True), dev_predictions, train_thresholds)

    fold_results: list[dict[str, Any]] = []
    m7a_folds = _m7a_fold_metrics(regression_dir)
    for fold in (folds or WALK_FORWARD_FOLDS):
        fold_train_idx = _split_indices(meta, meta["target_date"] <= fold["train_end"])
        fold_val_idx = _split_indices(
            meta,
            (meta["target_date"] >= fold["validation_start"]) & (meta["target_date"] <= fold["validation_end"]),
        )
        fold_test_idx = _split_indices(
            meta,
            (meta["target_date"] >= fold["test_start"]) & (meta["target_date"] <= fold["test_end"]),
        )
        fold_thresholds = meta.iloc[fold_train_idx].groupby("node")["target"].quantile(0.9)
        fold_model, fold_stats, fold_history = _fit_lstm(
            X[fold_train_idx], y[fold_train_idx], X[fold_val_idx], y[fold_val_idx],
            meta["target"].to_numpy(dtype=float)[fold_val_idx], anchor[fold_val_idx], cfg,
        )
        fold_predictions = {
            "lstm": _predict_lstm(fold_model, X[fold_test_idx], fold_stats, anchor[fold_test_idx]),
            "persistence": meta["baseline_persistence"].to_numpy(dtype=float)[fold_test_idx],
        }
        fold_evaluation = _evaluate_all(meta.iloc[fold_test_idx].reset_index(drop=True), fold_predictions, fold_thresholds)
        key = f"{fold['test_start']}__{fold['test_end']}" if False else f"{fold['test_start']}__{fold['test_end']}"
        m7a = m7a_folds.get(key, {})
        fold_results.append({
            "name": fold["name"],
            "protocol": fold,
            "metrics": {"lstm": fold_evaluation["overall"]["lstm"], "persistence": fold_evaluation["overall"]["persistence"]},
            "lightgbm": {"mae": m7a.get("mae"), "rmse": m7a.get("rmse")},
            "epochs": len(fold_history),
        })

    checks = _acceptance_checks(evaluation, fold_results)
    retained = bool(checks["passed"])
    torch.save(model.state_dict(), model_dir / "model.pt")
    model_hashes = {"model.pt": sha256_file(model_dir / "model.pt")}
    m7a_meta = read_json(regression_dir / "metadata.json")
    metadata: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "createdAt": iso_now(),
        "targetMode": TARGET_MODE,
        "status": "formal_model" if retained else "deep_learning_benchmark_only",
        "seed": SEED,
        "config": cfg,
        "versions": {"python": platform.python_version(), "torch": torch.__version__, "lightgbm": lgb.__version__, "pandas": pd.__version__, "numpy": np.__version__},
        "sequenceFeatures": SEQUENCE_FEATURES,
        "trainingSeconds": round_value(time.perf_counter() - started),
        "inferenceSeconds": round_value(inference_seconds),
        "parameters": _model_parameter_count(model),
        "history": history,
        "scaler": {"featureMedians": [float(value) for value in stats["featureMedians"]], "targetMean": stats["targetMean"], "targetStd": stats["targetStd"]},
        "splitCounts": {"train": len(train_idx), "validation": len(val_idx), "development": len(dev_idx)},
        "splits": splits,
        "modelHashes": model_hashes,
        "acceptanceCriteria": ACCEPTANCE,
        "acceptance": checks,
        "evaluation": evaluation,
        "walkForward": fold_results,
        "complexity": {
            "lstmParameters": _model_parameter_count(model),
            "lightgbmModelSizeBytes": m7a_meta.get("modelSizeBytes"),
            "lightgbmBestIterations": m7a_meta.get("bestIterations"),
        },
        "dataVersion": data_version(manifest_path),
        "limitations": [
            "Price-only sequence model; no external demand, weather or outage data.",
            "LSTM is a residual forecaster, not an interval model.",
            "Development evaluation is used once after model selection by early stopping on validation only.",
        ],
    }
    write_json(model_dir / "metadata.json", metadata)
    write_json(model_dir / "metrics.json", {"evaluation": evaluation, "walkForward": fold_results, "acceptance": checks})

    generated_at = iso_now()
    recent_dates = sorted(meta["date"].unique().tolist())[-30:]
    recent_mask = meta["date"].isin(recent_dates).to_numpy()
    recent_meta = meta.iloc[recent_mask].reset_index(drop=True)
    recent_features = features.iloc[recent_mask].reset_index(drop=True)
    recent_x = X[recent_mask]
    recent_predictions = {
        "lstm": _predict_lstm(model, recent_x, stats, recent_meta["residual_anchor"].to_numpy(dtype=float)),
        "lightgbm": _predict_lightgbm(recent_features, regression_dir, recent_meta["residual_anchor"].to_numpy(dtype=float)),
        "persistence": recent_meta["baseline_persistence"].to_numpy(dtype=float),
    }
    stale = stale_status(metadata["dataVersion"], generated_at)
    records = []
    for index, row in recent_meta.iterrows():
        observed = row["target"] if pd.notna(row["target"]) else None
        records.append({
            "node": row["node"],
            "label": row["label"],
            "featureDate": row["date"],
            "targetDate": row["target_date"],
            "actual": round_value(float(observed)) if observed is not None else None,
            "lstm": round_value(float(recent_predictions["lstm"][index])),
            "lightgbm": round_value(float(recent_predictions["lightgbm"][index])),
            "persistence": round_value(float(recent_predictions["persistence"][index])),
            "anchor": round_value(float(row["residual_anchor"])),
            "recordKind": "historical_backtest" if observed is not None else "unavailable_target",
            "valueKind": "model_output",
            "illustrative": False,
        })
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "generatedAt": generated_at,
        "dataVersion": metadata["dataVersion"],
        "isStale": stale["isStale"],
        "staleReason": stale["staleReason"],
        "status": metadata["status"],
        "targetMode": TARGET_MODE,
        "modelVersionName": "LSTM residual benchmark",
        "modelParameters": metadata["parameters"],
        "trainingSeconds": metadata["trainingSeconds"],
        "acceptance": checks,
        "evaluation": evaluation,
        "walkForward": fold_results,
        "complexity": metadata["complexity"],
        "records": records,
        "notes": {"purpose": "Deep-learning benchmark against frozen residual LightGBM and statistical baselines."},
    }
    write_json(output_path, payload, compact=True)
    if report_path:
        _write_report(report_path, metadata, payload)
    return {"metadata": metadata, "payload": payload}


def _write_report(path: Path, metadata: dict[str, Any], payload: dict[str, Any]) -> None:
    overall = metadata["evaluation"]["overall"]
    extreme = metadata["evaluation"]["extremeHigh"]
    lines = [
        "# M7-F LSTM Forecasting Benchmark — Model Card",
        "",
        f"- Model version: `{MODEL_VERSION}`",
        f"- Status: `{metadata['status']}`",
        f"- Created: `{metadata['createdAt']}`",
        f"- Parameters: `{metadata['parameters']}`",
        f"- Training seconds: `{metadata['trainingSeconds']}`",
        "",
        "## Development results",
        "",
        "| Model | MAE | RMSE | MAPE |",
        "|---|---:|---:|---:|",
    ]
    for name in ("lstm", "lightgbm", "persistence", "lag7", "rolling7", "seasonal"):
        metrics = overall[name]
        lines.append(f"| {name} | {metrics['mae']} | {metrics['rmse']} | {metrics['mape']} |")
    lines.extend([
        "",
        "## Extreme high-price slice",
        "",
        f"- Samples: `{metadata['evaluation']['counts']['extremeHigh']}`",
        f"- LSTM MAE: `{extreme['lstm']['mae']}`",
        f"- LightGBM MAE: `{extreme['lightgbm']['mae']}`",
        f"- Persistence MAE: `{extreme['persistence']['mae']}`",
        "",
        "## Acceptance",
        "",
        json.dumps(metadata["acceptance"], indent=2),
        "",
        "## Limitations",
        "",
        *[f"- {item}" for item in metadata["limitations"]],
    ])
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def infer_lstm_benchmark(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    manifest_path: Path | None = None,
    regression_model_dir: Path | None = None,
) -> dict[str, Any]:
    model_dir = Path(model_dir)
    metadata = read_json(model_dir / "metadata.json")
    state = torch.load(model_dir / "model.pt", map_location="cpu", weights_only=True)
    model = _model_from_config(metadata["config"])
    model.load_state_dict(state)
    stats = {
        "featureMedians": np.asarray(metadata["scaler"]["featureMedians"], dtype=np.float32),
        "targetMean": float(metadata["scaler"]["targetMean"]),
        "targetStd": float(metadata["scaler"]["targetStd"]),
    }
    daily = load_daily_frame(Path(processed_dir))
    frame = build_feature_rows(daily, include_target=True)
    sequences = build_sequences(frame, int(metadata["config"]["sequenceLength"]), SEQUENCE_FEATURES)
    meta = sequences["meta"]
    features = sequences["features"]
    recent_dates = sorted(meta["date"].unique().tolist())[-30:]
    mask = meta["date"].isin(recent_dates).to_numpy()
    recent_meta = meta.iloc[mask].reset_index(drop=True)
    recent_features = features.iloc[mask].reset_index(drop=True)
    predictions = {
        "lstm": _predict_lstm(model, sequences["X"][mask], stats, recent_meta["residual_anchor"].to_numpy(dtype=float)),
        "lightgbm": _predict_lightgbm(
            recent_features,
            Path(regression_model_dir or "artifacts/forecast"),
            recent_meta["residual_anchor"].to_numpy(dtype=float),
        ),
        "persistence": recent_meta["baseline_persistence"].to_numpy(dtype=float),
    }
    generated_at = iso_now()
    stale = stale_status(metadata["dataVersion"], generated_at)
    records = []
    for index, row in recent_meta.iterrows():
        observed = row["target"] if pd.notna(row["target"]) else None
        records.append({
            "node": row["node"], "label": row["label"], "featureDate": row["date"], "targetDate": row["target_date"],
            "actual": round_value(float(observed)) if observed is not None else None,
            "lstm": round_value(float(predictions["lstm"][index])),
            "lightgbm": round_value(float(predictions["lightgbm"][index])),
            "persistence": round_value(float(predictions["persistence"][index])),
            "anchor": round_value(float(row["residual_anchor"])),
            "recordKind": "historical_backtest" if observed is not None else "unavailable_target",
            "valueKind": "model_output", "illustrative": False,
        })
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "generatedAt": generated_at,
        "dataVersion": metadata["dataVersion"],
        "isStale": stale["isStale"],
        "staleReason": stale["staleReason"],
        "status": metadata["status"],
        "targetMode": TARGET_MODE,
        "modelVersionName": "LSTM residual benchmark",
        "modelParameters": metadata["parameters"],
        "trainingSeconds": metadata["trainingSeconds"],
        "acceptance": metadata["acceptance"],
        "evaluation": metadata["evaluation"],
        "walkForward": metadata["walkForward"],
        "complexity": metadata["complexity"],
        "records": records,
        "notes": {"purpose": "Deep-learning benchmark against frozen residual LightGBM and statistical baselines."},
    }
    write_json(output_path, payload, compact=True)
    return payload
