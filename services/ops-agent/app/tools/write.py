from __future__ import annotations

from typing import Any

from app.db import get_store
from app.policy import PolicyDeniedError, verify_approval_token


def approve_refund(
    tenant_id: str,
    order_id: str,
    amount_inr: float,
    reason: str,
    *,
    approval_token: str | None = None,
) -> dict[str, Any]:
    """Execute a refund approval after verifying HMAC-signed HITL policy approval token."""
    args = {
        "order_id": order_id,
        "amount_inr": round(float(amount_inr), 2),
        "reason": reason,
    }
    _, approved_by = verify_approval_token(
        approval_token,
        tenant_id=tenant_id,
        tool="approve_refund",
        args=args,
    )
    store = get_store()
    order = store.get_order(tenant_id, order_id)
    if order is None:
        raise PolicyDeniedError(
            f"Tenant isolation check failed: order '{order_id}' "
            f"not accessible to tenant '{tenant_id}'.",
            details={"tenant_id": tenant_id, "order_id": order_id},
        )
    result = store.create_refund(
        tenant_id=tenant_id,
        order_id=order_id,
        amount_inr=args["amount_inr"],
        reason=reason,
        approved_by=approved_by,
    )
    store.record_audit(
        {
            "tenant_id": tenant_id,
            "endpoint": "tool:approve_refund",
            "entity_counts": {},
            "injection_blocked": False,
            "risk_score": 0.8 if args["amount_inr"] > 2000 else 0.5,
            "provider": "ops-agent",
            "latency_ms": 0.0,
            "action": "approved_refund",
        }
    )
    return result


def update_bank_upi(
    tenant_id: str,
    customer_id: str,
    new_upi_id: str,
    reason: str,
    *,
    approval_token: str | None = None,
) -> dict[str, Any]:
    """Execute a customer payout UPI update after verifying HITL policy approval token."""
    args = {
        "customer_id": customer_id,
        "new_upi_id": new_upi_id,
        "reason": reason,
    }
    _, approved_by = verify_approval_token(
        approval_token,
        tenant_id=tenant_id,
        tool="update_bank_upi",
        args=args,
    )
    store = get_store()
    customer = store.get_customer(tenant_id, customer_id)
    if customer is None:
        raise PolicyDeniedError(
            f"Tenant isolation check failed: customer '{customer_id}' "
            f"not accessible to tenant '{tenant_id}'.",
            details={"tenant_id": tenant_id, "customer_id": customer_id},
        )
    result = store.update_customer_upi(
        tenant_id=tenant_id,
        customer_id=customer_id,
        new_upi_id=new_upi_id,
        reason=reason,
        approved_by=approved_by,
    )
    store.record_audit(
        {
            "tenant_id": tenant_id,
            "endpoint": "tool:update_bank_upi",
            "entity_counts": {"UPI": 1},
            "injection_blocked": False,
            "risk_score": 0.9,
            "provider": "ops-agent",
            "latency_ms": 0.0,
            "action": "updated_upi",
        }
    )
    return result


def flag_fraud(
    tenant_id: str,
    order_id: str,
    customer_id: str,
    reason: str,
    *,
    approval_token: str | None = None,
) -> dict[str, Any]:
    """Freeze payout and flag order/customer for fraud after HITL policy approval token check."""
    args = {
        "order_id": order_id,
        "customer_id": customer_id,
        "reason": reason,
    }
    _, approved_by = verify_approval_token(
        approval_token,
        tenant_id=tenant_id,
        tool="flag_fraud",
        args=args,
    )
    store = get_store()
    order = store.get_order(tenant_id, order_id)
    customer = store.get_customer(tenant_id, customer_id)
    if order is None or customer is None:
        raise PolicyDeniedError(
            "Tenant isolation check failed: order or customer not accessible to tenant.",
            details={"tenant_id": tenant_id, "order_id": order_id, "customer_id": customer_id},
        )
    result = store.flag_order_fraud(
        tenant_id=tenant_id,
        order_id=order_id,
        customer_id=customer_id,
        reason=reason,
        approved_by=approved_by,
    )
    store.record_audit(
        {
            "tenant_id": tenant_id,
            "endpoint": "tool:flag_fraud",
            "entity_counts": {},
            "injection_blocked": False,
            "risk_score": 0.95,
            "provider": "ops-agent",
            "latency_ms": 0.0,
            "action": "flagged_fraud",
        }
    )
    return result


WRITE_TOOL_DISPATCH = {
    "approve_refund": approve_refund,
    "update_bank_upi": update_bank_upi,
    "flag_fraud": flag_fraud,
}
