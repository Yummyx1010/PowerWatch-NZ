"""Small numeric formatting helpers shared by evaluation and payload writers."""

from __future__ import annotations

import numpy as np


def round_value(value: float | None, digits: int = 3) -> float | None:
    """Round a finite scalar metric, mapping missing/non-finite values to None."""
    return None if value is None or not np.isfinite(value) else round(float(value), digits)


# Private alias retained for callers that still use the historical name.
_round = round_value
