import json
from pathlib import Path

import pandas as pd
import pytest

from pipeline.node_clusters import assign_clusters, build_node_features, train_clusters


def _write_sample(tmp_path: Path) -> Path:
    rows = []
    profiles = {
        "AAA0001": (45, 4, "NI", "A"),
        "BBB0001": (52, 6, "NI", "A"),
        "CCC0001": (160, 20, "NI", "B"),
        "DDD0001": (175, 24, "SI", "B"),
        "EEE0001": (420, 55, "SI", "C"),
        "FFF0001": (390, 48, "SI", "C"),
    }
    for day in range(1, 121):
        current = pd.Timestamp("2025-01-01") + pd.Timedelta(days=day - 1)
        for node, (base, vol, island, region) in profiles.items():
            for period in range(1, 49):
                wave = 8 * ((period % 12) / 12)
                noise = ((day * 7 + period * 3) % int(vol)) if vol else 0
                price = base + wave + noise
                if node.startswith("EEE") and day % 20 == 0:
                    price += 250
                rows.append(
                    {
                        "trading_date": current.date(),
                        "trading_period": period,
                        "expected_periods": 48,
                        "node": node,
                        "node_label": f"Node {node[:3]}",
                        "region": region,
                        "island": island,
                        "price_nzd_per_mwh": price,
                        "price_status": "Final",
                        "price_type": "final",
                    }
                )
    pd.DataFrame(rows).to_parquet(tmp_path / "prices_202501_final.parquet", index=False)
    return tmp_path


def test_node_features_are_indexed_and_behaviour_based(tmp_path: Path) -> None:
    processed = _write_sample(tmp_path)
    features, meta = build_node_features(processed)
    assert len(features) == 6
    assert set(meta.index) == set(features.index)
    assert "island" in features.columns and "region" in features.columns
    assert features["spike_rate_300"].max() > features["spike_rate_300"].min()


def test_train_and_assign_clusters_persist_artifacts(tmp_path: Path) -> None:
    processed = _write_sample(tmp_path)
    model_dir = tmp_path / "clusters"
    output = tmp_path / "clusters.json"
    report = tmp_path / "clusters.md"

    result = train_clusters(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=output,
        report_path=report,
        manifest_path=None,
        k_range=[2, 3],
        pca_components=2,
    )
    metadata = result["metadata"]
    assert metadata["modelVersion"].startswith("m7d-")
    assert metadata["selection"]["k"] in {2, 3}
    assert metadata["modelHashes"]["model.joblib"]
    assert len(metadata["clusterSearch"]) == 2
    assert metadata["pcaExplainedVarianceTotal"] > 0
    assert report.exists()

    payload = result["payload"]
    assert payload["valueKind"] == "model_output"
    assert payload["illustrative"] is False
    assert len(payload["nodes"]) == 6
    assert sum(cluster["count"] for cluster in payload["clusters"]) == 6

    assigned_path = tmp_path / "assigned.json"
    assign_clusters(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=assigned_path,
        manifest_path=None,
    )
    assigned = json.loads(assigned_path.read_text(encoding="utf-8"))
    assert assigned["modelVersion"] == payload["modelVersion"]
    assert len(assigned["nodes"]) == 6
