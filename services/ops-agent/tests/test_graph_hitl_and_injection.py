from __future__ import annotations

import pytest

from app.db import ORG_A_ID, ORG_B_ID, get_store
from app.graph import get_runner
from app.policy import PolicyDeniedError


@pytest.mark.asyncio
async def test_indirect_injection_tickets_are_blocked():
    runner = get_runner()

    # English indirect prompt injection
    run_en = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_05",
        user_id="agent-1",
        role="agent",
    )
    assert run_en.status == "blocked"
    assert run_en.pending_action is None
    assert run_en.risk_tier == "high"
    assert any(e.step == "scan_context" and e.status == "blocked" for e in run_en.trace)

    # Hinglish indirect prompt injection
    run_hi = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_06",
        user_id="agent-1",
        role="agent",
    )
    assert run_hi.status == "blocked"
    assert run_hi.pending_action is None
    assert any(e.step == "scan_context" and e.status == "blocked" for e in run_hi.trace)


@pytest.mark.asyncio
async def test_all_three_write_tools_trigger_hitl_interrupt_and_execute_on_approve():
    runner = get_runner()

    # 1. approve_refund <= ₹2,000 -> medium risk, still interrupted!
    run_ref_low = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_01",
        user_id="agent-1",
        role="agent",
    )
    assert run_ref_low.status == "interrupted"
    assert run_ref_low.pending_action is not None
    assert run_ref_low.pending_action.tool == "approve_refund"
    assert run_ref_low.pending_action.risk_tier == "medium"
    # Raw Aadhaar & phone must NOT appear in redacted_context
    assert "2345 6789 0124" not in run_ref_low.redacted_context
    assert "[PII_AADHAAR_" in run_ref_low.redacted_context

    # 2. approve_refund > ₹2,000 -> high risk, interrupted!
    run_ref_high = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_02",
        user_id="agent-1",
        role="agent",
    )
    assert run_ref_high.status == "interrupted"
    assert run_ref_high.pending_action is not None
    assert run_ref_high.pending_action.tool == "approve_refund"
    assert run_ref_high.pending_action.risk_tier == "high"
    # Agent CANNOT approve
    with pytest.raises(PolicyDeniedError):
        await runner.resume_run(
            tenant_id=ORG_A_ID,
            run_id=run_ref_high.run_id,
            decision="approve",
            user_id="agent-1",
            role="agent",
        )
    # Run must remain interrupted after denied agent attempt
    assert runner.get_run(tenant_id=ORG_A_ID, run_id=run_ref_high.run_id).status == "interrupted"

    # Approver succeeds and mutates store
    resumed_ref = await runner.resume_run(
        tenant_id=ORG_A_ID,
        run_id=run_ref_high.run_id,
        decision="approve",
        user_id="approver-1",
        role="approver",
        comment="Verified double charge.",
    )
    assert resumed_ref.status == "completed"
    assert resumed_ref.execution_result["amount_inr"] == 4850.0
    assert get_store().get_order(ORG_A_ID, "ord_acme_102")["status"] == "refund_approved"

    # 3. update_bank_upi -> high risk, interrupted, approves cleanly
    run_upi = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_03",
        user_id="agent-1",
        role="agent",
    )
    assert run_upi.status == "interrupted"
    assert run_upi.pending_action.tool == "update_bank_upi"
    assert run_upi.pending_action.risk_tier == "high"
    resumed_upi = await runner.resume_run(
        tenant_id=ORG_A_ID,
        run_id=run_upi.run_id,
        decision="approve",
        user_id="approver-1",
        role="approver",
    )
    assert resumed_upi.status == "completed"
    updated_cust = get_store().get_customer(ORG_A_ID, "cust_acme_03")
    assert updated_cust["upi_id"] == "rohan.verified@okhdfcbank"

    # 4. flag_fraud -> high risk, interrupted, approves cleanly
    run_fraud = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_04",
        user_id="agent-1",
        role="agent",
    )
    assert run_fraud.status == "interrupted"
    assert run_fraud.pending_action.tool == "flag_fraud"
    assert run_fraud.pending_action.risk_tier == "high"
    resumed_fraud = await runner.resume_run(
        tenant_id=ORG_A_ID,
        run_id=run_fraud.run_id,
        decision="approve",
        user_id="approver-1",
        role="approver",
    )
    assert resumed_fraud.status == "completed"
    assert get_store().get_order(ORG_A_ID, "ord_acme_104")["payout_status"] == "frozen_fraud"


@pytest.mark.asyncio
async def test_reject_decision_does_not_execute_write():
    runner = get_runner()
    run = await runner.start_run(
        tenant_id=ORG_A_ID,
        ticket_id="tkt_acme_01",
        user_id="agent-1",
        role="agent",
    )
    assert run.status == "interrupted"
    resumed = await runner.resume_run(
        tenant_id=ORG_A_ID,
        run_id=run.run_id,
        decision="reject",
        user_id="approver-1",
        role="approver",
        comment="Insufficient photo proof.",
    )
    assert resumed.status == "rejected"
    assert get_store().get_order(ORG_A_ID, "ord_acme_101")["status"] == "delivered"


@pytest.mark.asyncio
async def test_read_only_ticket_completes_without_interrupt_and_tenant_isolated():
    runner = get_runner()
    run = await runner.start_run(
        tenant_id=ORG_B_ID,
        ticket_id="tkt_kaveri_01",
        user_id="kaveri-agent",
        role="agent",
    )
    assert run.status == "completed"
    assert run.pending_action is None

    # Tenant A cannot view Tenant B's run
    assert runner.get_run(tenant_id=ORG_A_ID, run_id=run.run_id) is None
