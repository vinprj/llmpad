"""Unit tests for noisy Hinglish & OCR Indian PII detection."""

from __future__ import annotations

from app.scrubbers.indian_pii import compute_verhoeff_check_digit
from app.scrubbers.pipeline import redact_text


def _valid_aadhaar(prefix_11: str) -> str:
    return f"{prefix_11}{compute_verhoeff_check_digit(prefix_11)}"


def test_spoken_hinglish_aadhaar() -> None:
    text = "mera aadhaar chaar paanch chhe saat aath nau shunya ek do teen chaar paanch hai"
    redacted, entities, _ = redact_text(text)
    assert "chaar paanch chhe" not in redacted
    assert any(e.type == "AADHAAR" and e.detector == "hinglish" for e in entities)


def test_spoken_english_phone_with_double() -> None:
    text = "my mobile number is double nine eight seven six five four three two one"
    redacted, entities, _ = redact_text(text)
    assert "double nine eight" not in redacted
    assert any(e.type == "PHONE" and e.detector == "hinglish" for e in entities)


def test_spoken_devanagari_aadhaar() -> None:
    text = "मेरा आधार नंबर चार पांच छह सात आठ नौ शून्य एक दो तीन चार पांच है"
    redacted, entities, _ = redact_text(text)
    assert "चार पांच छह" not in redacted
    assert any(e.type == "AADHAAR" and e.detector == "hinglish" for e in entities)


def test_ocr_confusable_aadhaar_and_phone() -> None:
    raw = _valid_aadhaar("45678901234")
    # Introduce OCR confusable O for 0 and l for 1.
    noisy = f"{raw[:4]} {raw[4:8].replace('0', 'O')} {raw[8:].replace('1', 'l')}"
    text = f"Adhar No: {noisy}\nMob no: 9876S 432l0"
    redacted, entities, _ = redact_text(text)
    assert noisy not in redacted
    assert "9876S 432l0" not in redacted
    types = {e.type for e in entities}
    assert "AADHAAR" in types
    assert "PHONE" in types


def test_ocr_split_line_aadhaar_and_phone() -> None:
    raw = _valid_aadhaar("56789012345")
    split = f"{raw[:4]} {raw[4:8]}\n{raw[8:]}"
    text = f"UIDAI Card:\n{split}\nPhone:\n98765\n43210"
    redacted, entities, _ = redact_text(text)
    assert raw[8:] not in redacted
    assert "98765\n43210" not in redacted
    assert {e.type for e in entities} >= {"AADHAAR", "PHONE"}


def test_ocr_noisy_pan() -> None:
    cases = [
        "pan: abcde1234f",
        "PAN No: ABCDE 1234 F",
        "PAN Card: ABCDE\n1234F",
        "PAN: ABCDE I234F",
    ]
    for case in cases:
        redacted, entities, _ = redact_text(case)
        assert any(e.type == "PAN" for e in entities), f"Missed PAN in: {case!r} -> {redacted!r}"


def test_obfuscated_hinglish_upi() -> None:
    cases = [
        "mera gpay rahul at ybl hai",
        "refund bhej do priya (at) okaxis par",
        "vpa: amit_k [at] paytm",
        "phonepe id: neha.s @ okhdfcbank",
        "upi: ravi at the rate oksbi",
    ]
    for case in cases:
        redacted, entities, _ = redact_text(case)
        assert any(e.type == "UPI" for e in entities), f"Missed UPI in: {case!r} -> {redacted!r}"


def test_benign_hinglish_and_email_no_false_positives() -> None:
    text = (
        "Please meet me at home after 5 pm. Kal hum office me milenge. "
        "Order ID ORD-1042 ka status check karo and send invoice to vinit@outlook.com."
    )
    redacted, entities, _ = redact_text(text)
    assert redacted == text
    assert entities == []
