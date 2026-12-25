from __future__ import annotations

import uuid
from typing import Any

from app.db import ORG_A_ID, PostgresStore


class _FakeCursor:
    def __init__(self, executed: list[tuple[str, tuple[Any, ...] | None]]) -> None:
        self.executed = executed
        self._last_result: dict[str, Any] | None = None

    def __enter__(self) -> _FakeCursor:
        return self

    def __exit__(self, *_args: Any) -> None:
        return None

    def execute(self, sql: str, params: tuple[Any, ...] | None = None) -> None:
        self.executed.append((sql, params))
        if "SELECT id FROM orders" in sql or "RETURNING id" in sql:
            self._last_result = {"id": "00000000-0000-0000-0000-000000000101"}
        elif "SELECT upi_id FROM customers" in sql:
            self._last_result = {"upi_id": "old@okaxis"}
        elif "INSERT INTO refunds" in sql and params is not None:
            self._last_result = {
                "id": params[0],
                "tenant_id": params[1],
                "order_id": params[2],
                "amount_inr": params[3],
                "status": "approved",
                "risk_tier": params[5],
            }
        else:
            self._last_result = None

    def fetchone(self) -> dict[str, Any] | None:
        return self._last_result


class _FakeConn:
    def __init__(self, executed: list[tuple[str, tuple[Any, ...] | None]]) -> None:
        self.executed = executed
        self.committed = False

    def __enter__(self) -> _FakeConn:
        return self

    def __exit__(self, *_args: Any) -> None:
        return None

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self.executed)

    def commit(self) -> None:
        self.committed = True


def _make_store() -> tuple[PostgresStore, list[tuple[str, tuple[Any, ...] | None]]]:
    executed: list[tuple[str, tuple[Any, ...] | None]] = []
    store = object.__new__(PostgresStore)
    store._connect = lambda: _FakeConn(executed)  # type: ignore[method-assign]
    return store, executed


def test_postgres_store_create_refund_matches_sql_schema_and_sets_approver_role():
    store, executed = _make_store()
    order_uuid = "00000000-0000-0000-0000-000000000101"
    res = store.create_refund(
        tenant_id=ORG_A_ID,
        order_id=order_uuid,
        amount_inr=4850.0,
        reason="double charge",
        approved_by="alice.sharma@acme.in",
    )
    # refund id MUST be a valid UUID
    uuid.UUID(res["id"])
    assert res["risk_tier"] == "high"

    sql_text = "\n".join(s for s, _ in executed)
    params_all = [p for _, p in executed if p]
    assert ("app.user_role" in sql_text) and ("approver",) in params_all
    assert "status = 'refunded'" in sql_text
    assert "payout_status = 'reversed'" in sql_text
    # Non-UUID actor email safely maps to NULL for uuid column
    insert_params = next(p for s, p in executed if "INSERT INTO refunds" in s)
    assert insert_params is not None and insert_params[6] is None


def test_postgres_store_flag_fraud_matches_sql_schema_and_sets_approver_role():
    store, executed = _make_store()
    order_uuid = "00000000-0000-0000-0000-000000000101"
    cust_uuid = "00000000-0000-0000-0000-000000000001"
    res = store.flag_order_fraud(
        tenant_id=ORG_A_ID,
        order_id=order_uuid,
        customer_id=cust_uuid,
        reason="unauthorized charge",
        approved_by="11111111-1111-1111-1111-111111111999",
    )
    assert res["status"] == "held"
    assert res["payout_status"] == "on_hold"
    sql_text = "\n".join(s for s, _ in executed)
    assert ("approver",) in [p for _, p in executed if p]
    assert "status = 'held'" in sql_text
    assert "payout_status = 'on_hold'" in sql_text
    assert "kyc_status = 'mismatch'" in sql_text
