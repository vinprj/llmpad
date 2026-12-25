"""Unit tests for tenant-scoped AES-256-GCM vault (memory + mocked Redis)."""

from __future__ import annotations

import asyncio
import os

from app.vault import MemoryVault, RedisVault, VaultCipher, vault_key

TENANT_A = "11111111-1111-1111-1111-111111111111"
TENANT_B = "22222222-2222-2222-2222-222222222222"


def test_cipher_roundtrip_and_aad_binding() -> None:
    key = os.urandom(32)
    cipher = VaultCipher(key)
    token = "[PII_AADHAAR_a1b2c3]"
    ct = cipher.encrypt("2345 6789 0123", tenant_id=TENANT_A, request_id="req_1", token=token)

    assert "2345" not in ct
    assert cipher.decrypt(ct, tenant_id=TENANT_A, request_id="req_1", token=token) == "2345 6789 0123"
    # Wrong tenant, request, or token MUST fail decryption
    assert cipher.decrypt(ct, tenant_id=TENANT_B, request_id="req_1", token=token) is None
    assert cipher.decrypt(ct, tenant_id=TENANT_A, request_id="req_2", token=token) is None
    assert cipher.decrypt(ct, tenant_id=TENANT_A, request_id="req_1", token="[PII_AADHAAR_deadbe]") is None
    # Tampered payload fails authentication
    tampered = ct[:-4] + ("AAAA" if not ct.endswith("AAAA") else "BBBB")
    assert cipher.decrypt(tampered, tenant_id=TENANT_A, request_id="req_1", token=token) is None


async def test_memory_vault_tenant_isolation_and_ttl() -> None:
    vault = MemoryVault(master_key=os.urandom(32), ttl_seconds=1)
    token = "[PII_PAN_d4e5f6]"
    await vault.store_value(TENANT_A, "req_abc", token, "ABCDE1234F")

    assert await vault.get_value(TENANT_A, "req_abc", token) == "ABCDE1234F"
    assert await vault.get_value(TENANT_B, "req_abc", token) is None
    assert await vault.get_value(TENANT_A, "req_other", token) is None
    assert await vault.ping() == "memory"

    # Raw stored value must be encrypted, never plaintext.
    raw_stored = vault._store[vault_key(TENANT_A, "req_abc", token)][0]
    assert "ABCDE1234F" not in raw_stored

    # TTL expiration
    await asyncio.sleep(1.05)
    assert await vault.get_value(TENANT_A, "req_abc", token) is None
    await vault.close()


class _FakeRedis:
    def __init__(self) -> None:
        self.data: dict[str, tuple[str, int | None]] = {}
        self.closed = False

    async def set(self, key: str, value: str, ex: int | None = None) -> bool:
        self.data[key] = (value, ex)
        return True

    async def get(self, key: str) -> str | None:
        item = self.data.get(key)
        return item[0] if item else None

    async def delete(self, key: str) -> int:
        return 1 if self.data.pop(key, None) is not None else 0

    async def ping(self) -> bool:
        return True

    async def aclose(self) -> None:
        self.closed = True


async def test_redis_vault_key_format_and_encryption() -> None:
    fake = _FakeRedis()
    vault = RedisVault(redis_client=fake, master_key=os.urandom(32), ttl_seconds=300)  # type: ignore[arg-type]
    token = "[PII_UPI_a1b2c3]"

    await vault.store_value(TENANT_A, "req_42", token, "rahul@okaxis")
    expected_key = f"dpdp:vault:{TENANT_A}:req_42:{token}"
    assert expected_key in fake.data
    stored_val, stored_ttl = fake.data[expected_key]
    assert stored_ttl == 300
    assert "rahul@okaxis" not in stored_val

    assert await vault.get_value(TENANT_A, "req_42", token) == "rahul@okaxis"
    assert await vault.get_value(TENANT_B, "req_42", token) is None
    assert await vault.ping() == "ok"

    await vault.delete_value(TENANT_A, "req_42", token)
    assert expected_key not in fake.data
    await vault.close()
    assert fake.closed is True
