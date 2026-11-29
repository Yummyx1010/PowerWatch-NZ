import base64
from pathlib import Path

import pandas as pd

from pipeline.history_analytics import build_history_payload


def test_history_payload_keeps_periods_negative_days_and_market_aggregates(tmp_path: Path) -> None:
    rows = []
    for day in range(1, 41):
        current = pd.Timestamp("2026-01-01") + pd.Timedelta(days=day - 1)
        periods = range(1, 51) if day == 20 else range(1, 49)
        for node in ("AAA0001", "BBB0001"):
            for period in periods:
                price = 50.0
                if node == "AAA0001" and day == 30 and period == 5:
                    price = 300.0
                if node == "BBB0001" and day == 20 and period == 1:
                    price = -5.0
                if day == 20 and period >= 49:
                    price = 70.0
                rows.append(
                    {
                        "trading_date": current.date(),
                        "trading_period": period,
                        "node": node,
                        "price_nzd_per_mwh": price,
                        "price_status": "Final",
                        "price_type": "final",
                    }
                )
    pd.DataFrame(rows).to_parquet(tmp_path / "prices_202601_final.parquet", index=False)

    payload = build_history_payload(tmp_path)

    assert payload["dateCount"] == 40
    assert [node["code"] for node in payload["nodes"]] == ["AAA0001", "BBB0001"]
    assert payload["periodCount"] == 50
    assert set(payload["dateStatus"]) == {"Final"}

    market = payload["marketByDate"][0]
    assert market[1] == 50.0
    assert market[6] == 2
    assert payload["marketByDate"][29][1] > 50

    beta = next(node for node in payload["nodes"] if node["code"] == "BBB0001")
    beta_bits = base64.b64decode(beta["negativeBits"])
    assert beta_bits[2] & (1 << 3)
    assert not beta_bits[0] & 0b00000001

    alpha = next(node for node in payload["nodes"] if node["code"] == "AAA0001")
    profile = alpha["periodProfile"]
    assert len(profile) == 12 * 50
    assert profile[4] > 50
    assert payload["marketPeriodByDate"][19][48] == 70.0
    assert payload["marketPeriodByDate"][0][48] is None
