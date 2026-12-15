"""Minimal, dependency-free client for the Zhipu OpenAI-compatible API."""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from typing import Any

API_URL = os.getenv("ZHIPU_API_URL", "https://open.bigmodel.cn/api/paas/v4/chat/completions")


class GLMError(RuntimeError):
    pass


def _extract_content(payload: dict[str, Any]) -> str:
    try:
        content = payload["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise GLMError("GLM response is missing choices[0].message.content") from exc
    if isinstance(content, list):
        return "\n".join(str(part.get("text", "")) for part in content if isinstance(part, dict))
    if not isinstance(content, str):
        raise GLMError("GLM returned a non-text message")
    return content


def parse_json_content(content: str) -> dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1]
        if text.endswith("```"):
            text = text[:-3]
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise GLMError("GLM did not return a JSON object")
    try:
        result = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise GLMError(f"GLM returned invalid JSON: {exc.msg}") from exc
    if not isinstance(result, dict):
        raise GLMError("GLM JSON response must be an object")
    return result


def chat_json(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.1,
    max_tokens: int = 2400,
    timeout: int = 45,
    retries: int = 3,
) -> dict[str, Any]:
    api_key = os.getenv("ZHIPU_API_KEY", "").strip()
    if not api_key:
        raise GLMError("未配置 ZHIPU_API_KEY；请先设置智谱 API Key")

    body = json.dumps(
        {
            "model": os.getenv("ZHIPU_MODEL", "glm-4-flash"),
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        },
        ensure_ascii=False,
    ).encode("utf-8")
    request = urllib.request.Request(
        API_URL,
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    last_error: Exception | None = None
    for attempt in range(max(1, retries)):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                raw = response.read(4 * 1024 * 1024)
            payload = json.loads(raw.decode("utf-8"))
            return parse_json_content(_extract_content(payload))
        except urllib.error.HTTPError as exc:
            detail = exc.read(2000).decode("utf-8", errors="replace")
            last_error = GLMError(f"智谱 API HTTP {exc.code}: {detail[:600]}")
            if exc.code not in (408, 429, 500, 502, 503, 504):
                raise last_error from exc
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, GLMError) as exc:
            last_error = exc if isinstance(exc, GLMError) else GLMError(str(exc))
        if attempt + 1 < max(1, retries):
            time.sleep(min(2 ** attempt, 8))
    raise GLMError(f"GLM 调用失败（已尝试 {max(1, retries)} 次）：{last_error}")
