"""Timestamps, data-version lookup and freshness status helpers."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .io import read_json

STALE_AFTER_DAYS = 7


def iso_now() -> str:
    """Return the current UTC time in second-resolution ISO-8601 form."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def shift_days(value: str, days: int) -> str:
    """Shift an ISO date by whole calendar days."""
    current = date.fromisoformat(value)
    return (current + timedelta(days=days)).isoformat()


def data_version(manifest_path: Path | None) -> str | None:
    """Read the dataVersion field from a manifest, tolerating missing/bad files."""
    if manifest_path is None or not Path(manifest_path).exists():
        return None
    try:
        payload = read_json(Path(manifest_path))
        return str(payload.get("dataVersion")) if payload.get("dataVersion") else None
    except (OSError, ValueError):
        return None


def stale_status(
    data_version: str | None,
    generated_at: str,
    *,
    stale_after_days: int = STALE_AFTER_DAYS,
) -> dict[str, Any]:
    """Report age and staleness of generated payloads against their data version."""
    if not data_version:
        return {"isStale": True, "staleReason": "data version unavailable", "ageDays": None}
    try:
        version_date = date.fromisoformat(data_version[:10])
        generated_date = date.fromisoformat(generated_at[:10])
        age = (generated_date - version_date).days
    except ValueError:
        return {"isStale": True, "staleReason": "invalid data version", "ageDays": None}
    return {
        "isStale": age > stale_after_days,
        "staleReason": None if age <= stale_after_days else f"data version is {age} days old",
        "ageDays": age,
    }


# Private aliases retained for callers that still use the historical names.
_iso_now = iso_now
_shift_days = shift_days
_data_version = data_version
_stale_status = stale_status
