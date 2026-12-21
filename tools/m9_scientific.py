"""M9.0 scientific regression baseline. Read-only; records hashes and semantic invariants."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
_output_dir = Path(os.environ.get("M9_OUTPUT_DIR", "reports/m9-baseline/raw"))
OUT = _output_dir if _output_dir.is_absolute() else ROOT / _output_dir
OUT.mkdir(parents=True, exist_ok=True)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(path: str) -> dict[str, Any]:
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def record_hash(path: str) -> dict[str, str]:
    target = ROOT / path
    return {"path": path, "bytes": target.stat().st_size, "sha256": sha256(target)}


forecast = load("public/data/v1/forecasts.json")
risk = load("public/data/v1/spike-risk.json")
clusters = load("public/data/v1/node-clusters.json")
lstm = load("public/data/v1/lstm-benchmark.json")
metadata = load("artifacts/forecast/metadata.json")
browser_model = load("public/data/v1/forecast-model.json")

forecast_nodes = forecast["nodes"]
test = forecast.get("model", {}).get("evaluation", {}).get("test", {})
forecast_metrics = test.get("models", {}).get("lightgbm_p50", {})
interval = forecast.get("predictionInterval", {})
risk_acceptance = risk.get("modelSelection", {}).get("acceptance", {})
lstm_acceptance = lstm.get("acceptance", {})

cluster_counts: dict[str, int] = {}
for node in clusters.get("nodes", []):
    key = str(node.get("cluster"))
    cluster_counts[key] = cluster_counts.get(key, 0) + 1

payload_paths = [
    "public/data/v1/manifest.json",
    "public/data/v1/coverage.json",
    "public/data/v1/quality.json",
    "public/data/v1/overview.json",
    "public/data/v1/regional.json",
    "public/data/v1/anomalies.json",
    "public/data/v1/history.json",
    "public/data/v1/forecasts.json",
    "public/data/v1/spike-risk.json",
    "public/data/v1/node-clusters.json",
    "public/data/v1/lstm-benchmark.json",
    "public/data/v1/forecast-model.json",
]
contracts = []
for path in payload_paths:
    payload = load(path)
    contracts.append({
        "path": path,
        "schemaVersion": payload.get("schemaVersion"),
        "dataVersion": payload.get("dataVersion"),
        "generatedFor": payload.get("generatedFor"),
        "modelVersion": payload.get("modelVersion"),
        "featureVersion": payload.get("featureVersion"),
    })

baseline = {
    "byte_level_invariants": {
        "model_artifacts": [record_hash(f"artifacts/forecast/{name}") for name in sorted(metadata["modelHashes"])],
        "metadata": record_hash("artifacts/forecast/metadata.json"),
        "static_payloads": [record_hash(path) for path in payload_paths],
        "expected_model_hashes": metadata["modelHashes"],
        "browser_bundle_hashes": browser_model.get("modelHashes", {}),
    },
    "numerical_invariants": {
        "forecast": {
            "recordCount": len(forecast_nodes),
            "firstTargetDate": min((row["targetDate"] for row in forecast_nodes), default=None),
            "lastTargetDate": max((row["targetDate"] for row in forecast_nodes), default=None),
            "modelVersion": forecast.get("modelVersion"),
            "featureVersion": forecast.get("featureVersion"),
            "testMae": forecast_metrics.get("mae"),
            "testRmse": forecast_metrics.get("rmse"),
            "empiricalCoverage": interval.get("empiricalCoverage"),
            "averageWidth": interval.get("averageWidth"),
            "isStale": forecast.get("isStale"),
            "dataAgeDays": forecast.get("dataAgeDays"),
        },
        "spike_risk": {
            "modelVersion": risk.get("modelVersion"),
            "averagePrecision": risk.get("summary", {}).get("averagePrecision"),
            "rocAuc": risk.get("summary", {}).get("rocAuc"),
            "brier": risk.get("summary", {}).get("brier"),
            "acceptancePassed": risk_acceptance.get("passed"),
            "underpowered": risk_acceptance.get("underpowered"),
        },
        "node_clusters": {
            "modelVersion": clusters.get("modelVersion"),
            "selectedK": clusters.get("selectedK"),
            "silhouette": clusters.get("selectionQuality", {}).get("silhouette"),
            "projectedVsRefitAri": clusters.get("selectionStability", {}).get("projectedVsRefitAri"),
            "nodeCount": len(clusters.get("nodes", [])),
            "clusterCounts": dict(sorted(cluster_counts.items())),
        },
        "lstm": {
            "modelVersion": lstm.get("modelVersion"),
            "status": lstm.get("status"),
            "acceptancePassed": lstm_acceptance.get("passed"),
            "foldCount": lstm_acceptance.get("foldCount"),
            "foldsBeatingPersistence": lstm_acceptance.get("foldsBeatingPersistence"),
            "overallLstmMae": lstm.get("evaluation", {}).get("overall", {}).get("lstm", {}).get("mae"),
            "overallLightgbmMae": lstm.get("evaluation", {}).get("overall", {}).get("lightgbm", {}).get("mae"),
        },
    },
    "semantic_invariants": {
        "modelVersion": metadata["modelVersion"],
        "featureVersion": metadata["featureVersion"],
        "featureOrderHash": hashlib.sha256("\n".join(metadata["featureDefinitions"]["numeric"]).encode()).hexdigest(),
        "numericFeatureCount": len(metadata["featureDefinitions"]["numeric"]),
        "categoricalFeatureCount": len(metadata["featureDefinitions"]["categoricalFeatures"]),
        "browserFeatureOrderMatchesPython": browser_model["featureNames"] == metadata["featureDefinitions"]["numeric"] + metadata["featureDefinitions"]["categoricalFeatures"],
        "calibration": metadata["calibration"],
        "pointInTimeAudit": metadata.get("pointInTimeAudit"),
        "dataVersion": metadata.get("dataVersion"),
        "testSetStatus": metadata.get("testSetStatus"),
        "riskResearchOnly": risk.get("status") == "research_only",
        "forecastIllustrative": forecast.get("illustrative"),
        "forecastValueKind": forecast.get("valueKind"),
    },
    "data_contracts": contracts,
}

(OUT / "scientific-baseline.json").write_text(
    json.dumps(baseline, indent=2, ensure_ascii=False), encoding="utf-8"
)
print("Wrote scientific-baseline.json")
