"""PromptForge MCP Server（stdio 传输，NDJSON JSON-RPC 2.0，无第三方依赖）。

让 Claude Code / Cursor / WorkBuddy 等支持 MCP 的编码助手直接调用本机 PromptForge：
- promptforge_optimize：三档优化提示词 + 原意保护核对
- promptforge_guard_code：体检 AI 生成的代码（查假完成、弱化测试、伪称已运行等）
- promptforge_compare：同一道题目对比原版与优化版提示词的实际输出

前置条件：PromptForge 本地服务已在运行（默认 http://127.0.0.1:8765，可通过 PROMPT_FORGE_URL 覆盖）。
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

BASE_URL = os.environ.get("PROMPT_FORGE_URL", "http://127.0.0.1:8765").rstrip("/")
SERVER_VERSION = "0.3.0"

TOOLS: list[dict[str, Any]] = [
    {
        "name": "promptforge_optimize",
        "description": "用 PromptForge 三引擎融合优化一段提示词，返回极简/标准/专业三档成品、大白话改动说明与原意保护核对结果。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "text": {"type": "string", "description": "需要优化的原始提示词草稿"},
                "scenario": {
                    "type": "string",
                    "description": "场景：auto/coding/writing/office/image/video/agent/general，默认 auto",
                    "default": "auto",
                },
                "model_id": {"type": "string", "description": "PromptForge 中配置的模型 id，留空自动使用第一个已保存模型"},
            },
            "required": ["text"],
        },
    },
    {
        "name": "promptforge_guard_code",
        "description": "体检 AI 写回的代码或回复，识别假完成（TODO/空实现）、弱化测试（skip/注释断言）、伪称已运行、范围蔓延等问题，并给出纠偏提示词。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "ai_output": {"type": "string", "description": "AI 返回的代码或回复全文"},
                "original_task": {"type": "string", "description": "原本交给 AI 的任务描述（可选，用于判断是否范围蔓延）"},
                "use_llm": {"type": "boolean", "description": "是否额外开启 LLM 语义复核（默认 false，本地规则秒检免费）", "default": False},
                "model_id": {"type": "string", "description": "use_llm 为 true 时使用的模型 id"},
            },
            "required": ["ai_output"],
        },
    },
    {
        "name": "promptforge_compare",
        "description": "拿同一道真实题目分别跑原版提示词与优化版提示词，由 AI 评委匿名盲评哪版效果更好。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "original_prompt": {"type": "string", "description": "原版提示词"},
                "optimized_prompt": {"type": "string", "description": "优化版提示词"},
                "test_input": {"type": "string", "description": "用于实测的真实题目/输入"},
                "rubric": {"type": "string", "description": "评分关注点（可选）"},
                "model_id": {"type": "string", "description": "执行模型 id，留空自动使用第一个已保存模型"},
            },
            "required": ["original_prompt", "optimized_prompt", "test_input"],
        },
    },
]


def _http(method: str, path: str, body: dict | None = None, timeout: float = 300.0) -> Any:
    url = f"{BASE_URL}{path}"
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:400]
        raise RuntimeError(f"PromptForge 接口返回 HTTP {exc.code}：{detail}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(
            f"无法连接 PromptForge 本地服务（{BASE_URL}）。请先双击 start.bat 启动服务后再调用 MCP 工具。详情：{exc}"
        ) from exc


def _default_model_id(explicit: str = "") -> str:
    if explicit:
        return explicit
    models = _http("GET", "/api/settings/models", timeout=10)
    if not models:
        raise RuntimeError("PromptForge 中还没有配置模型，请先在网页右上角「模型设置」添加一个模型并测试连接。")
    return models[0]["id"]


def _fmt_optimize(res: dict[str, Any]) -> str:
    lines = []
    for t in res.get("tiers", []):
        lines.append(f"### {t['label']}（{t['char_count']}字）\n{t['content']}\n")
        rep = res.get("protection", {}).get(t["tier"])
        if rep and rep.get("missing_protected_tokens"):
            lines.append(f"⚠️ 保护核对提醒：未原样保留 {', '.join(rep['missing_protected_tokens'][:8])}")
    if res.get("changes"):
        lines.append("### 改动说明")
        for c in res["changes"]:
            lines.append(f"- {c.get('issue')} → {c.get('rewrite')}（{c.get('why')}）")
    if res.get("optional_question"):
        lines.append(f"可选补充问题：{res['optional_question']}")
    return "\n".join(lines)


def _fmt_guard(res: dict[str, Any]) -> str:
    lines = [f"体检结论：{res.get('summary', '')}（规则命中 {res.get('rule_hits', 0)} 处）"]
    for f in res.get("findings", []):
        lines.append(f"- [{f.get('severity')}] {f.get('type')}：{f.get('reason')}\n  证据：{str(f.get('evidence', ''))[:160]}\n  纠偏指令：{f.get('fix_prompt', '')}")
    return "\n".join(lines)


def _fmt_compare(res: dict[str, Any]) -> str:
    j = res.get("judge")
    parts = []
    if j:
        parts.append(
            f"盲评结果：原版 {j['original_score']} 分 vs 优化版 {j['optimized_score']} 分，"
            f"胜者：{j['winner']}。\n理由：{j['reason']}"
        )
    else:
        parts.append(res.get("judge_error") or "未启用评委打分")
    parts.append(f"原版输出摘要：{res['original'].get('output', '')[:600]}")
    parts.append(f"优化版输出摘要：{res['optimized'].get('output', '')[:600]}")
    return "\n\n".join(parts)


def call_tool(name: str, args: dict[str, Any]) -> str:
    if name == "promptforge_optimize":
        text = str(args.get("text") or "").strip()
        if not text:
            raise ValueError("text 不能为空")
        res = _http(
            "POST",
            "/api/optimize",
            {
                "text": text,
                "scenario": args.get("scenario") or "auto",
                "model_id": _default_model_id(str(args.get("model_id") or "")),
                "use_bridge": True,
            },
        )
        return _fmt_optimize(res)
    if name == "promptforge_guard_code":
        out = str(args.get("ai_output") or "").strip()
        if not out:
            raise ValueError("ai_output 不能为空")
        use_llm = bool(args.get("use_llm", False))
        body = {
            "ai_output": out,
            "original_task": str(args.get("original_task") or ""),
            "use_llm": use_llm,
            "model_id": _default_model_id(str(args.get("model_id") or "")) if use_llm else "",
        }
        return _fmt_guard(_http("POST", "/api/guard", body))
    if name == "promptforge_compare":
        mid = _default_model_id(str(args.get("model_id") or ""))
        res = _http(
            "POST",
            "/api/eval/compare",
            {
                "original_prompt": args["original_prompt"],
                "optimized_prompt": args["optimized_prompt"],
                "test_input": args["test_input"],
                "rubric": args.get("rubric") or "",
                "runner_model_id": mid,
                "judge_model_id": mid,
                "use_judge": True,
            },
        )
        return _fmt_compare(res)
    raise ValueError(f"未知工具：{name}")


def handle_message(msg: dict[str, Any]) -> dict[str, Any] | None:
    """处理一条 JSON-RPC 消息；通知类消息返回 None（不发送响应）。"""
    method = msg.get("method")
    req_id = msg.get("id")
    is_notification = "id" not in msg or req_id is None

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": msg.get("params", {}).get("protocolVersion", "2024-11-05"),
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "promptforge", "version": SERVER_VERSION},
            },
        }
    if method in ("notifications/initialized", "notifications/cancelled") or is_notification:
        return None
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        params = msg.get("params") or {}
        try:
            text = call_tool(params.get("name", ""), params.get("arguments") or {})
            result = {"content": [{"type": "text", "text": text}], "isError": False}
        except Exception as exc:
            result = {"content": [{"type": "text", "text": f"PromptForge 调用失败：{exc}"}], "isError": True}
        return {"jsonrpc": "2.0", "id": req_id, "result": result}

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def main() -> None:
    # MCP stdio 协议规定 UTF-8 编码；中文 Windows 默认 GBK(cp936)，必须显式切换避免中文参数乱码
    try:
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    # stdout 只写协议报文，任何日志写 stderr，防止破坏 MCP 客户端帧解析
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        resp = handle_message(msg)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
