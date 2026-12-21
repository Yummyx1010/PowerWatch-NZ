"""Project-root-aware path defaults shared by CLI and pipeline modules.

All default paths are absolute so commands and module-level constants resolve
to the same project files regardless of the caller's working directory.
"""

from __future__ import annotations

from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def project_path(*parts: str) -> Path:
    """Return an absolute path inside the repository."""
    return PROJECT_ROOT.joinpath(*parts)


DEFAULT_RAW_DIR = project_path("data", "raw")
DEFAULT_SAMPLE_DIR = project_path("data", "samples")
DEFAULT_SUMMARY = project_path("public", "data", "sample-summary.json")
DEFAULT_PROCESSED = project_path("data", "processed")
DEFAULT_PUBLIC_V1 = project_path("public", "data", "v1")
DEFAULT_QUALITY = project_path("data", "quality-report.json")
DEFAULT_SOURCES_QUALITY = project_path("data", "quality-by-source.json")
DEFAULT_MANIFEST = project_path("data", "manifest.json")
DEFAULT_FORECAST_MANIFEST = DEFAULT_PUBLIC_V1 / "manifest.json"

DEFAULT_MODEL_DIR = project_path("artifacts", "forecast")
DEFAULT_FORECASTS = DEFAULT_PUBLIC_V1 / "forecasts.json"
DEFAULT_MODEL_REPORT = project_path("docs", "forecast-model.md")

DEFAULT_RISK_MODEL_DIR = project_path("artifacts", "spike-risk")
DEFAULT_RISK_PAYLOAD = DEFAULT_PUBLIC_V1 / "spike-risk.json"
DEFAULT_RISK_REPORT = project_path("docs", "spike-risk-model.md")

DEFAULT_CLUSTER_MODEL_DIR = project_path("artifacts", "node-clusters")
DEFAULT_CLUSTER_PAYLOAD = DEFAULT_PUBLIC_V1 / "node-clusters.json"
DEFAULT_CLUSTER_REPORT = project_path("docs", "node-clustering.md")

DEFAULT_LSTM_MODEL_DIR = project_path("artifacts", "lstm-benchmark")
DEFAULT_LSTM_PAYLOAD = DEFAULT_PUBLIC_V1 / "lstm-benchmark.json"
DEFAULT_LSTM_REPORT = project_path("docs", "lstm-benchmark.md")
DEFAULT_LSTM_REGRESSION_DIR = DEFAULT_MODEL_DIR

# Backwards-compatible aliases used by build.py and history.py.
DEFAULT_RAW = DEFAULT_RAW_DIR
DEFAULT_PUBLIC = DEFAULT_PUBLIC_V1
