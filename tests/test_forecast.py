import json
from pathlib import Path

import pandas as pd
import pytest

from pipeline.forecast import (
    apply_category_maps,
    build_feature_rows,
    infer_forecast,
    load_daily_frame,
    train_forecast,
)


def _write_sample_history(tmp_path: Path) -> Path:
    rows = []
    for day in range(1, 101):
        current = pd.Timestamp("2025-01-01") + pd.Timedelta(days=day - 1)
        if current.date().isoformat() in {"2025-02-10", "2025-02-11", "2025-02-12"}:
            continue
        for node_index, node in enumerate(("AAA0001", "BBB0001", "CCC0001")):
            for period in range(1, 49):
                base = 50 + node_index * 15
                price = base + day * 0.2 + period * 0.05 + (day % 7) * 2
                if day == 60 and node == "BBB0001":
                    price += 200
                rows.append(
                    {
                        "trading_date": current.date(),
                        "trading_period": period,
                        "expected_periods": 48,
                        "node": node,
                        "node_label": f"Node {node_index}",
                        "region": "Test",
                        "island": "NI" if node_index < 2 else "SI",
                        "price_nzd_per_mwh": price,
                        "price_status": "Interim" if day >= 97 else "Final",
                        "price_type": "interim" if day >= 97 else "final",
                    }
                )
    pd.DataFrame(rows).to_parquet(tmp_path / "prices_202501_final.parquet", index=False)
    return tmp_path


def test_calendar_lags_keep_gaps_and_do_not_look_ahead(tmp_path: Path) -> None:
    processed = _write_sample_history(tmp_path)
    daily = load_daily_frame(processed)

    after_gap = build_feature_rows(daily, feature_dates=["2025-02-13"], include_target=False)
    row = after_gap[after_gap["node"] == "AAA0001"].iloc[0]
    prior_7 = daily[(daily["date"] == "2025-02-06") & (daily["node"] == "AAA0001")]["mean"].iloc[0]
    assert pd.isna(row["lag_1"])
    assert pd.isna(row["lag_2"])
    assert row["lag_7"] == pytest.approx(prior_7)

    before = build_feature_rows(daily, feature_dates=["2025-01-15"], include_target=False)
    changed = daily.copy()
    future_index = changed.index[(changed["date"] == "2025-01-16") & (changed["node"] == "AAA0001")]
    changed.loc[future_index, "mean"] += 1000
    after = build_feature_rows(changed, feature_dates=["2025-01-15"], include_target=False)
    feature_columns = [column for column in before.columns if column not in {"date", "target_date", "target", "target_status"}]
    pd.testing.assert_frame_equal(before[feature_columns], after[feature_columns])


def test_train_and_infer_persist_artifacts_and_static_schema(tmp_path: Path) -> None:
    processed = _write_sample_history(tmp_path)
    model_dir = tmp_path / "model"
    output = tmp_path / "forecasts.json"
    report = tmp_path / "model-card.md"

    result = train_forecast(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=output,
        report_path=report,
        manifest_path=None,
        splits={
            "train_end": "2025-03-20",
            "validation_start": "2025-03-21",
            "validation_end": "2025-03-31",
            "test_start": "2025-04-01",
        },
        walk_forward_folds=[
            {
                "name": "unit-fold",
                "train_end": "2025-03-20",
                "validation_start": "2025-03-21",
                "validation_end": "2025-03-31",
                "test_start": "2025-04-01",
                "test_end": "2025-04-10",
            }
        ],
        history_days=5,
    )

    for name in ("model_10.txt", "model_50.txt", "model_90.txt", "metadata.json"):
        assert (model_dir / name).exists()
    metadata = result["metadata"]
    assert metadata["featureDefinitions"]["version"].startswith("m7-daymean")
    assert metadata["calibration"]["lowerOffset"] <= metadata["calibration"]["upperOffset"]
    assert result["evaluation"]["test"]["models"]["lightgbm_p50"]["mae"] is not None
    assert metadata["pointInTimeAudit"]["passed"] is True
    assert metadata["testSetStatus"] == "development_holdout_indirectly_used_for_model_selection"
    assert metadata["modelHashes"]["model_50.txt"]
    assert metadata["featureImportance"][0]["gain"] is not None
    assert len(metadata["walkForward"]) == 1
    assert report.exists()

    payload = result["payload"]
    assert payload["valueKind"] == "model_output"
    assert payload["illustrative"] is False
    assert payload["source"] == "offline_lightgbm_model"
    assert isinstance(payload["isStale"], bool)
    assert len(payload["nodes"]) > 0
    assert all(row["valueKind"] == "model_output" for row in payload["nodes"])
    assert all(row["illustrative"] is False for row in payload["nodes"])
    assert payload["schemaConsistency"]["allTargetDatesAreNextCalendarDay"] is True
    assert payload["schemaConsistency"]["allValuesAreModelOutputs"] is True
    assert payload["schemaConsistency"]["noIllustrativeValues"] is True
    assert payload["recordComposition"]["total"] == len(payload["nodes"])
    assert set(payload["recordComposition"]).issuperset(
        {"historicalBacktest", "operationalForecast", "unpublishedTarget"}
    )

    infer_output = tmp_path / "inferred.json"
    infer_forecast(
        processed_dir=processed,
        model_dir=model_dir,
        output_path=infer_output,
        history_days=5,
        manifest_path=None,
    )
    assert infer_output.exists()
    payload_inferred = json.loads(infer_output.read_text(encoding="utf-8"))
    assert payload_inferred["modelVersion"] == metadata["modelVersion"]
    assert payload_inferred["nodes"][0]["p50"] is not None
    assert payload_inferred["isStale"] is True


def test_category_maps_encode_unknown_values(tmp_path: Path) -> None:
    processed = _write_sample_history(tmp_path)
    daily = load_daily_frame(processed)
    rows = build_feature_rows(daily, feature_dates=["2025-01-05"], include_target=False)
    maps = {"node": {"AAA0001": 0}, "island": {"NI": 0}, "region": {"Test": 0}}
    prepared = apply_category_maps(rows, maps)
    assert prepared["node_code"].iloc[0] == 0
    assert prepared.loc[prepared["node"] != "AAA0001", "node_code"].eq(-1).all()
