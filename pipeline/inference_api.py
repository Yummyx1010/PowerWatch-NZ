"""Lightweight local inference API for the Interactive Forecast Lab.

Reuses the persisted M7-A LightGBM boosters and feature contract. No retraining,
no new runtime dependencies beyond the project's existing pandas/lightgbm stack.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

from pipeline.forecast import (
    FEATURE_COLUMNS,
    NUMERIC_FEATURES,
    QUANTILES,
    apply_category_maps,
    apply_interval,
)

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "artifacts" / "forecast"
METADATA_PATH = MODEL_DIR / "metadata.json"
DEFAULT_PORT = 8765


class InferenceError(ValueError):
    """Raised for invalid lab inputs or artifact integrity problems."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def json_safe(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, list):
        return [json_safe(item) for item in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        return None if not math.isfinite(float(value)) else round(float(value), 6)
    return value


class ForecastInference:
    def __init__(self, model_dir: Path = MODEL_DIR) -> None:
        self.model_dir = Path(model_dir)
        self.metadata = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
        expected = self.metadata.get("modelHashes", {})
        for name, digest in expected.items():
            path = self.model_dir / name
            if not path.exists():
                raise InferenceError(f"Missing model artifact: {name}")
            actual = sha256_file(path)
            if actual != digest:
                raise InferenceError(f"Model artifact hash mismatch: {name}")
        features = self.metadata["featureDefinitions"]
        self.category_maps = features["categoricalMaps"]
        self.numeric_features = [item["name"] if isinstance(item, dict) else item for item in features["numeric"]]
        self.models = {
            quantile: lgb.Booster(model_file=str(self.model_dir / f"model_{int(quantile * 100):02d}.txt"))
            for quantile in QUANTILES
        }
        self.model_version = self.metadata["modelVersion"]
        self.feature_version = self.metadata["featureVersion"]
        self.data_version = self.metadata.get("dataVersion")
        self.limitations = self.metadata.get("limitations", [])

    def health(self) -> dict[str, Any]:
        return {
            "status": "ok",
            "modelVersion": self.model_version,
            "featureVersion": self.feature_version,
            "dataVersion": self.data_version,
            "featureCount": len(FEATURE_COLUMNS),
            "numericFeatureCount": len(NUMERIC_FEATURES),
            "artifactsVerified": True,
            "limitations": self.limitations,
        }

    def feature_contract(self) -> dict[str, Any]:
        return {
            "modelVersion": self.model_version,
            "featureVersion": self.feature_version,
            "numeric": self.numeric_features,
            "categorical": ["node", "island", "region"],
            "maps": {
                "node": list(self.category_maps.get("node", {}).keys()),
                "island": list(self.category_maps.get("island", {}).keys()),
                "region": list(self.category_maps.get("region", {}).keys()),
            },
        }

    def predict(self, body: dict[str, Any]) -> dict[str, Any]:
        try:
            feature_date = date.fromisoformat(str(body["featureDate"]))
            target_date = date.fromisoformat(str(body["targetDate"]))
        except (KeyError, ValueError) as error:
            raise InferenceError("featureDate and targetDate must be valid YYYY-MM-DD dates") from error
        if target_date <= feature_date:
            raise InferenceError("targetDate must be strictly after featureDate")

        node = str(body.get("node", "")).strip()
        island = str(body.get("island", "")).strip()
        region = str(body.get("region", "")).strip()
        for label, value, key in (
            ("node", node, "node"),
            ("island", island, "island"),
            ("region", region, "region"),
        ):
            if value not in self.category_maps.get(key, {}):
                raise InferenceError(f"Unknown {label}: {value or '(empty)'}")

        raw_features = body.get("features")
        if not isinstance(raw_features, dict):
            raise InferenceError("features must be an object")
        missing = [name for name in NUMERIC_FEATURES if name not in raw_features]
        extra = [name for name in raw_features if name not in NUMERIC_FEATURES]
        if missing:
            raise InferenceError(f"Missing numeric features: {', '.join(missing)}")
        if extra:
            raise InferenceError(f"Unknown numeric features: {', '.join(extra)}")

        values: dict[str, float] = {}
        for name in NUMERIC_FEATURES:
            value = raw_features[name]
            if value is None or value == "":
                values[name] = float("nan")
                continue
            try:
                values[name] = float(value)
            except (TypeError, ValueError) as error:
                raise InferenceError(f"Feature {name} must be numeric or null") from error
            if not math.isfinite(values[name]):
                values[name] = float("nan")

        row = {
            **values,
            "node": node,
            "island": island,
            "region": region,
        }
        frame = pd.DataFrame([row])
        prepared = apply_category_maps(frame, self.category_maps)

        raw: dict[str, np.ndarray] = {
            str(quantile): self.models[quantile].predict(prepared[FEATURE_COLUMNS])
            for quantile in QUANTILES
        }
        lower, upper = apply_interval(raw["0.1"], raw["0.9"], self.metadata["calibration"])
        anchor = float(np.asarray(prepared["residual_anchor"], dtype=float)[0])
        if not math.isfinite(anchor):
            fallback = float(np.asarray(prepared["lag_1"], dtype=float)[0])
            if not math.isfinite(fallback):
                raise InferenceError("residual_anchor or lag_1 must be provided")
            anchor = fallback

        result = {
            "p10": float(lower[0]) + anchor,
            "p50": float(raw["0.5"][0]) + anchor,
            "p90": float(upper[0]) + anchor,
            "anchor": anchor,
            "featureDate": feature_date.isoformat(),
            "targetDate": target_date.isoformat(),
            "node": node,
            "modelVersion": self.model_version,
            "featureVersion": self.feature_version,
            "dataVersion": self.data_version,
            "artifactsVerified": True,
            "valueKind": "model_output",
            "illustrative": False,
            "researchOnly": True,
            "limitations": self.limitations,
        }
        if not all(math.isfinite(float(result[key])) for key in ("p10", "p50", "p90")):
            raise InferenceError("Model produced a non-finite prediction")
        if result["p10"] > result["p90"]:
            raise InferenceError("Calibrated interval is invalid (p10 > p90)")
        return result


def build_handler(service: ForecastInference) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        server_version = "PowerWatchLab/1.0"

        def _cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

        def _send(self, status: int, payload: Any) -> None:
            body = json.dumps(json_safe(payload), allow_nan=False).encode("utf-8")
            self.send_response(status)
            self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:  # noqa: N802
            self._send(204, {})

        def do_GET(self) -> None:  # noqa: N802
            try:
                if self.path.split("?")[0] == "/features":
                    self._send(200, service.feature_contract())
                else:
                    self._send(200, service.health())
            except InferenceError as error:
                self._send(400, {"error": str(error)})

        def do_POST(self) -> None:  # noqa: N802
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(length) or b"{}")
                if self.path.split("?")[0] != "/predict":
                    raise InferenceError("Unknown endpoint")
                self._send(200, service.predict(body))
            except InferenceError as error:
                self._send(400, {"error": str(error)})
            except (ValueError, json.JSONDecodeError) as error:
                self._send(400, {"error": f"Invalid JSON payload: {error}"})

        def log_message(self, format: str, *args: Any) -> None:
            return

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="PowerWatch local forecast inference API")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    service = ForecastInference()
    server = ThreadingHTTPServer((args.host, args.port), build_handler(service))
    print(f"PowerWatch inference API on http://{args.host}:{args.port}")
    print(f"Model: {service.model_version} · Features: {service.feature_version}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
