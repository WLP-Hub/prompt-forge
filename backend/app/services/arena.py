"""M3 多模型竞技场：提示词变体 × 目标模型 矩阵同题评测。"""
from __future__ import annotations

import asyncio
import time
import uuid
from typing import Any, AsyncIterator

from app.eval_models import ArenaRequest
from app.gateway import LLMGatewayError, complete
from app.services import eval_history, skill_bridge
from app.services.eval_runner import (
    _compact_protection,
    _heuristic_case_judgment,
    _resolve_profile,
    build_prompt_messages,
    judge_case,
)


async def _run_cell(
    variant_idx: int,
    variant_label: str,
    prompt_text: str,
    model_profile: dict[str, Any],
    judge_profile: dict[str, Any],
    test_input: str,
    rubric: str,
    use_judge: bool,
) -> dict[str, Any]:
    start = time.perf_counter()
    system, user, mode = build_prompt_messages(prompt_text, test_input)
    cell: dict[str, Any] = {
        "variant_index": variant_idx,
        "variant_label": variant_label,
        "model_id": model_profile.get("id", ""),
        "model_name": model_profile.get("name", ""),
        "model_code": model_profile.get("model", ""),
        "output": "",
        "mode": mode,
        "sent_system": system,
        "sent_user": user,
        "score": None,
        "passed": False,
        "strengths": [],
        "weaknesses": [],
        "suggestion": "",
        "reason": "",
        "score_source": "llm-judge" if use_judge else "heuristic",
        "run_ms": 0,
        "elapsed_ms": 0,
        "error": "",
    }
    try:
        t0 = time.perf_counter()
        output = await complete(model_profile, system, user, json_mode=False)
        cell["run_ms"] = int((time.perf_counter() - t0) * 1000)
        cell["output"] = output
        if use_judge:
            j = await judge_case(judge_profile, test_input, rubric, output)
        else:
            j = _heuristic_case_judgment(output, rubric)
        cell.update(
            {
                "score": j["score"],
                "passed": j["passed"],
                "strengths": j["strengths"],
                "weaknesses": j["weaknesses"],
                "suggestion": j["suggestion"],
                "reason": j["reason"],
                "score_source": j.get("source", "llm-judge"),
            }
        )
    except (LLMGatewayError, ValueError) as exc:
        cell["error"] = str(exc)
    cell["elapsed_ms"] = int((time.perf_counter() - start) * 1000)
    return cell


def _avg(values: list[float]) -> float | None:
    vals = [v for v in values if v is not None]
    return round(sum(vals) / len(vals), 2) if vals else None


def _min(values: list[float]) -> float | None:
    vals = [v for v in values if v is not None]
    return round(min(vals), 2) if vals else None


def build_arena_result(
    req: ArenaRequest,
    run_id: str,
    start_time: float,
    variants: list[dict[str, str]],
    model_profiles: list[dict[str, Any]],
    cells_by_variant: list[list[dict[str, Any]]],
    judge_label: str,
    partial: bool = False,
    error_msg: str = "",
) -> dict[str, Any]:
    model_metas = [
        {"model_id": mp.get("id", ""), "model_name": mp.get("name", ""), "model_code": mp.get("model", "")}
        for mp in model_profiles
    ]
    rows: list[dict[str, Any]] = []
    for v_idx, v in enumerate(variants):
        cells = cells_by_variant[v_idx]
        scores = [c["score"] for c in cells if c.get("score") is not None and not c.get("error")]
        avg_s = _avg(scores)
        rows.append(
            {
                "variant_index": v_idx,
                "label": v["label"],
                "prompt": v["prompt"],
                "avg_score": avg_s,
                "min_score": _min(scores),
                "max_score": max(scores) if scores else None,
                "pass_count": sum(1 for c in cells if c.get("passed") and not c.get("error")),
                "success_count": len(scores),
                "error_count": len(cells) - len(scores),
                "cells": cells,
            }
        )

    ranked = sorted(
        [r for r in rows if r["avg_score"] is not None],
        key=lambda r: (r["avg_score"], -(r["min_score"] or 0)),
        reverse=True,
    )
    rankings = [
        {
            "rank": i + 1,
            "variant_index": r["variant_index"],
            "label": r["label"],
            "avg_score": r["avg_score"],
            "min_score": r["min_score"],
        }
        for i, r in enumerate(ranked)
    ]
    best_variant = ranked[0] if ranked else None
    stable_pool = [r for r in rows if r["min_score"] is not None]
    stable_best = max(stable_pool, key=lambda r: (r["min_score"] or -1, r["avg_score"] or -1)) if stable_pool else None

    best_per_model = []
    for m_idx, mm in enumerate(model_metas):
        opts = []
        for row in rows:
            c = row["cells"][m_idx]
            if c.get("score") is not None and not c.get("error"):
                opts.append((c["score"], row["label"]))
        opts.sort(key=lambda x: x[0], reverse=True)
        best_per_model.append(
            {
                "model_id": mm["model_id"],
                "model_name": mm["model_name"],
                "best_variant_label": opts[0][1] if opts else "",
                "score": opts[0][0] if opts else None,
            }
        )

    insights: list[str] = []
    if best_variant:
        insights.append(
            f"综合表现最好的是「{best_variant['label']}」，跨 {len(model_metas)} 个模型平均得分 {best_variant['avg_score']} 分"
            f"（单模型最高 {best_variant['max_score']}、最低 {best_variant['min_score']}）。"
        )
    if stable_best and best_variant and stable_best["variant_index"] != best_variant["variant_index"]:
        insights.append(
            f"跨模型最稳的是「{stable_best['label']}」：它在表现最弱的模型上也能拿到 {stable_best['min_score']} 分，"
            "如果你会把提示词发给不同模型混用，稳定性往往比单点最高分更重要。"
        )
    elif best_variant:
        insights.append("「综合均分最高」与「跨模型最稳」是同一版，这版在不同模型间迁移的表现都比较可靠。")
    distinct_winners = {x["best_variant_label"] for x in best_per_model if x["best_variant_label"]}
    if len(distinct_winners) > 1:
        mapping = "；".join(f"{x['model_name']}→{x['best_variant_label']}({x['score']})" for x in best_per_model if x["best_variant_label"])
        insights.append(f"不同模型偏好的提示词粒度不同：{mapping}。建议按目标平台分发对应变体，而不是强求一版通吃。")

    first_prompt = variants[0]["prompt"]
    protections = []
    for v in variants[1:]:
        prot, src = skill_bridge.compare_with_bridge(first_prompt, v["prompt"], req.use_bridge)
        protections.append({"variant_label": v["label"], **_compact_protection(prot, src)})

    elapsed_ms = int((time.perf_counter() - start_time) * 1000)
    return {
        "id": run_id,
        "mode": "arena",
        "created_at": int(time.time() * 1000),
        "elapsed_ms": elapsed_ms,
        "title": f"多模型竞技 · {len(variants)}版提示词 × {len(model_metas)}个模型",
        "partial": partial,
        "error": error_msg,
        "test_input": req.test_input.strip(),
        "rubric": req.rubric.strip(),
        "variants": variants,
        "models": model_metas,
        "rows": rows,
        "rankings": rankings,
        "best_variant_index": best_variant["variant_index"] if best_variant else None,
        "stable_variant_index": stable_best["variant_index"] if stable_best else None,
        "best_variant_per_model": best_per_model,
        "insights": insights,
        "protections_vs_first": protections,
        "meta": {
            "judge_model": judge_label,
            "use_judge": req.use_judge,
            "score_disclaimer": "同一道题单次生成的结果受模型随机性影响；矩阵平均分适合做方向筛选，定稿前建议换几道测试题复核关键变体。",
        },
        "summary": {
            "variant_count": len(variants),
            "model_count": len(model_metas),
            "cell_count": sum(len(r["cells"]) for r in rows),
            "best_variant_label": best_variant["label"] if best_variant else "",
            "best_avg_score": best_variant["avg_score"] if best_variant else None,
            "stable_variant_label": stable_best["label"] if stable_best else "",
        },
    }


async def arena_events(req: ArenaRequest) -> AsyncIterator[dict[str, Any]]:
    if not req.variants or not req.model_ids:
        raise ValueError("至少需要 1 个提示词变体和 1 个目标模型。")
    model_ids: list[str] = []
    for mid in req.model_ids:
        if mid not in model_ids:
            model_ids.append(mid)
    model_profiles = [_resolve_profile(mid, f"第 {i + 1} 个竞技模型") for i, mid in enumerate(model_ids)]
    first_mid = model_ids[0]
    judge_profile = _resolve_profile(req.judge_model_id or first_mid, "评委模型") if req.use_judge else model_profiles[0]

    variants = [
        {"label": (v.label.strip() or f"变体 {i + 1}"), "prompt": v.prompt.strip()}
        for i, v in enumerate(req.variants)
    ]
    run_id = uuid.uuid4().hex[:12]
    start_time = time.perf_counter()
    total_cells = len(variants) * len(model_profiles)
    estimated_calls = total_cells * (2 if req.use_judge else 1)

    queue: asyncio.Queue[Any] = asyncio.Queue()
    stop_token = object()
    cells_by_variant: list[list[dict[str, Any]]] = [[] for _ in variants]
    done_counter = 0

    async def worker() -> None:
        nonlocal done_counter
        sem = asyncio.Semaphore(req.concurrency)

        async def run_one(v_idx: int, m_idx: int) -> dict[str, Any]:
            nonlocal done_counter
            async with sem:
                cell = await _run_cell(
                    v_idx,
                    variants[v_idx]["label"],
                    variants[v_idx]["prompt"],
                    model_profiles[m_idx],
                    judge_profile,
                    req.test_input.strip(),
                    req.rubric.strip(),
                    req.use_judge,
                )
                # 附带列顺序，方便前端实时填入正确矩阵位置
                cell["column_index"] = m_idx
                done_counter += 1
                await queue.put({"event": "cell_done", "data": {"cell": cell, "completed": done_counter, "total": total_cells}})
                return cell

        try:
            pairs = await asyncio.gather(*(run_one(v, m) for v in range(len(variants)) for m in range(len(model_profiles))))
            for cell in pairs:
                cells_by_variant[cell["variant_index"]].append(cell)
            for v_idx in range(len(variants)):
                cells_by_variant[v_idx].sort(key=lambda c: c["column_index"])
            if total_cells and sum(1 for row in cells_by_variant for c in row if c.get("error")) == total_cells:
                first_err = next(c["error"] for row in cells_by_variant for c in row if c.get("error"))
                raise LLMGatewayError(f"所有矩阵格执行失败，请检查模型配置或 Key。首个错误：{first_err}")

            result = build_arena_result(
                req, run_id, start_time, variants, model_profiles, cells_by_variant,
                f"{judge_profile['name']} ({judge_profile['model']})" if req.use_judge else "未启用（本地粗评）",
            )
            eval_history.save_run(result)
            await queue.put({"event": "done", "data": result})
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            await queue.put({"event": "error", "data": {"message": str(exc)}})
        finally:
            await queue.put(stop_token)

    task = asyncio.create_task(worker())
    try:
        yield {
            "event": "meta",
            "data": {
                "run_id": run_id,
                "total_cells": total_cells,
                "estimated_calls": estimated_calls,
                "variant_count": len(variants),
                "model_count": len(model_profiles),
                "use_judge": req.use_judge,
            },
        }
        while True:
            item = await queue.get()
            if item is stop_token:
                break
            yield item
    finally:
        if not task.done():
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, Exception):
                pass


async def run_arena_once(req: ArenaRequest) -> dict[str, Any]:
    result: dict[str, Any] | None = None
    async for ev in arena_events(req):
        if ev["event"] == "done":
            result = ev["data"]
        elif ev["event"] == "error":
            raise LLMGatewayError(ev["data"]["message"])
    if result is None:
        raise LLMGatewayError("竞技场未返回结果")
    return result
