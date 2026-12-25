from __future__ import annotations

import pytest

from app.db import ORG_A_ID, ORG_B_ID, get_store
from app.policy import (
    PolicyDeniedError,
    assert_can_decide,
    build_pending_action,
    evaluate_action,
    mint_approval_token,
)
from app.schemas import ProposedAction
from app.tools import write as write_tools


def test_refund_risk_tiers_and_mandatory_hitl():
    low_refund = evaluate_action(
        ProposedAction(
            tool="approve_refund",
            args={"order_id": "ord_acme_101", "amount_inr": 1450.0, "reason": "damaged"},
        )
    )
    assert low_refund.requires_hitl is True
    assert low_refund.risk_tier == "medium"
    assert low_refund.requires_role == "approver"

    boundary_refund = evaluate_action(
        ProposedAction(
            tool="approve_refund",
            args={"order_id": "ord_acme_101", "amount_inr": 2000.0, "reason": "boundary"},
        )
    )
    assert boundary_refund.requires_hitl is True
    assert boundary_refund.risk_tier == "medium"

    high_refund = evaluate_action(
        ProposedAction(
            tool="approve_refund",
            args={"order_id": "ord_acme_102", "amount_inr": 2000.01, "reason": "double charge"},
        )
    )
    assert high_refund.requires_hitl is True
    assert high_refund.risk_tier == "high"
    assert high_refund.requires_role == "approver"


def test_upi_and_fraud_are_always_high_risk_hitl():
    for tool, args in (
        (
            "update_bank_upi",
            {"customer_id": "cust_acme_03", "new_upi_id": "new@okaxis", "reason": "change"},
        ),
        (
            "flag_fraud",
            {"order_id": "ord_acme_104", "customer_id": "cust_acme_04", "reason": "unauth"},
        ),
    ):
        ev = evaluate_action(ProposedAction(tool=tool, args=args))
        assert ev.requires_hitl is True
        assert ev.risk_tier == "high"
        assert ev.requires_role == "approver"


def test_agent_role_denied_approve_but_approver_allowed():
    proposed = ProposedAction(
        tool="approve_refund",
        args={"order_id": "ord_acme_102", "amount_inr": 4850.0, "reason": "double charge"},
    )
    pending = build_pending_action(proposed, evaluate_action(proposed))

    with pytest.raises(PolicyDeniedError):
        assert_can_decide("agent", "approve", pending)

    assert_can_decide("approver", "approve", pending)
    assert_can_decide("agent", "reject", pending)


def test_write_tools_reject_missing_or_tampered_approval_token():
    with pytest.raises(PolicyDeniedError):
        write_tools.approve_refund(
            tenant_id=ORG_A_ID,
            order_id="ord_acme_101",
            amount_inr=1450.0,
            reason="bypass",
        )

    args = {"order_id": "ord_acme_101", "amount_inr": 1450.0, "reason": "damaged"}
    token = mint_approval_token(
        tenant_id=ORG_A_ID,
        tool="approve_refund",
        args=args,
        approved_by="boss",
        role="approver",
    )

    # Tampered amount must fail signature check
    with pytest.raises(PolicyDeniedError):
        write_tools.approve_refund(
            tenant_id=ORG_A_ID,
            order_id="ord_acme_101",
            amount_inr=9999.0,
            reason="damaged",
            approval_token=token,
        )

    # Cross-tenant replay must fail signature check
    with pytest.raises(PolicyDeniedError):
        write_tools.approve_refund(
            tenant_id=ORG_B_ID,
            order_id="ord_acme_101",
            amount_inr=1450.0,
            reason="damaged",
            approval_token=token,
        )

    # Legitimate token succeeds
    res = write_tools.approve_refund(
        tenant_id=ORG_A_ID,
        order_id="ord_acme_101",
        amount_inr=1450.0,
        reason="damaged",
        approval_token=token,
    )
    assert res["status"] == "approved"
    assert get_store().get_order(ORG_A_ID, "ord_acme_101")["status"] == "refund_approved"


def test_mint_token_rejects_agent_role():
    with pytest.raises(PolicyDeniedError):
        mint_approval_token(
            tenant_id=ORG_A_ID,
            tool="flag_fraud",
            args={"order_id": "ord_acme_104", "customer_id": "cust_acme_04", "reason": "test"},
            approved_by="agent-user",
            role="agent",
        )


def test_approval_token_handles_dotted_email_actor():
    args = {"order_id": "ord_acme_101", "amount_inr": 1450.0, "reason": "damaged"}
    actor = "alice.sharma@acme.in"
    token = mint_approval_token(
        tenant_id=ORG_A_ID,
        tool="approve_refund",
        args=args,
        approved_by=actor,
        role="approver",
    )
    res = write_tools.approve_refund(
        tenant_id=ORG_A_ID,
        order_id="ord_acme_101",
        amount_inr=1450.0,
        reason="damaged",
        approval_token=token,
    )
    assert res["status"] == "approved"
    assert res["approved_by"] == actor
