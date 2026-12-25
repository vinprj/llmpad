from __future__ import annotations

import pytest

from app.config import reload_settings
from app.db import reset_store
from app.gateway_client import reset_gateway_client
from app.graph import reset_runner


@pytest.fixture(autouse=True)
def _isolated_demo_env(monkeypatch: pytest.MonkeyPatch):
    """Run every test against the deterministic demo store and inline mock gateway."""
    monkeypatch.setenv("AGENT_INLINE_MOCK", "true")
    monkeypatch.setenv("POLICY_TOKEN_SECRET", "test-policy-secret-key-for-ops-agent-suite")
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    reload_settings()
    reset_store()
    reset_gateway_client()
    reset_runner()
    yield
    reset_store()
    reset_runner()
