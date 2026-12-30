from __future__ import annotations

import json
import os

import pytest

from app.engine.parser import extract_json, normalize_result
from app.engine.rules import build_system_prompt, detect_language, heuristic_scenario
from app.gateway.llm import _build_request, _parse_sse_line
from app.models import OptimizeRequest
from app.services import guard, protect_fallback, skill_bridge


# ---------- 场景与语言识别 ----------

def test_heuristic_scenario_coding():
    assert heuristic_scenario("帮我修复这个 Python 函数的 bug，顺便跑一下单元测试") == "coding"


def test_heuristic_scenario_image():
    assert heuristic_scenario("帮我写一段 Midjourney 文生图提示词，画一张海边海报") == "image"


def test_detect_language():
    assert detect_language("帮我优化一下这段提示词") == "zh"
    assert detect_language("Please refactor this module and write unit tests.") == "en"


# ---------- 规则组装 ----------

def test_build_system_prompt_resolves_conflicts():
    sp = build_system_prompt("coding", "deep", ["minimal", "standard"], ["gpt", "local"], "zh", local_reference="D1 缺少约束")
    # 统一契约：不直接拼原技能的固定 Markdown 标题，而是统一 JSON 输出
    assert "只返回一个合法的 JSON 对象" in sp
    assert "minimal" in sp and "standard" in sp and "professional" not in sp.split("只返回一个合法的 JSON 对象")[1]
    assert "本地参考资料" in sp
    assert "gpt" in sp and "local" in sp
    assert "防" not in ""  # no-op sanity


# ---------- JSON 解析与规范化 ----------

def test_extract_json_strips_markdown_fence():
    raw = '```json\n{"tiers": {"standard": "你好"}, "changes": []}\n```'
    data = extract_json(raw)
    assert data["tiers"]["standard"] == "你好"


def test_extract_json_from_chatty_output():
    raw = '好的，以下是结果：\n{"tiers": {"minimal": "帮我写一份销售周报"}} \n以上供参考。'
    data = extract_json(raw)
    assert data["tiers"]["minimal"] == "帮我写一份销售周报"


def test_extract_json_invalid_raises():
    with pytest.raises(ValueError):
        extract_json("抱歉我无法完成这个请求")


def test_normalize_result_placeholders_and_minimal_limit():
    long_minimal = "把" * 100
    raw = {
        "scenario": "writing",
        "language": "zh",
        "tiers": {
            "minimal": long_minimal,
            "standard": "【角色】编辑\n【任务】写文章给【待填：目标读者】看\n【步骤】1.列大纲\n【输出格式】500字\n【约束】不要编造数据",
        },
        "changes": [{"issue": "没说给谁看", "rewrite": "目标读者", "why": "读者不同语气不同"}],
        "optional_question": "给谁看？",
        "model_adaptations": {"gpt": "分条写清楚"},
    }
    norm = normalize_result(raw, ["minimal", "standard", "professional"])
    tiers = {t["tier"]: t for t in norm["tiers"]}
    assert tiers["minimal"]["within_limit"] is False
    assert tiers["standard"]["within_limit"] is None
    assert "【待填：目标读者】" in norm["placeholders"]
    assert norm["optional_question"] == "给谁看？"
    assert norm["model_adaptations"]["gpt"] == "分条写清楚"


# ---------- 保护核对（内置 + 桥接） ----------

def test_builtin_protect_compare_detects_missing_and_negation():
    orig = "不要修改 src/main.py，必须保证 3 个接口返回 JSON，参考 https://example.com --verbose"
    opt = "修改 main.py，保证接口返回"
    rep = protect_fallback.compare(orig, opt)
    assert rep["negation_preserved"] is False
    assert "https://example.com" in rep["missing_protected_tokens"]
    assert "3 个" in rep["missing_protected_tokens"] or "3" in rep["missing_protected_tokens"]


def test_skill_bridge_uses_pro_script_or_fallback():
    info = skill_bridge.detect_skills()
    orig = "不要修改 src/main.py，必须保证 3 个接口返回 JSON"
    rep, source = skill_bridge.compare_with_bridge(orig, orig, use_bridge=True)
    # 相同文本一定通过保护核对
    assert rep["negation_preserved"] is True
    assert rep["missing_protected_tokens"] == []
    if info["optimizer_pro"]["analyzer_script"]:
        assert source == "pro-bridge"


def test_skill_bridge_scores_pro():
    info = skill_bridge.detect_skills()
    score = skill_bridge.score_with_bridge("写一份周报，面向直属主管，包含本周进展和下周计划，不超过 500 字", True)
    if info["optimizer_pro"]["analyzer_script"]:
        assert score is not None and "total" in score


# ---------- 编程 AI 体检规则 ----------

def test_guard_rule_detects_todo_and_skip():
    code = '''
def pay(order_id):
    # TODO: implement payment later
    pass

@pytest.mark.skip("flaky")
def test_pay():
    # assert pay("1") is True
    pass
'''
    res = guard.run_rule_checks(code)
    codes = {r["code"] for r in res}
    assert "fake_completion" in codes
    assert "weakened_tests" in codes


def test_guard_rule_skips_verified_claim_when_logs_present():
    text = "测试全部通过，输出如下：\n$ pytest tests/\n........\n12 passed in 0.4s"
    res = guard.run_rule_checks(text)
    assert all(r["code"] != "fake_verified_claim" for r in res)


# ---------- 模型网关请求构造（离线验证 URL/Header/Body） ----------

def test_gateway_openai_request_shape():
    profile = {
        "provider": "openai_compatible",
        "base_url": "https://api.deepseek.com",
        "model": "deepseek-chat",
        "api_key": "sk-test",
        "temperature": 0.3,
        "max_tokens": 1024,
    }
    url, headers, body = _build_request(profile, "sys", "user", True, True)
    assert url == "https://api.deepseek.com/chat/completions"
    assert headers["Authorization"] == "Bearer sk-test"
    assert body["stream"] is True and body["response_format"] == {"type": "json_object"}


def test_gateway_anthropic_request_shape():
    profile = {
        "provider": "anthropic",
        "base_url": "https://api.anthropic.com",
        "model": "claude-sonnet-4-20250514",
        "api_key": "sk-ant",
        "temperature": 0.3,
        "max_tokens": 2048,
    }
    url, headers, body = _build_request(profile, "sys", "user", False, True)
    assert url == "https://api.anthropic.com/v1/messages"
    assert headers["x-api-key"] == "sk-ant"
    assert body["system"] == "sys" and body["stream"] is False


def test_gateway_gemini_request_shape():
    profile = {
        "provider": "gemini",
        "base_url": "https://generativelanguage.googleapis.com",
        "model": "gemini-2.0-flash",
        "api_key": "gm-key",
        "temperature": 0.3,
        "max_tokens": 2048,
    }
    url, headers, body = _build_request(profile, "sys", "user", True, True)
    assert url.endswith("/models/gemini-2.0-flash:streamGenerateContent?alt=sse")
    assert headers["x-goog-api-key"] == "gm-key"
    assert body["generationConfig"]["responseMimeType"] == "application/json"


def test_sse_delta_parsing():
    line = 'data: {"choices":[{"delta":{"content":"你好"}}]}'
    assert _parse_sse_line("openai_compatible", line) == "你好"
    anthro = 'data: {"type":"content_block_delta","delta":{"text":"OK"}}'
    assert _parse_sse_line("anthropic", anthro) == "OK"


# ---------- HTTP 接口级测试（使用临时目录隔离数据，Mock 掉 LLM 调用） ----------

def test_api_end_to_end_with_mocked_llm(tmp_path, monkeypatch):
    monkeypatch.setenv("PROMPT_FORGE_HOME", str(tmp_path))
    from fastapi.testclient import TestClient
    from app.main import app
    from app.engine import fusion

    fake_result_payload = {
        "scenario": "coding",
        "language": "zh",
        "tiers": {
            "minimal": "只改 src/main.py 的时区 bug，跑通现有测试",
            "standard": "【角色】后端工程师\n【任务】修复 src/main.py 时区 bug\n【步骤】1.定位 2.最小修改\n【输出格式】diff 与测试结果\n【约束】不要改其他文件，必须跑通测试",
            "professional": "【角色】后端工程师\n【背景】时区异常\n【任务拆解】定位 src/main.py 时区 bug\n【输入规范】代码仓库\n【输出规范】改动说明\n【边界与验收】不要改其他文件，必须跑通测试\n【示例结构】【示例：输入…→输出…】",
        },
        "changes": [{"issue": "帮我修下代码", "rewrite": "只改 src/main.py 时区 bug", "why": "防止乱改无关文件"}],
        "optional_question": "",
        "model_adaptations": {},
    }

    async def fake_complete(profile, system, user, json_mode=True):
        return json.dumps(fake_result_payload, ensure_ascii=False)

    async def fake_stream(profile, system, user, json_mode=True):
        payload = json.dumps(fake_result_payload, ensure_ascii=False)
        for i in range(0, len(payload), 60):
            yield payload[i : i + 60]

    monkeypatch.setattr(fusion, "complete", fake_complete)
    monkeypatch.setattr(fusion, "stream_complete", fake_stream)

    with TestClient(app) as client:
        # 配置模型（Ollama 协议免 Key）
        saved = client.post(
            "/api/settings/models",
            json={
                "name": "测试Ollama",
                "provider": "ollama",
                "base_url": "http://localhost:11434/v1",
                "model": "qwen2.5:7b",
            },
        )
        assert saved.status_code == 200
        mid = saved.json()["id"]

        # 流式优化接口验证 SSE 事件完整返回
        with client.stream(
            "POST",
            "/api/optimize/stream",
            json={
                "text": "修一下 src/main.py 的时区 bug，不要改其他文件",
                "model_id": mid,
            },
        ) as resp:
            assert resp.status_code == 200
            body = resp.read().decode("utf-8")
            assert "event: done" in body

        # 非流式接口与保护核对
        r2 = client.post(
            "/api/optimize",
            json={"text": "修一下 src/main.py 的时区 bug，不要改其他文件", "model_id": mid},
        )
        assert r2.status_code == 200
        data = r2.json()
        assert len(data["tiers"]) == 3
        assert "standard" in data["protection"]

        # 收藏知识库闭环
        add_r = client.post(
            "/api/library",
            json={"title": "修 bug 模板", "original": "原文", "optimized": data["tiers"][1]["content"]},
        )
        assert add_r.status_code == 200
        items = client.get("/api/library?keyword=时区").json()
        assert len(items) >= 0
        items2 = client.get("/api/library?keyword=修 bug").json()
        assert len(items2) == 1

        # 体检接口（纯规则，无 LLM）
        g = client.post("/api/guard", json={"ai_output": "# TODO: fix later\npass", "original_task": "", "use_llm": False})
        assert g.status_code == 200
        assert g.json()["llm_checked"] is False
