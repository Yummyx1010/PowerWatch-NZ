# Engineering Documentation

This directory holds the M9 engineering-quality programme.

## Current documents

- `architecture.md` — implemented frontend/Python architecture and design pattern rationale.
- `maintainability-baseline.md` — M9.0 measured baseline and regression evidence.
- `maintainability-refactoring-report.md` — final M9 implementation and acceptance report.
- `testing-strategy.md` — test layers, principles and commands.
- `developer-guide.md` — local setup, quality checks and code ownership guidance.
- `maintenance-guides.md` — adding features, models and data sources.
- `deployment-readiness-audit.md` — M10 pre-launch audit.
- `deployment.md` — workflows, Pages setup, manual execution and rollback.
- `m10-deployment-report.md` — final M10 implementation and release status.
- `adr/` — Architecture Decision Records.

## Rules

- One current architecture document; no duplicated historical design notes.
- Architectural decisions are recorded in `adr/` as short, immutable records.
- Measurement reports live in `reports/m9-baseline/raw/`.
- Visual baselines live in `reports/m9-baseline/visual/`.

No M9.1+ implementation work is authorised until the M9.0 baseline is approved.
