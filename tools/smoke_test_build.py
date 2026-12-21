#!/usr/bin/env python3
"""Smoke-test the Vite production output for GitHub Pages."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist-dir", default="dist")
    args = parser.parse_args()
    dist = Path(args.dist_dir)
    errors: list[str] = []

    index = dist / "index.html"
    if not index.is_file():
        errors.append("missing index.html")
        text = ""
    else:
        text = index.read_text(encoding="utf-8")
        if 'src="/assets/' in text or 'href="/assets/' in text:
            errors.append("index.html uses absolute /assets paths; base must be relative")

    assets = list((dist / "assets").glob("*")) if (dist / "assets").is_dir() else []
    if not any(path.suffix == ".js" for path in assets):
        errors.append("missing JS bundle")
    if not any(path.suffix == ".css" for path in assets):
        errors.append("missing CSS bundle")

    if not (dist / ".nojekyll").is_file():
        errors.append("missing .nojekyll")

    required = [
        "data/v1/manifest.json",
        "data/v1/forecast-model.json",
        "data/v1/forecasts.json",
        "data/v1/spike-risk.json",
        "data/v1/node-clusters.json",
        "data/v1/lstm-benchmark.json",
        "data/v1/deployment-metadata.json",
    ]
    for relative in required:
        path = dist / relative
        if not path.is_file():
            errors.append(f"missing {relative}")
            continue
        try:
            json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"invalid JSON {relative}: {exc}")

    print(f"Smoke-test build: {dist}")
    for path in sorted(assets):
        print(f"  ASSET {path.relative_to(dist)} ({path.stat().st_size} bytes)")
    for relative in required:
        path = dist / relative
        if path.is_file():
            print(f"  DATA {relative} ({path.stat().st_size} bytes)")
    if errors:
        print("Smoke test failed:", file=sys.stderr)
        for error in errors:
            print(f"  ERROR {error}", file=sys.stderr)
        return 1
    print("Smoke test passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
