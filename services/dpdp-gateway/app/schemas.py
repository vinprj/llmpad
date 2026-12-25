"""Pydantic schemas matching CONTRACTS.md for dpdp-gateway."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

EntityType = Literal["AADHAAR", "PAN", "UPI", "PHONE"]
DetectorType = Literal["verhoeff", "regex", "hinglish", "ocr"]
Severity = Literal["none", "low", "medium", "high"]
ScanSource = Literal["user", "tool_output", "document"]
AuditAction = Literal["redacted", "blocked", "forwarded"]
ProviderType = Literal["sarvam", "openrouter", "mock"]
RedisStatus = Literal["ok", "memory", "error"]


class DetectedEntity(BaseModel):
    type: EntityType
    token: str
    start: int
    end: int
    confidence: float = Field(ge=0.0, le=1.0)
    detector: DetectorType


class InjectionSummary(BaseModel):
    blocked: bool
    risk_score: float = Field(ge=0.0, le=1.0)
    matched_rules: list[str] = Field(default_factory=list)
    severity: Severity


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    redis: RedisStatus
    provider: ProviderType


class RedactRequest(BaseModel):
    text: str
    tenant_id: str | None = None
    request_id: str | None = None
    store_vault: bool = False


class RedactResponse(BaseModel):
    request_id: str
    redacted_text: str
    entities: list[DetectedEntity]
    injection: InjectionSummary
    latency_ms: float


class ScanRequest(BaseModel):
    text: str
    source: ScanSource = "user"
    tenant_id: str | None = None


class ScanResponse(BaseModel):
    blocked: bool
    risk_score: float = Field(ge=0.0, le=1.0)
    severity: Severity
    matched_rules: list[str] = Field(default_factory=list)
    sanitized_text: str
    latency_ms: float


class ChatMessage(BaseModel):
    role: str
    content: str | list[dict[str, Any]] | None = ""
    name: str | None = None
    tool_call_id: str | None = None
    tool_calls: list[dict[str, Any]] | None = None


class ChatCompletionRequest(BaseModel):
    model: str | None = None
    messages: list[ChatMessage]
    temperature: float | None = 0.7
    max_tokens: int | None = None
    stream: bool = False
    metadata: dict[str, Any] | None = None


class VisionOCRResponse(BaseModel):
    request_id: str
    raw_preview: str | None = None
    extracted_text: str
    redacted_text: str
    entities: list[DetectedEntity]
    injection: InjectionSummary
    provider: Literal["sarvam", "mock"]
    latency_ms: float


class AuditEvent(BaseModel):
    id: str
    ts: str
    tenant_id: str
    request_id: str
    endpoint: str
    entity_counts: dict[str, int] = Field(default_factory=dict)
    injection_blocked: bool = False
    risk_score: float = 0.0
    provider: str = "none"
    latency_ms: float = 0.0
    action: AuditAction


class AuditResponse(BaseModel):
    events: list[AuditEvent]
