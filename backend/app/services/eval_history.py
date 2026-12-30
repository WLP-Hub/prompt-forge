"""评测与对比历史（本地 JSON 原子写入，最多保留最近 50 条）。"""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from app.config import get_data_dir

MAX_ITEMS = 50


def _path() -> Path:
    return get_data_dir() / "eval_runs.json"


def _read() -> list[dict[str, Any]]:
    p = _path()
    if not p.exists():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        corrupt = p.with_suffix(f".corrupt-{int(time.time())}.bak")
        p.replace(corrupt)
        return []


def _write(items: list[dict[str, Any]]) -> None:
    p = _path()
    if p.exists():
        p.with_suffix(".json.bak").write_text(p.read_text(encoding="utf-8"), encoding="utf-8")
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def save_run(record: dict[str, Any]) -> None:
    items = [x for x in _read() if x.get("id") != record.get("id")]
    items.insert(0, record)
    _write(items[:MAX_ITEMS])


def list_runs() -> list[dict[str, Any]]:
    return [
        {
            "id": x.get("id"),
            "mode": x.get("mode"),
            "created_at": x.get("created_at"),
            "elapsed_ms": x.get("elapsed_ms"),
            "title": x.get("title", ""),
            "partial": x.get("partial", False),
            "summary": x.get("summary", {}),
        }
        for x in _read()
    ]


def get_run(run_id: str) -> dict[str, Any] | None:
    return next((x for x in _read() if x.get("id") == run_id), None)


def delete_run(run_id: str) -> bool:
    items = _read()
    kept = [x for x in items if x.get("id") != run_id]
    if len(kept) == len(items):
        return False
    _write(kept)
    return True
