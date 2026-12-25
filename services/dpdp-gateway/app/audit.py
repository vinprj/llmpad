"""Metadata-only audit log ring buffer (with optional Redis list persistence).

NEVER stores raw PII, prompts, or responses — only counts, flags, timings, and actions.
"""

from __future__ import annotations

import json
import uuid
from collections import deque
from datetime import UTC, datetime
from typing import Any

from redis.asyncio import Redis

from app.schemas import AuditAction, AuditEvent

_AUDIT_REDIS_KEY = "dpdp:audit:events"


class AuditStore:
    def __init__(self, max_events: int = 500, redis_client: Redis[Any] | None = None) -> None:
        self.max_events = max_events
        self._buffer: deque[AuditEvent] = deque(maxlen=max_events)
        self._redis = redis_client

    def record_sync(
        self,
        *,
        tenant_id: str,
        request_id: str,
        endpoint: str,
        entity_counts: dict[str, int],
        injection_blocked: bool,
        risk_score: float,
        provider: str,
        latency_ms: float,
        action: AuditAction,
    ) -> AuditEvent:
        """Create and append a metadata-only AuditEvent to the ring buffer."""
        event = AuditEvent(
            id=f"aud_{uuid.uuid4().hex[:12]}",
            ts=datetime.now(UTC).isoformat(),
            tenant_id=tenant_id,
            request_id=request_id,
            endpoint=endpoint,
            entity_counts={k: int(v) for k, v in entity_counts.items() if int(v) > 0},
            injection_blocked=bool(injection_blocked),
            risk_score=round(float(risk_score), 3),
            provider=provider,
            latency_ms=round(float(latency_ms), 3),
            action=action,
        )
        self._buffer.appendleft(event)
        return event

    async def record(
        self,
        *,
        tenant_id: str,
        request_id: str,
        endpoint: str,
        entity_counts: dict[str, int],
        injection_blocked: bool,
        risk_score: float,
        provider: str,
        latency_ms: float,
        action: AuditAction,
    ) -> AuditEvent:
        event = self.record_sync(
            tenant_id=tenant_id,
            request_id=request_id,
            endpoint=endpoint,
            entity_counts=entity_counts,
            injection_blocked=injection_blocked,
            risk_score=risk_score,
            provider=provider,
            latency_ms=latency_ms,
            action=action,
        )
        if self._redis is not None:
            try:
                pipe = self._redis.pipeline()
                pipe.lpush(_AUDIT_REDIS_KEY, event.model_dump_json())
                pipe.ltrim(_AUDIT_REDIS_KEY, 0, self.max_events - 1)
                await pipe.execute()
            except Exception:
                # Audit persistence must never fail the request path if Redis blips.
                pass
        return event

    async def list_events(self, *, tenant_id: str | None = None, limit: int = 50) -> list[AuditEvent]:
        capped = max(1, min(limit, self.max_events))
        events: list[AuditEvent] = []

        if self._redis is not None:
            try:
                raw_items = await self._redis.lrange(_AUDIT_REDIS_KEY, 0, self.max_events - 1)
                for raw in raw_items:
                    text = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
                    ev = AuditEvent.model_validate(json.loads(text))
                    if tenant_id is None or ev.tenant_id == tenant_id:
                        events.append(ev)
                    if len(events) >= capped:
                        return events
                if events:
                    return events
            except Exception:
                events = []

        for ev in self._buffer:
            if tenant_id is None or ev.tenant_id == tenant_id:
                events.append(ev)
            if len(events) >= capped:
                break
        return events
