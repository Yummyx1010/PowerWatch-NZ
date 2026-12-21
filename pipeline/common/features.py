"""M7-A feature contract and named anchor resolution.

The lists here are the single source of truth for model training, Python
inference and the browser export. Anchor lookup must use names from this
contract rather than positional indices, which drift when features are added.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

ANCHOR_FEATURES = ("residual_anchor", "lag_1", "cross_median")

CATEGORICAL_SOURCES = ["node", "island", "region"]
CATEGORICAL_FEATURES = ["node_code", "island_code", "region_code"]

NUMERIC_FEATURES = [
    "lag_1",
    "lag_2",
    "lag_3",
    "lag_7",
    "lag_14",
    "lag_28",
    "lag_1_min",
    "lag_1_max",
    "lag_1_change",
    "lag_1_negative",
    "rolling_mean_7",
    "rolling_mean_14",
    "rolling_mean_30",
    "rolling_median_30",
    "rolling_std_7",
    "rolling_std_14",
    "rolling_std_30",
    "rolling_min_7",
    "rolling_max_7",
    "rolling_count_30",
    "cross_median",
    "cross_mean",
    "cross_std",
    "cross_min",
    "cross_max",
    "cross_spread",
    "node_relative_to_market",
    "baseline_persistence",
    "baseline_lag7",
    "baseline_rolling7",
    "baseline_seasonal",
    "residual_anchor",
    "baseline_anchor",
    "weekday",
    "month",
    "day_of_month",
    "season_code",
    "expected_periods",
    "is_weekend",
    "is_dst_period_day",
    "feature_is_interim",
]

FEATURE_COLUMNS = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def feature_index(feature_names: Sequence[str], name: str) -> int:
    """Return the positional index of a named feature in the model contract."""
    names = list(feature_names)
    try:
        return names.index(name)
    except ValueError as error:
        raise ValueError(f"Feature contract is missing named feature: {name}") from error


def anchor_feature_values(
    values: Mapping[str, Any] | Sequence[Any],
    *,
    feature_names: Sequence[str] = FEATURE_COLUMNS,
    anchor_features: Sequence[str] = ANCHOR_FEATURES,
) -> tuple[Any, ...]:
    """Read anchor candidates in contract order from a named or positional row."""
    names = list(feature_names)
    missing_contract = [name for name in anchor_features if name not in names]
    if missing_contract:
        raise ValueError(f"Feature contract is missing named feature: {missing_contract[0]}")
    if isinstance(values, Mapping):
        missing_values = [name for name in anchor_features if name not in values]
        if missing_values:
            raise ValueError(f"Feature row is missing named feature: {missing_values[0]}")
        return tuple(values[name] for name in anchor_features)
    sequence = list(values)
    if len(sequence) != len(names):
        raise ValueError(f"Feature row has {len(sequence)} values; expected {len(names)}")
    return tuple(sequence[feature_index(names, name)] for name in anchor_features)


def resolve_anchor(
    values: Mapping[str, Any] | Sequence[Any],
    *,
    feature_names: Sequence[str] = FEATURE_COLUMNS,
    anchor_features: Sequence[str] = ANCHOR_FEATURES,
    default: float | None = 0.0,
) -> float | None:
    """Return the first finite named anchor candidate, or ``default``."""
    for value in anchor_feature_values(
        values,
        feature_names=feature_names,
        anchor_features=anchor_features,
    ):
        if value is not None and np.isfinite(value):
            return float(value)
    return default
