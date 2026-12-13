"""Command line entry point: python -m pipeline.cli <command>."""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path

from .build import build_history
from .config import HISTORY_END, HISTORY_START, SAMPLE_DOWNLOADS
from .download import describe_sample, download_samples
from .export import write_frontend_summary, write_price_sample
from .forecast import infer_forecast, train_forecast
from .history import DEFAULT_MANIFEST, load_manifest, sync_sources
from .profile import profile_price_csv, read_price_csv
from .spike_risk import infer_risk, train_risk
from .node_clusters import assign_clusters, train_clusters
from .lstm_benchmark import infer_lstm_benchmark, train_lstm_benchmark

DEFAULT_RAW_DIR = Path("data/raw")
DEFAULT_SAMPLE_DIR = Path("data/samples")
DEFAULT_SUMMARY = Path("public/data/sample-summary.json")
DEFAULT_PROCESSED = Path("data/processed")
DEFAULT_PUBLIC_V1 = Path("public/data/v1")
DEFAULT_QUALITY = Path("data/quality-report.json")
DEFAULT_SOURCES_QUALITY = Path("data/quality-by-source.json")
DEFAULT_MODEL_DIR = Path("artifacts/forecast")
DEFAULT_FORECASTS = Path("public/data/v1/forecasts.json")
DEFAULT_MODEL_REPORT = Path("docs/forecast-model.md")
DEFAULT_RISK_MODEL_DIR = Path("artifacts/spike-risk")
DEFAULT_RISK_PAYLOAD = Path("public/data/v1/spike-risk.json")
DEFAULT_RISK_REPORT = Path("docs/spike-risk-model.md")
DEFAULT_CLUSTER_MODEL_DIR = Path("artifacts/node-clusters")
DEFAULT_CLUSTER_PAYLOAD = Path("public/data/v1/node-clusters.json")
DEFAULT_CLUSTER_REPORT = Path("docs/node-clustering.md")
DEFAULT_LSTM_MODEL_DIR = Path("artifacts/lstm-benchmark")
DEFAULT_LSTM_PAYLOAD = Path("public/data/v1/lstm-benchmark.json")
DEFAULT_LSTM_REPORT = Path("docs/lstm-benchmark.md")


def _download(args: argparse.Namespace) -> None:
    paths = download_samples(Path(args.output), overwrite=args.overwrite)
    for sample, path in zip(SAMPLE_DOWNLOADS, paths):
        info = describe_sample(sample, path)
        print(f"{sample.name}: {path.name} ({info['bytes']} bytes) sha256={info['sha256'][:12]}...")


def _profile(args: argparse.Namespace) -> None:
    result = profile_price_csv(Path(args.path))
    print(json.dumps(result, indent=2, ensure_ascii=False, default=str))


def _export(args: argparse.Namespace) -> None:
    frame = read_price_csv(Path(args.input))
    paths = write_price_sample(frame, Path(args.sample_dir))
    summary = write_frontend_summary(frame, Path(args.summary))
    print(f"sample csv: {paths['csv']}")
    print(f"sample parquet: {paths['parquet']}")
    print(f"summary: {args.summary}")
    print(json.dumps(summary, indent=2, ensure_ascii=False))


def _sync(args: argparse.Namespace) -> None:
    manifest = sync_sources(
        date.fromisoformat(args.start),
        date.fromisoformat(args.end),
        raw_dir=Path(args.raw_dir),
        manifest_path=Path(args.manifest),
        force=args.force,
    )
    coverage = manifest["coverage"]
    print(
        f"sources={len(manifest['sources'])} finalDays={coverage['finalDays']} "
        f"interimDays={coverage['interimDays']} gapDays={coverage['gapDays']}"
    )
    print(f"manifest: {args.manifest}")


def _build(args: argparse.Namespace) -> None:
    result = build_history(
        manifest_path=Path(args.manifest),
        raw_dir=Path(args.raw_dir),
        processed_dir=Path(args.processed_dir),
        public_dir=Path(args.public_dir),
        quality_path=Path(args.quality),
        sources_quality_path=Path(args.sources_quality),
        force=args.force,
    )
    print(
        f"processedSources={result['processedSources']} totalSources={result['totalSources']} "
        f"rows={result['aggregate']['totals']['rows']}"
    )
    print(f"public JSON: {args.public_dir}")


def _run(args: argparse.Namespace) -> None:
    sync_args = argparse.Namespace(
        start=args.start,
        end=args.end,
        raw_dir=args.raw_dir,
        manifest=args.manifest,
        force=args.force,
    )
    _sync(sync_args)
    build_args = argparse.Namespace(
        manifest=args.manifest,
        raw_dir=args.raw_dir,
        processed_dir=args.processed_dir,
        public_dir=args.public_dir,
        quality=args.quality,
        sources_quality=args.sources_quality,
        force=args.force,
    )
    _build(build_args)


def _status(args: argparse.Namespace) -> None:
    manifest = load_manifest(Path(args.manifest))
    payload = {
        "schemaVersion": manifest.get("schemaVersion"),
        "requestedStart": manifest.get("requestedStart"),
        "requestedEnd": manifest.get("requestedEnd"),
        "coverage": manifest.get("coverage", {}),
        "sources": [
            {
                "key": entry["key"],
                "status": entry["status"],
                "issue": entry.get("issue"),
                "processed": entry.get("processed", False),
            }
            for entry in manifest.get("sources", [])
        ],
    }
    print(json.dumps(payload, indent=2, ensure_ascii=False))


def _forecast_train(args: argparse.Namespace) -> None:
    result = train_forecast(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        report_path=Path(args.report),
        manifest_path=Path(args.manifest) if args.manifest else None,
        history_days=args.history_days,
    )
    test = result["evaluation"]["test"]
    point = test["models"]["lightgbm_p50"]
    print(
        f"model={result['metadata']['modelVersion']} "
        f"training_seconds={result['metadata']['trainingTimeSeconds']} "
        f"test_mae={point['mae']} baseline_mae={test['baselines']['persistence']['mae']} "
        f"interval_coverage={test['interval']['empiricalCoverage']}"
    )
    print(f"forecasts: {args.output}")
    print(f"model artifacts: {args.model_dir}")
    print(f"model card: {args.report}")


def _forecast_infer(args: argparse.Namespace) -> None:
    payload = infer_forecast(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        history_days=args.history_days,
        manifest_path=Path(args.manifest) if args.manifest else None,
    )
    print(
        f"forecasts={len(payload['nodes'])} generated_at={payload['generatedAt']} "
        f"stale={payload['isStale']} model={payload['modelVersion']}"
    )
    print(f"forecasts: {args.output}")


def _risk_train(args: argparse.Namespace) -> None:
    result = train_risk(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        report_path=Path(args.report),
        manifest_path=Path(args.manifest) if args.manifest else None,
    )
    selection = result["metadata"]["selection"]
    print(
        f"model={selection['name']} status={result['metadata']['selectionStatus']} "
        f"ap={selection['metrics']['averagePrecision']} roc={selection['metrics']['rocAuc']} "
        f"brier={selection['metrics']['brier']}"
    )
    print(f"risk artifacts: {args.model_dir}")
    print(f"risk payload: {args.output}")
    print(f"model card: {args.report}")


def _risk_infer(args: argparse.Namespace) -> None:
    payload = infer_risk(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        history_days=args.history_days,
        manifest_path=Path(args.manifest) if args.manifest else None,
    )
    print(
        f"risk records={len(payload['records'])} generated_at={payload['generatedAt']} "
        f"stale={payload['isStale']} model={payload['modelVersion']}"
    )
    print(f"risk payload: {args.output}")


def _cluster_train(args: argparse.Namespace) -> None:
    result = train_clusters(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        report_path=Path(args.report),
        manifest_path=Path(args.manifest) if args.manifest else None,
    )
    metadata = result["metadata"]
    print(
        f"nodes={metadata['nodeCount']} k={metadata['selection']['k']} "
        f"silhouette={metadata['selectionQuality']['silhouette']} "
        f"pca_variance={metadata['pcaExplainedVarianceTotal']}"
    )
    print(f"cluster artifacts: {args.model_dir}")
    print(f"cluster payload: {args.output}")
    print(f"model card: {args.report}")


def _cluster_assign(args: argparse.Namespace) -> None:
    payload = assign_clusters(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        manifest_path=Path(args.manifest) if args.manifest else None,
    )
    print(f"nodes={len(payload['nodes'])} k={payload['selectedK']} model={payload['modelVersion']}")
    print(f"cluster payload: {args.output}")


def _lstm_train(args: argparse.Namespace) -> None:
    result = train_lstm_benchmark(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        report_path=Path(args.report),
        manifest_path=Path(args.manifest) if args.manifest else None,
        regression_model_dir=Path(args.regression_dir),
    )
    metadata = result["metadata"]
    overall = metadata["evaluation"]["overall"]
    print(
        f"status={metadata['status']} lstm_mae={overall['lstm']['mae']} "
        f"lgbm_mae={overall['lightgbm']['mae']} persistence_mae={overall['persistence']['mae']} "
        f"seconds={metadata['trainingSeconds']}"
    )
    print(f"lstm artifacts: {args.model_dir}")
    print(f"benchmark payload: {args.output}")
    print(f"model card: {args.report}")


def _lstm_infer(args: argparse.Namespace) -> None:
    payload = infer_lstm_benchmark(
        processed_dir=Path(args.processed_dir),
        model_dir=Path(args.model_dir),
        output_path=Path(args.output),
        manifest_path=Path(args.manifest) if args.manifest else None,
        regression_model_dir=Path(args.regression_dir),
    )
    print(f"records={len(payload['records'])} status={payload['status']} generated_at={payload['generatedAt']}")
    print(f"benchmark payload: {args.output}")


def _add_sync_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--start", default=HISTORY_START.isoformat())
    parser.add_argument("--end", default=HISTORY_END.isoformat())
    parser.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    parser.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
    parser.add_argument("--force", action="store_true")


def _add_build_arguments(
    parser: argparse.ArgumentParser,
    *,
    include_common: bool = True,
) -> None:
    if include_common:
        parser.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
        parser.add_argument("--raw-dir", default=str(DEFAULT_RAW_DIR))
    parser.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    parser.add_argument("--public-dir", default=str(DEFAULT_PUBLIC_V1))
    parser.add_argument("--quality", default=str(DEFAULT_QUALITY))
    parser.add_argument("--sources-quality", default=str(DEFAULT_SOURCES_QUALITY))
    if include_common:
        parser.add_argument("--force", action="store_true")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="NZ PowerWatch data pipeline")
    subparsers = parser.add_subparsers(dest="command", required=True)

    download_parser = subparsers.add_parser("download", help="Download the fixed real-data samples")
    download_parser.add_argument("--output", default=str(DEFAULT_RAW_DIR))
    download_parser.add_argument("--overwrite", action="store_true")
    download_parser.set_defaults(handler=_download)

    profile_parser = subparsers.add_parser("profile", help="Profile one official price CSV")
    profile_parser.add_argument("path")
    profile_parser.set_defaults(handler=_profile)

    export_parser = subparsers.add_parser("export", help="Write the M0 committed sample and JSON")
    export_parser.add_argument("--input", default=str(DEFAULT_RAW_DIR / "20261119_FinalEnergyPrices.csv"))
    export_parser.add_argument("--sample-dir", default=str(DEFAULT_SAMPLE_DIR))
    export_parser.add_argument("--summary", default=str(DEFAULT_SUMMARY))
    export_parser.set_defaults(handler=_export)

    sync_parser = subparsers.add_parser("sync", help="Incrementally discover and download history")
    _add_sync_arguments(sync_parser)
    sync_parser.set_defaults(handler=_sync)

    build_parser_command = subparsers.add_parser("build", help="Clean, validate and export history")
    _add_build_arguments(build_parser_command)
    build_parser_command.set_defaults(handler=_build)

    run_parser = subparsers.add_parser("run", help="Run sync then build")
    _add_sync_arguments(run_parser)
    _add_build_arguments(run_parser, include_common=False)
    run_parser.set_defaults(handler=_run)

    status_parser = subparsers.add_parser("status", help="Print manifest coverage and source status")
    status_parser.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
    status_parser.set_defaults(handler=_status)

    forecast_parser = subparsers.add_parser("forecast", help="Train or run the offline M7 forecast model")
    forecast_commands = forecast_parser.add_subparsers(dest="forecast_command", required=True)

    forecast_train = forecast_commands.add_parser("train", help="Train LightGBM and write static forecasts")
    forecast_train.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    forecast_train.add_argument("--model-dir", default=str(DEFAULT_MODEL_DIR))
    forecast_train.add_argument("--output", default=str(DEFAULT_FORECASTS))
    forecast_train.add_argument("--report", default=str(DEFAULT_MODEL_REPORT))
    forecast_train.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    forecast_train.add_argument("--history-days", type=int, default=30)
    forecast_train.set_defaults(handler=_forecast_train)

    forecast_infer = forecast_commands.add_parser("infer", help="Generate forecasts from persisted artifacts")
    forecast_infer.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    forecast_infer.add_argument("--model-dir", default=str(DEFAULT_MODEL_DIR))
    forecast_infer.add_argument("--output", default=str(DEFAULT_FORECASTS))
    forecast_infer.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    forecast_infer.add_argument("--history-days", type=int, default=30)
    forecast_infer.set_defaults(handler=_forecast_infer)

    risk_parser = subparsers.add_parser("risk", help="Train or run the M7-C Elevated Price Risk model")
    risk_commands = risk_parser.add_subparsers(dest="risk_command", required=True)

    risk_train = risk_commands.add_parser("train", help="Train and evaluate risk classifiers")
    risk_train.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    risk_train.add_argument("--model-dir", default=str(DEFAULT_RISK_MODEL_DIR))
    risk_train.add_argument("--output", default=str(DEFAULT_RISK_PAYLOAD))
    risk_train.add_argument("--report", default=str(DEFAULT_RISK_REPORT))
    risk_train.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    risk_train.set_defaults(handler=_risk_train)

    risk_infer = risk_commands.add_parser("infer", help="Generate risk scores from persisted artifacts")
    risk_infer.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    risk_infer.add_argument("--model-dir", default=str(DEFAULT_RISK_MODEL_DIR))
    risk_infer.add_argument("--output", default=str(DEFAULT_RISK_PAYLOAD))
    risk_infer.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    risk_infer.add_argument("--history-days", type=int, default=30)
    risk_infer.set_defaults(handler=_risk_infer)

    cluster_parser = subparsers.add_parser("cluster", help="Train or run M7-D node behaviour clustering")
    cluster_commands = cluster_parser.add_subparsers(dest="cluster_command", required=True)

    cluster_train = cluster_commands.add_parser("train", help="Fit PCA/KMeans node clusters")
    cluster_train.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    cluster_train.add_argument("--model-dir", default=str(DEFAULT_CLUSTER_MODEL_DIR))
    cluster_train.add_argument("--output", default=str(DEFAULT_CLUSTER_PAYLOAD))
    cluster_train.add_argument("--report", default=str(DEFAULT_CLUSTER_REPORT))
    cluster_train.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    cluster_train.set_defaults(handler=_cluster_train)

    cluster_assign = cluster_commands.add_parser("assign", help="Assign nodes using persisted clustering artifacts")
    cluster_assign.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    cluster_assign.add_argument("--model-dir", default=str(DEFAULT_CLUSTER_MODEL_DIR))
    cluster_assign.add_argument("--output", default=str(DEFAULT_CLUSTER_PAYLOAD))
    cluster_assign.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    cluster_assign.set_defaults(handler=_cluster_assign)

    lstm_parser = subparsers.add_parser("lstm", help="Train or run the M7-F LSTM forecasting benchmark")
    lstm_commands = lstm_parser.add_subparsers(dest="lstm_command", required=True)

    lstm_train = lstm_commands.add_parser("train", help="Train and evaluate LSTM against M7-A and baselines")
    lstm_train.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    lstm_train.add_argument("--model-dir", default=str(DEFAULT_LSTM_MODEL_DIR))
    lstm_train.add_argument("--output", default=str(DEFAULT_LSTM_PAYLOAD))
    lstm_train.add_argument("--report", default=str(DEFAULT_LSTM_REPORT))
    lstm_train.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    lstm_train.add_argument("--regression-dir", default="artifacts/forecast")
    lstm_train.set_defaults(handler=_lstm_train)

    lstm_infer = lstm_commands.add_parser("infer", help="Regenerate benchmark scores from persisted artifacts")
    lstm_infer.add_argument("--processed-dir", default=str(DEFAULT_PROCESSED))
    lstm_infer.add_argument("--model-dir", default=str(DEFAULT_LSTM_MODEL_DIR))
    lstm_infer.add_argument("--output", default=str(DEFAULT_LSTM_PAYLOAD))
    lstm_infer.add_argument("--manifest", default=str(DEFAULT_PUBLIC_V1 / "manifest.json"))
    lstm_infer.add_argument("--regression-dir", default="artifacts/forecast")
    lstm_infer.set_defaults(handler=_lstm_infer)

    return parser


def main() -> None:
    args = build_parser().parse_args()
    args.handler(args)


if __name__ == "__main__":
    main()
