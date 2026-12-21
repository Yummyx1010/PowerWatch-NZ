"""M9.0 structural baseline measurement. Development-only; does not modify production source."""

from __future__ import annotations

import ast
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
_output_dir = Path(os.environ.get("M9_OUTPUT_DIR", "reports/m9-baseline/raw"))
OUT = _output_dir if _output_dir.is_absolute() else ROOT / _output_dir
SOURCE_DIRS = ["src", "pipeline", "tests"]
DATA_DIRS = ["public/data/v1", "artifacts"]


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def write_json(name: str, value: Any) -> None:
    (OUT / name).write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding="utf-8")


def py_complexity(node: ast.AST) -> int:
    score = 1
    for child in ast.walk(node):
        if isinstance(child, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.Assert, ast.IfExp)):
            score += 1
        elif isinstance(child, (ast.With, ast.AsyncWith)):
            score += 1
        elif isinstance(child, ast.BoolOp):
            score += len(child.values) - 1
        elif isinstance(child, ast.comprehension):
            score += len(child.ifs)
        elif isinstance(child, ast.Match):
            score += len(child.cases)
    return score


def file_inventory() -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    for folder in SOURCE_DIRS + DATA_DIRS:
        base = ROOT / folder
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if not path.is_file() or "__pycache__" in path.parts:
                continue
            try:
                text = read_text(path)
                lines = len(text.splitlines())
            except OSError:
                lines = 0
            rows.append({
                "path": path.relative_to(ROOT).as_posix(),
                "bytes": path.stat().st_size,
                "lines": lines,
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            })
    totals: dict[str, dict[str, int]] = defaultdict(lambda: {"files": 0, "lines": 0, "bytes": 0})
    for row in rows:
        group = row["path"].split("/")[0]
        totals[group]["files"] += 1
        totals[group]["lines"] += row["lines"]
        totals[group]["bytes"] += row["bytes"]
    return {
        "totals": dict(totals),
        "large_files": [row for row in rows if row["lines"] >= 500],
        "files": rows,
    }


def python_functions() -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    for path in sorted((ROOT / "pipeline").rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        tree = ast.parse(read_text(path), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                rows.append({
                    "path": path.relative_to(ROOT).as_posix(),
                    "name": node.name,
                    "line": node.lineno,
                    "end_line": node.end_lineno or node.lineno,
                    "span": (node.end_lineno or node.lineno) - node.lineno + 1,
                    "cyclomatic_like": py_complexity(node),
                })
    return {
        "function_count": len(rows),
        "top_complexity": sorted(rows, key=lambda item: item["cyclomatic_like"], reverse=True)[:30],
        "top_span": sorted(rows, key=lambda item: item["span"], reverse=True)[:30],
    }


def ts_function_spans() -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    pattern = re.compile(r"(?:export\s+)?function\s+([A-Za-z0-9_]+)\s*\(")
    for path in sorted((ROOT / "src").rglob("*.tsx")):
        text = read_text(path)
        lines = text.splitlines()
        for match in pattern.finditer(text):
            brace = text.find("{", match.end())
            if brace < 0:
                continue
            depth = 0
            end = brace
            for index in range(brace, len(text)):
                if text[index] == "{":
                    depth += 1
                elif text[index] == "}":
                    depth -= 1
                    if depth == 0:
                        end = index
                        break
            start_line = text.count("\n", 0, match.start()) + 1
            end_line = text.count("\n", 0, end) + 1
            rows.append({
                "path": path.relative_to(ROOT).as_posix(),
                "name": match.group(1),
                "line": start_line,
                "end_line": end_line,
                "span": end_line - start_line + 1,
            })
    return {
        "function_count": len(rows),
        "top_span": sorted(rows, key=lambda item: item["span"], reverse=True)[:30],
        "note": "Brace-matched function span indicator for TSX; not a cyclomatic complexity measure.",
    }


def import_graph() -> dict[str, Any]:
    py_edges: list[dict[str, str]] = []
    for path in sorted((ROOT / "pipeline").rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        source = path.relative_to(ROOT).as_posix()
        tree = ast.parse(read_text(path), filename=str(path))
        for node in ast.walk(tree):
            targets: list[str] = []
            if isinstance(node, ast.Import):
                targets = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module:
                targets = [node.module]
            for target in targets:
                if target.startswith("pipeline."):
                    py_edges.append({"from": source, "to": f"{target.replace('.', '/')}.py"})

    ts_edges: list[dict[str, str]] = []
    for path in sorted((ROOT / "src").rglob("*.ts*")):
        source = path.relative_to(ROOT).as_posix()
        for match in re.finditer(r"from\s+[\"'](\.[^\"']+)[\"']", read_text(path)):
            target = (path.parent / match.group(1)).resolve()
            if target.suffix:
                rel = target.relative_to(ROOT).as_posix()
            else:
                rel = target.with_suffix(".ts").relative_to(ROOT).as_posix()
                if not (ROOT / rel).exists():
                    rel = target.with_suffix(".tsx").relative_to(ROOT).as_posix()
            ts_edges.append({"from": source, "to": rel})

    def cycles(edges: list[dict[str, str]]) -> list[list[str]]:
        graph: dict[str, set[str]] = defaultdict(set)
        for edge in edges:
            graph[edge["from"]].add(edge["to"])
        found: list[list[str]] = []
        stack: list[str] = []
        visiting: set[str] = set()
        visited: set[str] = set()

        def visit(node: str) -> None:
            if node in visiting:
                index = stack.index(node)
                cycle = stack[index:] + [node]
                if cycle not in found:
                    found.append(cycle)
                return
            if node in visited:
                return
            visiting.add(node)
            stack.append(node)
            for child in sorted(graph.get(node, set())):
                visit(child)
            stack.pop()
            visiting.remove(node)
            visited.add(node)

        for node in sorted(graph):
            visit(node)
        return found

    return {
        "python_edges": py_edges,
        "typescript_edges": ts_edges,
        "python_cycles": cycles(py_edges),
        "typescript_cycles": cycles(ts_edges),
    }


def duplicate_blocks() -> dict[str, Any]:
    windows: dict[str, list[str]] = defaultdict(list)
    extensions = {".py", ".ts", ".tsx"}
    for folder in SOURCE_DIRS:
        for path in sorted((ROOT / folder).rglob("*")):
            if path.suffix not in extensions or "__pycache__" in path.parts:
                continue
            lines = [line.strip() for line in read_text(path).splitlines()]
            for index in range(0, len(lines) - 7):
                block = "\n".join(lines[index:index + 8])
                if len(block) < 40:
                    continue
                digest = hashlib.sha256(block.encode("utf-8")).hexdigest()
                windows[digest].append(f"{path.relative_to(ROOT).as_posix()}:{index + 1}")
    duplicates = [
        {"line_count": 8, "locations": sorted(locations)}
        for locations in windows.values()
        if len(set(location.split(":")[0] for location in locations)) > 1
    ]
    return {
        "method": "exact stripped 8-line blocks across .py/.ts/.tsx source files",
        "duplicate_block_count": len(duplicates),
        "top_duplicates": sorted(duplicates, key=lambda item: len(item["locations"]), reverse=True)[:50],
    }


def tool_versions() -> dict[str, Any]:
    def run(command: list[str]) -> str:
        try:
            return subprocess.check_output(command, stderr=subprocess.STDOUT, text=True).strip()
        except (OSError, subprocess.CalledProcessError) as error:
            return f"unavailable: {error}"

    return {
        "python": sys.version.split()[0],
        "node": run(["node", "--version"]),
        "npm": run(["npm", "--version"]),
        "pylint": run(["python", "-m", "pylint", "--version"]),
        "radon": run(["python", "-m", "radon", "--version"]),
        "pytest_cov": run(["python", "-m", "pytest_cov", "--version"]),
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    write_json("tool-availability.json", tool_versions())
    write_json("file-inventory.json", file_inventory())
    write_json("python-complexity.json", python_functions())
    write_json("tsx-function-spans.json", ts_function_spans())
    write_json("import-graph.json", import_graph())
    write_json("duplicate-blocks.json", duplicate_blocks())
    print(f"Wrote M9.0 structural baseline reports to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
