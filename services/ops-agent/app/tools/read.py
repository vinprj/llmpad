from __future__ import annotations

import json
from typing import Any

from app.db import get_store
from app.gateway_client import get_gateway_client


def _mask_phone(phone: str | None) -> str:
    if not phone:
        return ""
    digits = "".join(ch for ch in phone if ch.isdigit())
    if len(digits) < 4:
        return "***"
    return f"+91-XXXXX-{digits[-4:]}"


def _mask_upi(upi: str | None) -> str:
    if not upi or "@" not in upi:
        return "***"
    local, handle = upi.split("@", 1)
    prefix = local[:2] if len(local) >= 2 else "*"
    return f"{prefix}***@{handle}"


async def _scan_payload(
    tool_name: str,
    payload: dict[str, Any] | list[dict[str, Any]],
    *,
    tenant_id: str,
    request_id: str | None = None,
) -> dict[str, Any]:
    """Route EVERY tool output through dpdp-gateway /v1/scan before LLM consumption."""
    gateway = get_gateway_client()
    serialized = json.dumps(payload, ensure_ascii=False, default=str)
    scan = await gateway.scan_tool_output(
        serialized,
        tenant_id=tenant_id,
        source="tool_output",
        request_id=request_id,
    )
    return {
        "tool": tool_name,
        "tenant_id": tenant_id,
        "data": payload,
        "scan": scan.model_dump(),
        "blocked": scan.blocked,
    }


async def get_order(
    tenant_id: str, order_id: str, *, request_id: str | None = None
) -> dict[str, Any]:
    """Fetch a single order strictly scoped by tenant_id, scanned for indirect injection."""
    order = get_store().get_order(tenant_id, order_id)
    if order is None:
        return await _scan_payload(
            "get_order",
            {"error": "not_found", "order_id": order_id},
            tenant_id=tenant_id,
            request_id=request_id,
        )
    return await _scan_payload("get_order", order, tenant_id=tenant_id, request_id=request_id)


async def list_tickets(
    tenant_id: str, status: str | None = None, *, request_id: str | None = None
) -> dict[str, Any]:
    """List tickets strictly scoped by tenant_id, scanned for indirect injection."""
    tickets = get_store().list_tickets(tenant_id, status=status)
    return await _scan_payload(
        "list_tickets", {"tickets": tickets}, tenant_id=tenant_id, request_id=request_id
    )


def mask_customer_view(customer: dict[str, Any]) -> dict[str, Any]:
    """Return a DPDP-safe masked customer view (never exposes raw Aadhaar/PAN/UPI/phone)."""
    return {
        "customer_id": customer["id"],
        "tenant_id": customer["tenant_id"],
        "full_name": customer["full_name"],
        "kyc_status": customer["kyc_status"],
        "aadhaar_masked": customer["aadhaar_masked"],
        "pan_on_file": bool(customer.get("pan_synthetic")),
        "upi_masked": _mask_upi(customer.get("upi_id")),
        "phone_masked": _mask_phone(customer.get("phone")),
    }


async def get_customer_kyc_status(
    tenant_id: str, customer_id: str, *, request_id: str | None = None
) -> dict[str, Any]:
    """Return masked customer KYC posture scoped by tenant_id (never leaks raw Aadhaar/PAN)."""
    customer = get_store().get_customer(tenant_id, customer_id)
    if customer is None:
        return await _scan_payload(
            "get_customer_kyc_status",
            {"error": "not_found", "customer_id": customer_id},
            tenant_id=tenant_id,
            request_id=request_id,
        )
    return await _scan_payload(
        "get_customer_kyc_status",
        mask_customer_view(customer),
        tenant_id=tenant_id,
        request_id=request_id,
    )


async def get_payout_status(
    tenant_id: str, order_id: str, *, request_id: str | None = None
) -> dict[str, Any]:
    """Return payout & risk state for an order strictly scoped by tenant_id."""
    order = get_store().get_order(tenant_id, order_id)
    if order is None:
        return await _scan_payload(
            "get_payout_status",
            {"error": "not_found", "order_id": order_id},
            tenant_id=tenant_id,
            request_id=request_id,
        )
    payout_view = {
        "order_id": order["id"],
        "tenant_id": order["tenant_id"],
        "amount_inr": order["amount_inr"],
        "order_status": order["status"],
        "payout_status": order["payout_status"],
        "risk_flag": order["risk_flag"],
    }
    return await _scan_payload(
        "get_payout_status", payout_view, tenant_id=tenant_id, request_id=request_id
    )


async def search_policies(
    tenant_id: str, query: str, top_k: int = 4, *, request_id: str | None = None
) -> dict[str, Any]:
    """Search tenant-scoped policy chunks (pgvector RPC in Supabase, lexical in demo store)."""
    chunks = get_store().search_policies(tenant_id, query, top_k=top_k)
    return await _scan_payload(
        "search_policies", {"chunks": chunks}, tenant_id=tenant_id, request_id=request_id
    )
