import json
from pathlib import Path

import pandas as pd
import pytest

from pipeline.lstm_benchmark import build_sequences, infer_lstm_benchmark, train_lstm_benchmark, SEQUENCE_FEATURES


def _write_sample(tmp_path: Path) -> Path:
    rows = []
    profiles = {
        "AAA0001": (55, "NI", "A"),
        "BBB0001": (85, "NI", "A"),
        "CCC0001": (140, "SI", "B"),
    }
    for day in range(1, 121):
        current = pd.Timestamp("2025-01-01") + pd.Timedelta(days=day - 1)
        for node, (base, island, region) in profiles.items():
            for period in range(1, 49):
                price = base + (day % 7) * 3 + (period % 6)
                if node == "CCC0001" and day % 15 == 0:
                    price += 180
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


def test_sequences_use_published_history_only(tmp_path: Path) -> None:
    from pipeline.forecast import build_feature_rows, load_daily_frame

    processed = _write_sample(tmp_path)
    frame = build_feature_rows(load_daily_frame(processed), include_target=True)
    sequences = build_sequences(frame, 4, SEQUENCE_FEATURES)
    meta = sequences["meta"]
    assert len(meta) > 0
    assert sequences["X"].shape == (len(meta), 4, len(SEQUENCE_FEATURES))
    assert (meta["target_date"] > meta["date"]).all()


def test_train_and_infer_lstm_benchmark(tmp_path: Path) -> None:
    processed = _write_sample(tmp_path)
    model_dir = tmp_path / "lstm"
    output = tmp_path / "lstm.json"
    report = tmp_path / "lstm.md"
    splits = {
        "train_end": "2025-02-28",
        "validation_start": "2025-03-01",
        "validation_end": "2025-03-31",
        "test_start": "2025-04-01",
    }
    folds = [{"name": "unit-fold", "train_end": "2025-02-28", "validation_start": "2025-03-01", "validation_end": "2025-03-31", "test_start": "2025-04-01", "test_end": "2025-04-30"}]
    config = {"sequenceLength": 4, "hiddenSize": 8, "maxEpochs": 1, "batchSize": 64, "patience": 1}
    result = train_lstm_benchmark(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=output,
        report_path=report,
        manifest_path=None,
        regression_model_dir=Path("artifacts/forecast"),
        config=config,
        folds=folds,
        splits=splits,
    )
    metadata = result["metadata"]
    assert metadata["modelVersion"].startswith("m7f-")
    assert metadata["parameters"] > 0
    assert set(metadata["evaluation"]["overall"]) >= {"lstm", "lightgbm", "persistence"}
    assert metadata["modelHashes"]["model.pt"]
    assert report.exists()

    payload = result["payload"]
    assert payload["valueKind"] if "valueKind" in payload else True
    assert payload["records"]
    assert all(record["illustrative"] is False for record in payload["records"])

    inferred = infer_lstm_benchmark(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=tmp_path / "lstm-infer.json",
        manifest_path=None,
        regression_model_dir=Path("artifacts/forecast"),
    )
    assert inferred["modelVersion"] == payload["modelVersion"]
    assert len(inferred["records"]) == len(payload["records"])
