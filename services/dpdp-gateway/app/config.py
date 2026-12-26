"""Environment-driven configuration for dpdp-gateway."""

from __future__ import annotations

import base64
import hashlib
import os
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Literal

ProviderName = Literal["sarvam", "openrouter", "mock"]

_VALID_PROVIDERS: set[str] = {"sarvam", "openrouter", "mock"}
DEFAULT_TENANT_ID = "11111111-1111-1111-1111-111111111111"


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return ["http://localhost:3000", "http://127.0.0.1:3000"]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def resolve_vault_key(raw_key: str | None, dpdp_env: str) -> bytes:
    """Decode base64 32-byte AES-256-GCM master key.

    Deterministic dev/test fallback is strictly restricted to DPDP_ENV in ('dev', 'test').
    """
    env_norm = dpdp_env.strip().lower()
    if raw_key and raw_key.strip():
        try:
            decoded = base64.b64decode(raw_key.strip(), validate=True)
        except Exception as exc:
            raise ValueError("VAULT_MASTER_KEY must be valid base64 encoding of 32 bytes") from exc
        if len(decoded) != 32:
            raise ValueError(
                f"VAULT_MASTER_KEY must decode to exactly 32 bytes (got {len(decoded)})"
            )
        return decoded

    if env_norm in {"dev", "test"}:
        # Deterministic key for local dev / automated tests only.
        return hashlib.sha256(b"setukavach-dpdp-dev-vault-key-do-not-use-in-prod").digest()

    raise ValueError("VAULT_MASTER_KEY is required when DPDP_ENV is not 'dev' or 'test'")


def _resolve_provider(raw: str | None, sarvam_key: str | None, openrouter_key: str | None) -> ProviderName:
    if raw and raw.strip():
        normalized = raw.strip().lower()
        if normalized in _VALID_PROVIDERS:
            return normalized  # type: ignore[return-value]
        raise ValueError(f"Unsupported LLM_PROVIDER: {raw!r}. Expected sarvam, openrouter, or mock.")
    if sarvam_key:
        return "sarvam"
    if openrouter_key:
        return "openrouter"
    return "mock"


@dataclass(frozen=True)
class Settings:
    dpdp_env: str = "dev"
    llm_provider: ProviderName = "mock"
    sarvam_api_key: str | None = None
    sarvam_base_url: str = "https://api.sarvam.ai/v1"
    sarvam_default_model: str = "sarvam-105b"
    openrouter_api_key: str | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_default_model: str = "openai/gpt-4o-mini"
    redis_url: str = "redis://localhost:6379/0"
    vault_master_key: bytes = field(default_factory=lambda: resolve_vault_key(None, "dev"))
    vault_ttl_seconds: int = 300
    use_memory_vault: bool = False
    default_tenant_id: str = DEFAULT_TENANT_ID
    allowed_origins: list[str] = field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
    audit_max_events: int = 500
    injection_block_threshold: float = 0.7
    ocr_max_file_bytes: int = 10 * 1024 * 1024
    ocr_poll_interval_seconds: float = 2.0
    ocr_max_poll_attempts: int = 60

    @classmethod
    def from_env(cls) -> Settings:
        dpdp_env = os.getenv("DPDP_ENV", "dev").strip().lower()
        sarvam_key = os.getenv("SARVAM_API_KEY") or None
        openrouter_key = os.getenv("OPENROUTER_API_KEY") or None
        llm_provider = _resolve_provider(os.getenv("LLM_PROVIDER"), sarvam_key, openrouter_key)
        vault_key = resolve_vault_key(os.getenv("VAULT_MASTER_KEY"), dpdp_env)
        return cls(
            dpdp_env=dpdp_env,
            llm_provider=llm_provider,
            sarvam_api_key=sarvam_key,
            sarvam_base_url=os.getenv("SARVAM_BASE_URL", "https://api.sarvam.ai/v1").rstrip("/"),
            sarvam_default_model=os.getenv("SARVAM_DEFAULT_MODEL", "sarvam-105b"),
            openrouter_api_key=openrouter_key,
            openrouter_base_url=os.getenv(
                "OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"
            ).rstrip("/"),
            openrouter_default_model=os.getenv("OPENROUTER_DEFAULT_MODEL", "openai/gpt-4o-mini"),
            redis_url=os.getenv("REDIS_URL", "redis://localhost:6379/0"),
            vault_master_key=vault_key,
            vault_ttl_seconds=int(os.getenv("VAULT_TTL_SECONDS", "300")),
            use_memory_vault=_parse_bool(os.getenv("DPDP_USE_MEMORY_VAULT"), default=False),
            default_tenant_id=os.getenv("DEFAULT_TENANT_ID", DEFAULT_TENANT_ID),
            allowed_origins=_parse_origins(os.getenv("ALLOWED_ORIGINS")),
            audit_max_events=int(os.getenv("AUDIT_MAX_EVENTS", "500")),
            injection_block_threshold=float(os.getenv("INJECTION_BLOCK_THRESHOLD", "0.7")),
            ocr_max_file_bytes=int(os.getenv("OCR_MAX_FILE_BYTES", str(10 * 1024 * 1024))),
            ocr_poll_interval_seconds=float(os.getenv("OCR_POLL_INTERVAL_SECONDS", "2.0")),
            ocr_max_poll_attempts=int(os.getenv("OCR_MAX_POLL_ATTEMPTS", "60")),
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings.from_env()
