"""Unit tests for SSE chunk-boundary `[PII_...]` token buffering."""

from __future__ import annotations

import pytest

from app.scrubbers.stream_buf import TokenStreamBuffer

MAPPING = {
    "[PII_AADHAAR_a1b2c3]": "2345 6789 0123",
    "[PII_PAN_d4e5f6]": "ABCDE1234F",
    "[PII_UPI_012345]": "rahul@okaxis",
    "[PII_PHONE_abcdef]": "+91 98765 43210",
}


def test_single_char_stream_never_emits_partial_token() -> None:
    text = (
        "Aadhaar [PII_AADHAAR_a1b2c3], PAN [PII_PAN_d4e5f6], "
        "UPI [PII_UPI_012345], Phone [PII_PHONE_abcdef] verified."
    )
    buf = TokenStreamBuffer(rehydrate=True)
    emitted: list[str] = []

    for ch in text:
        out = buf.feed(ch, MAPPING.get)
        # No individual emitted chunk may ever contain a partial '[PII_' marker.
        assert "[PII_" not in out
        emitted.append(out)
    tail = buf.flush(MAPPING.get)
    assert "[PII_" not in tail
    emitted.append(tail)

    full = "".join(emitted)
    assert full == (
        "Aadhaar 2345 6789 0123, PAN ABCDE1234F, "
        "UPI rahul@okaxis, Phone +91 98765 43210 verified."
    )


@pytest.mark.parametrize("chunk_size", [2, 3, 4, 5, 7, 11])
def test_arbitrary_chunk_sizes_rehydrate_atomically(chunk_size: int) -> None:
    text = "Hello [PII_AADHAAR_a1b2c3] and [PII_UPI_012345]!"
    buf = TokenStreamBuffer(rehydrate=True)
    pieces = [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]
    emitted = [buf.feed(p, MAPPING.get) for p in pieces]
    emitted.append(buf.flush(MAPPING.get))

    for out in emitted:
        assert "[PII_" not in out
    assert "".join(emitted) == "Hello 2345 6789 0123 and rahul@okaxis!"


def test_rehydrate_false_keeps_tokens_atomic_and_redacted() -> None:
    chunks = ["ID: [PII_", "AADHAAR_", "a1b2c3] done."]
    buf = TokenStreamBuffer(rehydrate=False)
    outputs = [buf.feed(c, MAPPING.get) for c in chunks]
    outputs.append(buf.flush(MAPPING.get))

    # First two chunks must NOT emit a split '[PII_' prefix.
    assert outputs[0] == "ID: "
    assert outputs[1] == ""
    assert "[PII_AADHAAR_a1b2c3]" in outputs[2]
    assert "".join(outputs) == "ID: [PII_AADHAAR_a1b2c3] done."
    assert "2345 6789 0123" not in "".join(outputs)


def test_missing_token_stays_redacted_and_normal_brackets_stream_immediately() -> None:
    buf = TokenStreamBuffer(rehydrate=True)
    assert buf.feed("See [docs] and [1, 2] ") == "See [docs] and [1, 2] "
    out = buf.feed("[PII_PAN_999999] ok", MAPPING.get)
    assert out == "[PII_PAN_999999] ok"
    assert buf.flush(MAPPING.get) == ""
