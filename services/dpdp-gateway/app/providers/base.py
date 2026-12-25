"""Provider protocol and error types."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Any


class ProviderError(RuntimeError):
    """Error raised by an upstream LLM or OCR provider."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


class LLMProvider(ABC):
    name: str

    @abstractmethod
    async def chat_completion(self, payload: dict[str, Any]) -> dict[str, Any]: ...

    @abstractmethod
    async def chat_completion_stream(self, payload: dict[str, Any]) -> AsyncIterator[str]: ...


class VisionProvider(ABC):
    name: str

    @abstractmethod
    async def extract_text(
        self,
        file_bytes: bytes,
        *,
        filename: str,
        content_type: str,
        language: str = "en-IN",
    ) -> str: ...
