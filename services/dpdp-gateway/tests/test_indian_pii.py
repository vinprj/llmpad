"""Unit tests for structured Indian PII detection (Aadhaar Verhoeff, PAN, UPI, Phone)."""

from __future__ import annotations

import pytest

from app.scrubbers.indian_pii import (
    compute_verhoeff_check_digit,
    detect_structured_pii,
    verhoeff_checksum_valid,
)
from app.scrubbers.pipeline import PII_TOKEN_PATTERN, redact_text


def _make_valid_aadhaar(prefix_11: str) -> str:
    return f"{prefix_11}{compute_verhoeff_check_digit(prefix_11)}"


def _to_devanagari(text: str) -> str:
    return text.translate(str.maketrans("0123456789", "०१२३४५६७८९"))


def test_verhoeff_valid_and_invalid() -> None:
    aadhaar = _make_valid_aadhaar("23456789012")
    assert len(aadhaar) == 12
    assert verhoeff_checksum_valid(aadhaar) is True

    # Flip last digit -> invalid checksum
    bad_last = str((int(aadhaar[-1]) + 1) % 10)
    assert verhoeff_checksum_valid(aadhaar[:-1] + bad_last) is False

    # Swap two adjacent digits -> Verhoeff catches all transpositions
    swapped = aadhaar[:4] + aadhaar[5] + aadhaar[4] + aadhaar[6:]
    if swapped != aadhaar:
        assert verhoeff_checksum_valid(swapped) is False


@pytest.mark.parametrize("sep", [" ", "-", ""])
def test_aadhaar_formats_redacted(sep: str) -> None:
    raw = _make_valid_aadhaar("45678901234")
    formatted = f"{raw[:4]}{sep}{raw[4:8]}{sep}{raw[8:]}"
    text = f"Customer Aadhaar is {formatted} for KYC."
    redacted, entities, token_map = redact_text(text)

    assert formatted not in redacted
    assert raw not in redacted
    assert len(entities) == 1
    assert entities[0].type == "AADHAAR"
    assert entities[0].detector == "verhoeff"
    assert PII_TOKEN_PATTERN.fullmatch(entities[0].token)
    assert token_map[entities[0].token] == formatted


def test_aadhaar_devanagari_digits() -> None:
    raw = _make_valid_aadhaar("56789012345")
    dev = _to_devanagari(f"{raw[:4]} {raw[4:8]} {raw[8:]}")
    redacted, entities, _ = redact_text(f"आधार संख्या: {dev}")

    assert dev not in redacted
    assert any(e.type == "AADHAAR" and e.detector == "verhoeff" for e in entities)


def test_invalid_aadhaar_without_keyword_not_flagged() -> None:
    valid = _make_valid_aadhaar("34567890123")
    invalid = valid[:-1] + str((int(valid[-1]) + 1) % 10)
    formatted = f"{invalid[:4]} {invalid[4:8]} {invalid[8:]}"
    matches = detect_structured_pii(f"Order batch reference {formatted}.")
    assert not any(m.entity_type == "AADHAAR" for m in matches)


def test_pan_detection() -> None:
    text = "PAN card ABCDE1234F and second PAN ZYXWV9876Q submitted."
    redacted, entities, _ = redact_text(text)
    assert "ABCDE1234F" not in redacted
    assert "ZYXWV9876Q" not in redacted
    assert [e.type for e in entities] == ["PAN", "PAN"]
    assert all(e.detector == "regex" for e in entities)


def test_upi_detected_and_normal_emails_ignored() -> None:
    text = (
        "Pay to rahul.verma@okaxis, meera_k@ybl, store@paytm, raj@okhdfcbank, "
        "alice@okicici, priya@oksbi, dev@ibl, sam@axl, test@upi, kid@fam, user@freecharge, "
        "neha@jupiteraxis, bob@apl. "
        "But keep vinit@outlook.com, ops@gmail.com, support@acme.co.in untouched."
    )
    redacted, entities, _ = redact_text(text)

    upi_handles = [
        "rahul.verma@okaxis",
        "meera_k@ybl",
        "store@paytm",
        "raj@okhdfcbank",
        "alice@okicici",
        "priya@oksbi",
        "dev@ibl",
        "sam@axl",
        "test@upi",
        "kid@fam",
        "user@freecharge",
        "neha@jupiteraxis",
        "bob@apl",
    ]
    for handle in upi_handles:
        assert handle not in redacted, f"Leaked UPI handle: {handle}"

    assert "vinit@outlook.com" in redacted
    assert "ops@gmail.com" in redacted
    assert "support@acme.co.in" in redacted
    assert all(e.type == "UPI" for e in entities)
    assert len(entities) == len(upi_handles)


@pytest.mark.parametrize(
    "phone",
    [
        "+91 98765 43210",
        "+91-9876543210",
        "00919876543210",
        "09876543210",
        "98765 43210",
        "98765-43210",
        "987-654-3210",
        "9876543210",
        "६७८९०१२३४५",
    ],
)
def test_indian_phone_formats(phone: str) -> None:
    text = f"Call customer on {phone} regarding refund."
    redacted, entities, _ = redact_text(text)
    assert phone not in redacted
    assert len(entities) == 1
    assert entities[0].type == "PHONE"


def test_aadhaar_takes_precedence_over_phone_overlap() -> None:
    # Aadhaar whose last 10 digits start with 8 (could otherwise look like a phone number).
    aadhaar = _make_valid_aadhaar("23898765432")
    redacted, entities, _ = redact_text(f"UID: {aadhaar}")
    assert aadhaar not in redacted
    assert len(entities) == 1
    assert entities[0].type == "AADHAAR"


def test_same_canonical_pii_shares_token_within_request() -> None:
    aadhaar = _make_valid_aadhaar("45678901234")
    spaced = f"{aadhaar[:4]} {aadhaar[4:8]} {aadhaar[8:]}"
    text = f"First: {spaced}. Second: {aadhaar}."
    redacted, entities, token_map = redact_text(text)
    assert len(entities) == 2
    assert entities[0].token == entities[1].token
    assert len(token_map) == 1
    assert spaced not in redacted
    assert aadhaar not in redacted
