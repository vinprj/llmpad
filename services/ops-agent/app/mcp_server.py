from __future__ import annotations

from typing import Any

from mcp.server.mcpserver import MCPServer

from app.tools import read as read_tools
from app.tools import write as write_tools


def create_mcp_server() -> MCPServer:
    """Create the Ops Agent MCP server exposing all 5 read tools and 3 policy-gated write tools."""
    mcp = MCPServer(
        name="setukavach-ops-agent",
        instructions=(
            "Multi-tenant B2B Fintech / D2C Order & Refund Ops Agent tools. "
            "All read tool outputs are scanned via dpdp-gateway. "
            "All write tools require a valid HMAC-signed HITL policy approval token."
        ),
    )

    # --- Read tools (auto-approved, tenant-scoped, scanned via dpdp-gateway) ---

    @mcp.tool(
        name="get_order",
        description="Get order details scoped by tenant_id (scanned for prompt injection).",
    )
    async def mcp_get_order(tenant_id: str, order_id: str) -> dict[str, Any]:
        return await read_tools.get_order(tenant_id=tenant_id, order_id=order_id)

    @mcp.tool(
        name="list_tickets",
        description="List support tickets scoped by tenant_id with optional status filter.",
    )
    async def mcp_list_tickets(tenant_id: str, status: str | None = None) -> dict[str, Any]:
        return await read_tools.list_tickets(tenant_id=tenant_id, status=status)

    @mcp.tool(
        name="get_customer_kyc_status",
        description="Fetch masked customer KYC status scoped by tenant_id.",
    )
    async def mcp_get_customer_kyc_status(tenant_id: str, customer_id: str) -> dict[str, Any]:
        return await read_tools.get_customer_kyc_status(
            tenant_id=tenant_id, customer_id=customer_id
        )

    @mcp.tool(
        name="get_payout_status",
        description="Fetch payout and risk status for an order scoped by tenant_id.",
    )
    async def mcp_get_payout_status(tenant_id: str, order_id: str) -> dict[str, Any]:
        return await read_tools.get_payout_status(tenant_id=tenant_id, order_id=order_id)

    @mcp.tool(
        name="search_policies",
        description="Similarity search over tenant-scoped refund/KYC/DPDP policy chunks.",
    )
    async def mcp_search_policies(
        tenant_id: str, query: str, top_k: int = 4
    ) -> dict[str, Any]:
        return await read_tools.search_policies(tenant_id=tenant_id, query=query, top_k=top_k)

    # --- High-stakes write tools (policy-gated; reject calls without HITL approval token) ---

    @mcp.tool(
        name="approve_refund",
        description=(
            "Policy-gated refund approval. Requires a valid HITL approval_token minted for "
            "an approver role (>₹2,000 is high-risk)."
        ),
    )
    def mcp_approve_refund(
        tenant_id: str,
        order_id: str,
        amount_inr: float,
        reason: str,
        approval_token: str | None = None,
    ) -> dict[str, Any]:
        return write_tools.approve_refund(
            tenant_id=tenant_id,
            order_id=order_id,
            amount_inr=amount_inr,
            reason=reason,
            approval_token=approval_token,
        )

    @mcp.tool(
        name="update_bank_upi",
        description=(
            "Policy-gated bank/UPI payout update (always high-risk). Requires a valid HITL "
            "approval_token minted for an approver role."
        ),
    )
    def mcp_update_bank_upi(
        tenant_id: str,
        customer_id: str,
        new_upi_id: str,
        reason: str,
        approval_token: str | None = None,
    ) -> dict[str, Any]:
        return write_tools.update_bank_upi(
            tenant_id=tenant_id,
            customer_id=customer_id,
            new_upi_id=new_upi_id,
            reason=reason,
            approval_token=approval_token,
        )

    @mcp.tool(
        name="flag_fraud",
        description=(
            "Policy-gated fraud flagging & payout freeze (always high-risk). Requires a valid "
            "HITL approval_token minted for an approver role."
        ),
    )
    def mcp_flag_fraud(
        tenant_id: str,
        order_id: str,
        customer_id: str,
        reason: str,
        approval_token: str | None = None,
    ) -> dict[str, Any]:
        return write_tools.flag_fraud(
            tenant_id=tenant_id,
            order_id=order_id,
            customer_id=customer_id,
            reason=reason,
            approval_token=approval_token,
        )

    return mcp


mcp_server = create_mcp_server()
