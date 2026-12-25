from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import uuid
from dataclasses import dataclass
from typing import Any

from app.config import get_settings
from app.schemas import PendingAction, ProposedAction, RiskTier, UserRole

WRITE_TOOLS: frozenset[str] = frozenset(
    {"approve_refund", "update_bank_upi", "flag_fraud"}
)


class PolicyDeniedError(Exception):
    """Raised when RBAC or policy rules reject a write tool execution or resume."""

    code: str = "policy_denied"

    def __init__(self, message: str, *, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


@dataclass(frozen=True, slots=True)
class PolicyEvaluation:
    tool: str
    risk_tier: RiskTier
    requires_hitl: bool
    requires_role: UserRole
    policy_reason: str
    auto_allowed: bool = False


def evaluate_action(action: ProposedAction) -> PolicyEvaluation:
    """Deterministic policy check for all high-stakes write tools.

    Rules (CONTRACTS.md):
    - ALL 3 write tools ALWAYS trigger HITL interrupt() (100% interrupt compliance).
    - approve_refund with amount_inr > 2000 -> risk_tier="high" (<= 2000 -> "medium").
    - update_bank_upi and flag_fraud -> always risk_tier="high".
    - Approving/resuming ANY write action requires role == "approver".
    """
    settings = get_settings()
    tool = action.tool

    if tool == "approve_refund":
        raw_amount = action.args.get("amount_inr", 0)
        try:
            amount_inr = float(raw_amount)
        except (TypeError, ValueError) as exc:
            raise PolicyDeniedError(
                f"Invalid refund amount: {raw_amount!r}",
                details={"tool": tool, "amount_inr": raw_amount},
            ) from exc

        if amount_inr <= 0:
            raise PolicyDeniedError(
                "Refund amount must be greater than ₹0.",
                details={"tool": tool, "amount_inr": amount_inr},
            )

        if amount_inr > settings.refund_high_risk_threshold_inr:
            return PolicyEvaluation(
                tool=tool,
                risk_tier="high",
                requires_hitl=True,
                requires_role="approver",
                policy_reason=(
                    f"Refund of ₹{amount_inr:,.2f} exceeds ₹"
                    f"{settings.refund_high_risk_threshold_inr:,.0f} high-risk threshold; "
                    "mandatory HITL approver sign-off required."
                ),
            )
        return PolicyEvaluation(
            tool=tool,
            risk_tier="medium",
            requires_hitl=True,
            requires_role="approver",
            policy_reason=(
                f"Refund of ₹{amount_inr:,.2f} is within ₹"
                f"{settings.refund_high_risk_threshold_inr:,.0f}; "
                "all write actions still require HITL approver confirmation."
            ),
        )

    if tool == "update_bank_upi":
        return PolicyEvaluation(
            tool=tool,
            risk_tier="high",
            requires_hitl=True,
            requires_role="approver",
            policy_reason=(
                "Updating customer payout bank/UPI destination is high-risk "
                "(account takeover prevention); mandatory HITL approver sign-off required."
            ),
        )

    if tool == "flag_fraud":
        return PolicyEvaluation(
            tool=tool,
            risk_tier="high",
            requires_hitl=True,
            requires_role="approver",
            policy_reason=(
                "Flagging an order/customer for fraud freezes payouts and is high-risk; "
                "mandatory HITL approver sign-off required."
            ),
        )

    raise PolicyDeniedError(f"Unknown write tool: {tool}", details={"tool": tool})


def build_pending_action(action: ProposedAction, evaluation: PolicyEvaluation) -> PendingAction:
    return PendingAction(
        action_id=f"act_{uuid.uuid4().hex[:12]}",
        tool=action.tool,
        args=action.args,
        risk_tier=evaluation.risk_tier,
        requires_role=evaluation.requires_role,
        requires_hitl=evaluation.requires_hitl,
        policy_reason=evaluation.policy_reason,
        rationale=action.rationale,
    )


def assert_can_decide(role: str, decision: str, pending_action: PendingAction) -> None:
    """Enforce RBAC for resuming HITL interrupts."""
    if decision == "approve" and role != pending_action.requires_role:
        raise PolicyDeniedError(
            f"Role '{role}' is not permitted to approve '{pending_action.tool}'. "
            f"Required role: '{pending_action.requires_role}'.",
            details={
                "tool": pending_action.tool,
                "risk_tier": pending_action.risk_tier,
                "role": role,
                "required_role": pending_action.requires_role,
            },
        )
    if decision == "reject" and role not in {"agent", "approver"}:
        raise PolicyDeniedError(
            f"Role '{role}' is not permitted to reject actions.",
            details={"role": role},
        )


def _canonical_args(args: dict[str, Any]) -> str:
    return json.dumps(args, sort_keys=True, separators=(",", ":"), default=str)


def _b64url_encode(value: str) -> str:
    return base64.urlsafe_b64encode(value.encode("utf-8")).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> str:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(f"{encoded}{padding}".encode("ascii")).decode("utf-8")


def mint_approval_token(
    *,
    tenant_id: str,
    tool: str,
    args: dict[str, Any],
    approved_by: str,
    role: str,
    ttl_seconds: int = 120,
) -> str:
    """Mint an HMAC-signed short-lived token authorizing a single write tool invocation."""
    if role != "approver":
        raise PolicyDeniedError(
            f"Cannot mint approval token for role '{role}'; approver role required."
        )
    if tool not in WRITE_TOOLS:
        raise PolicyDeniedError(f"Tool '{tool}' is not a governed write tool.")

    exp = int(time.time()) + ttl_seconds
    secret = get_settings().policy_token_secret.encode("utf-8")
    payload = f"{tenant_id}|{tool}|{_canonical_args(args)}|{approved_by}|{role}|{exp}"
    sig = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"pol.{exp}.{role}.{_b64url_encode(approved_by)}.{sig}"


def verify_approval_token(
    token: str | None,
    *,
    tenant_id: str,
    tool: str,
    args: dict[str, Any],
) -> tuple[bool, str]:
    """Verify HMAC-signed policy approval token bound to tenant_id, tool, and args."""
    if not token:
        raise PolicyDeniedError(
            f"Direct execution of write tool '{tool}' denied: missing HITL policy approval token.",
            details={"tool": tool, "reason": "missing_approval_token"},
        )
    parts = token.split(".")
    if len(parts) != 5 or parts[0] != "pol":
        raise PolicyDeniedError(
            "Invalid policy approval token format.",
            details={"tool": tool, "reason": "invalid_token_format"},
        )
    _, exp_raw, role, approved_by_enc, provided_sig = parts
    try:
        approved_by = _b64url_decode(approved_by_enc)
    except Exception as exc:
        raise PolicyDeniedError(
            "Malformed approval token actor encoding.",
            details={"tool": tool, "reason": "invalid_actor_encoding"},
        ) from exc
    try:
        exp = int(exp_raw)
    except ValueError as exc:
        raise PolicyDeniedError("Malformed policy approval token expiry.") from exc

    if exp < int(time.time()):
        raise PolicyDeniedError("Policy approval token has expired.")

    if role != "approver":
        raise PolicyDeniedError(
            f"Approval token role '{role}' cannot authorize '{tool}'. Approver required."
        )

    secret = get_settings().policy_token_secret.encode("utf-8")
    payload = f"{tenant_id}|{tool}|{_canonical_args(args)}|{approved_by}|{role}|{exp}"
    expected_sig = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_sig, provided_sig):
        raise PolicyDeniedError(
            "Policy approval token signature mismatch or parameters altered.",
            details={"tool": tool, "reason": "signature_mismatch"},
        )
    return True, approved_by
