"""Reading and writing the user's JSON files."""

from __future__ import annotations

import json
import os
import shutil
import threading
import time
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Any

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
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    with _lock:
        try:
            with temp.open("w", encoding="utf-8") as f:
                f.write(text)
                f.flush()
                os.fsync(f.fileno())  # else a power cut can leave a new name on empty contents
        except OSError:
            temp.unlink(missing_ok=True)  # half a file is no use, and the disk may be full
            raise
        try:
            _replace(temp, path)
        except PermissionError:  # a virus scanner or sync client holds the old file
            path.write_text(text, encoding="utf-8")
            temp.unlink(missing_ok=True)


def _replace(source: Path, target: Path, attempts: int = 5) -> None:
    """os.replace, allowing a scanner or sync client a moment to let go of the target."""
    for left in reversed(range(attempts)):
        try:
            os.replace(source, target)
            return
        except PermissionError:
            if left == 0:
                raise
            time.sleep(0.05)


class UnreadableFile(Exception):
    """A data file this version cannot open: damaged, or saved by a newer version."""


def read_json(path: Path, check: Callable[[Any], Any]) -> Any:
    """The file's contents as returned by `check`, which raises ValueError when they
    are not what the app expects."""
    try:
        return check(json.loads(read_text(path)))
    except (ValueError, TypeError, RecursionError) as error:  # includes JSON and pydantic errors
        raise UnreadableFile(f"{path.name}: {error}") from error


def keep_unreadable(path: Path, check: Callable[[Any], Any]) -> Path | None:
    """Call before writing over `path`. If this version cannot open what is there, move
    it aside, so that saving never destroys something the user may still recover."""
    if not path.exists():
        return None
    try:
        read_json(path, check)
        return None
    except UnreadableFile:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        kept = path.with_name(f"{path.name}.unreadable-{stamp}")
        with _lock:
            _replace(path, kept)
        return kept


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
