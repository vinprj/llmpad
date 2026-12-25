"""Structured Indian PII detectors: Aadhaar (Verhoeff), PAN, UPI IDs, and Phone numbers."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.schemas import DetectorType, EntityType

# Standard Verhoeff tables for UIDAI Aadhaar checksum validation.
_VERHOEFF_D: tuple[tuple[int, ...], ...] = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)

_VERHOEFF_P: tuple[tuple[int, ...], ...] = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)

_VERHOEFF_INV: tuple[int, ...] = (0, 4, 3, 2, 1, 5, 6, 7, 8, 9)

# 1-to-1 length-preserving Devanagari digit translation table.
_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Comprehensive realistic Indian UPI / PSP handles (lowercase, no dots).
KNOWN_UPI_HANDLES: frozenset[str] = frozenset(
    {
        "okaxis",
        "okicici",
        "oksbi",
        "okhdfcbank",
        "ybl",
        "paytm",
        "ibl",
        "axl",
        "upi",
        "apl",
        "yapl",
        "rapl",
        "fam",
        "fampay",
        "freecharge",
        "jupiteraxis",
        "sliceaxis",
        "slc",
        "axisbank",
        "axisb",
        "axisgo",
        "icici",
        "myicici",
        "tapicici",
        "sbi",
        "hdfcbank",
        "hdfc",
        "kotak",
        "kmb",
        "indus",
        "pnb",
        "bob",
        "barodampay",
        "cnrb",
        "unionbank",
        "idbi",
        "federal",
        "rbl",
        "yesbank",
        "yesbankltd",
        "yespay",
        "superyes",
        "equitas",
        "bandhan",
        "au",
        "aubank",
        "idfcbank",
        "idfcf",
        "hsbc",
        "citi",
        "scb",
        "dbs",
        "jio",
        "jioaxis",
        "airtel",
        "mairtel",
        "airtelpaymentsbank",
        "postbank",
        "ippb",
        "payzapp",
        "pz",
        "amazonpay",
        "naviaxis",
        "timecosmos",
        "waaxis",
        "wahdfcbank",
        "waicici",
        "wasbi",
        "phonepe",
        "gpay",
        "bhim",
        "cred",
        "groww",
        "zerodha",
        "mobikwik",
        "ikwik",
        "imobile",
        "mbk",
        "mbkns",
        "nsdl",
        "fi",
        "niyo",
        "niyox",
        "epifi",
        "onecard",
        "pingpay",
        "kbl",
        "kvb",
        "sib",
        "csb",
        "tmb",
        "cub",
        "ujjivan",
        "suryoday",
        "esaf",
        "fincare",
        "utkarsh",
        "central",
        "iob",
        "indianbank",
        "mahb",
        "psb",
        "uco",
        "bom",
        "boi",
        "cbi",
        "dlb",
        "karb",
        "srcb",
        "tjsb",
        "svc",
        "nkgsb",
        "abhyudaya",
        "cosmos",
        "saraswat",
        "bajaj",
        "bajajfinserv",
        "tata",
        "tataneu",
        "neu",
        "slice",
        "kiwi",
        "jupiter",
        "moneyview",
        "ptaxis",
        "pthdfc",
        "ptsbi",
        "ptyes",
        "ptys",
        "fkaxis",
        "fkhdfc",
        "okpay",
        "okpayaxis",
        "okpayicici",
        "shriram",
        "allbank",
        "albk",
        "andb",
        "corp",
        "dena",
        "obc",
        "synd",
        "vijaya",
    }
)

_UPI_HANDLE_SUFFIXES: tuple[str, ...] = (
    "hdfcbank",
    "axisbank",
    "yesbank",
    "okaxis",
    "okicici",
    "okhdfc",
    "oksbi",
    "paytm",
    "payments",
    "axis",
    "icici",
    "hdfc",
    "bank",
    "pay",
    "upi",
    "ybl",
    "ibl",
    "axl",
    "sbi",
)

# Regex patterns (applied to Devanagari-digit-normalized text of identical length).
_AADHAAR_RE = re.compile(
    r"(?<!\d)(\d{4}[ \t\u00a0\-]*\d{4}[ \t\u00a0\-]*\d{4})(?!\d)"
)
_AADHAAR_KEYWORD_RE = re.compile(
    r"\b(?:aadhaar|aadhar|adhar|aadar|uid|uidai)\b|आधार", re.IGNORECASE
)
_PAN_RE = re.compile(r"(?<![A-Za-z0-9])([A-Z]{5}[0-9]{4}[A-Z])(?![A-Za-z0-9])")
_UPI_RE = re.compile(
    r"(?<![A-Za-z0-9._%+\-])([A-Za-z0-9][A-Za-z0-9._\-]{1,63})@([A-Za-z][A-Za-z0-9]{1,31})(?![A-Za-z0-9\-_])(?!\.[A-Za-z0-9])"
)
_UPI_KEYWORD_RE = re.compile(
    r"\b(?:upi|vpa|gpay|google\s*pay|phonepe|paytm|bhim|bheem)\b|यूपीआई", re.IGNORECASE
)
_PHONE_RE = re.compile(
    r"(?<![\d+])(?:(?:\+|00)91[ \t\-./]?|91[ \t\-./]|0)?([6-9]\d{4}[ \t\-.\u00a0]?\d{5}|[6-9]\d{3}[ \t\-.\u00a0]\d{6}|[6-9]\d{2}[ \t\-.\u00a0]\d{3}[ \t\-.\u00a0]\d{4}|[6-9]\d{3}[ \t\-.\u00a0]\d{3}[ \t\-.\u00a0]\d{3})(?!\d)"
)
_PHONE_PREFIX_RE = re.compile(
    r"(?<![\d+])(?:(?:\+91|0091|91)[ \t\-.\u00a0]?|0[ \t\-.\u00a0]?)([6-9]\d{9})(?!\d)"
)


@dataclass(frozen=True)
class RawMatch:
    entity_type: EntityType
    start: int
    end: int
    confidence: float
    detector: DetectorType
    raw_value: str
    canonical_value: str


def normalize_digits(text: str) -> str:
    """Convert Devanagari digits (०-९) to ASCII digits preserving string length."""
    return text.translate(_DEVANAGARI_DIGITS)


def verhoeff_checksum_valid(digits: str) -> bool:
    """Return True if the digit string passes the Verhoeff checksum."""
    if not digits or not digits.isdigit():
        return False
    c = 0
    for idx, ch in enumerate(reversed(digits)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[idx % 8][int(ch)]]
    return c == 0


def compute_verhoeff_check_digit(digits_11: str) -> str:
    """Compute the Verhoeff check digit for an 11-digit numeric string."""
    if len(digits_11) != 11 or not digits_11.isdigit():
        raise ValueError("Expected exactly 11 ASCII digits")
    c = 0
    for idx, ch in enumerate(reversed(digits_11)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[(idx + 1) % 8][int(ch)]]
    return str(_VERHOEFF_INV[c])


def is_valid_upi_handle(handle: str, has_upi_keyword: bool = False) -> bool:
    """Validate whether the suffix after '@' is a realistic Indian UPI PSP handle.

    Normal email domains (e.g. outlook.com, gmail.com, acme.co.in) contain a dot
    or do not match Indian bank/PSP handles and are rejected.
    """
    h = handle.lower().strip()
    if not h or "." in h:
        return False
    if h in KNOWN_UPI_HANDLES:
        return True
    if any(h.endswith(suffix) for suffix in _UPI_HANDLE_SUFFIXES):
        return True
    if h.startswith("ok") and len(h) >= 4 and h[2:].isalpha():
        return True
    return has_upi_keyword and len(h) >= 2 and h.isalnum() and h not in {
        "localhost",
        "example",
        "domain",
        "email",
        "mail",
    }


def _has_keyword_near(text: str, start: int, end: int, pattern: re.Pattern[str], window: int = 40) -> bool:
    lo = max(0, start - window)
    hi = min(len(text), end + window)
    return bool(pattern.search(text[lo:hi]))


def _has_digit_only_match(text: str, start: int, end: int) -> bool:
    # Ensure we aren't matching a slice of a longer numeric sequence separated by no space.
    if start > 0 and text[start - 1].isdigit():
        return False
    return not (end < len(text) and text[end].isdigit())


def detect_structured_pii(text: str) -> list[RawMatch]:
    """Detect structured Indian PII entities in text."""
    if not text:
        return []

    norm = normalize_digits(text)
    matches: list[RawMatch] = []

    # 1. Aadhaar (12 digits with exact Verhoeff checksum)
    for m in _AADHAAR_RE.finditer(norm):
        raw_span = text[m.start() : m.end()]
        digits = re.sub(r"\D", "", m.group(1))
        if len(digits) != 12:
            continue
        has_kw = _has_keyword_near(norm, m.start(), m.end(), _AADHAAR_KEYWORD_RE)
        # UIDAI Aadhaar numbers begin with 2-9; allow 0/1 only with explicit keyword + Verhoeff.
        if digits[0] in {"0", "1"} and not has_kw:
            continue
        if verhoeff_checksum_valid(digits):
            matches.append(
                RawMatch(
                    entity_type="AADHAAR",
                    start=m.start(),
                    end=m.end(),
                    confidence=0.99,
                    detector="verhoeff",
                    raw_value=raw_span,
                    canonical_value=digits,
                )
            )

    # 2. PAN ([A-Z]{5}[0-9]{4}[A-Z])
    for m in _PAN_RE.finditer(norm):
        raw_span = text[m.start() : m.end()]
        pan_canon = m.group(1).upper()
        matches.append(
            RawMatch(
                entity_type="PAN",
                start=m.start(),
                end=m.end(),
                confidence=0.99,
                detector="regex",
                raw_value=raw_span,
                canonical_value=pan_canon,
            )
        )

    # 3. UPI IDs (reject normal emails like user@outlook.com)
    for m in _UPI_RE.finditer(norm):
        user_part, handle_part = m.group(1), m.group(2)
        # Guard against email domains like user@outlook.com where '.' is followed by a domain label,
        # while still catching UPI IDs at the end of a sentence (e.g. "pay bob@apl.").
        if (
            m.end() + 1 < len(norm)
            and norm[m.end()] == "."
            and norm[m.end() + 1].isalnum()
        ):
            continue
        has_kw = _has_keyword_near(norm, m.start(), m.end(), _UPI_KEYWORD_RE, window=36)
        if not is_valid_upi_handle(handle_part, has_upi_keyword=has_kw):
            continue
        raw_span = text[m.start() : m.end()]
        matches.append(
            RawMatch(
                entity_type="UPI",
                start=m.start(),
                end=m.end(),
                confidence=0.98 if handle_part.lower() in KNOWN_UPI_HANDLES else 0.90,
                detector="regex",
                raw_value=raw_span,
                canonical_value=f"{user_part.lower()}@{handle_part.lower()}",
            )
        )

    # 4. Indian Phone numbers (prefixed +91/0091/91/0 or grouped/compact 10 digits starting [6-9])
    for m in _PHONE_PREFIX_RE.finditer(norm):
        if not _has_digit_only_match(norm, m.start(), m.end()):
            continue
        digits = m.group(1)
        raw_span = text[m.start() : m.end()]
        matches.append(
            RawMatch(
                entity_type="PHONE",
                start=m.start(),
                end=m.end(),
                confidence=0.97,
                detector="regex",
                raw_value=raw_span,
                canonical_value=digits,
            )
        )

    for m in _PHONE_RE.finditer(norm):
        if not _has_digit_only_match(norm, m.start(), m.end()):
            continue
        digits = re.sub(r"\D", "", m.group(1))
        if len(digits) != 10 or digits[0] not in "6789":
            continue
        # Ensure we didn't catch the tail of an adjacent digit+hyphen block like an Aadhaar chunk.
        raw_span = text[m.start() : m.end()]
        if re.search(r"\d$", norm[max(0, m.start() - 2) : m.start()]) and m.start() >= 4:
            # Check if preceded by e.g. "2345 " (likely part of a 12-digit number)
            prefix_slice = norm[max(0, m.start() - 5) : m.start()]
            if re.search(r"\d{4}[ \t\-]$", prefix_slice):
                continue
        matches.append(
            RawMatch(
                entity_type="PHONE",
                start=m.start(),
                end=m.end(),
                confidence=0.94,
                detector="regex",
                raw_value=raw_span,
                canonical_value=digits,
            )
        )

    return matches
