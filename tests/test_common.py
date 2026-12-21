import hashlib
from datetime import datetime
from pathlib import Path

from pipeline import forecast
from pipeline.cli import build_parser
from pipeline.common import features, paths
from pipeline.common.io import read_json, write_json
from pipeline.common.metrics import round_value
from pipeline.common.versioning import data_version, iso_now, shift_days, stale_status


def test_write_json_is_sorted_deterministic_and_readable(tmp_path: Path) -> None:
    target = tmp_path / "nested" / "payload.json"

    write_json(target, {"b": 2, "a": 1}, compact=True)

    assert target.read_text(encoding="utf-8") == '{"a":1,"b":2}'
    assert read_json(target) == {"a": 1, "b": 2}


def test_sha256_file_matches_hashlib(tmp_path: Path) -> None:
    target = tmp_path / "artifact.bin"
    target.write_bytes(b"powerwatch" * 1000)

    assert forecast.sha256_file(target) == hashlib.sha256(b"powerwatch" * 1000).hexdigest()
    assert forecast._sha256_file(target) == forecast.sha256_file(target)


def test_round_value_handles_missing_and_non_finite_inputs() -> None:
    assert round_value(1.23456) == 1.235
    assert round_value(1.23456, 1) == 1.2
    assert round_value(None) is None
    assert round_value(float("nan")) is None
    assert round_value(float("inf")) is None


def test_shift_days_and_iso_now_keep_iso_contract() -> None:
    assert shift_days("2026-03-01", -1) == "2026-02-28"
    assert shift_days("2026-12-31", 1) == "2027-01-01"

    parsed = datetime.fromisoformat(iso_now())
    assert parsed.microsecond == 0
    assert parsed.tzinfo is not None


def test_data_version_and_stale_status_follow_manifest(tmp_path: Path) -> None:
    manifest = tmp_path / "manifest.json"
    write_json(manifest, {"dataVersion": "2026-11-23T00:00:00Z"})

    assert data_version(manifest) == "2026-11-23T00:00:00Z"
    assert data_version(tmp_path / "missing.json") is None
    assert stale_status(None, "2026-11-30")["isStale"] is True

    fresh = stale_status("2026-11-23", "2026-11-30")
    stale = stale_status("2026-11-23", "2026-12-01")
    assert fresh == {"isStale": False, "staleReason": None, "ageDays": 7}
    assert stale == {"isStale": True, "staleReason": "data version is 8 days old", "ageDays": 8}


def test_forecast_reexports_common_helpers_and_feature_lists() -> None:
    assert forecast._write_json is forecast.write_json
    assert forecast._read_json is forecast.read_json
    assert forecast._sha256_file is forecast.sha256_file
    assert forecast._iso_now is forecast.iso_now
    assert forecast._round is forecast.round_value
    assert forecast._shift_days is forecast.shift_days
    assert forecast._data_version is forecast.data_version
    assert forecast._stale_status is forecast.stale_status

    assert forecast.NUMERIC_FEATURES is features.NUMERIC_FEATURES
    assert forecast.CATEGORICAL_FEATURES is features.CATEGORICAL_FEATURES
    assert forecast.FEATURE_COLUMNS is features.FEATURE_COLUMNS


def test_cli_defaults_are_cwd_independent() -> None:
    args = build_parser().parse_args(["status"])
    assert args.manifest == str(paths.DEFAULT_MANIFEST)
    assert paths.DEFAULT_MANIFEST.is_absolute()
    assert paths.DEFAULT_MANIFEST.is_relative_to(paths.PROJECT_ROOT)
    assert paths.DEFAULT_LSTM_REGRESSION_DIR == paths.DEFAULT_MODEL_DIR

    forecast_args = build_parser().parse_args(["forecast", "infer"])
    assert forecast_args.manifest == str(paths.DEFAULT_FORECAST_MANIFEST)
    assert forecast_args.model_dir == str(paths.DEFAULT_MODEL_DIR)
