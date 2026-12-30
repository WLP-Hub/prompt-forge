"""本地个人提示词库（JSON 原子写入 + 备份，无需外部服务）。"""
from __future__ import annotations

import json
import time
import uuid
from pathlib import Path
from typing import Any

from app.config import get_data_dir


def _path() -> Path:
    return get_data_dir() / "library.json"


def _read() -> list[dict[str, Any]]:
    p = _path()
    if not p.exists():
        return []
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        corrupt = p.with_suffix(f".corrupt-{int(time.time())}.bak")
        p.replace(corrupt)
        return []


def _write(items: list[dict[str, Any]]) -> None:
    p = _path()
    if p.exists():
        bak = p.with_suffix(".json.bak")
        bak.write_text(p.read_text(encoding="utf-8"), encoding="utf-8")
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def list_items(keyword: str = "", tag: str = "") -> list[dict[str, Any]]:
    items = sorted(_read(), key=lambda x: x.get("updated_at", 0), reverse=True)
    if keyword:
        kw = keyword.lower()
        items = [x for x in items if kw in (x.get("title", "") + x.get("optimized", "") + x.get("original", "")).lower()]
    if tag:
        items = [x for x in items if tag in x.get("tags", [])]
    return items


def add_item(title: str, original: str, optimized: str, category: str = "general", tags: list[str] | None = None) -> dict[str, Any]:
    now = int(time.time() * 1000)
    item = {
        "id": uuid.uuid4().hex[:12],
        "title": title.strip() or original.strip()[:24] or "未命名提示词",
        "original": original,
        "optimized": optimized,
        "category": category,
        "tags": tags or [],
        "favorite": False,
        "created_at": now,
        "updated_at": now,
    }
    items = _read()
    items.append(item)
    _write(items)
    return item


def toggle_favorite(item_id: str) -> bool:
    items = _read()
    found = False
    for x in items:
        if x["id"] == item_id:
            x["favorite"] = not x.get("favorite", False)
            x["updated_at"] = int(time.time() * 1000)
            found = True
            break
    if found:
        _write(items)
    return found


def delete_item(item_id: str) -> bool:
    items = _read()
    new_items = [x for x in items if x["id"] != item_id]
    if len(new_items) == len(items):
        return False
    _write(new_items)
    return True
