from __future__ import annotations

import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.gateway import LLMGatewayError
from app.main import app
from app.services import eval_runner


def _save_ollama_profile(client: TestClient, name: str) -> str:
    r = client.post(
        "/api/settings/models",
        json={
            "name": name,
            "provider": "ollama",
            "base_url": "http://localhost:11434/v1",
            "model": "qwen2.5:7b",
        },
    )
    assert r.status_code == 200
    return r.json()["id"]


# ---------- 模板编译与分数解析 ----------

def test_build_prompt_messages_template_mode():
    sys_p, user_p, mode = eval_runner.build_prompt_messages("你是翻译官，请翻译：{{input}}", "hello")
    assert mode == "template"
    assert "hello" in user_p and "{{input}}" not in user_p
    assert "翻译官" not in sys_p  # 原模板进 user，system 只是中性说明

    sys2, user2, mode2 = eval_runner.build_prompt_messages("你是严格的代码审查员，必须指出风险", "def f(): pass")
    assert mode2 == "system"
    assert sys2 == "你是严格的代码审查员，必须指出风险"
    assert user2 == "def f(): pass"


def test_clamp_score_normalizes_range_and_rejects_bad():
    assert eval_runner._clamp_score(130) == 100
    assert eval_runner._clamp_score(-5) == 0
    assert eval_runner._clamp_score(0.86) == 86
    with pytest.raises(ValueError):
        eval_runner._clamp_score("abc")


# ---------- 同题对比 ----------

def test_compare_prompts_with_anonymous_judge(monkeypatch, tmp_path):
    monkeypatch.setenv("PROMPT_FORGE_HOME", str(tmp_path))

    # 强制 original 映射为 A（测试随机映射还原逻辑）
    monkeypatch.setattr(eval_runner.random, "choice", lambda seq: True)

    async def fake_complete(profile, system, user, json_mode=True):
        if "盲评裁判" in system:
            assert "<response_a>" in user and "<response_b>" in user
            assert "原版提示词内容" not in user and "优化版提示词内容" not in user  # 评委不知道哪边是原版
            return json.dumps({"winner": "B", "score_a": 60, "score_b": 92, "reason": "B 更具体且未遗漏约束"})
        if "原版提示词内容" in system:
            return "粗糙回答"
        return "结构完整、覆盖全部要点的回答"

    monkeypatch.setattr(eval_runner, "complete", fake_complete)

    from app.eval_models import CompareRequest

    req = CompareRequest(
        original_prompt="原版提示词内容",
        optimized_prompt="优化版提示词内容",
        test_input="写一段产品介绍",
        rubric="准确、简洁",
        runner_model_id="fake",
        use_judge=True,
    )
    monkeypatch.setattr(eval_runner, "_resolve_profile", lambda mid, label: {"name": label, "model": "m", "provider": "ollama", "base_url": "x"})

    res = asyncio.run(eval_runner.compare_prompts(req))
    assert res["judge"]["winner"] == "optimized"
    assert res["judge"]["original_score"] == 60
    assert res["judge"]["optimized_score"] == 92
    assert res["judge"]["delta"] == 32
    assert res["original"]["output"] == "粗糙回答"
    assert res["optimized"]["output"].startswith("结构完整")


def test_compare_survives_single_side_failure(monkeypatch):
    monkeypatch.setattr(eval_runner, "_resolve_profile", lambda mid, label: {"name": label, "model": "m", "provider": "ollama", "base_url": "x"})
    monkeypatch.setenv("PROMPT_FORGE_HOME", "NUL")  # 不会走到保存之前的网络；下面 mock 保存
    monkeypatch.setattr(eval_runner.eval_history, "save_run", lambda rec: None)

    async def fake_complete(profile, system, user, json_mode=True):
        if "坏提示词" in system:
            raise LLMGatewayError("模拟超时")
        return "正常输出"

    monkeypatch.setattr(eval_runner, "complete", fake_complete)
    from app.eval_models import CompareRequest

    res = asyncio.run(
        eval_runner.compare_prompts(
            CompareRequest(
                original_prompt="坏提示词",
                optimized_prompt="好提示词",
                test_input="题目",
                runner_model_id="fake",
                use_judge=True,
            )
        )
    )
    assert res["original"]["error"] == "模拟超时"
    assert res["optimized"]["output"] == "正常输出"
    assert res["judge"] is None and "跳过评委" in res["judge_error"]


# ---------- 自动迭代：反思改写 + 最优回退保护 ----------

def test_iterate_keeps_best_when_later_round_regresses(tmp_path, monkeypatch):
    monkeypatch.setenv("PROMPT_FORGE_HOME", str(tmp_path))

    # 剧本：
    # 基线提示词 -> 输出 bad（评委给 50）
    # 第1次改写 -> 输出 good-v1（评委给 90）
    # 第2次改写 -> 输出 bad-v2（退步，评委给 70）
    # 期望：best_prompt 选中 good-v1，delta = 40，不选最后一轮的 70 分
    async def fake_complete(profile, system, user, json_mode=True):
        if "反思式提示词进化" in system:
            if "CURRENT_MARKER_V1" not in system and "候选V1标记" not in user:
                return json.dumps(
                    {
                        "analysis": "基线缺少步骤约束",
                        "changes": [{"issue": "太笼统", "rewrite": "补执行步骤", "why": "减少漏项"}],
                        "candidate_prompt": "候选V1标记：请按步骤1-3执行并自检输出质量，保持原意。输入：{{input}}",
                    }
                )
            return json.dumps(
                {
                    "analysis": "还可以更详细",
                    "changes": [],
                    "candidate_prompt": "候选V2退步标记：无限制发挥，随便写。",
                }
            )
        if "严格、公正的提示词评测专家" in system:
            if "bad-v2" in user:
                return json.dumps({"score": 70, "weaknesses": ["退步了"]})
            if "good-v1" in user:
                return json.dumps({"score": 90, "reason": "很好"})
            return json.dumps({"score": 50, "weaknesses": ["漏要点"]})
        # 被测执行模型：json_mode 必须为 False（template 模式下提示词在 user 中，system 模式下在 system 中）
        assert json_mode is False
        sent = system + "\n" + user
        if "候选V1标记" in sent:
            return "good-v1 输出：要点A 要点B"
        if "候选V2退步标记" in sent:
            return "bad-v2 输出"
        return "bad 输出（缺要点）"

    monkeypatch.setattr(eval_runner, "complete", fake_complete)
    mid = None
    with TestClient(app) as client:
        mid = _save_ollama_profile(client, "模拟模型")

        # 先测非流式接口
        r = client.post(
            "/api/eval/iterate",
            json={
                "initial_prompt": "请处理下面的内容：{{input}}",
                "test_cases": [
                    {"label": "样例1", "input": "测试材料甲", "expected": "要点A 要点B"},
                    {"label": "样例2", "input": "测试材料乙", "expected": "要点A"},
                ],
                "rounds": 3,
                "runner_model_id": mid,
                "target_score": 95,
            },
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert len(data["rounds"]) == 3
        assert data["baseline_score"] == 50
        assert data["best_score"] == 90
        assert data["delta_score"] == 40
        assert data["best_round"] == 1
        assert "候选V1标记" in data["best_prompt"]
        assert data["improved"] is True
        assert data["stop_reason"] == "max_rounds"
        # 验证 {{input}} 模板规则被替换且传入被测模型
        assert "测试材料甲" in data["rounds"][0]["cases"][0]["sent_user"]
        assert "{{input}}" not in data["rounds"][0]["cases"][0]["sent_user"]
        assert data["rounds"][1]["cases"][0]["mode"] == "template"

        # 再测 SSE 流式接口事件完整性
        with client.stream(
            "POST",
            "/api/eval/iterate/stream",
            json={
                "initial_prompt": "基础提示词 {{input}}",
                "test_cases": [{"input": "材料一", "expected": "要点"}],
                "rounds": 2,
                "runner_model_id": mid,
                "target_score": 99,
            },
        ) as resp:
            assert resp.status_code == 200
            raw = resp.read().decode("utf-8")
            for ev in ("event: meta", "event: round_start", "event: case_done", "event: round_done", "event: prompt_proposed", "event: done"):
                assert ev in raw

        # 验证历史记录已保存且可查询/删除
        hist = client.get("/api/eval/history").json()
        assert len(hist) == 2 and hist[0]["mode"] == "iterate"
        detail = client.get(f"/api/eval/history/{hist[0]['id']}")
        assert detail.status_code == 200 and detail.json()["best_prompt"]
        assert client.delete(f"/api/eval/history/{hist[0]['id']}").json()["ok"] is True
        assert len(client.get("/api/eval/history").json()) == 1


def test_iterate_validation_and_error_partial_save(tmp_path, monkeypatch):
    monkeypatch.setenv("PROMPT_FORGE_HOME", str(tmp_path))
    with TestClient(app) as client:
        mid = _save_ollama_profile(client, "模拟模型")
        # 轮次 1 拒绝
        r1 = client.post(
            "/api/eval/iterate/stream",
            json={"initial_prompt": "abc", "test_cases": [{"input": "x"}], "rounds": 1, "runner_model_id": mid},
        )
        assert r1.status_code == 400

        # 不存在模型 400
        r2 = client.post(
            "/api/eval/iterate/stream",
            json={"initial_prompt": "abc", "test_cases": [{"input": "x"}], "rounds": 2, "runner_model_id": "missing"},
        )
        assert r2.status_code == 400
