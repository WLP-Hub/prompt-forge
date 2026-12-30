from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.eval_models import ArenaRequest, CompareRequest, IterateRequest
from app.gateway import LLMGatewayError
from app.services import arena, eval_history, eval_runner

router = APIRouter(prefix="/api/eval", tags=["eval"])


@router.post("/compare")
async def compare(req: CompareRequest) -> dict:
    try:
        return await eval_runner.compare_prompts(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMGatewayError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/iterate/stream")
async def iterate_stream(req: IterateRequest) -> StreamingResponse:
    # 先解析模型配置做参数校验，配置错误直接返回 400/502，而不是让前端在流里等
    if req.rounds < 2:
        raise HTTPException(status_code=400, detail="自动迭代需要至少 2 轮（第 1 轮为原版基线）。")
    try:
        eval_runner._resolve_profile(req.runner_model_id, "执行模型")
        if req.judge_model_id or req.use_judge:
            eval_runner._resolve_profile(req.judge_model_id or req.runner_model_id, "评委模型")
        if req.optimizer_model_id:
            eval_runner._resolve_profile(req.optimizer_model_id, "改写模型")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async def event_generator():
        try:
            async for item in eval_runner.iterate_events(req):
                yield f"event: {item['event']}\ndata: {json.dumps(item['data'], ensure_ascii=False)}\n\n"
        except (ValueError, LLMGatewayError) as exc:
            yield f"event: error\ndata: {json.dumps({'message': str(exc)}, ensure_ascii=False)}\n\n"
        except Exception as exc:  # pragma: no cover
            yield f"event: error\ndata: {json.dumps({'message': f'迭代服务异常：{exc}'}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream; charset=utf-8",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/iterate")
async def iterate_once(req: IterateRequest) -> dict:
    result: dict | None = None
    async for ev in eval_runner.iterate_events(req):
        if ev["event"] == "done":
            result = ev["data"]
        elif ev["event"] == "error":
            data = ev["data"]
            if data.get("partial_result"):
                raise HTTPException(status_code=502, detail=data["message"])
            raise HTTPException(status_code=400, detail=data["message"])
    if result is None:
        raise HTTPException(status_code=500, detail="迭代未产生结果")
    return result


@router.post("/arena")
async def arena_once(req: ArenaRequest) -> dict:
    try:
        return await arena.run_arena_once(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMGatewayError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/arena/stream")
async def arena_stream(req: ArenaRequest) -> StreamingResponse:
    # 预校验所有模型配置，错误直接返回 400 而非流入 SSE
    try:
        mids = list(dict.fromkeys(req.model_ids))
        for mid in mids:
            arena._resolve_profile(mid, "竞技模型")
        if req.use_judge:
            arena._resolve_profile(req.judge_model_id or mids[0], "评委模型")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async def event_generator():
        try:
            async for item in arena.arena_events(req):
                yield f"event: {item['event']}\ndata: {json.dumps(item['data'], ensure_ascii=False)}\n\n"
        except (ValueError, LLMGatewayError) as exc:
            yield f"event: error\ndata: {json.dumps({'message': str(exc)}, ensure_ascii=False)}\n\n"
        except Exception as exc:  # pragma: no cover
            yield f"event: error\ndata: {json.dumps({'message': f'竞技场服务异常：{exc}'}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream; charset=utf-8",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/history")
def history_list() -> list[dict]:
    return eval_history.list_runs()


@router.get("/history/{run_id}")
def history_detail(run_id: str) -> dict:
    item = eval_history.get_run(run_id)
    if not item:
        raise HTTPException(status_code=404, detail="评测记录不存在")
    return item


@router.delete("/history/{run_id}")
def history_delete(run_id: str) -> dict:
    if not eval_history.delete_run(run_id):
        raise HTTPException(status_code=404, detail="评测记录不存在")
    return {"ok": True}
