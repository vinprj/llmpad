"""Sarvam AI LLM (OpenAI-compatible SSE) and Document Intelligence Vision OCR provider."""

from __future__ import annotations

import asyncio
import io
import zipfile
from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.providers.base import LLMProvider, ProviderError, VisionProvider

_TEXT_EXTENSIONS = (".md", ".html", ".txt")


def extract_zip_text(zip_bytes: bytes) -> str:
    """Extract concatenated markdown/html/text content from a Sarvam Vision ZIP archive."""
    contents: list[str] = []
    with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
        for info in sorted(zf.infolist(), key=lambda i: i.filename):
            if info.is_dir():
                continue
            name = info.filename
            # Guard against zip-slip style odd names even though we only read into memory.
            if ".." in name.split("/") or not name.lower().endswith(_TEXT_EXTENSIONS):
                continue
            raw = zf.read(info)
            decoded = raw.decode("utf-8", errors="replace").strip()
            if decoded:
                contents.append(decoded)
    return "\n\n".join(contents) if contents else "[No readable content found in ZIP]"


class SarvamLLMProvider(LLMProvider):
    name = "sarvam"

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = "https://api.sarvam.ai/v1",
        default_model: str = "sarvam-105b",
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.default_model = default_model
        self._client = client

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "api-subscription-key": self.api_key,
            "Content-Type": "application/json",
        }

    def _build_body(self, payload: dict[str, Any], *, stream: bool) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": payload.get("model") or self.default_model,
            "messages": payload["messages"],
            "temperature": payload.get("temperature", 0.7),
            "reasoning_effort": None,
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
            raise ProviderError(f"Sarvam network error: {exc}", status_code=502) from exc
        finally:
            if close_after:
                await client.aclose()

        if resp.status_code >= 400:
            raise ProviderError(
                f"Sarvam error ({resp.status_code}): {resp.text[:300]}",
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
                        f"Sarvam error ({resp.status_code}): {text.decode('utf-8', 'replace')[:300]}",
                        status_code=resp.status_code,
                    )
                async for line in resp.aiter_lines():
                    if line:
                        yield line
        except httpx.HTTPError as exc:
            raise ProviderError(f"Sarvam stream error: {exc}", status_code=502) from exc
        finally:
            if close_after:
                await client.aclose()


class SarvamVisionProvider(VisionProvider):
    """Implements Sarvam Document Intelligence 7-step async job + ZIP extraction flow."""

    name = "sarvam"

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = "https://api.sarvam.ai/v1",
        poll_interval_seconds: float = 2.0,
        max_poll_attempts: int = 60,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.poll_interval_seconds = poll_interval_seconds
        self.max_poll_attempts = max_poll_attempts
        self._client = client

    def _auth_headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "api-subscription-key": self.api_key,
        }

    async def extract_text(
        self,
        file_bytes: bytes,
        *,
        filename: str,
        content_type: str,
        language: str = "en-IN",
    ) -> str:
        client = self._client or httpx.AsyncClient(timeout=120.0)
        close_after = self._client is None
        jobs_url = f"{self.base_url}/document-intelligence/jobs"

        try:
            # Step 1: Create job
            create_resp = await client.post(
                jobs_url,
                headers={**self._auth_headers(), "Content-Type": "application/json"},
                json={"language": language, "output_format": "md"},
            )
            if create_resp.status_code >= 400:
                raise ProviderError(
                    f"Failed to create Sarvam Vision job: {create_resp.text[:300]}",
                    status_code=create_resp.status_code,
                )
            job_id = create_resp.json()["job_id"]

            # Step 2: Get upload URL
            upload_url_resp = await client.get(
                f"{jobs_url}/{job_id}/upload-url",
                headers=self._auth_headers(),
            )
            if upload_url_resp.status_code >= 400:
                raise ProviderError(
                    f"Failed to get upload URL: {upload_url_resp.text[:300]}",
                    status_code=upload_url_resp.status_code,
                )
            upload_url = upload_url_resp.json()["upload_url"]

            # Step 3: Upload file bytes
            upload_resp = await client.put(
                upload_url,
                headers={"Content-Type": content_type},
                content=file_bytes,
            )
            if upload_resp.status_code >= 400:
                raise ProviderError(
                    f"Failed to upload file for OCR: {upload_resp.text[:300]}",
                    status_code=upload_resp.status_code,
                )

            # Step 4: Start job
            start_resp = await client.post(
                f"{jobs_url}/{job_id}/start",
                headers=self._auth_headers(),
            )
            if start_resp.status_code >= 400:
                raise ProviderError(
                    f"Failed to start Sarvam Vision job: {start_resp.text[:300]}",
                    status_code=start_resp.status_code,
                )

            # Step 5: Poll until COMPLETED
            job_state = "IN_PROGRESS"
            attempts = 0
            while job_state in {"IN_PROGRESS", "QUEUED"}:
                if attempts >= self.max_poll_attempts:
                    raise ProviderError("Sarvam Vision job timed out", status_code=504)
                await asyncio.sleep(self.poll_interval_seconds)
                status_resp = await client.get(
                    f"{jobs_url}/{job_id}",
                    headers=self._auth_headers(),
                )
                if status_resp.status_code >= 400:
                    raise ProviderError(
                        f"Failed to poll Sarvam Vision job: {status_resp.text[:300]}",
                        status_code=status_resp.status_code,
                    )
                job_state = status_resp.json().get("job_state", "UNKNOWN")
                attempts += 1

            if job_state != "COMPLETED":
                raise ProviderError(
                    f"Sarvam Vision job ended in state: {job_state}",
                    status_code=500,
                )

            # Step 6: Fetch download URL
            dl_url_resp = await client.get(
                f"{jobs_url}/{job_id}/download-urls",
                headers=self._auth_headers(),
            )
            if dl_url_resp.status_code >= 400:
                raise ProviderError(
                    f"Failed to get download URL: {dl_url_resp.text[:300]}",
                    status_code=dl_url_resp.status_code,
                )
            result_url = dl_url_resp.json()["result_urls"][0]

            # Step 7: Download & extract ZIP archive (or direct text)
            result_resp = await client.get(result_url)
            if result_resp.status_code >= 400:
                raise ProviderError(
                    f"Failed to download OCR result: {result_resp.text[:300]}",
                    status_code=result_resp.status_code,
                )
            ctype = result_resp.headers.get("content-type", "")
            if "application/zip" in ctype or ".zip" in result_url.lower():
                return extract_zip_text(result_resp.content)
            return result_resp.text
        except httpx.HTTPError as exc:
            raise ProviderError(f"Sarvam Vision network error: {exc}", status_code=502) from exc
        finally:
            if close_after:
                await client.aclose()
