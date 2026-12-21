"""M7-D offline PCA/KMeans node behaviour clustering research pipeline."""

from __future__ import annotations

import glob
import math
import platform
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    adjusted_rand_score,
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .common.io import read_json, sha256_file, write_json
from .common.metrics import round_value
from .common.versioning import data_version, iso_now

MODEL_VERSION = "m7d-node-clusters-v1"
FEATURE_VERSION = "m7d-node-behaviour-features-v1"
SCHEMA_VERSION = "1.0"
SEED = 42
K_RANGE = list(range(2, 11))
PCA_COMPONENTS = 10
EARLY_END = "2025-03-31"
RECENT_START = "2025-04-01"
MIN_WINDOW_DAYS = 30
MIN_CLUSTER_NODES = 5
MIN_STABILITY = 0.50

FEATURE_COLUMNS = [
    "log_median_price",
    "log_price_p10",
    "log_price_p90",
    "price_iqr_log",
    "daily_volatility",
    "relative_volatility",
    "mean_relative_to_market",
    "p95_relative_to_market",
    "market_correlation",
    "market_beta",
    "spike_rate_300",
    "spike_rate_500",
    "negative_day_rate",
    "intraday_range",
    "peak_period_sin",
    "peak_period_cos",
    "evening_share",
    "weekend_gap",
    "seasonal_range",
    "unexpected_period_rate",
]

FEATURE_DESCRIPTIONS = {
    "log_median_price": "Log median daily mean price",
    "log_price_p10": "Log 10th percentile daily mean price",
    "log_price_p90": "Log 90th percentile daily mean price",
    "price_iqr_log": "Log interquartile range of daily means",
    "daily_volatility": "Standard deviation of daily mean price",
    "relative_volatility": "Volatility after removing the daily market median",
    "mean_relative_to_market": "Average deviation from the daily market median",
    "p95_relative_to_market": "Upper-tail deviation from the daily market median",
    "market_correlation": "Correlation with the daily market median",
    "market_beta": "Sensitivity to the daily market median",
    "spike_rate_300": "Share of days with daily mean at or above $300/MWh",
    "spike_rate_500": "Share of days with daily mean at or above $500/MWh",
    "negative_day_rate": "Share of days with negative daily minimum price",
    "intraday_range": "Difference between highest and lowest average half-hour price",
    "peak_period_sin": "Cyclic encoding of the highest-price trading period",
    "peak_period_cos": "Cyclic encoding of the highest-price trading period",
    "evening_share": "Evening half-hour mean relative to overall node mean",
    "weekend_gap": "Weekday minus weekend mean daily price",
    "seasonal_range": "Monthly mean range relative to node median",
    "unexpected_period_rate": "Share of days without 48 trading periods",
}


def _data_window(processed_dir: Path) -> dict[str, str]:
    values = []
    for path in sorted(Path(processed_dir).glob("prices_*.parquet")):
        dates = pd.read_parquet(path, columns=["trading_date"])["trading_date"].astype(str).str.slice(0, 10)
        if len(dates):
            values.extend([dates.min(), dates.max()])
    return {"start": min(values), "end": max(values)}


def _read_half_hour(processed_dir: Path, start: str | None = None, end: str | None = None) -> pd.DataFrame:
    columns = ["trading_date", "node", "trading_period", "price_nzd_per_mwh"]
    frames = []
    for path in sorted(Path(processed_dir).glob("prices_*.parquet")):
        frame = pd.read_parquet(path, columns=columns)
        frame["date"] = frame["trading_date"].astype(str).str.slice(0, 10)
        if start:
            frame = frame[frame["date"] >= start]
        if end:
            frame = frame[frame["date"] <= end]
        if not frame.empty:
            frames.append(frame)
    if not frames:
        raise ValueError("No half-hour price rows available")
    return pd.concat(frames, ignore_index=True)


def build_node_features(
    processed_dir: Path,
    *,
    start: str | None = None,
    end: str | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return node-indexed behaviour features and node metadata."""
    from .forecast import load_daily_frame

    daily = load_daily_frame(Path(processed_dir))
    if start:
        daily = daily[daily["date"] >= start]
    if end:
        daily = daily[daily["date"] <= end]
    daily = daily.copy()
    daily["date"] = daily["date"].astype(str)
    daily["month"] = daily["date"].str.slice(5, 7)
    daily["dow"] = pd.to_datetime(daily["date"]).dt.dayofweek
    market = daily.groupby("date")["mean"].median().rename("market_median")
    daily = daily.merge(market, left_on="date", right_index=True, how="left")
    daily["relative"] = daily["mean"] - daily["market_median"]

    features: list[pd.DataFrame] = []
    grouped = daily.groupby("node", sort=True)
    for node, frame in grouped:
        if frame["date"].nunique() < MIN_WINDOW_DAYS:
            continue
        values = frame["mean"].to_numpy(dtype=float)
        rel = frame["relative"].to_numpy(dtype=float)
        market_values = frame["market_median"].to_numpy(dtype=float)
        if len(values) < 2 or np.std(market_values) == 0:
            corr = beta = 0.0
        else:
            corr = float(np.corrcoef(values, market_values)[0, 1])
            beta = float(np.cov(values, market_values)[0, 1] / np.var(market_values))
        monthly = frame.groupby("month")["mean"].mean()
        median = float(np.median(values))
        row = {
            "node": node,
            "log_median_price": math.log1p(max(0, median)),
            "log_price_p10": math.log1p(max(0, float(np.percentile(values, 10)))),
            "log_price_p90": math.log1p(max(0, float(np.percentile(values, 90)))),
            "price_iqr_log": math.log1p(max(0, float(np.percentile(values, 75) - np.percentile(values, 25)))),
            "daily_volatility": float(np.std(values)),
            "relative_volatility": float(np.std(rel)),
            "mean_relative_to_market": float(np.mean(rel)),
            "p95_relative_to_market": float(np.percentile(rel, 95)),
            "market_correlation": corr,
            "market_beta": beta,
            "spike_rate_300": float(np.mean(values >= 300)),
            "spike_rate_500": float(np.mean(values >= 500)),
            "negative_day_rate": float(np.mean(frame["minimum"].to_numpy(dtype=float) < 0)),
            "unexpected_period_rate": float(np.mean(frame["expected_periods"].to_numpy(dtype=float) != 48)),
            "weekend_gap": float(frame[frame["dow"] < 5]["mean"].mean() - frame[frame["dow"] >= 5]["mean"].mean()),
            "seasonal_range": float((monthly.max() - monthly.min()) / max(1, median)),
            "days": int(frame["date"].nunique()),
        }
        features.append(pd.DataFrame([row]))

    if not features:
        raise ValueError("No nodes with sufficient history")
    node_features = pd.concat(features, ignore_index=True).set_index("node")

    half_hour = _read_half_hour(processed_dir, start=start, end=end)
    profile = half_hour.groupby(["node", "trading_period"])["price_nzd_per_mwh"].mean().reset_index()
    profile_rows = []
    for node, frame in profile.groupby("node"):
        means = frame.set_index("trading_period")["price_nzd_per_mwh"].sort_index()
        peak = int(means.idxmax())
        overall = float(means.mean())
        evening = float(means[means.index >= 33].mean()) if (means.index >= 33).any() else overall
        profile_rows.append(
            {
                "node": node,
                "intraday_range": float(means.max() - means.min()),
                "peak_period_sin": math.sin(2 * math.pi * peak / 50),
                "peak_period_cos": math.cos(2 * math.pi * peak / 50),
                "evening_share": evening / max(1.0, overall),
            }
        )
    profile_frame = pd.DataFrame(profile_rows).set_index("node")
    node_features = node_features.join(profile_frame, how="left")

    meta = daily.groupby("node").agg(
        label=("label", "first"),
        island=("island", "first"),
        region=("region", "first"),
    )
    node_features = node_features.join(meta, how="left")
    return node_features, meta


def _preprocess(n_components: int) -> Pipeline:
    return Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("pca", PCA(n_components=n_components, random_state=SEED)),
        ]
    )


def _kmeans(k: int) -> KMeans:
    return KMeans(n_clusters=k, n_init=20, random_state=SEED)


def _quality(scores: np.ndarray, labels: np.ndarray) -> dict[str, Any]:
    counts = np.bincount(labels)
    return {
        "silhouette": round_value(float(silhouette_score(scores, labels))),
        "calinskiHarabasz": round_value(float(calinski_harabasz_score(scores, labels))),
        "daviesBouldin": round_value(float(davies_bouldin_score(scores, labels))),
        "minClusterSize": int(counts.min()),
        "clusterSizes": [int(value) for value in counts],
    }


def _stability(
    early: pd.DataFrame,
    recent: pd.DataFrame,
    k: int,
    n_components: int,
) -> dict[str, Any]:
    common = sorted(set(early.index) & set(recent.index))
    early_x = early.loc[common, FEATURE_COLUMNS]
    recent_x = recent.loc[common, FEATURE_COLUMNS]
    early_pre = _preprocess(n_components)
    recent_pre = _preprocess(n_components)
    early_scores = early_pre.fit_transform(early_x)
    recent_scores = recent_pre.fit_transform(recent_x)
    early_model = _kmeans(k).fit(early_scores)
    projected = early_model.predict(recent_scores)
    refit = _kmeans(k).fit(recent_scores)
    return {
        "commonNodes": len(common),
        "projectedVsRefitAri": round_value(float(adjusted_rand_score(projected, refit.labels_))),
        "earlyVsRefitAri": round_value(float(adjusted_rand_score(early_model.labels_, refit.labels_))),
    }


def _cluster_profiles(
    features: pd.DataFrame,
    scores: np.ndarray,
    labels: np.ndarray,
) -> list[dict[str, Any]]:
    frame = features.copy()
    frame["cluster"] = labels
    frame["pca1"] = scores[:, 0]
    frame["pca2"] = scores[:, 1] if scores.shape[1] > 1 else 0.0
    profiles = []
    for cluster in sorted(set(labels)):
        subset = frame[frame["cluster"] == cluster]
        nearest = subset.nsmallest(5, ["pca1", "pca2"]).index.tolist()
        profiles.append(
            {
                "cluster": int(cluster),
                "count": int(len(subset)),
                "share": round_value(len(subset) / len(frame), 4),
                "islandMix": {str(key): int(value) for key, value in subset["island"].value_counts().items()},
                "regionMix": {str(key): int(value) for key, value in subset["region"].value_counts().items()},
                "profile": {
                    key: round_value(float(subset[key].mean()))
                    for key in (
                        "log_median_price",
                        "daily_volatility",
                        "relative_volatility",
                        "mean_relative_to_market",
                        "market_correlation",
                        "spike_rate_300",
                        "negative_day_rate",
                        "intraday_range",
                    )
                },
                "representativeNodes": nearest,
            }
        )
    return profiles


def _write_report(path: Path, metadata: dict[str, Any], payload: dict[str, Any]) -> None:
    selected = metadata["selection"]
    lines = [
        "# M7-D Node Behaviour Clustering — Model Card",
        "",
        f"- Model version: `{MODEL_VERSION}`",
        f"- Feature version: `{FEATURE_VERSION}`",
        f"- Selected k: `{selected['k']}`",
        f"- Created: `{metadata['createdAt']}`",
        "",
        "## Objective",
        "",
        "Group pricing nodes by historical price behaviour using only price data. This is descriptive market intelligence, not forecasting or trading advice.",
        "",
        "## Features and protocol",
        "",
        f"- Node count: `{metadata['nodeCount']}`",
        f"- Analysis window: `{metadata['analysisWindow']}`",
        f"- PCA components: `{metadata['pcaComponents']}`",
        f"- Explained variance: `{metadata['pcaExplainedVariance']}`",
        f"- Feature definitions: `{FEATURE_DESCRIPTIONS}`",
        "- Geography is used only for interpretation, never as a clustering input.",
        "",
        "## Cluster search",
        "",
        "| k | Silhouette | Calinski-Harabasz | Davies-Bouldin | Min cluster | Projected ARI | Early-vs-refit ARI |",
        "|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in metadata["clusterSearch"]:
        stability = row["stability"]
        quality = row["quality"]
        lines.append(
            f"| {row['k']} | {quality['silhouette']} | {quality['calinskiHarabasz']} | {quality['daviesBouldin']} | "
            f"{quality['minClusterSize']} | {stability['projectedVsRefitAri']} | {stability['earlyVsRefitAri']} |"
        )
    lines.extend(["", "## Selected clusters", ""])
    for profile in payload["clusters"]:
        lines.append(
            f"- Cluster {profile['cluster']}: {profile['count']} nodes · islands {profile['islandMix']} · "
            f"median log price {profile['profile']['log_median_price']} · volatility {profile['profile']['daily_volatility']}"
        )
    lines.extend(
        [
            "",
            "## Artefacts",
            "",
            f"- Training time: `{metadata['trainingTimeSeconds']} s`",
            f"- Model hashes: `{metadata['modelHashes']}`",
            f"- Static payload: `public/data/v1/node-clusters.json`",
            "",
            "## Limitations",
            "",
            "- Clusters describe historical behaviour and can drift with market structure.",
            "- KMeans assumes roughly spherical clusters in PCA space.",
            "- PCA components are statistical, not causal market factors.",
            "- No external demand, weather, outage or constraint data are used.",
            "- Cluster labels are not stable identifiers across independently refitted models.",
        ]
    )
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def train_clusters(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    report_path: Path | None = None,
    manifest_path: Path | None = None,
    k_range: list[int] | None = None,
    pca_components: int = PCA_COMPONENTS,
) -> dict[str, Any]:
    started = time.perf_counter()
    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    features, meta = build_node_features(processed_dir)
    early_features, _ = build_node_features(processed_dir, end=EARLY_END)
    recent_features, _ = build_node_features(processed_dir, start=RECENT_START)
    n_components = min(pca_components, len(FEATURE_COLUMNS), len(features) - 1)
    window = _data_window(processed_dir)

    full_pre = _preprocess(n_components)
    full_scores = full_pre.fit_transform(features[FEATURE_COLUMNS])
    search = []
    for k in (k_range or K_RANGE):
        model = _kmeans(k).fit(full_scores)
        quality = _quality(full_scores, model.labels_)
        stability = _stability(early_features, recent_features, k, n_components)
        search.append({"k": int(k), "quality": quality, "stability": stability})

    eligible = [
        row
        for row in search
        if row["quality"]["minClusterSize"] >= MIN_CLUSTER_NODES
        and row["stability"]["projectedVsRefitAri"] >= MIN_STABILITY
    ]
    pool = eligible or search
    best = max(pool, key=lambda row: row["quality"]["silhouette"])
    selected_k = best["k"]

    pipeline = Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("pca", PCA(n_components=n_components, random_state=SEED)),
            ("kmeans", _kmeans(selected_k)),
        ]
    )
    pipeline.fit(features[FEATURE_COLUMNS])
    scores = pipeline.named_steps["pca"].transform(pipeline.named_steps["imputer"].transform(features[FEATURE_COLUMNS]))
    labels = pipeline.named_steps["kmeans"].labels_
    profiles = _cluster_profiles(features, scores, labels)

    joblib.dump(pipeline, model_dir / "model.joblib")
    model_hashes = {"model.joblib": sha256_file(model_dir / "model.joblib")}
    pca = pipeline.named_steps["pca"]
    metadata: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "createdAt": iso_now(),
        "seed": SEED,
        "versions": {"python": platform.python_version(), "scikitLearn": sklearn.__version__, "pandas": pd.__version__, "numpy": np.__version__},
        "trainingTimeSeconds": round_value(time.perf_counter() - started),
        "nodeCount": int(len(features)),
        "analysisWindow": window,
        "stabilityWindows": {"earlyEnd": EARLY_END, "recentStart": RECENT_START},
        "featureColumns": FEATURE_COLUMNS,
        "featureDescriptions": FEATURE_DESCRIPTIONS,
        "pcaComponents": int(n_components),
        "pcaExplainedVariance": [float(value) for value in pca.explained_variance_ratio_],
        "pcaExplainedVarianceTotal": round_value(float(sum(pca.explained_variance_ratio_)), 4),
        "clusterSearch": search,
        "selection": {"k": selected_k, "method": "max silhouette among stable candidates", "stableCandidates": len(eligible)},
        "selectionQuality": best["quality"],
        "selectionStability": best["stability"],
        "clusterProfiles": profiles,
        "modelHashes": model_hashes,
        "dataVersion": data_version(manifest_path),
        "limitations": [
            "Descriptive historical clustering, not forecasting or trading advice.",
            "Cluster labels are not stable across independently refitted models.",
            "No external demand, weather, outage or constraint data are used.",
        ],
    }
    write_json(model_dir / "metadata.json", metadata)
    write_json(model_dir / "metrics.json", {"clusterSearch": search, "selection": metadata["selection"]})

    generated_at = iso_now()
    node_rows = []
    for node in sorted(features.index):
        row = features.loc[node]
        node_rows.append(
            {
                "node": node,
                "label": str(row["label"]),
                "island": str(row["island"]),
                "region": str(row["region"]),
                "cluster": int(labels[list(features.index).index(node)]),
                "pca1": round_value(float(scores[list(features.index).index(node), 0]), 4),
                "pca2": round_value(float(scores[list(features.index).index(node), 1]), 4) if scores.shape[1] > 1 else 0.0,
            }
        )
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "featureVersion": FEATURE_VERSION,
        "generatedAt": generated_at,
        "dataVersion": metadata["dataVersion"],
        "asOf": window["end"],
        "modelKind": "descriptive_node_behaviour_clustering",
        "valueKind": "model_output",
        "illustrative": False,
        "selectedK": selected_k,
        "pcaExplainedVariance": metadata["pcaExplainedVariance"],
        "pcaExplainedVarianceTotal": metadata["pcaExplainedVarianceTotal"],
        "clusterSearch": search,
        "selectionQuality": metadata["selectionQuality"],
        "selectionStability": metadata["selectionStability"],
        "clusters": profiles,
        "nodes": node_rows,
        "notes": {
            "purpose": "Group nodes with similar historical price behaviour; not a forecast or trading signal.",
            "stability": "Temporal stability is evaluated with ARI across fixed early and recent windows.",
        },
    }
    write_json(output_path, payload, compact=True)
    if report_path:
        _write_report(report_path, metadata, payload)
    return {"metadata": metadata, "payload": payload}


def assign_clusters(
    *,
    processed_dir: Path,
    model_dir: Path,
    output_path: Path,
    manifest_path: Path | None = None,
) -> dict[str, Any]:
    model_dir = Path(model_dir)
    metadata = read_json(model_dir / "metadata.json")
    if model_dir.joinpath("model.joblib").exists() and sha256_file(model_dir / "model.joblib") != metadata["modelHashes"]["model.joblib"]:
        raise ValueError("Node clustering artifact hash mismatch")
    pipeline = joblib.load(model_dir / "model.joblib")
    features, _ = build_node_features(processed_dir)
    labels = pipeline.predict(features[FEATURE_COLUMNS])
    scores = pipeline.named_steps["pca"].transform(pipeline.named_steps["imputer"].transform(features[FEATURE_COLUMNS]))
    nodes = []
    for position, node in enumerate(sorted(features.index)):
        row = features.loc[node]
        nodes.append(
            {
                "node": node,
                "label": str(row["label"]),
                "island": str(row["island"]),
                "region": str(row["region"]),
                "cluster": int(labels[position]),
                "pca1": round_value(float(scores[position, 0]), 4),
                "pca2": round_value(float(scores[position, 1]), 4) if scores.shape[1] > 1 else 0.0,
            }
        )
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "generatedAt": iso_now(),
        "dataVersion": data_version(manifest_path),
        "modelKind": "descriptive_node_behaviour_clustering",
        "valueKind": "model_output",
        "illustrative": False,
        "selectedK": int(metadata["selection"]["k"]),
        "pcaExplainedVariance": metadata["pcaExplainedVariance"],
        "pcaExplainedVarianceTotal": metadata["pcaExplainedVarianceTotal"],
        "clusterSearch": metadata["clusterSearch"],
        "selectionQuality": metadata["selectionQuality"],
        "selectionStability": metadata["selectionStability"],
        "clusters": metadata["clusterProfiles"],
        "nodes": nodes,
        "notes": {
            "purpose": "Group nodes with similar historical price behaviour; not a forecast or trading signal.",
            "stability": "Temporal stability is evaluated with ARI across fixed early and recent windows.",
        },
    }
    write_json(output_path, payload, compact=True)
    return payload
