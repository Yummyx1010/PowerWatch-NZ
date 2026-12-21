#!/usr/bin/env python3
"""Validate published PowerWatch JSON payloads before CI or deployment."""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

REQUIRED: dict[str, dict[str, Any]] = {
    "sample-summary.json": {"fields": ["rows", "nodes"], "arrays": ["nodes"]},
    "v1/manifest.json": {"fields": ["schemaVersion", "dataVersion", "sourceCount", "coverage"], "schema": "1.0"},
    "v1/coverage.json": {"fields": ["months", "gaps"], "arrays": ["months"]},
    "v1/quality.json": {"fields": ["sourceCount", "totals", "priceStatusCounts"]},
    "v1/price-summary.json": {"fields": ["nodes", "points"], "arrays": ["nodes", "points"]},
    "v1/overview.json": {
        "fields": ["schemaVersion", "generatedFor", "nodes", "recent", "daily", "metrics", "definitions"],
        "arrays": ["nodes", "recent", "daily"],
    },
    "v1/regional.json": {"fields": ["nodes", "dates"], "arrays": ["nodes", "dates"]},
    "v1/anomalies.json": {"fields": ["summary", "events", "patterns", "clusters"], "arrays": ["events"]},
    "v1/history.json": {"fields": ["dateCount", "marketByDate", "nodes"], "arrays": ["marketByDate", "nodes"]},
    "v1/forecasts.json": {"fields": ["modelVersion", "featureVersion", "nodes"], "arrays": ["nodes"]},
    "v1/forecast-model.json": {"fields": ["modelVersion", "featureVersion", "featureNames", "models"], "arrays": ["featureNames"]},
    "v1/spike-risk.json": {"fields": ["modelVersion", "records", "modelSelection"], "arrays": ["records"]},
    "v1/node-clusters.json": {"fields": ["modelVersion", "nodes", "clusters"], "arrays": ["nodes", "clusters"]},
    "v1/lstm-benchmark.json": {"fields": ["modelVersion", "records", "evaluation"], "arrays": ["records"]},
    "v1/deployment-metadata.json": {
        "fields": ["schemaVersion", "generatedAt", "dataAsOf", "modelVersions", "modelHashes"],
        "schema": "1.0",
    },
}


def reject_constant(value: str) -> None:
    raise ValueError(f"non-finite JSON literal: {value}")


def scan_finite(value: Any, path: str, errors: list[str]) -> None:
    if isinstance(value, float) and not math.isfinite(value):
        errors.append(f"{path}: non-finite number")
    elif isinstance(value, dict):
        for key, child in value.items():
            scan_finite(child, f"{path}.{key}", errors)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            scan_finite(child, f"{path}[{index}]", errors)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--public-dir", default="public/data")
    args = parser.parse_args()
    root = Path(args.public_dir)
    errors: list[str] = []
    checked: list[str] = []

    for relative, spec in REQUIRED.items():
        path = root / relative
        if not path.is_file():
            errors.append(f"{relative}: missing file")
            continue
        text = path.read_text(encoding="utf-8")
        if len(text.strip()) < 2:
            errors.append(f"{relative}: empty payload")
            continue
        try:
            payload = json.loads(text, parse_constant=reject_constant)
        except (json.JSONDecodeError, ValueError) as exc:
            errors.append(f"{relative}: invalid JSON ({exc})")
            continue
        scan_finite(payload, relative, errors)
        if not isinstance(payload, dict):
            errors.append(f"{relative}: top-level value must be an object")
            continue
        for field in spec.get("fields", []):
            if field not in payload:
                errors.append(f"{relative}: missing field {field}")
        expected_schema = spec.get("schema")
        if expected_schema and payload.get("schemaVersion") != expected_schema:
            errors.append(f"{relative}: schemaVersion != {expected_schema}")
        for field in spec.get("arrays", []):
            value = payload.get(field)
            if not isinstance(value, list) or not value:
                errors.append(f"{relative}: {field} must be a non-empty array")
        checked.append(f"{relative} ({path.stat().st_size} bytes)")

    print(f"Validated {len(checked)} payloads in {root}")
    for line in checked:
        print(f"  OK {line}")
    if errors:
        print("Payload validation failed:", file=sys.stderr)
        for error in errors:
            print(f"  ERROR {error}", file=sys.stderr)
        return 1
    print("Payload validation passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
