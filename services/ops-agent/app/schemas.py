from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

UserRole = Literal["agent", "approver"]
RiskTier = Literal["low", "medium", "high"]
RunStatus = Literal["running", "interrupted", "completed", "blocked", "rejected", "error"]
WriteToolName = Literal["approve_refund", "update_bank_upi", "flag_fraud"]
Decision = Literal["approve", "reject"]


class RequestContext(BaseModel):
    tenant_id: str
    tenant_id_explicit: bool = False
    user_id: str = "demo-user"
    role: UserRole = "agent"
    request_id: str


class ProposedAction(BaseModel):
    tool: WriteToolName
    args: dict[str, Any] = Field(default_factory=dict)
    rationale: str = ""


class PendingAction(BaseModel):
    action_id: str
    tool: WriteToolName
    args: dict[str, Any] = Field(default_factory=dict)
    risk_tier: RiskTier
    requires_role: UserRole = "approver"
    requires_hitl: bool = True
    policy_reason: str
    rationale: str = ""


class TraceEvent(BaseModel):
    step: str
    ts: str
    status: Literal["ok", "blocked", "interrupted", "denied", "skipped", "error"] = "ok"
    summary: str
    data: dict[str, Any] = Field(default_factory=dict)


class ScanResult(BaseModel):
    blocked: bool = False
    risk_score: float = 0.0
    severity: Literal["none", "low", "medium", "high"] = "none"
    matched_rules: list[str] = Field(default_factory=list)
    sanitized_text: str = ""
    latency_ms: float = 0.0


class RedactResult(BaseModel):
    request_id: str
    redacted_text: str
    entities: list[dict[str, Any]] = Field(default_factory=list)
    injection: dict[str, Any] = Field(default_factory=dict)
    latency_ms: float = 0.0


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"] = "ok"
    gateway: Literal["ok", "error"] = "ok"
    db: Literal["supabase", "sqlite_demo"] = "sqlite_demo"
    mcp: Literal["mounted", "unmounted"] = "mounted"


class CreateRunRequest(BaseModel):
    ticket_id: str
    tenant_id: str | None = None
    user_message: str | None = None


class ResumeRunRequest(BaseModel):
    decision: Decision
    comment: str | None = None
    tenant_id: str | None = None


class RunResponse(BaseModel):
    run_id: str
    tenant_id: str
    ticket_id: str
    status: RunStatus
    risk_tier: RiskTier = "low"
    pending_action: PendingAction | None = None
    trace: list[TraceEvent] = Field(default_factory=list)
    draft_reply: str = ""
    redacted_context: str = ""
    triage_summary: str = ""
    execution_result: dict[str, Any] | None = None
    created_at: str
    updated_at: str
    created_by: str = "demo-user"
    decided_by: str | None = None
    decision: Decision | None = None
    decision_comment: str | None = None
