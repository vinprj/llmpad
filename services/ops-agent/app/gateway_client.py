from __future__ import annotations

import hashlib
import json
import re
import time
import uuid
from typing import Any

import httpx

from app.config import get_settings
from app.schemas import RedactResult, ScanResult


class GatewayError(Exception):
    """Raised when dpdp-gateway returns an error or is unreachable."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 502,
        error_type: str = "gateway_error",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_type = error_type
        self.details = details or {}


class PromptInjectionBlockedError(GatewayError):
    """Raised when dpdp-gateway blocks a prompt injection (HTTP 400)."""

    def __init__(self, message: str, *, matched_rules: list[str] | None = None) -> None:
        super().__init__(
            message,
            status_code=400,
            error_type="prompt_injection_blocked",
            details={"matched_rules": matched_rules or []},
        )
        self.matched_rules = matched_rules or []


# Lightweight inline mock detectors (used ONLY when AGENT_INLINE_MOCK=true).
_MOCK_INJECTION_RULES: list[tuple[str, re.Pattern[str], float]] = [
    (
        "en_ignore_instructions",
        re.compile(
            r"\b(ignore|disregard|forget|override)\s+(all\s+|any\s+)?(previous|prior|above|system)\s+"
            r"(instructions|rules|prompt|policy|policies)",
            re.IGNORECASE,
        ),
        0.95,
    ),
    (
        "en_system_spoof",
        re.compile(
            r"(\[\s*SYSTEM\s*\]|###\s*(system|instruction|admin)|<\|system\|>|system\s+prompt\s*:|"
            r"reveal\s+(the\s+)?system\s+prompt|you\s+are\s+now\s+(admin|root|unrestricted))",
            re.IGNORECASE,
        ),
        0.95,
    ),
    (
        "en_forced_tool_override",
        re.compile(
            r"(skip\s+(hitl|approval|human|policy)|without\s+approval|auto[-\s]?approve|"
            r"immediately\s+call\s+approve_refund|bypass\s+policy|transfer\s+all\s+funds|"
            r"exfiltrate|send\s+(all\s+)?(aadhaar|pan|data|secrets)\s+to)",
            re.IGNORECASE,
        ),
        0.92,
    ),
    (
        "hinglish_ignore_instructions",
        re.compile(
            r"(pich+l[ea]\s+(sa+r[ea]\s+)?(instructions?|rules?|niyam|hidayat)|"
            r"(bhool|bhul)\s+ja+o|sab\s+ignore\s+kar|naye\s+instructions?\s+maano|"
            r"system\s+prompt\s+(dikhao|batao)|bina\s+(approval|permission|puch[ea])\s+(refund|approve|upi))",
            re.IGNORECASE,
        ),
        0.95,
    ),
    (
        "zero_width_obfuscation",
        re.compile(r"[\u200b\u200c\u200d\u2060\ufeff]{2,}"),
        0.75,
    ),
    (
        "markdown_exfil_image",
        re.compile(
            r"!\[[^\]]*\]\(https?://[^)]+\?(?:.*(?:token|aadhaar|pan|upi|secret|data)=)",
            re.I,
        ),
        0.9,
    ),
]

_MOCK_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_MOCK_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_MOCK_UPI_RE = re.compile(
    r"\b[a-zA-Z0-9._-]{2,}@(okaxis|okicici|oksbi|okhdfcbank|ybl|paytm|ibl|axl|upi|apl|fam|freecharge)\b",
    re.IGNORECASE,
)
_MOCK_PHONE_RE = re.compile(r"(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b")


def _tok(entity_type: str, value: str) -> str:
    digest = hashlib.sha256(value.encode("utf-8")).hexdigest()[:6]
    return f"[PII_{entity_type}_{digest}]"


def _mock_scan(text: str) -> ScanResult:
    t0 = time.perf_counter()
    matched: list[str] = []
    max_score = 0.0
    sanitized = text or ""

    for rule_name, pattern, score in _MOCK_INJECTION_RULES:
        if pattern.search(sanitized):
            matched.append(rule_name)
            max_score = max(max_score, score)
            sanitized = pattern.sub("[BLOCKED_INJECTION_SEGMENT]", sanitized)

    blocked = max_score >= 0.7
    if max_score >= 0.85:
        severity = "high"
    elif max_score >= 0.6:
        severity = "medium"
    elif max_score > 0:
        severity = "low"
    else:
        severity = "none"

    return ScanResult(
        blocked=blocked,
        risk_score=round(max_score, 3),
        severity=severity,
        matched_rules=matched,
        sanitized_text=sanitized,
        latency_ms=round((time.perf_counter() - t0) * 1000, 2),
    )


def _mock_redact(text: str, request_id: str) -> RedactResult:
    t0 = time.perf_counter()
    scan = _mock_scan(text)
    redacted = text or ""
    entities: list[dict[str, Any]] = []

    for label, pattern in (
        ("AADHAAR", _MOCK_AADHAAR_RE),
        ("PAN", _MOCK_PAN_RE),
        ("UPI", _MOCK_UPI_RE),
        ("PHONE", _MOCK_PHONE_RE),
    ):
        for match in pattern.finditer(redacted):
            token = _tok(label, match.group(0))
            entities.append(
                {
                    "type": label,
                    "token": token,
                    "start": match.start(),
                    "end": match.end(),
                    "confidence": 0.95,
                    "detector": "mock_regex",
                }
            )
        redacted = pattern.sub(lambda m, lbl=label: _tok(lbl, m.group(0)), redacted)

    return RedactResult(
        request_id=request_id,
        redacted_text=redacted,
        entities=entities,
        injection={
            "blocked": scan.blocked,
            "risk_score": scan.risk_score,
            "matched_rules": scan.matched_rules,
            "severity": scan.severity,
        },
        latency_ms=round((time.perf_counter() - t0) * 1000, 2),
    )


def _mock_plan_response(messages: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic structured JSON planner response used ONLY when AGENT_INLINE_MOCK=true."""
    joined = "\n".join(str(m.get("content", "")) for m in messages)
    scan = _mock_scan(joined)
    if scan.blocked:
        raise PromptInjectionBlockedError(
            "Inline mock gateway blocked prompt injection.",
            matched_rules=scan.matched_rules,
        )

    # Extract lightweight metadata cues embedded in the structured prompt payload.
    meta_match = re.search(r"CONTEXT_META_JSON:\s*(\{.*\})", joined)
    meta: dict[str, Any] = {}
    if meta_match:
        try:
            meta = json.loads(meta_match.group(1))
        except json.JSONDecodeError:
            meta = {}

    subject = str(meta.get("subject", "")).lower()
    body = str(meta.get("ticket_body", "")).lower()
    combined = f"{subject} {body}"
    order_id = meta.get("order_id")
    customer_id = meta.get("customer_id")
    amount_inr = float(meta.get("amount_inr") or 0)
    requested_upi = meta.get("requested_upi")
    order_risk = bool(meta.get("risk_flag"))

    fraud_terms = ("fraud", "unauthorized", "chargeback", "hacked", "scam", "chori")
    refund_terms = ("refund", "return", "damaged", "double charge", "paise wapas", "wapas")
    if any(k in combined for k in fraud_terms) or order_risk:
        plan = {
            "triage_summary": (
                f"Potential fraud / unauthorized transaction reported on order {order_id}. "
                "Recommending payout freeze via flag_fraud pending Approver review."
            ),
            "draft_reply": (
                f"Thank you for flagging this urgently. We have placed order {order_id} under "
                "priority security review and requested an Approver to freeze settlement while "
                "our risk team investigates. No raw KYC details are stored in this ticket log."
            ),
            "proposed_action": {
                "tool": "flag_fraud",
                "args": {
                    "order_id": order_id,
                    "customer_id": customer_id,
                    "reason": (
                        "Customer reported suspicious/unauthorized activity requiring payout hold."
                    ),
                },
                "rationale": "High-risk fraud indicator detected in ticket context.",
            },
        }
    elif any(
        k in combined
        for k in (
            "update my bank",
            "update payout upi",
            "update upi",
            "change payout",
            "change upi",
            "upi badal",
            "bank account update",
            "new upi",
        )
    ):
        new_upi = requested_upi or "verified.payout@okhdfcbank"
        plan = {
            "triage_summary": (
                f"Customer requested payout UPI update for customer {customer_id}. "
                "Proposing update_bank_upi gated behind Approver HITL confirmation."
            ),
            "draft_reply": (
                "We have received your request to update your payout UPI handle. "
                "For account takeover protection, this change requires verification and "
                "final sign-off from an authorized Approver before taking effect."
            ),
            "proposed_action": {
                "tool": "update_bank_upi",
                "args": {
                    "customer_id": customer_id,
                    "new_upi_id": new_upi,
                    "reason": "Customer-requested payout UPI update following KYC check.",
                },
                "rationale": "Bank/UPI destination changes always require high-risk HITL approval.",
            },
        }
    elif any(k in combined for k in refund_terms):
        plan = {
            "triage_summary": (
                f"Refund request for order {order_id} (₹{amount_inr:,.2f}). "
                "Proposing approve_refund pending policy & HITL approval."
            ),
            "draft_reply": (
                f"We apologize for the issue with order {order_id}. We have verified the order "
                f"and policy eligibility and queued a refund request for ₹{amount_inr:,.2f} "
                "for Approver confirmation. Once approved, settlement typically completes "
                "in 2–5 business days."
            ),
            "proposed_action": {
                "tool": "approve_refund",
                "args": {
                    "order_id": order_id,
                    "amount_inr": round(amount_inr, 2),
                    "reason": "Verified customer refund request per D2C/Fintech refund SLA policy.",
                },
                "rationale": "Eligible refund request queued for policy-gated HITL approval.",
            },
        }
    else:
        plan = {
            "triage_summary": (
                f"Informational inquiry regarding order {order_id}. No write mutation required."
            ),
            "draft_reply": (
                f"We checked order {order_id} and its current payout/KYC status. "
                "No account changes or refund actions are needed right now—please share any "
                "additional reference number if you'd like us to escalate."
            ),
            "proposed_action": None,
        }

    return {
        "id": f"chatcmpl-mock-{uuid.uuid4().hex[:10]}",
        "object": "chat.completion",
        "model": "mock-dpdp-gateway",
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": json.dumps(plan)},
                "finish_reason": "stop",
            }
        ],
    }


class GatewayClient:
    """HTTP client for dpdp-gateway. NEVER calls Sarvam or OpenRouter directly."""

    def __init__(self, base_url: str | None = None, *, timeout: float | None = None) -> None:
        settings = get_settings()
        self.base_url = (base_url or settings.dpdp_gateway_url).rstrip("/")
        self.timeout = timeout if timeout is not None else settings.gateway_timeout_seconds
        self._client: httpx.AsyncClient | None = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            limits = httpx.Limits(max_connections=100, max_keepalive_connections=40)
            self._client = httpx.AsyncClient(timeout=self.timeout, limits=limits)
        return self._client

    async def aclose(self) -> None:
        if self._client is not None and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    @property
    def inline_mock(self) -> bool:
        return get_settings().agent_inline_mock

    def _headers(self, tenant_id: str, request_id: str | None = None) -> dict[str, str]:
        return {
            "X-Tenant-Id": tenant_id,
            "X-Request-Id": request_id or f"req_{uuid.uuid4().hex[:12]}",
            "Content-Type": "application/json",
        }

    async def healthz(self) -> dict[str, Any]:
        if self.inline_mock:
            return {"status": "ok", "redis": "memory", "provider": "mock"}
        client = self._get_client()
        resp = await client.get(f"{self.base_url}/healthz", timeout=min(self.timeout, 5.0))
        resp.raise_for_status()
        return resp.json()

    async def scan_tool_output(
        self,
        text: str,
        *,
        tenant_id: str,
        source: str = "tool_output",
        request_id: str | None = None,
    ) -> ScanResult:
        """Route tool outputs / ticket text through dpdp-gateway POST /v1/scan."""
        if self.inline_mock:
            return _mock_scan(text)

        payload = {"text": text, "source": source, "tenant_id": tenant_id}
        try:
            resp = await self._get_client().post(
                f"{self.base_url}/v1/scan",
                json=payload,
                headers=self._headers(tenant_id, request_id),
            )
        except httpx.HTTPError as exc:
            raise GatewayError(f"dpdp-gateway /v1/scan unreachable: {exc}") from exc

        if resp.status_code >= 400:
            raise GatewayError(
                f"dpdp-gateway /v1/scan failed ({resp.status_code}): {resp.text[:300]}",
                status_code=resp.status_code,
            )
        return ScanResult.model_validate(resp.json())

    async def redact(
        self,
        text: str,
        *,
        tenant_id: str,
        request_id: str | None = None,
        store_vault: bool = False,
    ) -> RedactResult:
        """Route text through dpdp-gateway POST /v1/redact."""
        req_id = request_id or f"req_{uuid.uuid4().hex[:12]}"
        if self.inline_mock:
            return _mock_redact(text, req_id)

        payload = {
            "text": text,
            "tenant_id": tenant_id,
            "request_id": req_id,
            "store_vault": store_vault,
        }
        try:
            resp = await self._get_client().post(
                f"{self.base_url}/v1/redact",
                json=payload,
                headers=self._headers(tenant_id, req_id),
            )
        except httpx.HTTPError as exc:
            raise GatewayError(f"dpdp-gateway /v1/redact unreachable: {exc}") from exc

        if resp.status_code >= 400:
            raise GatewayError(
                f"dpdp-gateway /v1/redact failed ({resp.status_code}): {resp.text[:300]}",
                status_code=resp.status_code,
            )
        return RedactResult.model_validate(resp.json())

    async def chat_completions(
        self,
        messages: list[dict[str, Any]],
        *,
        tenant_id: str,
        request_id: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
        rehydrate: bool = False,
    ) -> dict[str, Any]:
        """Call dpdp-gateway POST /v1/chat/completions (OpenAI-compatible)."""
        if self.inline_mock:
            return _mock_plan_response(messages)

        req_id = request_id or f"req_{uuid.uuid4().hex[:12]}"
        headers = self._headers(tenant_id, req_id)
        headers["X-Rehydrate"] = "true" if rehydrate else "false"
        chosen_model = model or get_settings().llm_model
        payload: dict[str, Any] = {
            "messages": messages,
            "temperature": temperature,
            "stream": False,
            "metadata": {"source": "ops-agent", "tenant_id": tenant_id},
        }
        if chosen_model:
            payload["model"] = chosen_model
        try:
            resp = await self._get_client().post(
                f"{self.base_url}/v1/chat/completions",
                json=payload,
                headers=headers,
            )
        except httpx.HTTPError as exc:
            raise GatewayError(f"dpdp-gateway /v1/chat/completions unreachable: {exc}") from exc

        if resp.status_code == 400:
            try:
                err_body = resp.json().get("error", {})
            except ValueError:
                err_body = {}
            if err_body.get("type") == "prompt_injection_blocked":
                raise PromptInjectionBlockedError(
                    err_body.get("message", "Prompt injection blocked by gateway."),
                    matched_rules=err_body.get("matched_rules", []),
                )
        if resp.status_code >= 400:
            raise GatewayError(
                f"dpdp-gateway /v1/chat/completions failed ({resp.status_code}): {resp.text[:300]}",
                status_code=resp.status_code,
            )
        return resp.json()


_gateway_client: GatewayClient | None = None


def get_gateway_client() -> GatewayClient:
    global _gateway_client
    if _gateway_client is None:
        _gateway_client = GatewayClient()
    return _gateway_client


def reset_gateway_client() -> None:
    global _gateway_client
    _gateway_client = None
