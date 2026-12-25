"""SSE chunk-boundary buffer for atomic `[PII_<TYPE>_<6-hex>]` token rehydration."""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable

_FULL_TOKEN_RE = re.compile(r"\[PII_(?:AADHAAR|PAN|UPI|PHONE)_[0-9a-f]{6}\]")
_MAX_TOKEN_LEN = len("[PII_AADHAAR_000000]")  # 20 chars

# Matches any valid prefix of `[PII_(AADHAAR|PAN|UPI|PHONE)_<6-hex>]`.
_TOKEN_PREFIX_RE = re.compile(
    r"^\[(?:"
    r"P(?:I(?:I(?:_(?:"
    r"A(?:A(?:D(?:H(?:A(?:A(?:R(?:_[0-9a-f]{0,6}\]?)?)?)?)?)?)?)?"
    r"|P(?:A(?:N(?:_[0-9a-f]{0,6}\]?)?)?|H(?:O(?:N(?:E(?:_[0-9a-f]{0,6}\]?)?)?)?)?)?"
    r"|U(?:P(?:I(?:_[0-9a-f]{0,6}\]?)?)?)?"
    r")?)?)?)?"
    r")?$"
)

SyncResolver = Callable[[str], str | None]
AsyncResolver = Callable[[str], Awaitable[str | None]]


def _is_possible_token_prefix(tail: str) -> bool:
    if not tail or len(tail) > _MAX_TOKEN_LEN:
        return False
    return bool(_TOKEN_PREFIX_RE.fullmatch(tail))


class TokenStreamBuffer:
    """Buffers partial `[PII_...]` tokens across arbitrary SSE text chunk boundaries.

    Guarantees that split tokens like `[PII_AAD` + `HAAR_a1b2c3]` are never emitted
    mid-token and are resolved atomically when `rehydrate=True`.
    """

    def __init__(self, *, rehydrate: bool = True) -> None:
        self.rehydrate = rehydrate
        self._buf = ""

    def _split_ready_and_pending(self, data: str) -> tuple[str, str]:
        """Split buffer into guaranteed-safe emission text and a possible partial token tail."""
        # Look for the rightmost '[' within the max token length from the end.
        search_start = max(0, len(data) - _MAX_TOKEN_LEN)
        idx = data.rfind("[", search_start)
        if idx == -1:
            return data, ""

        tail = data[idx:]
        # If tail already ends with a full token, nothing needs to be held back.
        if _FULL_TOKEN_RE.fullmatch(tail):
            return data, ""
        # Check whether tail is a strict prefix of a valid `[PII_<TYPE>_<6-hex>]` token.
        if _is_possible_token_prefix(tail):
            return data[:idx], tail
        # Not a PII token prefix (e.g., markdown `[link]` or JSON `[1, 2`), flush immediately.
        return data, ""

    def feed(self, chunk: str, resolver: SyncResolver | None = None) -> str:
        """Process one incoming stream chunk and return safe text to emit now."""
        if not chunk:
            return ""
        combined = self._buf + chunk
        ready, pending = self._split_ready_and_pending(combined)
        self._buf = pending

        if not ready:
            return ""
        if not self.rehydrate or resolver is None:
            return ready

        return _FULL_TOKEN_RE.sub(lambda m: self._resolve_sync(m.group(0), resolver), ready)

    def flush(self, resolver: SyncResolver | None = None) -> str:
        """Flush any remaining buffered text at end-of-stream."""
        remaining = self._buf
        self._buf = ""
        if not remaining:
            return ""
        if not self.rehydrate or resolver is None:
            return remaining
        return _FULL_TOKEN_RE.sub(lambda m: self._resolve_sync(m.group(0), resolver), remaining)

    async def feed_async(self, chunk: str, resolver: AsyncResolver | None = None) -> str:
        """Async variant supporting async Redis vault lookups."""
        if not chunk:
            return ""
        combined = self._buf + chunk
        ready, pending = self._split_ready_and_pending(combined)
        self._buf = pending

        if not ready:
            return ""
        if not self.rehydrate or resolver is None:
            return ready
        return await self._replace_async(ready, resolver)

    async def flush_async(self, resolver: AsyncResolver | None = None) -> str:
        """Async flush of remaining buffered text at end-of-stream."""
        remaining = self._buf
        self._buf = ""
        if not remaining:
            return ""
        if not self.rehydrate or resolver is None:
            return remaining
        return await self._replace_async(remaining, resolver)

    @staticmethod
    def _resolve_sync(token: str, resolver: SyncResolver) -> str:
        value = resolver(token)
        return value if value is not None else token

    @staticmethod
    async def _replace_async(text: str, resolver: AsyncResolver) -> str:
        matches = list(_FULL_TOKEN_RE.finditer(text))
        if not matches:
            return text
        out: list[str] = []
        cursor = 0
        for m in matches:
            out.append(text[cursor : m.start()])
            token = m.group(0)
            resolved = await resolver(token)
            out.append(resolved if resolved is not None else token)
            cursor = m.end()
        out.append(text[cursor:])
        return "".join(out)
