from __future__ import annotations

import json
import re
from typing import Any

from app.models import ChangeItem, TierItem
from app.engine.rules import TIER_SPECS

PLACEHOLDER_RE = re.compile(r"【待填[：:][^】]+】")


def extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned.strip())

    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except json.JSONDecodeError:
        pass

    start = cleaned.find("{")
    if start != -1:
        depth = 0
        in_str = False
        escape = False
        for i in range(start, len(cleaned)):
            ch = cleaned[i]
            if in_str:
                if escape:
                    escape = False
                elif ch == "\\":
                    escape = True
                elif ch == '"':
                    in_str = False
            else:
                if ch == '"':
                    in_str = True
                elif ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0:
                        snippet = cleaned[start : i + 1]
                        try:
                            obj = json.loads(snippet)
                            if isinstance(obj, dict):
                                return obj
                        except json.JSONDecodeError:
                            break
    raise ValueError(f"模型未返回有效的 JSON 结构（原文前 200 字：{text[:200]!r}）")


def count_metric(text: str, lang: str) -> int:
    if lang == "en":
        return len(re.findall(r"[A-Za-z0-9_']+", text))
    # 中文按汉字+英文词+数字串综合估算阅读长度（常见做法直接按字符长度，这里用去空白字符数，对中文用户最直观）
    return len(re.sub(r"\s+", "", text))


def normalize_result(raw: dict[str, Any], requested_tiers: list[str]) -> dict[str, Any]:
    lang = raw.get("language") if raw.get("language") in ("zh", "en") else "zh"
    tiers_raw = raw.get("tiers") or {}
    if not isinstance(tiers_raw, dict):
        tiers_raw = {}

    # 若模型漏了某档，尽量用已有档位兜底或补空对象
    ordered_keys = [t for t in ("minimal", "standard", "professional") if t in requested_tiers and t in TIER_SPECS]
    tiers: list[TierItem] = []
    fallback_content = next((str(v) for v in tiers_raw.values() if isinstance(v, str) and v.strip()), "")
    for key in ordered_keys:
        spec = TIER_SPECS[key]
        content = tiers_raw.get(key)
        content = str(content).strip() if content is not None else ""
        if not content:
            content = fallback_content
        char_count = count_metric(content, lang)
        char_limit = 80 if key == "minimal" else None
        within_limit = (char_count <= 80) if char_limit else None
        tiers.append(
            TierItem(
                tier=key,
                label=spec["label"],
                content=content,
                char_count=char_count,
                char_limit=char_limit,
                within_limit=within_limit,
            )
        )

    changes: list[ChangeItem] = []
    raw_changes = raw.get("changes") or []
    if isinstance(raw_changes, list):
        for item in raw_changes[:5]:
            if isinstance(item, dict):
                changes.append(
                    ChangeItem(
                        issue=str(item.get("issue", "")).strip(),
                        rewrite=str(item.get("rewrite", "")).strip(),
                        why=str(item.get("why", "")).strip(),
                    )
                )

    all_text = "\n".join(t.content for t in tiers)
    placeholders: list[str] = []
    for m in PLACEHOLDER_RE.findall(all_text):
        if m not in placeholders:
            placeholders.append(m)

    optional_q = raw.get("optional_question")
    optional_q = str(optional_q).strip() if optional_q and str(optional_q).strip() else None

    adaptations_raw = raw.get("model_adaptations") or {}
    adaptations = (
        {str(k): str(v).strip() for k, v in adaptations_raw.items() if isinstance(v, str) and v.strip()}
        if isinstance(adaptations_raw, dict)
        else {}
    )

    scenario = str(raw.get("scenario") or "general")
    return {
        "scenario": scenario,
        "language": lang,
        "tiers": [t.model_dump() for t in tiers],
        "changes": [c.model_dump() for c in changes],
        "placeholders": placeholders,
        "optional_question": optional_q,
        "model_adaptations": adaptations,
    }
