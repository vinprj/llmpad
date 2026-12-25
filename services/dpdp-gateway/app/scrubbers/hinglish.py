"""Noisy Hinglish & OCR PII detectors (word digits, confusables, split lines, obfuscated UPI)."""

from __future__ import annotations

import re

from app.scrubbers.indian_pii import (
    RawMatch,
    is_valid_upi_handle,
    normalize_digits,
    verhoeff_checksum_valid,
)

# Keyword patterns for context boosting (English + Hinglish + Devanagari).
_AADHAAR_KW_RE = re.compile(
    r"\b(?:aadhaar|aadhar|adhar|aadar|adharr|uid|uidai|aadhr|card\s*no\.?)\b|आधार",
    re.IGNORECASE,
)
_PAN_KW_RE = re.compile(
    r"\b(?:pan|pancard|pan\s*card|permanent\s*account)\b|पैन",
    re.IGNORECASE,
)
_UPI_KW_RE = re.compile(
    r"\b(?:upi|vpa|gpay|google\s*pay|phonepe|phone\s*pe|paytm|bhim|bheem|handle|transfer)\b|यूपीआई",
    re.IGNORECASE,
)
_PHONE_KW_RE = re.compile(
    r"\b(?:mobile|mob|phone|ph|cell|contact|number|num|no\.?|call|whatsapp|wa|mera|meri|apna)\b|मोबाइल|फ़ोन|फोन|नंबर",
    re.IGNORECASE,
)

# Spoken/word digit map (English, Hinglish, Devanagari).
_WORD_DIGITS: dict[str, str] = {
    # English
    "zero": "0",
    "oh": "0",
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    # Hinglish / Romanized Hindi
    "shunya": "0",
    "sunya": "0",
    "sifr": "0",
    "ek": "1",
    "do": "2",
    "teen": "3",
    "tin": "3",
    "chaar": "4",
    "char": "4",
    "paanch": "5",
    "panch": "5",
    "chhe": "6",
    "chhah": "6",
    "che": "6",
    "saat": "7",
    "sat": "7",
    "aath": "8",
    "ath": "8",
    "nau": "9",
    "nao": "9",
    # Devanagari words
    "शून्य": "0",
    "सिफर": "0",
    "एक": "1",
    "दो": "2",
    "तीन": "3",
    "चार": "4",
    "पांच": "5",
    "पाँच": "5",
    "छह": "6",
    "छः": "6",
    "चे": "6",
    "सात": "7",
    "आठ": "8",
    "नौ": "9",
}

_MULTIPLIERS: dict[str, int] = {
    "double": 2,
    "doble": 2,
    "triple": 3,
}

# Tokenizer for word-digit runs (words, single digits, Devanagari tokens).
_WORD_TOKEN_RE = re.compile(r"[A-Za-z]+|[\u0900-\u097F]+|\d+")

# OCR character-to-digit confusables (applied conservatively inside numeric candidates).
_OCR_TO_DIGIT: dict[str, str] = {
    "O": "0",
    "o": "0",
    "Q": "0",
    "D": "0",
    "I": "1",
    "l": "1",
    "|": "1",
    "i": "1",
    "Z": "2",
    "z": "2",
    "S": "5",
    "s": "5",
    "B": "8",
}

# OCR digit-to-letter confusables for PAN letter positions.
_OCR_TO_LETTER: dict[str, str] = {
    "0": "O",
    "1": "I",
    "2": "Z",
    "5": "S",
    "8": "B",
    "6": "G",
}

# Split-line / spaced Aadhaar-like numeric groups (allowing \n and OCR confusable chars).
_OCR_NUMERIC_RUN_RE = re.compile(
    r"(?<![A-Za-z0-9])([0-9OoIl|SsBZz][0-9OoIl|SsBZz \t\r\n.\-/\u00a0]{9,28}[0-9OoIl|SsBZz])(?![A-Za-z0-9])"
)

# PAN allowing lowercase, internal spaces/newlines, and OCR confusables.
_OCR_PAN_RE = re.compile(
    r"(?<![A-Za-z0-9])([A-Za-z012568]{1}[ \t\r\n\-]?[A-Za-z012568]{1}[ \t\r\n\-]?[A-Za-z012568]{1}[ \t\r\n\-]?[A-Za-z012568]{1}[ \t\r\n\-]?[A-Za-z012568]{1}[ \t\r\n\-]?[0-9OoIl|SsBZz]{1}[ \t\r\n\-]?[0-9OoIl|SsBZz]{1}[ \t\r\n\-]?[0-9OoIl|SsBZz]{1}[ \t\r\n\-]?[0-9OoIl|SsBZz]{1}[ \t\r\n\-]?[A-Za-z012568])(?![A-Za-z0-9])"
)

# Obfuscated UPI handles: "rahul at ybl", "rahul (at) okaxis", "rahul [at] paytm", "rahul @ okaxis".
_OBFUSCATED_UPI_RE = re.compile(
    r"(?<![A-Za-z0-9._\-])([A-Za-z0-9][A-Za-z0-9._\-]{1,63})"
    r"(?:\s*(?:\(\s*at\s*\)|\[\s*at\s*\]|\{\s*at\s*\}|@\s*|\s+at\s+the\s+rate\s+|\s+at\s+|\s+ऐट\s+))\s*"
    r"([A-Za-z][A-Za-z0-9]{1,31})(?![A-Za-z0-9\-_])(?!\.[A-Za-z0-9])",
    re.IGNORECASE,
)

# Multi-line phone with optional +91/0 and newline between halves.
_SPLIT_PHONE_RE = re.compile(
    r"(?<![\d+])(?:(?:\+|00)?91[ \t\r\n\-./]?|0)?([6-9]\d{4}[ \t\r\n\-.\u00a0]+\d{5}|[6-9]\d{2}[ \t\r\n\-.\u00a0]+\d{3}[ \t\r\n\-.\u00a0]+\d{4}|[6-9]\d{3}[ \t\r\n\-.\u00a0]+\d{3}[ \t\r\n\-.\u00a0]+\d{3})(?!\d)"
)


def _has_kw(text: str, start: int, end: int, pattern: re.Pattern[str], window: int = 50) -> bool:
    lo = max(0, start - window)
    hi = min(len(text), end + window)
    return bool(pattern.search(text[lo:hi]))


def _normalize_ocr_digits(chunk: str) -> tuple[str, int, int] | None:
    """Convert a candidate string with OCR confusables into digits.

    Returns (digits, real_digit_count, substituted_count) or None if non-confusable alpha exists.
    """
    digits: list[str] = []
    real_digits = 0
    substitutions = 0
    for ch in chunk:
        if ch.isdigit():
            digits.append(ch)
            real_digits += 1
        elif ch in _OCR_TO_DIGIT:
            digits.append(_OCR_TO_DIGIT[ch])
            substitutions += 1
        elif ch in " \t\r\n.-/\u00a0":
            continue
        else:
            return None
    return "".join(digits), real_digits, substitutions


def _detect_word_digits(text: str, norm: str) -> list[RawMatch]:
    """Detect spoken/word-based Aadhaar and Phone numbers in English/Hinglish/Devanagari."""
    matches: list[RawMatch] = []
    tokens = list(_WORD_TOKEN_RE.finditer(norm))
    n = len(tokens)
    i = 0

    while i < n:
        # Try to accumulate a contiguous sequence of word digits / single digits / multipliers.
        run_digits: list[str] = []
        run_start = tokens[i].start()
        run_end = tokens[i].end()
        j = i
        pending_mult = 1
        has_word_token = False

        while j < n:
            tok_m = tokens[j]
            tok = tok_m.group(0).lower()
            # Only allow whitespace/punctuation separators between tokens in a single run.
            if j > i:
                gap = norm[tokens[j - 1].end() : tok_m.start()]
                if len(gap) > 4 or not re.fullmatch(r"[\s,.\-:/;|]*", gap):
                    break

            if tok in _MULTIPLIERS:
                pending_mult = _MULTIPLIERS[tok]
                has_word_token = True
                run_end = tok_m.end()
                j += 1
                continue
            if tok in _WORD_DIGITS:
                run_digits.extend([_WORD_DIGITS[tok]] * pending_mult)
                pending_mult = 1
                has_word_token = True
                run_end = tok_m.end()
                j += 1
                continue
            if tok.isdigit() and len(tok) <= 4:
                run_digits.extend(list(tok) * pending_mult)
                pending_mult = 1
                run_end = tok_m.end()
                j += 1
                continue
            break

        if has_word_token and len(run_digits) >= 10:
            digit_str = "".join(run_digits)
            if len(digit_str) == 12:
                has_aadhaar_kw = _has_kw(norm, run_start, run_end, _AADHAAR_KW_RE)
                if has_aadhaar_kw or verhoeff_checksum_valid(digit_str):
                    matches.append(
                        RawMatch(
                            entity_type="AADHAAR",
                            start=run_start,
                            end=run_end,
                            confidence=0.93 if verhoeff_checksum_valid(digit_str) else 0.87,
                            detector="hinglish",
                            raw_value=text[run_start:run_end],
                            canonical_value=digit_str,
                        )
                    )
                    i = j
                    continue
            elif len(digit_str) == 10 and digit_str[0] in "6789":
                if _has_kw(norm, run_start, run_end, _PHONE_KW_RE):
                    matches.append(
                        RawMatch(
                            entity_type="PHONE",
                            start=run_start,
                            end=run_end,
                            confidence=0.90,
                            detector="hinglish",
                            raw_value=text[run_start:run_end],
                            canonical_value=digit_str,
                        )
                    )
                    i = j
                    continue
            elif (
                len(digit_str) == 12
                and digit_str.startswith("91")
                and digit_str[2] in "6789"
                and _has_kw(norm, run_start, run_end, _PHONE_KW_RE)
            ):
                matches.append(
                    RawMatch(
                        entity_type="PHONE",
                        start=run_start,
                        end=run_end,
                        confidence=0.90,
                        detector="hinglish",
                        raw_value=text[run_start:run_end],
                        canonical_value=digit_str[2:],
                    )
                )
                i = j
                continue

        i += 1

    return matches


def _detect_ocr_numeric(text: str, norm: str) -> list[RawMatch]:
    """Detect OCR-corrupted or split-line Aadhaar & Phone numbers."""
    matches: list[RawMatch] = []

    for m in _OCR_NUMERIC_RUN_RE.finditer(norm):
        candidate = m.group(1)
        parsed = _normalize_ocr_digits(candidate)
        if parsed is None:
            continue
        digits, real_digits, subs = parsed
        has_newline = "\n" in candidate or "\r" in candidate
        has_aadhaar_kw = _has_kw(norm, m.start(), m.end(), _AADHAAR_KW_RE)
        has_phone_kw = _has_kw(norm, m.start(), m.end(), _PHONE_KW_RE)

        # Handle 12-digit +91/91-prefixed Indian mobile numbers before generic 12-digit Aadhaar.
        if (
            len(digits) == 12
            and digits.startswith("91")
            and digits[2] in "6789"
            and real_digits >= 8
            and has_phone_kw
            and not has_aadhaar_kw
        ):
            start_idx = m.start() - 1 if m.start() > 0 and norm[m.start() - 1] == "+" else m.start()
            matches.append(
                RawMatch(
                    entity_type="PHONE",
                    start=start_idx,
                    end=m.end(),
                    confidence=0.90 if subs == 0 else 0.87,
                    detector="ocr",
                    raw_value=text[start_idx : m.end()],
                    canonical_value=digits[2:],
                )
            )
            continue

        # Avoid turning random text strings into numbers; require majority real digits.
        if len(digits) == 12:
            if real_digits < 7:
                continue
            if subs == 0 and not has_newline and verhoeff_checksum_valid(digits):
                # Already handled cleanly by structured detector (unless spaced weirdly like 23 45 ...).
                matches.append(
                    RawMatch(
                        entity_type="AADHAAR",
                        start=m.start(),
                        end=m.end(),
                        confidence=0.97,
                        detector="ocr",
                        raw_value=text[m.start() : m.end()],
                        canonical_value=digits,
                    )
                )
            elif verhoeff_checksum_valid(digits) and (digits[0] not in {"0", "1"} or has_aadhaar_kw):
                matches.append(
                    RawMatch(
                        entity_type="AADHAAR",
                        start=m.start(),
                        end=m.end(),
                        confidence=0.94,
                        detector="ocr",
                        raw_value=text[m.start() : m.end()],
                        canonical_value=digits,
                    )
                )
            elif has_aadhaar_kw and digits[0] not in {"0", "1"}:
                # Keyword-anchored OCR Aadhaar whose checksum may be off by 1 misread digit.
                matches.append(
                    RawMatch(
                        entity_type="AADHAAR",
                        start=m.start(),
                        end=m.end(),
                        confidence=0.86,
                        detector="ocr",
                        raw_value=text[m.start() : m.end()],
                        canonical_value=digits,
                    )
                )
        elif len(digits) == 10 and digits[0] in "6789" and real_digits >= 6:
            has_spaces_or_sep = bool(re.search(r"[ \t\r\n.\-/\u00a0]", candidate))
            if has_phone_kw and (subs > 0 or has_newline or has_spaces_or_sep):
                matches.append(
                    RawMatch(
                        entity_type="PHONE",
                        start=m.start(),
                        end=m.end(),
                        confidence=0.90 if subs == 0 else 0.86,
                        detector="ocr",
                        raw_value=text[m.start() : m.end()],
                        canonical_value=digits,
                    )
                )
        elif len(digits) == 11 and digits.startswith("0") and digits[1] in "6789" and real_digits >= 7:
            if has_phone_kw and (subs > 0 or has_newline):
                matches.append(
                    RawMatch(
                        entity_type="PHONE",
                        start=m.start(),
                        end=m.end(),
                        confidence=0.86,
                        detector="ocr",
                        raw_value=text[m.start() : m.end()],
                        canonical_value=digits[1:],
                    )
                )
        elif (
            len(digits) == 12
            and digits.startswith("91")
            and digits[2] in "6789"
            and real_digits >= 8
            and has_phone_kw
            and (subs > 0 or has_newline)
        ):
            matches.append(
                RawMatch(
                    entity_type="PHONE",
                    start=m.start(),
                    end=m.end(),
                    confidence=0.86,
                    detector="ocr",
                    raw_value=text[m.start() : m.end()],
                    canonical_value=digits[2:],
                )
            )

    for m in _SPLIT_PHONE_RE.finditer(norm):
        raw_span = text[m.start() : m.end()]
        if "\n" not in raw_span and "\r" not in raw_span:
            continue
        digits = re.sub(r"\D", "", m.group(1))
        if len(digits) == 10 and digits[0] in "6789":
            matches.append(
                RawMatch(
                    entity_type="PHONE",
                    start=m.start(),
                    end=m.end(),
                    confidence=0.90,
                    detector="ocr",
                    raw_value=raw_span,
                    canonical_value=digits,
                )
            )

    return matches


def _normalize_ocr_pan(compact: str) -> tuple[str | None, int]:
    """Normalize a 10-character PAN candidate with positional OCR correction.

    Returns (normalized_pan, ocr_substitution_count).
    """
    if len(compact) != 10:
        return None, 0

    chars = list(compact)
    subs = 0
    for idx in (0, 1, 2, 3, 4, 9):
        ch = chars[idx]
        if ch.isalpha():
            chars[idx] = ch.upper()
        elif ch in _OCR_TO_LETTER:
            chars[idx] = _OCR_TO_LETTER[ch]
            subs += 1
        else:
            return None, 0

    for idx in (5, 6, 7, 8):
        ch = chars[idx]
        if ch.isdigit():
            continue
        elif ch in _OCR_TO_DIGIT:
            chars[idx] = _OCR_TO_DIGIT[ch]
            subs += 1
        else:
            return None, 0

    normalized = "".join(chars)
    if not re.fullmatch(r"[A-Z]{5}[0-9]{4}[A-Z]", normalized):
        return None, 0
    return normalized, subs


def _detect_ocr_pan(text: str, norm: str) -> list[RawMatch]:
    """Detect lowercased, spaced, split-line, or OCR-noisy PAN numbers."""
    matches: list[RawMatch] = []

    for m in _OCR_PAN_RE.finditer(norm):
        raw_chunk = m.group(1)
        compact = re.sub(r"[ \t\r\n\-]+", "", raw_chunk)
        if len(compact) != 10:
            continue
        # Skip pure alpha words.
        if compact.isalpha():
            continue

        # Already exact uppercase structured PAN? Leave for structured detector.
        if re.fullmatch(r"[A-Z]{5}[0-9]{4}[A-Z]", raw_chunk):
            continue

        has_pan_kw = _has_kw(norm, m.start(), m.end(), _PAN_KW_RE)
        pan_norm, subs = _normalize_ocr_pan(compact)
        if pan_norm is None:
            continue

        # Without a PAN keyword, be conservative: allow case/spaces with 0 substitutions,
        # or at most 1 substitution when there are >= 3 real digits and >= 5 real letters.
        real_digits = sum(1 for c in compact if c.isdigit())
        real_letters = sum(1 for c in compact if c.isalpha())
        if not has_pan_kw and (subs > 1 or real_digits < 3 or real_letters < 5):
            continue
        if has_pan_kw and (subs > 2 or real_digits < 2):
            continue

        # Reject date-like or obvious non-PAN patterns that had zero spaces and heavy substitution.
        # Allow lowercased exact 0-sub PANs, require keyword for mixed-case noisy OCR.
        if (
            not has_pan_kw
            and subs >= 1
            and real_digits == 4
            and compact[:5].isupper() is False
            and not (compact[0:5].isalpha() and compact[5:9].isdigit() and compact[9].isalpha())
        ):
            continue

        has_newline = "\n" in raw_chunk or "\r" in raw_chunk
        detector = "ocr" if (subs > 0 or has_newline) else "hinglish"
        confidence = 0.94 if subs == 0 else (0.89 if has_pan_kw else 0.84)
        matches.append(
            RawMatch(
                entity_type="PAN",
                start=m.start(),
                end=m.end(),
                confidence=confidence,
                detector=detector,
                raw_value=text[m.start() : m.end()],
                canonical_value=pan_norm,
            )
        )

    return matches


def _detect_obfuscated_upi(text: str, norm: str) -> list[RawMatch]:
    """Detect obfuscated UPI IDs like 'rahul at ybl', 'rahul (at) okaxis', 'rahul @ paytm'."""
    matches: list[RawMatch] = []

    for m in _OBFUSCATED_UPI_RE.finditer(norm):
        raw_span = text[m.start() : m.end()]
        user_part, handle_part = m.group(1), m.group(2)

        # Skip normal literal '@' with no spaces (handled by structured detector).
        if "@" in raw_span and not re.search(r"@\s+|\s+@", raw_span):
            continue

        # Avoid matching ordinary email domains like "user at outlook.com", while allowing
        # sentence-ending punctuation such as "pay bob at apl.".
        if (
            m.end() + 1 < len(norm)
            and norm[m.end()] == "."
            and norm[m.end() + 1].isalnum()
        ):
            continue

        has_kw = _has_kw(norm, m.start(), m.end(), _UPI_KW_RE, window=45)
        if not is_valid_upi_handle(handle_part, has_upi_keyword=False):
            continue

        # Extra safety for short prose words: require real PSP handle or keyword.
        if user_part.lower() in {"meet", "call", "reach", "mail", "stay", "work", "look"} and not has_kw:
            continue

        matches.append(
            RawMatch(
                entity_type="UPI",
                start=m.start(),
                end=m.end(),
                confidence=0.92 if has_kw else 0.87,
                detector="hinglish",
                raw_value=raw_span,
                canonical_value=f"{user_part.lower()}@{handle_part.lower()}",
            )
        )

    return matches


def detect_hinglish_ocr_pii(text: str) -> list[RawMatch]:
    """Run all Hinglish and OCR noisy Indian PII detectors."""
    if not text:
        return []

    norm = normalize_digits(text)
    results: list[RawMatch] = []
    results.extend(_detect_word_digits(text, norm))
    results.extend(_detect_ocr_numeric(text, norm))
    results.extend(_detect_ocr_pan(text, norm))
    results.extend(_detect_obfuscated_upi(text, norm))
    return results
