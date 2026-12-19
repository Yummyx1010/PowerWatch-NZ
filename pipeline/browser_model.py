"""Export frozen LightGBM boosters as a compact tree bundle for browser inference.

The exported bundle is data, not a new model: tree splits, category maps, calibration
and version metadata come directly from artifacts/forecast. `predict_vector` is used
to generate golden vectors for Python↔browser parity tests.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

from pipeline.forecast import FEATURE_COLUMNS, QUANTILES, apply_interval

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "artifacts" / "forecast"
METADATA_PATH = MODEL_DIR / "metadata.json"
OUTPUT_PATH = ROOT / "public" / "data" / "v1" / "forecast-model.json"


def _compact_node(node: dict[str, Any]) -> dict[str, Any]:
    if "leaf_value" in node:
        return {"v": node["leaf_value"]}
    threshold = node["threshold"]
    if node["decision_type"] == "==":
        threshold = [int(value) for value in str(threshold).split("||")]
    return {
        "f": node["split_feature"],
        "d": node["decision_type"],
        "t": threshold,
        "dl": bool(node["default_left"]),
        "l": _compact_node(node["left_child"]),
        "r": _compact_node(node["right_child"]),
    }


def load_bundle() -> dict[str, Any]:
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    models: dict[str, Any] = {}
    for quantile in QUANTILES:
        name = f"model_{int(quantile * 100):02d}.txt"
        booster = lgb.Booster(model_file=str(MODEL_DIR / name))
        dumped = booster.dump_model()
        models[str(quantile)] = [_compact_node(tree["tree_structure"]) for tree in dumped["tree_info"]]
    return {
        "schemaVersion": "browser-forecast-v1",
        "modelVersion": metadata["modelVersion"],
        "featureVersion": metadata["featureVersion"],
        "dataVersion": metadata.get("dataVersion"),
        "featureNames": FEATURE_COLUMNS,
        "calibration": metadata["calibration"],
        "categoryMaps": metadata["featureDefinitions"]["categoricalMaps"],
        "modelHashes": metadata.get("modelHashes", {}),
        "models": models,
    }


def export_browser_model(output_path: Path = OUTPUT_PATH) -> dict[str, Any]:
    bundle = load_bundle()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(bundle, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    return bundle


def predict_vector(row: list[float | None]) -> dict[str, float]:
    """Reference prediction from the original Python boosters for parity tests."""
    metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    normalized = [np.nan if value is None else value for value in row]
    frame = pd.DataFrame([dict(zip(FEATURE_COLUMNS, normalized))])
    raw: dict[str, np.ndarray] = {}
    for quantile in QUANTILES:
        name = f"model_{int(quantile * 100):02d}.txt"
        booster = lgb.Booster(model_file=str(MODEL_DIR / name))
        raw[str(quantile)] = booster.predict(frame[FEATURE_COLUMNS])
    lower, upper = apply_interval(raw["0.1"], raw["0.9"], metadata["calibration"])
    anchor_values = [value for value in (row[31], row[0], row[20]) if value is not None and np.isfinite(value)]
    anchor = float(anchor_values[0]) if anchor_values else 0.0
    return {
        "p10": float(lower[0]) + anchor,
        "p50": float(raw["0.5"][0]) + anchor,
        "p90": float(upper[0]) + anchor,
        "anchor": anchor,
    }


if __name__ == "__main__":
    bundle = export_browser_model()
    print(f"Wrote {OUTPUT_PATH.relative_to(ROOT)} · {len(bundle['models']['0.5'])} P50 trees")
