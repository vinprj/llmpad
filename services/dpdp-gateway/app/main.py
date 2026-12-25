"""FastAPI application for dpdp-gateway matching CONTRACTS.md."""

from __future__ import annotations

import json
import secrets
import time
import uuid
from collections import Counter
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from app.audit import AuditStore
from app.config import ProviderName, Settings, get_settings
from app.injection import scan_text, to_summary
from app.providers import (
    LLMProvider,
    MockLLMProvider,
    MockVisionProvider,
    OpenRouterLLMProvider,
    ProviderError,
    SarvamLLMProvider,
    SarvamVisionProvider,
    VisionProvider,
)
from app.schemas import (
    AuditResponse,
    ChatCompletionRequest,
    HealthResponse,
    RedactRequest,
    RedactResponse,
    ScanRequest,
    ScanResponse,
    ScanSource,
    VisionOCRResponse,
)
from app.scrubbers import PII_TOKEN_PATTERN, TokenStreamBuffer, redact_text
from app.vault import BaseVault, create_vault

_ALLOWED_OCR_TYPES = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "application/pdf",
}
_ALLOWED_OCR_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".pdf")


def _new_request_id(header_value: str | None) -> str:
    if header_value and header_value.strip():
        return header_value.strip()
    return f"req_{uuid.uuid4().hex[:12]}"


def _parse_rehydrate_header(value: str | None) -> bool:
    if value is None or not value.strip():
        return True
    return value.strip().lower() not in {"false", "0", "no", "off"}


def _entity_counts(entities: list[Any]) -> dict[str, int]:
    return dict(Counter(e.type for e in entities))


def _resolve_llm_provider(
    settings: Settings,
    http_client: httpx.AsyncClient,
    override: str | None = None,
) -> LLMProvider:
    choice: str = (override or settings.llm_provider).strip().lower()
    if choice == "sarvam":
        if not settings.sarvam_api_key:
            raise ProviderError("SARVAM_API_KEY is not configured", status_code=401)
        return SarvamLLMProvider(
            settings.sarvam_api_key,
            base_url=settings.sarvam_base_url,
            default_model=settings.sarvam_default_model,
            client=http_client,
        )
    if choice == "openrouter":
        if not settings.openrouter_api_key:
            raise ProviderError("OPENROUTER_API_KEY is not configured", status_code=401)
        return OpenRouterLLMProvider(
            settings.openrouter_api_key,
            base_url=settings.openrouter_base_url,
            default_model=settings.openrouter_default_model,
            client=http_client,
        )
    if choice == "mock":
        return MockLLMProvider()
    raise ProviderError(f"Unsupported provider: {choice}", status_code=400)


def _resolve_vision_provider(
    settings: Settings,
    http_client: httpx.AsyncClient,
    override: str | None = None,
) -> VisionProvider:
    choice: str = (override or settings.llm_provider).strip().lower()
    if choice == "sarvam":
        if not settings.sarvam_api_key:
            raise ProviderError("SARVAM_API_KEY is not configured", status_code=401)
        return SarvamVisionProvider(
            settings.sarvam_api_key,
            base_url=settings.sarvam_base_url,
            poll_interval_seconds=settings.ocr_poll_interval_seconds,
            max_poll_attempts=settings.ocr_max_poll_attempts,
            client=http_client,
        )
    return MockVisionProvider()


def _public_provider(name: str) -> ProviderName:
    if name in {"sarvam", "openrouter", "mock"}:
        return name  # type: ignore[return-value]
    return "mock"


async def _rehydrate_text(
    text: str,
    *,
    vault: BaseVault,
    tenant_id: str,
    request_id: str,
) -> str:
    matches = list(PII_TOKEN_PATTERN.finditer(text))
    if not matches:
        return text
    out: list[str] = []
    cursor = 0
    for m in matches:
        out.append(text[cursor : m.start()])
        token = m.group(0)
        resolved = await vault.get_value(tenant_id, request_id, token)
        out.append(resolved if resolved is not None else token)
        cursor = m.end()
    out.append(text[cursor:])
    return "".join(out)


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings if settings is not None else get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        vault, redis_client = create_vault(cfg)
        http_client = httpx.AsyncClient(timeout=120.0)
        audit = AuditStore(max_events=cfg.audit_max_events, redis_client=redis_client)
        app.state.settings = cfg
        app.state.vault = vault
        app.state.audit = audit
        app.state.http_client = http_client
        try:
            yield
        finally:
            await http_client.aclose()
            await vault.close()

    app = FastAPI(
        title="DPDP Gateway",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/healthz", response_model=HealthResponse)
    async def healthz(request: Request) -> HealthResponse:
        vault: BaseVault = request.app.state.vault
        redis_status = await vault.ping()
        return HealthResponse(
            status="ok",
            redis=redis_status,  # type: ignore[arg-type]
            provider=_public_provider(cfg.llm_provider),
        )

    @app.post("/v1/redact", response_model=RedactResponse)
    async def redact_endpoint(
        body: RedactRequest,
        request: Request,
        x_tenant_id: str | None = Header(default=None),
        x_request_id: str | None = Header(default=None),
    ) -> RedactResponse:
        t0 = time.perf_counter()
        tenant_id = body.tenant_id or x_tenant_id or cfg.default_tenant_id
        request_id = _new_request_id(body.request_id or x_request_id)

        redacted_text, entities, token_map = redact_text(body.text)
        injection = scan_text(
            body.text,
            source="user",
            block_threshold=cfg.injection_block_threshold,
        )

        if body.store_vault and token_map:
            vault: BaseVault = request.app.state.vault
            await vault.store_mapping(tenant_id, request_id, token_map)

        latency_ms = round((time.perf_counter() - t0) * 1000, 3)
        audit: AuditStore = request.app.state.audit
        await audit.record(
            tenant_id=tenant_id,
            request_id=request_id,
            endpoint="/v1/redact",
            entity_counts=_entity_counts(entities),
            injection_blocked=injection.blocked,
            risk_score=injection.risk_score,
            provider="none",
            latency_ms=latency_ms,
            action="blocked" if injection.blocked else "redacted",
        )

        return RedactResponse(
            request_id=request_id,
            redacted_text=redacted_text,
            entities=entities,
            injection=to_summary(injection),
            latency_ms=latency_ms,
        )

    @app.post("/v1/scan", response_model=ScanResponse)
    async def scan_endpoint(
        body: ScanRequest,
        request: Request,
        x_tenant_id: str | None = Header(default=None),
        x_request_id: str | None = Header(default=None),
    ) -> ScanResponse:
        t0 = time.perf_counter()
        tenant_id = body.tenant_id or x_tenant_id or cfg.default_tenant_id
        request_id = _new_request_id(x_request_id)

        result = scan_text(
            body.text,
            source=body.source,
            block_threshold=cfg.injection_block_threshold,
        )
        latency_ms = round((time.perf_counter() - t0) * 1000, 3)
        audit: AuditStore = request.app.state.audit
        await audit.record(
            tenant_id=tenant_id,
            request_id=request_id,
            endpoint="/v1/scan",
            entity_counts={},
            injection_blocked=result.blocked,
            risk_score=result.risk_score,
            provider="none",
            latency_ms=latency_ms,
            action="blocked" if result.blocked else "forwarded",
        )
        return result

    @app.post("/v1/chat/completions")
    async def chat_completions(
        body: ChatCompletionRequest,
        request: Request,
        x_tenant_id: str | None = Header(default=None),
        x_request_id: str | None = Header(default=None),
        x_rehydrate: str | None = Header(default=None),
        x_provider: str | None = Header(default=None),
    ) -> Any:
        t0 = time.perf_counter()
        tenant_id = x_tenant_id or cfg.default_tenant_id
        request_id = _new_request_id(x_request_id)
        rehydrate = _parse_rehydrate_header(x_rehydrate)
        vault: BaseVault = request.app.state.vault
        audit: AuditStore = request.app.state.audit

        try:
            provider = _resolve_llm_provider(cfg, request.app.state.http_client, x_provider)
        except ProviderError as exc:
            return JSONResponse(
                status_code=exc.status_code,
                content={"error": {"type": "provider_error", "message": str(exc)}},
            )

        # Shared salt & canonical token map across messages in the same request.
        req_salt = secrets.token_bytes(16)
        canonical_map: dict[tuple[Any, str], str] = {}
        combined_token_map: dict[str, str] = {}
        all_entities: list[Any] = []
        scrubbed_messages: list[dict[str, Any]] = []
        max_risk = 0.0
        blocked_rules: list[str] = []

        for msg in body.messages:
            msg_dict = msg.model_dump(exclude_none=True)
            role = msg.role.lower()
            scan_source: ScanSource = "tool_output" if role == "tool" else "user"
            content = msg.content

            if isinstance(content, str) and content:
                inj = scan_text(
                    content,
                    source=scan_source,
                    block_threshold=cfg.injection_block_threshold,
                )
                max_risk = max(max_risk, inj.risk_score)
                if inj.blocked:
                    blocked_rules.extend(r for r in inj.matched_rules if r not in blocked_rules)
                redacted, ents, tok_map = redact_text(
                    content,
                    salt=req_salt,
                    existing_map=canonical_map,
                )
                msg_dict["content"] = redacted
                all_entities.extend(ents)
                combined_token_map.update(tok_map)
            elif isinstance(content, list):
                new_parts: list[dict[str, Any]] = []
                for part in content:
                    if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str):
                        raw_part = part["text"]
                        inj = scan_text(
                            raw_part,
                            source=scan_source,
                            block_threshold=cfg.injection_block_threshold,
                        )
                        max_risk = max(max_risk, inj.risk_score)
                        if inj.blocked:
                            blocked_rules.extend(r for r in inj.matched_rules if r not in blocked_rules)
                        redacted, ents, tok_map = redact_text(
                            raw_part,
                            salt=req_salt,
                            existing_map=canonical_map,
                        )
                        new_parts.append({**part, "text": redacted})
                        all_entities.extend(ents)
                        combined_token_map.update(tok_map)
                    else:
                        new_parts.append(part)
                msg_dict["content"] = new_parts

            scrubbed_messages.append(msg_dict)

        entity_counts = _entity_counts(all_entities)

        if blocked_rules:
            latency_ms = round((time.perf_counter() - t0) * 1000, 3)
            await audit.record(
                tenant_id=tenant_id,
                request_id=request_id,
                endpoint="/v1/chat/completions",
                entity_counts=entity_counts,
                injection_blocked=True,
                risk_score=max_risk,
                provider=provider.name,
                latency_ms=latency_ms,
                action="blocked",
            )
            return JSONResponse(
                status_code=400,
                content={
                    "error": {
                        "type": "prompt_injection_blocked",
                        "message": "Request blocked due to detected prompt injection.",
                        "matched_rules": blocked_rules,
                    }
                },
                headers={"X-Request-Id": request_id},
            )

        if combined_token_map:
            await vault.store_mapping(tenant_id, request_id, combined_token_map)

        upstream_payload: dict[str, Any] = {
            "model": body.model,
            "messages": scrubbed_messages,
            "temperature": body.temperature,
            "max_tokens": body.max_tokens,
        }

        if not body.stream:
            try:
                completion = await provider.chat_completion(upstream_payload)
            except ProviderError as exc:
                return JSONResponse(
                    status_code=exc.status_code,
                    content={"error": {"type": "provider_error", "message": str(exc)}},
                )

            if rehydrate and combined_token_map:
                for choice in completion.get("choices", []):
                    message = choice.get("message")
                    if isinstance(message, dict) and isinstance(message.get("content"), str):
                        message["content"] = await _rehydrate_text(
                            message["content"],
                            vault=vault,
                            tenant_id=tenant_id,
                            request_id=request_id,
                        )

            latency_ms = round((time.perf_counter() - t0) * 1000, 3)
            await audit.record(
                tenant_id=tenant_id,
                request_id=request_id,
                endpoint="/v1/chat/completions",
                entity_counts=entity_counts,
                injection_blocked=False,
                risk_score=max_risk,
                provider=provider.name,
                latency_ms=latency_ms,
                action="forwarded",
            )
            return JSONResponse(
                content=completion,
                headers={
                    "X-Request-Id": request_id,
                    "X-DPDP-Redacted-Count": str(len(all_entities)),
                },
            )

        # Streaming SSE path with split-token boundary buffering.
        async def _resolver(token: str) -> str | None:
            return await vault.get_value(tenant_id, request_id, token)

        async def _sse_generator() -> AsyncIterator[str]:
            buf = TokenStreamBuffer(rehydrate=rehydrate)
            last_meta: dict[str, Any] = {
                "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
                "object": "chat.completion.chunk",
                "created": int(time.time()),
                "model": body.model or "dpdp-gateway",
            }
            try:
                async for line in provider.chat_completion_stream(upstream_payload):
                    if not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        flushed = await buf.flush_async(_resolver if rehydrate else None)
                        if flushed:
                            flush_chunk = {
                                **last_meta,
                                "choices": [
                                    {
                                        "index": 0,
                                        "delta": {"content": flushed},
                                        "finish_reason": None,
                                    }
                                ],
                            }
                            yield f"data: {json.dumps(flush_chunk)}\n\n"
                        yield "data: [DONE]\n\n"
                        return

                    try:
                        chunk_obj = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue

                    last_meta = {
                        "id": chunk_obj.get("id", last_meta["id"]),
                        "object": chunk_obj.get("object", "chat.completion.chunk"),
                        "created": chunk_obj.get("created", last_meta["created"]),
                        "model": chunk_obj.get("model", last_meta["model"]),
                    }

                    choices = chunk_obj.get("choices") or []
                    if not choices:
                        yield f"data: {json.dumps(chunk_obj)}\n\n"
                        continue

                    choice = choices[0]
                    delta = choice.get("delta") or {}
                    finish_reason = choice.get("finish_reason")
                    content_piece = delta.get("content")

                    if isinstance(content_piece, str):
                        safe_out = await buf.feed_async(
                            content_piece,
                            _resolver if rehydrate else None,
                        )
                        if safe_out:
                            out_chunk = {
                                **chunk_obj,
                                "choices": [
                                    {
                                        **choice,
                                        "delta": {**delta, "content": safe_out},
                                    }
                                ],
                            }
                            yield f"data: {json.dumps(out_chunk)}\n\n"
                        elif finish_reason is not None:
                            flushed = await buf.flush_async(_resolver if rehydrate else None)
                            new_delta = {k: v for k, v in delta.items() if k != "content"}
                            if flushed:
                                new_delta["content"] = flushed
                            out_chunk = {
                                **chunk_obj,
                                "choices": [{**choice, "delta": new_delta}],
                            }
                            yield f"data: {json.dumps(out_chunk)}\n\n"
                    else:
                        if finish_reason is not None:
                            flushed = await buf.flush_async(_resolver if rehydrate else None)
                            if flushed:
                                flush_chunk = {
                                    **last_meta,
                                    "choices": [
                                        {
                                            "index": choice.get("index", 0),
                                            "delta": {"content": flushed},
                                            "finish_reason": None,
                                        }
                                    ],
                                }
                                yield f"data: {json.dumps(flush_chunk)}\n\n"
                        yield f"data: {json.dumps(chunk_obj)}\n\n"

                # Upstream ended without [DONE]
                flushed = await buf.flush_async(_resolver if rehydrate else None)
                if flushed:
                    flush_chunk = {
                        **last_meta,
                        "choices": [
                            {"index": 0, "delta": {"content": flushed}, "finish_reason": None}
                        ],
                    }
                    yield f"data: {json.dumps(flush_chunk)}\n\n"
                yield "data: [DONE]\n\n"
            except ProviderError as exc:
                err_payload = {"error": {"type": "provider_error", "message": str(exc)}}
                yield f"data: {json.dumps(err_payload)}\n\n"

        latency_ms = round((time.perf_counter() - t0) * 1000, 3)
        await audit.record(
            tenant_id=tenant_id,
            request_id=request_id,
            endpoint="/v1/chat/completions",
            entity_counts=entity_counts,
            injection_blocked=False,
            risk_score=max_risk,
            provider=provider.name,
            latency_ms=latency_ms,
            action="forwarded",
        )

        return StreamingResponse(
            _sse_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
                "X-Request-Id": request_id,
                "X-DPDP-Redacted-Count": str(len(all_entities)),
            },
        )

    @app.post("/v1/vision/ocr", response_model=VisionOCRResponse)
    async def vision_ocr(
        request: Request,
        file: UploadFile = File(...),
        redact: bool = Form(default=True),
        language: str = Form(default="en-IN"),
        x_tenant_id: str | None = Header(default=None),
        x_request_id: str | None = Header(default=None),
        x_provider: str | None = Header(default=None),
    ) -> VisionOCRResponse:
        t0 = time.perf_counter()
        tenant_id = x_tenant_id or cfg.default_tenant_id
        request_id = _new_request_id(x_request_id)

        filename = file.filename or "upload.png"
        content_type = (file.content_type or "").lower()
        if content_type not in _ALLOWED_OCR_TYPES and not filename.lower().endswith(_ALLOWED_OCR_EXTS):
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type: {content_type or filename}. Allowed: PNG, JPG, WEBP, PDF.",
            )

        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
        if len(file_bytes) > cfg.ocr_max_file_bytes:
            raise HTTPException(status_code=413, detail="Uploaded file exceeds max allowed size")

        try:
            vision = _resolve_vision_provider(cfg, request.app.state.http_client, x_provider)
            raw_text = await vision.extract_text(
                file_bytes,
                filename=filename,
                content_type=content_type or "application/octet-stream",
                language=language,
            )
        except ProviderError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        redacted_text, entities, token_map = redact_text(raw_text)
        inj = scan_text(
            raw_text,
            source="document",
            block_threshold=cfg.injection_block_threshold,
        )

        if redact and token_map:
            vault: BaseVault = request.app.state.vault
            await vault.store_mapping(tenant_id, request_id, token_map)

        latency_ms = round((time.perf_counter() - t0) * 1000, 3)
        audit: AuditStore = request.app.state.audit
        await audit.record(
            tenant_id=tenant_id,
            request_id=request_id,
            endpoint="/v1/vision/ocr",
            entity_counts=_entity_counts(entities),
            injection_blocked=inj.blocked,
            risk_score=inj.risk_score,
            provider=vision.name,
            latency_ms=latency_ms,
            action="blocked" if inj.blocked else "redacted",
        )

        return VisionOCRResponse(
            request_id=request_id,
            raw_preview=None,
            extracted_text=redacted_text if redact else raw_text,
            redacted_text=redacted_text,
            entities=entities,
            injection=to_summary(inj),
            provider=vision.name,  # type: ignore[arg-type]
            latency_ms=latency_ms,
        )

    @app.get("/v1/audit", response_model=AuditResponse)
    async def audit_endpoint(
        request: Request,
        tenant_id: str | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=500),
        x_tenant_id: str | None = Header(default=None),
    ) -> AuditResponse:
        if x_tenant_id and tenant_id and x_tenant_id.strip() != tenant_id.strip():
            raise HTTPException(
                status_code=403,
                detail="X-Tenant-Id header does not match tenant_id query parameter",
            )
        effective_tenant = (tenant_id or x_tenant_id or "").strip() or None
        audit: AuditStore = request.app.state.audit
        events = await audit.list_events(tenant_id=effective_tenant, limit=limit)
        return AuditResponse(events=events)

    return app


app = create_app()
