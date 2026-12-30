from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Any

from app.config import get_data_dir
from app.models import ModelProfileIn, ModelProfileOut

try:
    import keyring  # type: ignore
except Exception:  # pragma: no cover
    keyring = None

KEYRING_SERVICE = "prompt-forge"
MASK_PREFIX = "••••"


def _settings_path() -> Path:
    return get_data_dir() / "models.json"


def _fallback_secret_path() -> Path:
    return get_data_dir() / ".local_keys.json"


def _set_secret(profile_id: str, api_key: str) -> None:
    if keyring is not None:
        try:
            keyring.set_password(KEYRING_SERVICE, profile_id, api_key)
            return
        except Exception:
            pass
    # Fallback: local JSON restricted to current OS user (never committed to git).
    p = _fallback_secret_path()
    data = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    data[profile_id] = api_key
    p.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    try:
        os.chmod(p, 0o600)
    except OSError:
        pass


def _get_secret(profile_id: str) -> str:
    if keyring is not None:
        try:
            val = keyring.get_password(KEYRING_SERVICE, profile_id)
            if val:
                return val
        except Exception:
            pass
    p = _fallback_secret_path()
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            return str(data.get(profile_id, ""))
        except Exception:
            return ""
    return ""


def _delete_secret(profile_id: str) -> None:
    if keyring is not None:
        try:
            keyring.delete_password(KEYRING_SERVICE, profile_id)
        except Exception:
            pass
    p = _fallback_secret_path()
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            data.pop(profile_id, None)
            p.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass


def _mask(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return MASK_PREFIX
    return f"{key[:3]}{MASK_PREFIX}{key[-3:]}"


def list_profiles() -> list[ModelProfileOut]:
    p = _settings_path()
    if not p.exists():
        return []
    raw = json.loads(p.read_text(encoding="utf-8"))
    out: list[ModelProfileOut] = []
    for item in raw:
        key = _get_secret(item["id"])
        out.append(
            ModelProfileOut(
                id=item["id"],
                name=item["name"],
                provider=item["provider"],
                base_url=item["base_url"],
                model=item["model"],
                api_key_masked=_mask(key),
                has_api_key=bool(key),
                temperature=item.get("temperature", 0.3),
                max_tokens=item.get("max_tokens", 4096),
                timeout=item.get("timeout", 120.0),
            )
        )
    return out


def _read_raw() -> list[dict[str, Any]]:
    p = _settings_path()
    if not p.exists():
        return []
    return json.loads(p.read_text(encoding="utf-8"))


def _write_raw(items: list[dict[str, Any]]) -> None:
    p = _settings_path()
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def upsert_profile(payload: ModelProfileIn) -> ModelProfileOut:
    items = _read_raw()
    pid = payload.id.strip() or uuid.uuid4().hex[:12]
    existing_idx = next((i for i, x in enumerate(items) if x["id"] == pid), None)
    api_key = payload.api_key or ""
    if api_key and api_key.startswith(MASK_PREFIX):
        api_key = ""
    if not api_key and existing_idx is not None:
        api_key = _get_secret(pid)
    if api_key:
        _set_secret(pid, api_key)

    record = {
        "id": pid,
        "name": payload.name.strip(),
        "provider": payload.provider,
        "base_url": payload.base_url.strip().rstrip("/"),
        "model": payload.model.strip(),
        "temperature": payload.temperature,
        "max_tokens": payload.max_tokens,
        "timeout": payload.timeout,
    }
    if existing_idx is not None:
        items[existing_idx] = record
    else:
        items.append(record)
    _write_raw(items)
    final_key = _get_secret(pid)
    return ModelProfileOut(
        **record,
        api_key_masked=_mask(final_key),
        has_api_key=bool(final_key),
    )


def delete_profile(profile_id: str) -> bool:
    items = _read_raw()
    new_items = [x for x in items if x["id"] != profile_id]
    if len(new_items) == len(items):
        return False
    _write_raw(new_items)
    _delete_secret(profile_id)
    return True


def get_profile_with_key(profile_id: str) -> dict[str, Any] | None:
    for item in _read_raw():
        if item["id"] == profile_id:
            data = dict(item)
            data["api_key"] = _get_secret(profile_id)
            return data
    return None
