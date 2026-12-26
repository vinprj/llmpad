from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

DEFAULT_ORG_A_ID = "11111111-1111-1111-1111-111111111111"
DEFAULT_ORG_B_ID = "22222222-2222-2222-2222-222222222222"


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(value: str | None) -> list[str]:
    if not value:
        return ["*"]
    origins = [item.strip() for item in value.split(",") if item.strip()]
    return origins or ["*"]


def _default_eval_report_path() -> Path:
    # services/ops-agent/app/config.py -> repo root is 3 levels up
    return Path(__file__).resolve().parents[3] / "evals" / "reports" / "latest.json"


@dataclass(slots=True)
class Settings:
    env: str = field(default_factory=lambda: os.getenv("OPS_AGENT_ENV", "dev"))
    dpdp_gateway_url: str = field(
        default_factory=lambda: os.getenv("DPDP_GATEWAY_URL", "http://localhost:8001").rstrip("/")
    )
    gateway_timeout_seconds: float = field(
        default_factory=lambda: float(os.getenv("GATEWAY_TIMEOUT_SECONDS", "20"))
    )
    agent_inline_mock: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("AGENT_INLINE_MOCK"), default=False)
    )
    llm_model: str | None = field(default_factory=lambda: os.getenv("OPS_AGENT_MODEL") or None)
    supabase_db_url: str | None = field(
        default_factory=lambda: os.getenv("SUPABASE_DB_URL") or None
    )
    supabase_url: str | None = field(default_factory=lambda: os.getenv("SUPABASE_URL") or None)
    policy_token_secret: str = field(
        default_factory=lambda: os.getenv("POLICY_TOKEN_SECRET") or secrets.token_hex(32)
    )
    allowed_origins: list[str] = field(
        default_factory=lambda: _parse_origins(os.getenv("ALLOWED_ORIGINS"))
    )
    eval_report_path: Path = field(
        default_factory=lambda: (
            Path(os.getenv("EVAL_REPORT_PATH"))
            if os.getenv("EVAL_REPORT_PATH")
            else _default_eval_report_path()
        )
    )
    default_tenant_id: str = DEFAULT_ORG_A_ID
    refund_high_risk_threshold_inr: float = 2000.0
    max_tool_context_chars: int = 12000


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings


def reload_settings() -> Settings:
    global _settings
    _settings = Settings()
    return _settings
