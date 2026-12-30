from __future__ import annotations

import json
from typing import Any, AsyncIterator

import httpx


class LLMGatewayError(Exception):
    pass


def _normalize_openai_url(base_url: str) -> str:
    base = base_url.rstrip("/")
    if base.endswith("/chat/completions"):
        return base
    return f"{base}/chat/completions"


async def _handle_http_error(resp: httpx.Response) -> None:
    if resp.status_code < 400:
        return
    body = (await resp.aread()).decode("utf-8", errors="replace")[:600]
    hints = {
        401: "API Key 无效或未授权，请检查模型设置中的密钥。",
        403: "没有权限访问该模型，请检查账号额度或模型权限。",
        404: "模型或接口路径不存在，请检查 Base URL（是否需要 /v1）和模型名。",
        429: "请求频率超限或额度不足，请稍后重试或检查账户余额。",
    }
    hint = hints.get(resp.status_code, "模型服务返回错误。")
    raise LLMGatewayError(f"{hint} (HTTP {resp.status_code}) {body}")


def _extract_delta(provider: str, chunk: dict[str, Any]) -> str:
    if provider in ("openai_compatible", "ollama"):
        choices = chunk.get("choices") or []
        if not choices:
            return ""
        delta = choices[0].get("delta") or {}
        content = delta.get("content")
        return content if isinstance(content, str) else ""
    if provider == "anthropic":
        if chunk.get("type") == "content_block_delta":
            delta = chunk.get("delta") or {}
            text = delta.get("text")
            return text if isinstance(text, str) else ""
        return ""
    if provider == "gemini":
        candidates = chunk.get("candidates") or []
        if not candidates:
            return ""
        parts = (candidates[0].get("content") or {}).get("parts") or []
        return "".join(p.get("text", "") for p in parts if isinstance(p, dict))
    return ""


def _build_request(
    profile: dict[str, Any],
    system: str,
    user: str,
    stream: bool,
    json_mode: bool,
) -> tuple[str, dict[str, str], dict[str, Any]]:
    provider = profile["provider"]
    base_url = profile["base_url"].rstrip("/")
    api_key = profile.get("api_key") or ""
    model = profile["model"]
    temperature = profile.get("temperature", 0.3)
    max_tokens = profile.get("max_tokens", 4096)

    if provider in ("openai_compatible", "ollama"):
        url = _normalize_openai_url(base_url)
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        elif provider == "ollama":
            headers["Authorization"] = "Bearer ollama"
        body: dict[str, Any] = {
            "model": model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }
        if json_mode and provider == "openai_compatible":
            body["response_format"] = {"type": "json_object"}
        return url, headers, body

    if provider == "anthropic":
        url = f"{base_url}/v1/messages" if not base_url.endswith("/v1") else f"{base_url}/messages"
        headers = {
            "Content-Type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        }
        body = {
            "model": model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "system": system,
            "messages": [{"role": "user", "content": user}],
            "stream": stream,
        }
        return url, headers, body

    if provider == "gemini":
        suffix = ":streamGenerateContent?alt=sse" if stream else ":generateContent"
        url = f"{base_url}/v1beta/models/{model}{suffix}"
        headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if json_mode:
            body["generationConfig"]["responseMimeType"] = "application/json"
        return url, headers, body

    raise LLMGatewayError(f"不支持的模型协议: {provider}")


def _parse_sse_line(provider: str, line: str) -> str:
    line = line.strip()
    if not line or line.startswith(":") or line.startswith("event:") or not line.startswith("data:"):
        return ""
    payload = line[5:].strip()
    if payload == "[DONE]":
        return ""
    try:
        chunk = json.loads(payload)
    except json.JSONDecodeError:
        return ""
    return _extract_delta(provider, chunk)


async def stream_complete(
    profile: dict[str, Any],
    system: str,
    user: str,
    json_mode: bool = True,
) -> AsyncIterator[str]:
    url, headers, body = _build_request(profile, system, user, True, json_mode)
    provider = profile["provider"]
    timeout = httpx.Timeout(profile.get("timeout", 120.0), connect=15.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", url, headers=headers, json=body) as resp:
                if resp.status_code >= 400 and "response_format" in body:
                    # 部分 OpenAI 兼容服务不支持 response_format，去掉后自动重试一次
                    body.pop("response_format", None)
                    async with client.stream("POST", url, headers=headers, json=body) as resp2:
                        if resp2.status_code >= 400:
                            await _handle_http_error(resp2)
                        async for line in resp2.aiter_lines():
                            text = _parse_sse_line(provider, line)
                            if text:
                                yield text
                    return
                if resp.status_code >= 400:
                    await _handle_http_error(resp)
                async for line in resp.aiter_lines():
                    text = _parse_sse_line(provider, line)
                    if text:
                        yield text
    except httpx.ConnectError as exc:
        raise LLMGatewayError(
            f"无法连接模型服务（{url}）。请确认地址正确；若使用本地 Ollama，请确认它已启动（默认端口 11434）。"
        ) from exc
    except httpx.TimeoutException as exc:
        raise LLMGatewayError("模型响应超时，可在模型设置中调大超时时间，或换用更快的模型。") from exc
    except httpx.HTTPError as exc:
        raise LLMGatewayError(
            f"模型连接异常中断（{type(exc).__name__}）：{exc}。可能是服务商限流或并发承载不足，可适当降低并发数后重试。"
        ) from exc


async def complete(
    profile: dict[str, Any],
    system: str,
    user: str,
    json_mode: bool = True,
) -> str:
    parts: list[str] = []
    async for piece in stream_complete(profile, system, user, json_mode=json_mode):
        parts.append(piece)
    text = "".join(parts).strip()
    if not text:
        raise LLMGatewayError("模型返回了空内容，请重试或更换模型。")
    return text


async def test_connection(profile: dict[str, Any]) -> dict[str, Any]:
    import time

    start = time.perf_counter()
    text = await complete(
        profile,
        system="You are a connectivity test. Reply with exactly: OK",
        user="ping",
        json_mode=False,
    )
    elapsed = int((time.perf_counter() - start) * 1000)
    return {"ok": True, "latency_ms": elapsed, "reply": text[:80]}
