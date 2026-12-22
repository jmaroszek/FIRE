"""Reading and writing the user's JSON files."""

from __future__ import annotations

import json
import os
import shutil
import threading
from pathlib import Path

_lock = threading.Lock()  # Windows refuses to replace a file another request has open


def read_text(path: Path) -> str:
    with _lock:
        raw = path.read_bytes()
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")  # 1.0 used the Windows default


def write_text(path: Path, text: str) -> None:
    """Replace the file in one step, so a crash or a full disk leaves the old one."""
    temp = path.with_name(path.name + ".tmp")
    with _lock:
        temp.write_text(text, encoding="utf-8")
        try:
            os.replace(temp, path)
        except PermissionError:  # a virus scanner or sync client holds the old file
            path.write_text(text, encoding="utf-8")
            temp.unlink(missing_ok=True)


def _schema_version(path: Path) -> int | None:
    try:
        return int(json.loads(read_text(path)).get("schema_version", 0))
    except (OSError, ValueError, AttributeError, TypeError):
        return None


def back_up_older_plans(data_dir: Path, schema_version: int) -> Path | None:
    """Copy everything aside once, before this version first rewrites plans that an
    earlier version saved. Earlier versions cannot open the rewritten plans, so this
    is the way back to them."""
    plans = [data_dir / "workspace.json", *(data_dir / "scenarios").glob("*.json")]
    older = [v for v in map(_schema_version, plans) if v is not None and v < schema_version]
    if not older:
        return None
    backup = data_dir / f"backup-schema-{max(older)}"
    if backup.exists():
        return None
    partial = data_dir / f"{backup.name}.partial"
    shutil.rmtree(partial, ignore_errors=True)
    partial.mkdir()
    for f in data_dir.glob("*.json"):
        shutil.copy2(f, partial)
    if (data_dir / "scenarios").is_dir():
        shutil.copytree(data_dir / "scenarios", partial / "scenarios")
    partial.rename(backup)
    return backup
