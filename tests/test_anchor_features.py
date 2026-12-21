import pytest

from pipeline.common.features import (
    ANCHOR_FEATURES,
    FEATURE_COLUMNS,
    anchor_feature_values,
    resolve_anchor,
)


def _feature_row(**overrides: float | None) -> dict[str, float | None]:
    values: dict[str, float | None] = {name: None for name in FEATURE_COLUMNS}
    values.update(overrides)
    return values


def test_anchor_features_follow_the_named_contract() -> None:
    assert ANCHOR_FEATURES == ("residual_anchor", "lag_1", "cross_median")

    values = _feature_row(residual_anchor=50.0, lag_1=51.0, cross_median=52.0)
    positional = [values[name] for name in FEATURE_COLUMNS]

    assert anchor_feature_values(values) == (50.0, 51.0, 52.0)
    assert anchor_feature_values(positional) == (50.0, 51.0, 52.0)


def test_resolve_anchor_falls_back_in_contract_order() -> None:
    residual = _feature_row(residual_anchor=50.0, lag_1=51.0, cross_median=52.0)
    lag = _feature_row(residual_anchor=None, lag_1=51.0, cross_median=52.0)
    cross = _feature_row(residual_anchor=None, lag_1=float("nan"), cross_median=52.0)

    assert resolve_anchor(residual) == 50.0
    assert resolve_anchor(lag) == 51.0
    assert resolve_anchor(cross) == 52.0


def test_resolve_anchor_defaults_to_zero_without_finite_candidates() -> None:
    values = _feature_row()

    assert resolve_anchor(values) == 0.0


def test_resolve_anchor_can_limit_contract_and_return_none() -> None:
    values = _feature_row(lag_1=float("nan"), cross_median=52.0)

    assert (
        resolve_anchor(
            values,
            anchor_features=("residual_anchor", "lag_1"),
            default=None,
        )
        is None
    )


def test_resolve_anchor_rejects_missing_contract_features() -> None:
    values = _feature_row(residual_anchor=50.0)
    broken_contract = [name for name in FEATURE_COLUMNS if name != "residual_anchor"]

    with pytest.raises(ValueError, match="residual_anchor"):
        resolve_anchor(values, feature_names=broken_contract)
