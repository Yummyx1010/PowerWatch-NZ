import pytest

from pipeline.forecast import NUMERIC_FEATURES
from pipeline.inference_api import ForecastInference, InferenceError


@pytest.fixture(scope="module")
def service() -> ForecastInference:
    return ForecastInference()


def sample_body(service: ForecastInference) -> dict:
    node = sorted(service.category_maps["node"])[0]
    island = sorted(service.category_maps["island"])[0]
    region = sorted(service.category_maps["region"])[0]
    features = {name: 0.0 for name in NUMERIC_FEATURES}
    features.update(
        {
            "lag_1": 50.0,
            "lag_7": 48.0,
            "rolling_mean_7": 49.0,
            "cross_median": 52.0,
            "residual_anchor": 50.0,
        }
    )
    return {
        "featureDate": "2026-11-20",
        "targetDate": "2026-11-21",
        "node": node,
        "island": island,
        "region": region,
        "features": features,
    }


def test_health_verifies_artifacts(service: ForecastInference) -> None:
    health = service.health()
    assert health["artifactsVerified"] is True
    assert health["featureCount"] == 44
    assert health["modelVersion"].startswith("m7-lightgbm")


def test_predict_returns_calibrated_interval(service: ForecastInference) -> None:
    result = service.predict(sample_body(service))
    assert result["p10"] <= result["p90"]
    assert result["valueKind"] == "model_output"
    assert result["illustrative"] is False
    assert result["researchOnly"] is True
    assert result["artifactsVerified"] is True


def test_predict_falls_back_to_lag_1(service: ForecastInference) -> None:
    body = sample_body(service)
    body["features"]["residual_anchor"] = None
    body["features"]["lag_1"] = 50.0

    result = service.predict(body)

    assert result["anchor"] == 50.0


def test_predict_does_not_fall_back_to_cross_median(service: ForecastInference) -> None:
    body = sample_body(service)
    body["features"]["residual_anchor"] = None
    body["features"]["lag_1"] = None
    body["features"]["cross_median"] = 52.0

    with pytest.raises(InferenceError, match="residual_anchor or lag_1"):
        service.predict(body)


def test_predict_rejects_non_future_target(service: ForecastInference) -> None:
    body = sample_body(service)
    body["targetDate"] = body["featureDate"]
    with pytest.raises(InferenceError, match="strictly after"):
        service.predict(body)


def test_predict_rejects_unknown_feature(service: ForecastInference) -> None:
    body = sample_body(service)
    body["features"]["future_price"] = 100
    with pytest.raises(InferenceError, match="Unknown numeric features"):
        service.predict(body)


def test_predict_rejects_unknown_node(service: ForecastInference) -> None:
    body = sample_body(service)
    body["node"] = "NOT_A_NODE"
    with pytest.raises(InferenceError, match="Unknown node"):
        service.predict(body)
