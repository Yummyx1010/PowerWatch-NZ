import json
from pathlib import Path

import pandas as pd
import pytest

from pipeline.spike_risk import build_spike_dataset, infer_risk, train_risk


def _write_sample(tmp_path: Path) -> Path:
    rows = []
    for day in range(1, 111):
        current = pd.Timestamp("2025-01-01") + pd.Timedelta(days=day - 1)
        for index, node in enumerate(("AAA0001", "BBB0001", "CCC0001")):
            for period in range(1, 49):
                price = 60 + index * 12 + (day % 14) * 1.2 + period * 0.04 + (day % 5) * 2
                if day in (35, 60, 75, 90, 105):
                    price += 220
                rows.append(
                    {
                        "trading_date": current.date(),
                        "trading_period": period,
                        "expected_periods": 48,
                        "node": node,
                        "node_label": f"Node {index}",
                        "region": "Test",
                        "island": "NI",
                        "price_nzd_per_mwh": price,
                        "price_status": "Final",
                        "price_type": "final",
                    }
                )
    pd.DataFrame(rows).to_parquet(tmp_path / "prices_202501_final.parquet", index=False)
    return tmp_path


def test_spike_labels_are_prior_only_and_final_only(tmp_path: Path) -> None:
    processed = _write_sample(tmp_path)
    data = build_spike_dataset(processed, min_history=20)
    labelled = data[data["riskLabel"].notna()]
    assert not data.empty
    assert not labelled.empty
    assert set(labelled["riskLabel"].unique()).issubset({0, 1})
    assert (labelled["target_price_type"] == "final").all()
    assert (data["target_date"] > data["date"]).all()

    earlier = data[data["date"] == "2025-02-10"]["p95_threshold"].iloc[0]
    parquet = processed / "prices_202501_final.parquet"
    changed = pd.read_parquet(parquet)
    changed.loc[changed["trading_date"].astype(str).str.slice(0, 10) == "2025-04-01", "price_nzd_per_mwh"] += 1000
    changed.to_parquet(processed / "prices_202502_final.parquet", index=False)
    later = build_spike_dataset(processed, min_history=20)
    assert later[later["date"] == "2025-02-10"]["p95_threshold"].iloc[0] == pytest.approx(earlier)


def test_train_and_infer_persist_risk_artifacts(tmp_path: Path) -> None:
    processed = _write_sample(tmp_path)
    model_dir = tmp_path / "risk-model"
    output = tmp_path / "risk.json"
    report = tmp_path / "risk-card.md"

    result = train_risk(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=output,
        report_path=report,
        manifest_path=None,
        splits={
            "train_end": "2025-03-20",
            "calibration_start": "2025-03-21",
            "calibration_end": "2025-03-31",
            "development_start": "2025-04-01",
        },
        folds=[
            {
                "name": "unit-fold",
                "train_end": "2025-03-20",
                "validation_start": "2025-03-21",
                "validation_end": "2025-03-31",
                "test_start": "2025-04-01",
                "test_end": "2025-04-15",
            }
        ],
        min_history=20,
        history_days=5,
        regression_model_dir=Path("artifacts/forecast"),
    )
    metadata = result["metadata"]
    assert metadata["modelVersion"].startswith("m7c-")
    assert metadata["selection"]["name"] in {"logistic", "lightgbm"}
    assert metadata["acceptanceCriteria"]["minimumDevelopmentEvents"] == 25
    assert metadata["acceptance"]["apMultipleOfBaseRate"] > 0
    assert metadata["acceptance"]["apRelativeGainPercent"] > 0
    assert metadata["productionReady"] is False
    assert "do_not_use" in metadata["operationalUse"]
    assert set(metadata["developmentEvaluation"]) >= {"logistic", "lightgbm", "m7a_regression"}
    assert metadata["modelHashes"]
    assert report.exists()

    payload = result["payload"]
    assert payload["targetDefinition"]
    assert payload["valueKind"] == "model_output"
    assert payload["illustrative"] is False
    assert payload["productionReady"] is False
    assert payload["modelSelection"]["status"] == "research_only"
    assert payload["records"]
    assert all(record["valueKind"] == "model_output" for record in payload["records"])
    assert all(record["illustrative"] is False for record in payload["records"])

    inferred_path = tmp_path / "risk-infer.json"
    infer_risk(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=inferred_path,
        history_days=5,
        manifest_path=None,
    )
    inferred = json.loads(inferred_path.read_text(encoding="utf-8"))
    assert inferred["modelVersion"] == payload["modelVersion"]
    assert inferred["records"][0]["riskScore"] is not None
