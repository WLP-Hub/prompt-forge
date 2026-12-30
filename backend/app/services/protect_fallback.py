"""自研轻量保护项核对器（MIT）。

在未安装本地第三方技能或桥接不可用时，保证保护核对开箱可用。
接口字段与大师 compare 输出对齐，前端无需区分来源。
"""
from __future__ import annotations

import re

CODE_BLOCK_RE = re.compile(r"```[^\n]*\n.*?```", re.S)
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
URL_RE = re.compile(r"https?://[^\s，。；、）)\"']+")
PATH_RE = re.compile(r"(?:~/[^\s，。；、）)]+|(?:\./|\.\./)[^\s，。；、）)]+|[A-Za-z]:\\[^\s，。；、）)]+|(?:[\w-]+/)+[\w.-]+\.[A-Za-z]{1,6})")
FLAG_RE = re.compile(r"(?:^|\s)(--?[A-Za-z][\w-]*)(?=\s|$|=)")
NUM_UNIT_RE = re.compile(r"\d+(?:\.\d+)?\s*(?:px|cm|mm|kb|mb|gb|fps|s\b|秒|分钟|小时|天|字|条|张|个|元|%|％|倍|人|次)")
BARE_NUM_RE = re.compile(r"(?<![\u4e00-\u9fff])\d+(?:\.\d+)?(?![\u4e00-\u9fff])")
ACRONYM_RE = re.compile(r"\b[A-Z][A-Z0-9]{1,9}\b")

NEGATIONS = (
    "不要", "不得", "不能", "不许", "禁止", "切勿", "无需", "不要执行",
    "不", "必须", "仅", "只", "除非",
    "do not", "don't", "never", "must not", "only", "except", "without",
)


def _uniq(items: list[str], limit: int = 40) -> list[str]:
    out: list[str] = []
    for x in items:
        v = x.strip()
        if v and v not in out:
            out.append(v)
        if len(out) >= limit:
            break
    return out


def extract_protected(text: str) -> list[str]:
    tokens: list[str] = []
    tokens.extend(m.group(0) for m in CODE_BLOCK_RE.finditer(text))
    tokens.extend(m.group(0) for m in INLINE_CODE_RE.finditer(text))
    tokens.extend(m.group(0) for m in URL_RE.finditer(text))
    tokens.extend(m.group(0) for m in PATH_RE.finditer(text))
    tokens.extend(m.group(1) for m in FLAG_RE.finditer(text))
    tokens.extend(m.group(0) for m in NUM_UNIT_RE.finditer(text))
    tokens.extend(m.group(0) for m in BARE_NUM_RE.finditer(text))
    tokens.extend(m.group(0) for m in ACRONYM_RE.finditer(text))
    return _uniq(tokens)


def compare(original: str, optimized: str) -> dict:
    tokens = extract_protected(original)
    missing = [t for t in tokens if t not in optimized][:20]
    orig_neg = [n for n in NEGATIONS if n in original]
    opt_neg = [n for n in NEGATIONS if n in optimized]
    neg_preserved = bool(orig_neg) == bool(opt_neg)
    # 对极简档（通常 <=80 字），只把否定词丢失与代码/URL 丢失视为必须提醒项。
    hard_missing = [
        t for t in missing
        if t in orig_neg or t.startswith(("http", "`", "```", "./", "../", "~/")) or re.match(r"^[A-Za-z]:\\", t)
    ]
    needs_review = bool(missing or not neg_preserved)
    verdict = (
        "需人工确认：存在保护项未在优化稿中原样出现"
        if needs_review
        else "未发现保护项文本丢失（不代表语义已验证）"
    )
    return {
        "original_chars": len(original),
        "optimized_chars": len(optimized),
        "char_delta": len(optimized) - len(original),
        "protected_tokens_checked": len(tokens),
        "missing_protected_tokens": missing,
        "hard_missing": hard_missing[:10],
        "modifier_tokens_checked": 0,
        "missing_modifiers": [],
        "negation_preserved": neg_preserved,
        "original_negations": orig_neg[:10],
        "optimized_negations": opt_neg[:10],
        "verdict": verdict,
        "disclaimer": "本地启发式文本核对，不证明语义等价；字符变化不等于 Token 或费用变化。",
    }
