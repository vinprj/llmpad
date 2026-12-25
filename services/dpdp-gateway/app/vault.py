"""Tenant-scoped AES-256-GCM encrypted vault backed by Redis (or in-memory for tests)."""

from __future__ import annotations

import base64
import os
import time
from abc import ABC, abstractmethod
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from redis.asyncio import Redis

from app.config import Settings

_NONCE_SIZE = 12


def vault_key(tenant_id: str, request_id: str, token: str) -> str:
    """Return canonical Redis key matching CONTRACTS.md."""
    return f"dpdp:vault:{tenant_id}:{request_id}:{token}"


def _build_aad(tenant_id: str, request_id: str, token: str) -> bytes:
    """Bind ciphertext cryptographically to tenant_id, request_id, and token."""
    return f"{tenant_id}|{request_id}|{token}".encode()


class VaultCipher:
    """AES-256-GCM envelope encryptor/decryptor with tenant+request+token AAD."""

    def __init__(self, master_key: bytes) -> None:
        if len(master_key) != 32:
            raise ValueError(f"AES-256-GCM requires a 32-byte key (got {len(master_key)})")
        self._aesgcm = AESGCM(master_key)

    def encrypt(self, plaintext: str, *, tenant_id: str, request_id: str, token: str) -> str:
        nonce = os.urandom(_NONCE_SIZE)
        aad = _build_aad(tenant_id, request_id, token)
        ciphertext = self._aesgcm.encrypt(nonce, plaintext.encode("utf-8"), aad)
        return base64.b64encode(nonce + ciphertext).decode("ascii")

    def decrypt(self, payload: str, *, tenant_id: str, request_id: str, token: str) -> str | None:
        try:
            raw = base64.b64decode(payload.encode("ascii"), validate=True)
            if len(raw) <= _NONCE_SIZE:
                return None
            nonce, ciphertext = raw[:_NONCE_SIZE], raw[_NONCE_SIZE:]
            aad = _build_aad(tenant_id, request_id, token)
            plaintext = self._aesgcm.decrypt(nonce, ciphertext, aad)
            return plaintext.decode("utf-8")
        except (InvalidTag, ValueError, UnicodeDecodeError):
            return None


class BaseVault(ABC):
    """Abstract interface for encrypted DPDP token vaults."""

    def __init__(self, master_key: bytes, ttl_seconds: int = 300) -> None:
        if ttl_seconds <= 0:
            raise ValueError("ttl_seconds must be positive")
        self._cipher = VaultCipher(master_key)
        self.ttl_seconds = ttl_seconds

    async def store_mapping(
        self,
        tenant_id: str,
        request_id: str,
        token_map: dict[str, str],
        ttl_seconds: int | None = None,
    ) -> None:
        if not token_map:
            return
        ttl = ttl_seconds if ttl_seconds is not None else self.ttl_seconds
        for token, raw_value in token_map.items():
            await self.store_value(tenant_id, request_id, token, raw_value, ttl_seconds=ttl)

    async def store_value(
        self,
        tenant_id: str,
        request_id: str,
        token: str,
        raw_value: str,
        ttl_seconds: int | None = None,
    ) -> None:
        ttl = ttl_seconds if ttl_seconds is not None else self.ttl_seconds
        key = vault_key(tenant_id, request_id, token)
        encrypted = self._cipher.encrypt(
            raw_value,
            tenant_id=tenant_id,
            request_id=request_id,
            token=token,
        )
        await self._set_raw(key, encrypted, ttl)

    async def get_value(self, tenant_id: str, request_id: str, token: str) -> str | None:
        key = vault_key(tenant_id, request_id, token)
        encrypted = await self._get_raw(key)
        if encrypted is None:
            return None
        return self._cipher.decrypt(
            encrypted,
            tenant_id=tenant_id,
            request_id=request_id,
            token=token,
        )

    async def delete_value(self, tenant_id: str, request_id: str, token: str) -> None:
        key = vault_key(tenant_id, request_id, token)
        await self._delete_raw(key)

    @abstractmethod
    async def _set_raw(self, key: str, value: str, ttl_seconds: int) -> None: ...

    @abstractmethod
    async def _get_raw(self, key: str) -> str | None: ...

    @abstractmethod
    async def _delete_raw(self, key: str) -> None: ...

    @abstractmethod
    async def ping(self) -> str: ...

    @abstractmethod
    async def close(self) -> None: ...


class RedisVault(BaseVault):
    """Redis-backed AES-256-GCM vault with strict TTL expiry."""

    def __init__(
        self,
        redis_client: Redis[Any],
        master_key: bytes,
        ttl_seconds: int = 300,
    ) -> None:
        super().__init__(master_key=master_key, ttl_seconds=ttl_seconds)
        self.redis = redis_client

    async def _set_raw(self, key: str, value: str, ttl_seconds: int) -> None:
        await self.redis.set(key, value, ex=ttl_seconds)

    async def _get_raw(self, key: str) -> str | None:
        val = await self.redis.get(key)
        if val is None:
            return None
        return val.decode("utf-8") if isinstance(val, bytes) else str(val)

    async def _delete_raw(self, key: str) -> None:
        await self.redis.delete(key)

    async def ping(self) -> str:
        try:
            ok = await self.redis.ping()
            return "ok" if ok else "error"
        except Exception:
            return "error"

    async def close(self) -> None:
        await self.redis.aclose()


class MemoryVault(BaseVault):
    """In-memory AES-256-GCM vault strictly for unit tests (`DPDP_USE_MEMORY_VAULT=true`)."""

    def __init__(self, master_key: bytes, ttl_seconds: int = 300) -> None:
        super().__init__(master_key=master_key, ttl_seconds=ttl_seconds)
        self._store: dict[str, tuple[str, float]] = {}

    def _evict_if_expired(self, key: str) -> None:
        entry = self._store.get(key)
        if entry is not None and entry[1] <= time.monotonic():
            del self._store[key]

    async def _set_raw(self, key: str, value: str, ttl_seconds: int) -> None:
        self._store[key] = (value, time.monotonic() + ttl_seconds)

    async def _get_raw(self, key: str) -> str | None:
        self._evict_if_expired(key)
        entry = self._store.get(key)
        return entry[0] if entry is not None else None

    async def _delete_raw(self, key: str) -> None:
        self._store.pop(key, None)

    async def ping(self) -> str:
        return "memory"

    async def close(self) -> None:
        self._store.clear()


def create_vault(settings: Settings) -> tuple[BaseVault, Redis[Any] | None]:
    """Instantiate MemoryVault (only when explicitly enabled) or RedisVault."""
    if settings.use_memory_vault:
        return (
            MemoryVault(
                master_key=settings.vault_master_key,
                ttl_seconds=settings.vault_ttl_seconds,
            ),
            None,
        )

    redis_client: Redis[Any] = Redis.from_url(
        settings.redis_url,
        decode_responses=True,
        socket_connect_timeout=2.0,
        socket_timeout=2.0,
    )
    return (
        RedisVault(
            redis_client=redis_client,
            master_key=settings.vault_master_key,
            ttl_seconds=settings.vault_ttl_seconds,
        ),
        redis_client,
    )
