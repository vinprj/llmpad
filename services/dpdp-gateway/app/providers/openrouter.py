"""Optional OpenRouter fallback LLM provider (used only when OPENROUTER_API_KEY is set)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.providers.base import LLMProvider, ProviderError


class OpenRouterLLMProvider(LLMProvider):
    name = "openrouter"

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = "https://openrouter.ai/api/v1",
        default_model: str = "openai/gpt-4o-mini",
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.default_model = default_model
        self._client = client

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def _build_body(self, payload: dict[str, Any], *, stream: bool) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": payload.get("model") or self.default_model,
            "messages": payload["messages"],
            "temperature": payload.get("temperature", 0.7),
            "stream": stream,
        }
        if payload.get("max_tokens") is not None:
            body["max_tokens"] = payload["max_tokens"]
        return body

    async def chat_completion(self, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{self.base_url}/chat/completions"
        body = self._build_body(payload, stream=False)
        client = self._client or httpx.AsyncClient(timeout=60.0)
        close_after = self._client is None
        try:
            resp = await client.post(url, headers=self._headers(), json=body)
        except httpx.HTTPError as exc:
            raise ProviderError(f"OpenRouter network error: {exc}", status_code=502) from exc
        finally:
            if close_after:
                await client.aclose()

        if resp.status_code >= 400:
            raise ProviderError(
                f"OpenRouter error ({resp.status_code}): {resp.text[:300]}",
                status_code=resp.status_code,
            )
        return resp.json()

    async def chat_completion_stream(self, payload: dict[str, Any]) -> AsyncIterator[str]:
        url = f"{self.base_url}/chat/completions"
        body = self._build_body(payload, stream=True)
        client = self._client or httpx.AsyncClient(timeout=60.0)
        close_after = self._client is None
        try:
            async with client.stream("POST", url, headers=self._headers(), json=body) as resp:
                if resp.status_code >= 400:
                    text = await resp.aread()
                    raise ProviderError(
                        f"OpenRouter error ({resp.status_code}): {text.decode('utf-8', 'replace')[:300]}",
                        status_code=resp.status_code,
                    )
                async for line in resp.aiter_lines():
                    if line:
                        yield line
        except httpx.HTTPError as exc:
            raise ProviderError(f"OpenRouter stream error: {exc}", status_code=502) from exc
        finally:
            if close_after:
                await client.aclose()
