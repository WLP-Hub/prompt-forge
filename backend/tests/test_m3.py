from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services import arena, eval_runner

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _fake_profile(name: str, model: str = "m"):
    return {"id": name, "name": name, "model": model, "provider": "ollama", "base_url": "http://x/v1"}


# ---------- 数据切分与 Pareto 非支配前沿 ----------

def test_assign_case_splits_ratio_and_deterministic():
    cases = [{"id": f"c{i}", "input": f"题目{i}"} for i in range(10)]
    info = eval_runner.assign_case_splits(cases, 0.3)
    assert info == {"train_count": 7, "val_count": 3}
    first = [c["id"] for c in cases if c["is_val"]]

    cases2 = [{"id": f"c{i}", "input": f"题目{i}"} for i in range(10)]
    eval_runner.assign_case_splits(cases2, 0.3)
    assert [c["id"] for c in cases2 if c["is_val"]] == first  # 固定种子结果一致

    # 显式指定验证集 + 至少保留 1 条训练集
    cases3 = [{"id": "a", "is_val": True}, {"id": "b", "is_val": True}]
    info3 = eval_runner.assign_case_splits(cases3, 0.5)
    assert info3["val_count"] == 1 and info3["train_count"] == 1


def test_compute_pareto_frontier_non_dominated():
    def mk(r, scores):
        return {
            "round": r,
            "cases": [{"id": f"c{i}", "score": s} for i, s in enumerate(scores)],
        }

    rounds = [mk(0, [50, 80]), mk(1, [90, 60]), mk(2, [95, 85])]
    pareto = eval_runner.compute_pareto_frontier(rounds)
    assert [r["round"] for r in pareto] == [2]  # 第3轮全维度占优

    rounds2 = [mk(0, [50, 90]), mk(1, [90, 50]), mk(2, [40, 40])]
    pareto2 = eval_runner.compute_pareto_frontier(rounds2)
    assert sorted(r["round"] for r in pareto2) == [0, 1]
    assert rounds2[2]["pareto_optimal"] is False


# ---------- 验证集隔离 + 过拟合自动选最稳版本 ----------

def test_val_split_isolation_and_overfitting_rollback(tmp_path, monkeypatch):
    monkeypatch.setenv("PROMPT_FORGE_HOME", str(tmp_path))

    reflection_calls: list[str] = []

    async def fake_complete(profile, system, user, json_mode=True):
        if "反思式提示词进化" in system:
            reflection_calls.append(user)
            if len(reflection_calls) == 1:
                return json.dumps(
                    {
                        "analysis": "基线结构弱",
                        "changes": [],
                        "candidate_prompt": "稳健版提示词：按通用框架回答 {{input}}",
                    }
                )
            return json.dumps(
                {
                    "analysis": "继续堆训练题技巧",
                    "changes": [],
                    "candidate_prompt": "背题版提示词：死记模板 {{input}}",
                }
            )
        if "严格、公正的提示词评测专家" in system:
            is_val = "VAL_SECRET" in user
            if "背题版输出" in user:
                score = 40 if is_val else 98
            elif "稳健版输出" in user:
                score = 85 if is_val else 92
            else:
                score = 50
            return json.dumps({"score": score, "weaknesses": ["测试不足"]})
        assert json_mode is False
        sent = system + "\n" + user
        if "背题版提示词" in sent:
            return "背题版输出：套话"
        if "稳健版提示词" in sent:
            return "稳健版输出：清晰通用"
        return "基础版输出：一般"

    monkeypatch.setattr(eval_runner, "complete", fake_complete)

    with TestClient(app) as client:
        mid = client.post(
            "/api/settings/models",
            json={"name": "本地假模型", "provider": "ollama", "base_url": "http://localhost:11434/v1", "model": "q"},
        ).json()["id"]

        cases = []
        for i in range(3):
            cases.append({"label": f"训练{i}", "input": f"TRAIN_ITEM_{i} 普通请求", "expected": "结构清晰"})
            cases.append({"label": f"验证{i}", "input": f"VAL_SECRET_{i} 独立考题", "expected": "结构清晰", "is_val": True})

        r = client.post(
            "/api/eval/iterate",
            json={
                "initial_prompt": "初始提示词 {{input}}",
                "test_cases": cases,
                "rounds": 3,
                "runner_model_id": mid,
                "val_ratio": 0.5,
                "pareto": True,
                "target_score": 99,
            },
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["score_metric"] == "val"
        # 验证集分数：基线50 -> 稳健版85 -> 背题版40；最佳必须选第2轮稳健版而非优化集更高的背题版
        assert data["best_round"] == 1
        assert "稳健版提示词" in data["best_prompt"]
        assert data["best_score"] == 85 and data["baseline_score"] == 50
        assert data["overfitting_warning"] and "过拟合" in data["overfitting_warning"]
        # 两轮反思的输入里都绝不能出现验证集题目密文
        assert len(reflection_calls) == 2
        for prompt_sent_to_rewriter in reflection_calls:
            assert "VAL_SECRET" not in prompt_sent_to_rewriter
            assert "TRAIN_ITEM_" in prompt_sent_to_rewriter


# ---------- 多模型竞技场矩阵 ----------

def test_arena_matrix_and_sse_and_history(tmp_path, monkeypatch):
    monkeypatch.setenv("PROMPT_FORGE_HOME", str(tmp_path))

    async def fake_complete(profile, system, user, json_mode=True):
        sent = system + "\n" + user
        # 模型甲喜欢 A 版，模型乙喜欢 B 版
        if profile["name"] == "模型甲":
            return "甲答A风格" if "A版提示词" in sent else "甲答B风格"
        return "乙答B风格" if "B版提示词" in sent else "乙答A风格"

    monkeypatch.setattr(arena, "complete", fake_complete)

    # 评分按格子输出内容决定
    async def fake_judge(profile, test_input, expected, output):
        good = "甲答A风格" in output or "乙答B风格" in output
        return {
            "score": 90 if good else 50,
            "passed": good,
            "strengths": [],
            "weaknesses": [] if good else ["风格不合"],
            "suggestion": "",
            "reason": "",
            "source": "llm-judge",
        }

    monkeypatch.setattr(arena, "judge_case", fake_judge)
    monkeypatch.setattr(arena, "_resolve_profile", lambda mid, label: _fake_profile("模型甲" if "m1" in mid else "模型乙"))

    with TestClient(app) as client:
        payload = {
            "variants": [
                {"label": "A版", "prompt": "A版提示词 {{input}}"},
                {"label": "B版", "prompt": "B版提示词 {{input}}"},
            ],
            "model_ids": ["m1", "m2"],
            "test_input": "写个标题",
            "rubric": "有吸引力",
            "use_judge": True,
            "concurrency": 2,
        }
        r = client.post("/api/eval/arena", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["mode"] == "arena"
        assert data["summary"]["cell_count"] == 4
        assert data["rows"][0]["avg_score"] == 70  # (90+50)/2 并列
        winners = {x["model_name"]: x["best_variant_label"] for x in data["best_variant_per_model"]}
        assert winners == {"模型甲": "A版", "模型乙": "B版"}
        assert len(data["insights"]) >= 2  # 包含不同模型偏好不同的洞察

        # SSE 流测试
        with client.stream("POST", "/api/eval/arena/stream", json=payload) as resp:
            assert resp.status_code == 200
            raw = resp.read().decode("utf-8")
            assert raw.count("event: cell_done") == 4
            assert "event: done" in raw

        hist = client.get("/api/eval/history").json()
        arena_items = [x for x in hist if x["mode"] == "arena"]
        assert len(arena_items) == 2
        assert arena_items[0]["summary"]["variant_count"] == 2


# ---------- MCP Server（纯函数 + 真实子进程 stdio 帧协议） ----------

def test_mcp_message_handler_and_tool(monkeypatch):
    import importlib.util

    spec = importlib.util.spec_from_file_location("pf_mcp", BACKEND_DIR / "mcp_server.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    init = mod.handle_message({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert init["result"]["serverInfo"]["name"] == "promptforge"
    assert mod.handle_message({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None

    tools = mod.handle_message({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    names = [t["name"] for t in tools["result"]["tools"]]
    assert names == ["promptforge_optimize", "promptforge_guard_code", "promptforge_compare"]

    monkeypatch.setattr(
        mod,
        "_http",
        lambda method, path, body=None, timeout=300.0: {
            "summary": "发现 1 处假完成",
            "rule_hits": 1,
            "findings": [{"severity": "high", "type": "假完成", "reason": "TODO 占位", "evidence": "TODO", "fix_prompt": "补全实现"}],
        },
    )
    res = mod.handle_message(
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "promptforge_guard_code", "arguments": {"ai_output": "# TODO\npass"}}}
    )
    assert res["result"]["isError"] is False
    assert "假完成" in res["result"]["content"][0]["text"]


def test_mcp_stdio_subprocess_handshake():
    proc = subprocess.Popen(
        [sys.executable, str(BACKEND_DIR / "mcp_server.py")],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    inp = "\n".join(
        [
            json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}}),
            json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
        ]
    ) + "\n"
    try:
        out, err = proc.communicate(input=inp, timeout=15)
    except subprocess.TimeoutExpired:
        proc.kill()
        raise
    lines = [json.loads(line) for line in out.strip().splitlines() if line.strip()]
    assert len(lines) == 2  # 通知不产生响应
    assert lines[0]["id"] == 1 and lines[0]["result"]["capabilities"]["tools"] == {}
    assert lines[1]["id"] == 2 and len(lines[1]["result"]["tools"]) == 3
