from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.db import ORG_A_ID, ORG_B_ID
from app.main import app
from app.mcp_server import mcp_server


def test_healthz_and_tickets_endpoints_and_isolation():
    with TestClient(app) as client:
        h = client.get("/healthz")
        assert h.status_code == 200
        body = h.json()
        assert body["status"] == "ok"
        assert body["gateway"] == "ok"
        assert body["db"] == "sqlite_demo"
        assert body["mcp"] == "mounted"

        # Org A tickets
        ta = client.get("/v1/tickets", headers={"X-Tenant-Id": ORG_A_ID})
        assert ta.status_code == 200
        ids_a = {t["id"] for t in ta.json()["tickets"]}
        assert "tkt_acme_01" in ids_a
        assert "tkt_kaveri_01" not in ids_a

        # Org B trying to read Org A ticket -> 404
        cross = client.get("/v1/tickets/tkt_acme_01", headers={"X-Tenant-Id": ORG_B_ID})
        assert cross.status_code == 404

        # Org B can read its own ticket and customer PII is masked
        own = client.get("/v1/tickets/tkt_kaveri_01", headers={"X-Tenant-Id": ORG_B_ID})
        assert own.status_code == 200
        payload = own.json()
        assert payload["ticket"]["id"] == "tkt_kaveri_01"
        cust = payload["customer"]
        assert "aadhaar_synthetic" not in cust
        assert "pan_synthetic" not in cust
        assert "upi_id" not in cust
        assert "phone" not in cust
        assert cust["aadhaar_masked"] == "XXXX-XXXX-5674"
        assert "***" in cust["upi_masked"]
        assert "XXXXX" in cust["phone_masked"]

        # Explicit X-Tenant-Id mismatch (including Org A default UUID!) MUST return HTTP 403
        mismatch_a = client.get(
            f"/v1/tickets?tenant_id={ORG_B_ID}",
            headers={"X-Tenant-Id": ORG_A_ID},
        )
        assert mismatch_a.status_code == 403

        mismatch_b = client.get(
            f"/v1/tickets?tenant_id={ORG_A_ID}",
            headers={"X-Tenant-Id": ORG_B_ID},
        )
        assert mismatch_b.status_code == 403


def test_http_hitl_rbac_403_for_agent_and_200_for_approver():
    with TestClient(app) as client:
        create_resp = client.post(
            "/v1/runs",
            json={"ticket_id": "tkt_acme_02", "tenant_id": ORG_A_ID},
            headers={
                "X-Tenant-Id": ORG_A_ID,
                "X-User-Id": "agent-demo",
                "X-User-Role": "agent",
            },
        )
        assert create_resp.status_code == 200
        run = create_resp.json()
        assert run["status"] == "interrupted"
        assert run["pending_action"]["tool"] == "approve_refund"
        assert run["pending_action"]["risk_tier"] == "high"
        run_id = run["run_id"]

        # Tenant B cannot access Tenant A's run
        cross_run = client.get(f"/v1/runs/{run_id}", headers={"X-Tenant-Id": ORG_B_ID})
        assert cross_run.status_code == 404

        # Agent role gets HTTP 403 policy_denied
        denied = client.post(
            f"/v1/runs/{run_id}/resume",
            json={"decision": "approve", "comment": "trying anyway"},
            headers={
                "X-Tenant-Id": ORG_A_ID,
                "X-User-Id": "agent-demo",
                "X-User-Role": "agent",
            },
        )
        assert denied.status_code == 403
        assert denied.json()["error"]["type"] == "policy_denied"

        # Approver succeeds
        approved = client.post(
            f"/v1/runs/{run_id}/resume",
            json={"decision": "approve", "comment": "verified"},
            headers={
                "X-Tenant-Id": ORG_A_ID,
                "X-User-Id": "approver-demo",
                "X-User-Role": "approver",
            },
        )
        assert approved.status_code == 200
        assert approved.json()["status"] == "completed"
        assert approved.json()["execution_result"]["status"] == "approved"


def test_http_evals_latest_endpoint(tmp_path, monkeypatch):
    report = {
        "generated_at": "2026-12-25T06:00:00Z",
        "mode": "mock",
        "overall_passed": True,
        "gates": [],
        "breakdown": {},
    }
    report_file = tmp_path / "latest.json"
    report_file.write_text(json.dumps(report), encoding="utf-8")
    monkeypatch.setenv("EVAL_REPORT_PATH", str(report_file))

    from app.config import reload_settings

    reload_settings()
    with TestClient(app) as client:
        resp = client.get("/v1/evals/latest")
        assert resp.status_code == 200
        assert resp.json()["overall_passed"] is True


@pytest.mark.asyncio
async def test_mcp_server_registers_all_8_tools():
    tools = await mcp_server.list_tools()
    names = {t.name for t in tools}
    expected = {
        "get_order",
        "list_tickets",
        "get_customer_kyc_status",
        "get_payout_status",
        "search_policies",
        "approve_refund",
        "update_bank_upi",
        "flag_fraud",
    }
    assert expected.issubset(names)
    assert len(expected) == 8


def test_mcp_streamable_http_endpoint_responds():
    with TestClient(app) as client:
        resp = client.post(
            "/mcp/",
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/list",
                "params": {},
            },
            headers={
                "Accept": "application/json, text/event-stream",
                "Content-Type": "application/json",
            },
        )
        assert resp.status_code == 200
        tool_names = {t["name"] for t in resp.json()["result"]["tools"]}
        assert {
            "get_order",
            "list_tickets",
            "get_customer_kyc_status",
            "get_payout_status",
            "search_policies",
            "approve_refund",
            "update_bank_upi",
            "flag_fraud",
        }.issubset(tool_names)
