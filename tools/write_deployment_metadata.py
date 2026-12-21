#!/usr/bin/env python3
"""Write deployment metadata without modifying scientific payloads."""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

MODEL_FILES = [
    "artifacts/forecast/model_10.txt",
    "artifacts/forecast/model_50.txt",
    "artifacts/forecast/model_90.txt",
    "artifacts/spike-risk/model_lightgbm.txt",
    "artifacts/node-clusters/model.joblib",
    "artifacts/lstm-benchmark/model.pt",
]

PAYLOAD_FILES = [
    "sample-summary.json",
    "v1/manifest.json",
    "v1/coverage.json",
    "v1/quality.json",
    "v1/price-summary.json",
    "v1/overview.json",
    "v1/regional.json",
    "v1/anomalies.json",
    "v1/history.json",
    "v1/forecasts.json",
    "v1/forecast-model.json",
    "v1/spike-risk.json",
    "v1/node-clusters.json",
    "v1/lstm-benchmark.json",
]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--public-dir", default="public/data")
    parser.add_argument("--model-dir", default="artifacts")
    parser.add_argument("--out", default=None)
    args = parser.parse_args()

    public_dir = Path(args.public_dir)
    model_dir = Path(args.model_dir)
    manifest = load_json(public_dir / "v1" / "manifest.json")
    forecasts = load_json(public_dir / "v1" / "forecasts.json")
    risk = load_json(public_dir / "v1" / "spike-risk.json")
    clusters = load_json(public_dir / "v1" / "node-clusters.json")
    lstm = load_json(public_dir / "v1" / "lstm-benchmark.json")

    model_versions = {
        "forecast": forecasts.get("modelVersion"),
        "forecastFeature": forecasts.get("featureVersion"),
        "risk": risk.get("modelVersion"),
        "clusters": clusters.get("modelVersion"),
        "lstm": lstm.get("modelVersion"),
    }
    model_hashes: dict[str, dict[str, str]] = {}
    for relative in MODEL_FILES:
        path = Path(relative)
        if path.exists():
            model_hashes[relative] = {"sha256": sha256(path), "bytes": path.stat().st_size}

    payload_hashes: dict[str, dict[str, str]] = {}
    for relative in PAYLOAD_FILES:
        path = public_dir / relative
        if path.exists():
            payload_hashes[relative] = {"sha256": sha256(path), "bytes": path.stat().st_size}

    metadata = {
        "schemaVersion": "1.0",
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "dataAsOf": manifest.get("dataVersion"),
        "requestedRange": {
            "start": manifest.get("requestedStart"),
            "end": manifest.get("requestedEnd"),
        },
        "sourceCount": manifest.get("sourceCount"),
        "modelVersions": model_versions,
        "modelHashes": model_hashes,
        "payloadHashes": payload_hashes,
        "researchOnly": {
            "risk": True,
            "clusters": True,
            "lstm": True,
        },
    }

    out = Path(args.out) if args.out else public_dir / "v1" / "deployment-metadata.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    temp = out.with_suffix(out.suffix + ".tmp")
    temp.write_text(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    temp.replace(out)
    print(f"Wrote {out}")
    print(f"generatedAt={metadata['generatedAt']} dataAsOf={metadata['dataAsOf']}")
    for key, value in model_versions.items():
        print(f"model {key}={value}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
