"""Deterministic JSON and file-hash helpers shared across pipeline modules."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any


def write_json(path: Path, payload: dict[str, Any], *, compact: bool = False) -> None:
    """Write sorted, UTF-8 JSON, creating parent directories when needed."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(
        payload,
        separators=(",", ":") if compact else None,
        indent=None if compact else 2,
        ensure_ascii=False,
        sort_keys=True,
        allow_nan=False,
    )
    path.write_text(text, encoding="utf-8")


def read_json(path: Path) -> dict[str, Any]:
    """Read a UTF-8 JSON object from disk."""
    return json.loads(Path(path).read_text(encoding="utf-8"))


def sha256_file(path: Path) -> str:
    """Return the SHA-256 digest of a file, streamed in one MiB chunks."""
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


# Private aliases retained for callers that still use the historical names.
_write_json = write_json
_read_json = read_json
