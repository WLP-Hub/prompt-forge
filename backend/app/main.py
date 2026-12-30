from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app import __name__ as _pkg  # noqa: F401
from app.config import APP_NAME, APP_VERSION
from app.engine import fusion
from app.gateway import LLMGatewayError, test_connection
from app.models import GuardRequest, ModelProfileIn, ModelProfileOut, OptimizeRequest, OptimizeResult
from app.routes_eval import router as eval_router
from app.services import guard, library, settings_store, skill_bridge

app = FastAPI(title=APP_NAME, version=APP_VERSION)
app.include_router(eval_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8765", "http://127.0.0.1:8765"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PRESETS = [
    {"name": "DeepSeek V3", "provider": "openai_compatible", "base_url": "https://api.deepseek.com", "model": "deepseek-chat"},
    {"name": "DeepSeek R1 (推理)", "provider": "openai_compatible", "base_url": "https://api.deepseek.com", "model": "deepseek-reasoner"},
    {"name": "通义千问 Qwen", "provider": "openai_compatible", "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1", "model": "qwen-plus"},
    {"name": "Kimi (月之暗面)", "provider": "openai_compatible", "base_url": "https://api.moonshot.cn/v1", "model": "moonshot-v1-8k"},
    {"name": "智谱 GLM", "provider": "openai_compatible", "base_url": "https://open.bigmodel.cn/api/paas/v4", "model": "glm-4-plus"},
    {"name": "豆包 (火山方舟)", "provider": "openai_compatible", "base_url": "https://ark.cn-beijing.volces.com/api/v3", "model": "doubao-pro-32k"},
    {"name": "OpenAI GPT", "provider": "openai_compatible", "base_url": "https://api.openai.com/v1", "model": "gpt-4o"},
    {"name": "Anthropic Claude", "provider": "anthropic", "base_url": "https://api.anthropic.com", "model": "claude-sonnet-4-20250514"},
    {"name": "Google Gemini", "provider": "gemini", "base_url": "https://generativelanguage.googleapis.com", "model": "gemini-2.0-flash"},
    {"name": "本地 Ollama", "provider": "ollama", "base_url": "http://localhost:11434/v1", "model": "qwen2.5:7b"},
]


@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "app": APP_NAME,
        "version": APP_VERSION,
        "bridge": skill_bridge.detect_skills(),
    }


@app.get("/api/presets/models")
def model_presets() -> list[dict]:
    return MODEL_PRESETS


@app.get("/api/settings/models", response_model=list[ModelProfileOut])
def get_models() -> list[ModelProfileOut]:
    return settings_store.list_profiles()


@app.post("/api/settings/models", response_model=ModelProfileOut)
def save_model(payload: ModelProfileIn) -> ModelProfileOut:
    return settings_store.upsert_profile(payload)


@app.delete("/api/settings/models/{profile_id}")
def remove_model(profile_id: str) -> dict:
    ok = settings_store.delete_profile(profile_id)
    if not ok:
        raise HTTPException(status_code=404, detail="未找到该模型配置")
    return {"ok": True}


@app.post("/api/settings/models/test")
async def test_model(payload: ModelProfileIn) -> dict:
    api_key = payload.api_key or ""
    if api_key.startswith("••••") and payload.id:
        existing = settings_store.get_profile_with_key(payload.id)
        if existing:
            api_key = existing.get("api_key") or ""
    if not api_key and payload.id:
        existing = settings_store.get_profile_with_key(payload.id)
        if existing:
            api_key = existing.get("api_key") or ""
    profile = payload.model_dump()
    profile["api_key"] = api_key
    try:
        return await test_connection(profile)
    except LLMGatewayError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/optimize", response_model=OptimizeResult)
async def optimize(req: OptimizeRequest) -> OptimizeResult:
    try:
        return await fusion.optimize_once(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMGatewayError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/optimize/stream")
async def optimize_stream(req: OptimizeRequest) -> StreamingResponse:
    async def event_generator():
        try:
            async for item in fusion.optimize_stream(req):
                yield f"event: {item['event']}\ndata: {json.dumps(item['data'], ensure_ascii=False)}\n\n"
        except (ValueError, LLMGatewayError) as exc:
            yield f"event: error\ndata: {json.dumps({'message': str(exc)}, ensure_ascii=False)}\n\n"
        except Exception as exc:  # pragma: no cover
            yield f"event: error\ndata: {json.dumps({'message': f'服务内部错误：{exc}'}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream; charset=utf-8",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/guard")
async def inspect_output(req: GuardRequest) -> dict:
    profile = None
    if req.use_llm:
        if not req.model_id:
            raise HTTPException(status_code=400, detail="开启 AI 深度复核前请先选择一个模型")
        profile = settings_store.get_profile_with_key(req.model_id)
        if not profile:
            raise HTTPException(status_code=400, detail="所选模型配置不存在")
    try:
        return await guard.inspect_guard(req.ai_output, req.original_task, profile)
    except LLMGatewayError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


class LibraryAddIn(BaseModel):
    title: str = ""
    original: str = ""
    optimized: str
    category: str = "general"
    tags: list[str] = []


@app.get("/api/library")
def library_list(keyword: str = "", tag: str = "") -> list[dict]:
    return library.list_items(keyword=keyword, tag=tag)


@app.post("/api/library")
def library_add(item: LibraryAddIn) -> dict:
    if not item.optimized.strip():
        raise HTTPException(status_code=400, detail="提示词内容不能为空")
    return library.add_item(item.title, item.original, item.optimized, item.category, item.tags)


@app.post("/api/library/{item_id}/favorite")
def library_favorite(item_id: str) -> dict:
    if not library.toggle_favorite(item_id):
        raise HTTPException(status_code=404, detail="记录不存在")
    return {"ok": True}


@app.delete("/api/library/{item_id}")
def library_delete(item_id: str) -> dict:
    if not library.delete_item(item_id):
        raise HTTPException(status_code=404, detail="记录不存在")
    return {"ok": True}


@app.get("/api/mcp/info")
def mcp_info() -> dict:
    backend_dir = Path(__file__).resolve().parent.parent
    script = backend_dir / "mcp_server.py"
    python_exe = Path(sys.executable).resolve()
    frozen = bool(getattr(sys, "frozen", False))
    args = ["--mcp"] if frozen else [str(script)]
    server_url = os.environ.get("PROMPT_FORGE_URL", "http://127.0.0.1:8765")
    config = {
        "mcpServers": {
            "promptforge": {
                "command": str(python_exe),
                "args": args,
                "env": {"PROMPT_FORGE_URL": server_url},
            }
        }
    }
    claude_command = (
        f'claude mcp add promptforge -e PROMPT_FORGE_URL={server_url} -- "{python_exe}" --mcp'
        if frozen
        else f'claude mcp add promptforge -e PROMPT_FORGE_URL={server_url} -- "{python_exe}" "{script}"'
    )
    return {
        "python": str(python_exe),
        "script": str(script),
        "script_exists": True if frozen else script.exists(),
        "frozen": frozen,
        "server_url": server_url,
        "config": config,
        "config_json": json.dumps(config, ensure_ascii=False, indent=2),
        "claude_command": claude_command,
        "tools": ["promptforge_optimize", "promptforge_guard_code", "promptforge_compare"],
    }


# 生产/绿色 exe 模式下直接托管前端构建产物（只需启动一个进程）
def _resolve_dist_dir() -> Path:
    custom = os.environ.get("PROMPT_FORGE_DIST_DIR")
    if custom:
        return Path(custom)
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        return base / "frontend" / "dist"
    return Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"


_DIST_DIR = _resolve_dist_dir()
if _DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(_DIST_DIR), html=True), name="frontend")
