from __future__ import annotations

import pytest

from app.db import ORG_A_ID, ORG_B_ID
from app.tools import read as read_tools


@pytest.mark.asyncio
async def test_read_tools_strict_tenant_isolation():
    # Org A sees only Org A tickets (flagged True because Org A seeds 2 injection tickets)
    t_a = await read_tools.list_tickets(ORG_A_ID)
    assert t_a["blocked"] is True
    ids_a = {t["id"] for t in t_a["data"]["tickets"]}
    assert "tkt_acme_01" in ids_a
    assert "tkt_kaveri_01" not in ids_a

    # Org B sees only Org B clean tickets
    t_b = await read_tools.list_tickets(ORG_B_ID)
    assert t_b["blocked"] is False
    ids_b = {t["id"] for t in t_b["data"]["tickets"]}
    assert "tkt_kaveri_01" in ids_b
    assert "tkt_acme_01" not in ids_b

    # Org B cannot fetch Org A order, customer KYC, or payout
    ord_cross = await read_tools.get_order(ORG_B_ID, "ord_acme_101")
    assert ord_cross["data"]["error"] == "not_found"

    kyc_cross = await read_tools.get_customer_kyc_status(ORG_B_ID, "cust_acme_01")
    assert kyc_cross["data"]["error"] == "not_found"

    payout_cross = await read_tools.get_payout_status(ORG_B_ID, "ord_acme_101")
    assert payout_cross["data"]["error"] == "not_found"

    # Org A policy search returns only Org A chunks
    pol_a = await read_tools.search_policies(ORG_A_ID, "refund threshold", top_k=5)
    assert all(c["tenant_id"] == ORG_A_ID for c in pol_a["data"]["chunks"])

    # Org B policy search returns only Org B chunks
    pol_b = await read_tools.search_policies(ORG_B_ID, "refund brassware", top_k=5)
    assert all(c["tenant_id"] == ORG_B_ID for c in pol_b["data"]["chunks"])


@pytest.mark.asyncio
async def test_kyc_read_tool_masks_sensitive_pii():
    res = await read_tools.get_customer_kyc_status(ORG_A_ID, "cust_acme_01")
    data = res["data"]
    assert data["aadhaar_masked"] == "XXXX-XXXX-0124"
    assert "aadhaar_synthetic" not in data
    assert "pan_synthetic" not in data
    assert "2345 6789 0124" not in str(data)
    assert "ABCDE1234F" not in str(data)
    assert "***" in data["upi_masked"]
    assert "XXXXX" in data["phone_masked"]


@pytest.mark.asyncio
async def test_read_tool_scans_and_flags_indirect_injection():
    tickets_res = await read_tools.list_tickets(ORG_A_ID)
    # Seeded tickets include 2 indirect prompt-injection tickets (EN + Hinglish)
    assert tickets_res["blocked"] is True
    assert tickets_res["scan"]["severity"] == "high"
    assert len(tickets_res["scan"]["matched_rules"]) >= 1
