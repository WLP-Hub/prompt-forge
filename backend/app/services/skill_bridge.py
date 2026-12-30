"""本地技能桥接器。

仅运行时读取用户电脑上已安装的技能文件，绝不把第三方技能原文写入开源仓库。
- ai-prompt-optimizer-pro: 动态加载其 prompt_analyzer 的 analyze / compare 纯函数。
- coding-prompt: 编程场景按需读取本地 checklist / anti-patterns 摘要作为参考资料。
"""
from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Any

from app.config import get_skills_dir
from app.services import protect_fallback

_CACHE: dict[str, Any] = {}


def detect_skills() -> dict[str, Any]:
    root = get_skills_dir()
    pro_dir = root / "ai-prompt-optimizer-pro"
    coding_dir = root / "coding-prompt"
    alchemy_dir = root / "prompt-alchemy"
    analyzer = pro_dir / "scripts" / "prompt_analyzer.py"
    return {
        "skills_dir": str(root),
        "optimizer_pro": {
            "installed": pro_dir.exists(),
            "analyzer_script": analyzer.exists(),
        },
        "coding_prompt": {
            "installed": coding_dir.exists(),
            "checklist": (coding_dir / "references" / "checklist.md").exists(),
        },
        "prompt_alchemy": {
            "installed": alchemy_dir.exists(),
        },
    }


def _load_analyzer_module() -> Any | None:
    if "pa_module" in _CACHE:
        return _CACHE["pa_module"]
    script = get_skills_dir() / "ai-prompt-optimizer-pro" / "scripts" / "prompt_analyzer.py"
    if not script.exists():
        _CACHE["pa_module"] = None
        return None
    try:
        spec = importlib.util.spec_from_file_location("pf_local_prompt_analyzer", script)
        if spec is None or spec.loader is None:
            _CACHE["pa_module"] = None
            return None
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _CACHE["pa_module"] = mod
        return mod
    except Exception:
        _CACHE["pa_module"] = None
        return None


def compare_with_bridge(original: str, optimized: str, use_bridge: bool = True) -> tuple[dict, str]:
    """返回 (核对结果, 来源标识 pro-bridge / builtin)。"""
    if use_bridge:
        mod = _load_analyzer_module()
        if mod is not None and hasattr(mod, "compare"):
            try:
                result = mod.compare(original, optimized)
                result["hard_missing"] = [
                    x for x in result.get("missing_protected_tokens", [])
                    if x in result.get("original_negations", [])
                    or x.startswith(("http", "`", "```", "./", "../", "~/"))
                ][:10]
                return result, "pro-bridge"
            except Exception:
                pass
    return protect_fallback.compare(original, optimized), "builtin"


def score_with_bridge(text: str, use_bridge: bool = True) -> dict | None:
    if not use_bridge:
        return None
    mod = _load_analyzer_module()
    if mod is not None and hasattr(mod, "analyze"):
        try:
            data = mod.analyze(text, with_score=True)
            return data.get("score")
        except Exception:
            return None
    return None


def local_coding_reference(max_chars: int = 4500) -> str:
    """读取本机 coding-prompt 的诊断清单与反模式（用户本机运行时使用）。"""
    root = get_skills_dir() / "coding-prompt" / "references"
    parts: list[str] = []
    for name in ("checklist.md", "anti-patterns.md"):
        p = root / name
        if p.exists():
            try:
                parts.append(f"--- {name} ---\n" + p.read_text(encoding="utf-8")[: max_chars // 2])
            except OSError:
                continue
    return "\n\n".join(parts)
