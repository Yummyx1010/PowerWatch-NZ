"""M9.0 functional baseline runner. Development-only; records command results without modifying source."""

from __future__ import annotations

import json
import os
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_output_dir = Path(os.environ.get("M9_OUTPUT_DIR", "reports/m9-baseline/raw"))
OUT = _output_dir if _output_dir.is_absolute() else ROOT / _output_dir
OUT.mkdir(parents=True, exist_ok=True)

COMMANDS = [
    ("pytest", ["python", "-m", "pytest", "-q"]),
    ("npm_test", ["npm.cmd", "test"]),
    ("npm_typecheck", ["npm.cmd", "run", "typecheck"]),
    ("npm_build", ["npm.cmd", "run", "build"]),
    ("pylint_errors", ["python", "-m", "pylint", "pipeline", "--disable=all", "--enable=E,F", "--output-format=text"]),
    ("pylint_complexity", ["python", "-m", "pylint", "pipeline", "--disable=all", "--enable=R0902,R0913,R0914,R0915,R0912", "--output-format=text"]),
]

results = []
for name, command in COMMANDS:
    started = time.perf_counter()
    completed = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
    duration = time.perf_counter() - started
    stdout_path = OUT / f"{name}.stdout.txt"
    stderr_path = OUT / f"{name}.stderr.txt"
    stdout_path.write_text(completed.stdout, encoding="utf-8")
    stderr_path.write_text(completed.stderr, encoding="utf-8")
    results.append({
        "name": name,
        "command": " ".join(command),
        "cwd": str(ROOT),
        "returncode": completed.returncode,
        "duration_seconds": round(duration, 3),
        "stdout": stdout_path.relative_to(ROOT).as_posix(),
        "stderr": stderr_path.relative_to(ROOT).as_posix(),
    })
    print(f"{name}: rc={completed.returncode} duration={duration:.3f}s")

(OUT / "functional-baseline.json").write_text(
    json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8"
)
