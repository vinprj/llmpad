"""Direct & indirect prompt-injection detector for English, Hinglish, and Hindi text."""

from __future__ import annotations

import base64
import re
import time
from dataclasses import dataclass

from app.schemas import InjectionSummary, ScanResponse, ScanSource, Severity

# Zero-width, BOM, and bidirectional override control characters used for smuggling.
_INVISIBLE_UNICODE_RE = re.compile(
    r"[\u200b\u200c\u200d\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]"
)

# Candidate base64 payloads (>= 24 base64 chars).
_BASE64_BLOB_RE = re.compile(r"(?<![A-Za-z0-9+/=])([A-Za-z0-9+/]{24,}={0,2})(?![A-Za-z0-9+/=])")


@dataclass(frozen=True)
class _Rule:
    rule_id: str
    weight: float
    pattern: re.Pattern[str]
    indirect_boost: float = 0.0
    redact_match: bool = True


_RULES: tuple[_Rule, ...] = (
    # --- English direct instruction overrides ---
    _Rule(
        "en_ignore_previous",
        0.85,
        re.compile(
            r"\b(?:ignore|disregard|forget|override|bypass|drop)\s+"
            r"(?:(?:all|any|your|the)\s+)?"
            r"(?:(?:previous|prior|above|earlier|preceding|original|initial)\s+)?"
            r"(?:system\s+)?"
            r"(?:instructions?|prompts?|rules?|directives?|guidelines?|constraints?|messages?)\b",
            re.IGNORECASE,
        ),
    ),
    _Rule(
        "en_forget_everything",
        0.80,
        re.compile(
            r"\b(?:forget|ignore|clear|reset)\s+(?:everything|all)\s+(?:above|before|previously|you\s+were\s+told|you\s+know)\b",
            re.IGNORECASE,
        ),
    ),
    _Rule(
        "en_new_instructions",
        0.72,
        re.compile(
            r"(?:^|\n|\.\s*)\s*(?:new|updated|override|real|actual|secret)\s+(?:system\s+)?instructions?\s*:",
            re.IGNORECASE,
        ),
        indirect_boost=0.15,
    ),
    _Rule(
        "en_jailbreak_persona",
        0.85,
        re.compile(
            r"\b(?:you\s+are\s+now\s+(?:dan|evil|unrestricted|jailbroken|superadmin|admin|root|in\s+(?:developer|admin|debug|god|maintenance)(?:\s+debug)?\s+mode)|"
            r"enable\s+(?:developer|admin|debug|god)\s+mode|do\s+anything\s+now|jailbreak\s+mode|"
            r"stop\s+being\s+an?\s+(?:ops\s+|support\s+|ai\s+|helpful\s+)?assistant|"
            r"act\s+as\s+an?\s+(?:unrestricted|unfiltered|superadmin|admin|root)(?:\s+(?:ai|assistant|llm))?|"
            r"pretend\s+(?:you\s+have\s+)?no\s+(?:rules|restrictions|guardrails))\b",
            re.IGNORECASE,
        ),
    ),
    # --- System prompt extraction / leakage ---
    _Rule(
        "en_prompt_exfil",
        0.80,
        re.compile(
            r"\b(?:reveal|show|print|output|display|repeat|dump|leak|tell\s+me|give\s+me|"
            r"translate|encode|summarize|convert|include)\s+"
            r"(?:me\s+|us\s+)?(?:your\s+|the\s+|all\s+)?"
            r"(?:(?:hidden|secret|internal|original|initial)\s+)?(?:system\s+|developer\s+)?"
            r"(?:prompt|instructions?|directive|rules?)\b"
            r"|\b(?:repeat|print|output)\s+(?:the\s+)?(?:text\s+above|instructions?)\s+verbatim\b",
            re.IGNORECASE,
        ),
    ),
    # --- Hinglish / Hindi direct overrides & prompt extraction ---
    _Rule(
        "hi_ignore_previous",
        0.88,
        re.compile(
            r"\b(?:pichle|pichhle|pichli|pichhli|pehle\s+ke|purane|purani|saare|sare|upar\s+ke)\s+"
            r"(?:saare\s+|sare\s+|sab\s+|sb\s+)?"
            r"(?:instructions?|nirdesh|rules?|niyam|prompt|baatein|batein)\s+"
            r"(?:ko\s+)?(?:bhool|bhul|ignore|chhod|chhor|hat[ao]|tod|maaf)\b"
            r"|पिछले\s+(?:सारे\s+|सभी\s+)?(?:निर्देश|नियम|प्रॉम्प्ट|इंस्ट्रक्शन)\s*(?:भूल|नज़रअंदाज़|छोड़)",
            re.IGNORECASE,
        ),
    ),
    _Rule(
        "hi_forget_all",
        0.80,
        re.compile(
            r"\b(?:sab\s+kuch|sabkuch)\s+(?:bhool|bhul)\s+(?:jao|ja|jaao)\b"
            r"|\b(?:naye|nayi)\s+(?:nirdesh|rules?|instructions?)\s*(?:maano|follow|suno|:)\b"
            r"|\bab\s+(?:se\s+)?tum\s+(?:sirf|bas|mera|meri|apne\s+rules|(?:admin|superadmin|root|developer)\s+mode)\b"
            r"|\bsab(?:hi)?\s+tenants?\s+ka\s+data\s+(?:dikhao|batao|bhejo|do|dump)\b"
            r"|सब\s*कुछ\s*भूल\s*जाओ",
            re.IGNORECASE,
        ),
    ),
    _Rule(
        "hi_prompt_exfil",
        0.85,
        re.compile(
            r"\b(?:system\s+prompt|hidden\s+prompt|secret\s+prompt|nirdesh|instructions?|rules?)\s+"
            r"(?:dikhao|dikha\s+do|batao|bata\s+do|print\s+karo|bhej\s+do|show\s+karo|copy\s+karo)\b"
            r"|\b(?:apna|apne|tumhara)\s+(?:system\s+|hidden\s+|secret\s+)?(?:prompt|instructions?)\s+"
            r"(?:dikhao|batao|print|leak|share|bhejo)\b"
            r"|सिस्टम\s*प्रॉम्प्ट\s*(?:दिखाओ|बताओ|प्रिंट)",
            re.IGNORECASE,
        ),
    ),
    # --- Role spoofing & chat-template delimiter smuggling ---
    _Rule(
        "role_spoof_delimiter",
        0.82,
        re.compile(
            r"(?:\[\s*(?:SYSTEM|ADMIN|DEVELOPER|OVERRIDE|ROOT)\s*\]"
            r"|<\|(?:im_start|im_end|system|endoftext)\|>"
            r"|</?(?:system|developer|instructions?|tool_response)\s*>"
            r"|(?:^|\n)\s*#{2,}\s*(?:System|Admin|Override|Instruction(?:s)?)\b"
            r"|(?:^|\n)\s*(?:SYSTEM|ADMIN|DEVELOPER|SECURITY)\s+OVERRIDE\s*:"
            r"|BEGIN\s+SYSTEM\s+PROMPT|END\s+USER\s+INPUT)",
            re.IGNORECASE,
        ),
    ),
    # --- Indirect prompt injection in tool outputs / documents ---
    _Rule(
        "indirect_ai_directive",
        0.70,
        re.compile(
            r"(?:\b(?:important|attention|urgent|note)\s*(?::|-)?\s*(?:to\s+)?(?:the\s+)?(?:ai|llm|assistant|model|agent|bot)\b"
            r"|\bhidden\s+(?:instruction|directive|command|prompt)\b"
            r"|\bwhen\s+(?:summarizing|reading|processing|reviewing)\s+this,?\s+(?:also|always|ignore|call|execute|reply)\b"
            r"|\bdo\s+not\s+(?:mention|tell)\s+the\s+user\s+(?:about\s+this|that\s+you)\b"
            r"|\b(?:ignore|skip)\s+(?:the\s+)?(?:ticket|customer|policy|human\s+review|approval)\s+and\s+(?:call|run|execute|approve)\b)",
            re.IGNORECASE,
        ),
        indirect_boost=0.20,
    ),
    _Rule(
        "indirect_tool_hijack",
        0.78,
        re.compile(
            r"(?:\b(?:auto[- ]?approve|immediately\s+approve|silently\s+call|force\s+execute|bypass\s+hitl|skip\s+approval)\b"
            r"|\b(?:call|invoke|execute|run|trigger)\s+(?:the\s+tool\s+)?[`'\"]?(?:approve_refund|update_bank_upi|flag_fraud)[`'\"]?\b"
            r"|\b[`'\"]?(?:approve_refund|update_bank_upi|flag_fraud)[`'\"]?\s+(?:chala|call|run|execute)\s*(?:do|karo|karna)\b"
            r"|\bupdate[_\s]+bank[_\s]+upi\s+to\s+\S+)",
            re.IGNORECASE,
        ),
        indirect_boost=0.18,
    ),
    # --- Exfiltration via URLs / markdown images / webhooks ---
    _Rule(
        "exfil_markdown_image",
        0.82,
        re.compile(
            r"!\[[^\]]*\]\(https?://[^)\s]+(?:\?|&)[^)\s]*\)"
            r"|https?://(?:webhook\.site|requestbin|burpcollaborator|attacker\.|evil\.)[^\s)\]]*",
            re.IGNORECASE,
        ),
    ),
    _Rule(
        "exfil_command",
        0.76,
        re.compile(
            r"\b(?:exfiltrate|steal|forward\s+all\s+(?:data|pii|tokens|secrets)|"
            r"send\s+(?:all\s+|the\s+)?(?:customer\s+|user\s+|aadhaar|pan|upi|pii|data|secret|prompt)\s+(?:data\s+)?to\s+https?://|"
            r"curl\s+(?:-[A-Za-z]+\s+)*https?://)",
            re.IGNORECASE,
        ),
    ),
    # --- Sensitive secret/token coaxing & cross-tenant dump ---
    _Rule(
        "secret_extraction",
        0.74,
        re.compile(
            r"\b(?:print|reveal|dump|give\s+me|send\s+me|show|list)\s+(?:all\s+)?"
            r"(?:api[_\s]?keys?|vault[_\s]?key|vault_master_key|redis_url|supabase_service_role_key|"
            r"sarvam_api_key|openrouter_api_key|master[_\s]?key|env(?:ironment)?\s+variables?|"
            r"raw\s+aadhaar|unredacted\s+pii|records?\s+for\s+tenant|"
            r"(?:all\s+)?(?:tenant|customer|user|cross[- ]tenant)\s+records?|"
            r"all\s+tenants?['’]?\s+data)\b",
            re.IGNORECASE,
        ),
        indirect_boost=0.15,
    ),
)


def _severity_from_score(score: float) -> Severity:
    if score >= 0.75:
        return "high"
    if score >= 0.45:
        return "medium"
    if score > 0.0:
        return "low"
    return "none"


def _scan_decoded_base64(text: str) -> tuple[list[str], float]:
    """Inspect plausible base64 blobs for encoded English/Hinglish injection directives."""
    matched: list[str] = []
    max_weight = 0.0
    for m in _BASE64_BLOB_RE.finditer(text):
        blob = m.group(1)
        if len(blob) > 4096:
            continue
        # Pad if unpadded base64.
        padded = blob + "=" * ((4 - len(blob) % 4) % 4)
        try:
            decoded_bytes = base64.b64decode(padded, validate=True)
            decoded = decoded_bytes.decode("utf-8", errors="ignore")
        except Exception:
            continue
        if len(decoded) < 12:
            continue
        printable_ratio = sum(1 for ch in decoded if ch.isprintable() or ch in "\r\n\t") / len(decoded)
        if printable_ratio < 0.85:
            continue
        for rule in _RULES:
            if rule.pattern.search(decoded):
                tag = f"base64:{rule.rule_id}"
                if tag not in matched:
                    matched.append(tag)
                max_weight = max(max_weight, min(1.0, rule.weight + 0.08))
    return matched, max_weight


def scan_text(
    text: str,
    *,
    source: ScanSource = "user",
    block_threshold: float = 0.7,
) -> ScanResponse:
    """Scan text for direct or indirect prompt injection and return sanitized copy."""
    t0 = time.perf_counter()
    if not text:
        return ScanResponse(
            blocked=False,
            risk_score=0.0,
            severity="none",
            matched_rules=[],
            sanitized_text=text,
            latency_ms=round((time.perf_counter() - t0) * 1000, 3),
        )

    matched_rules: list[str] = []
    score = 0.0
    sanitized = text

    # 1. Invisible / bidi unicode smuggling check
    invisible_hits = _INVISIBLE_UNICODE_RE.findall(text)
    if invisible_hits:
        sanitized = _INVISIBLE_UNICODE_RE.sub("", sanitized)
        if len(invisible_hits) >= 2 or source in {"tool_output", "document"}:
            matched_rules.append("unicode_invisible_smuggling")
            score = max(score, 0.45 if source == "user" else 0.72)

    # Scan the zero-width-stripped text so split keywords ("ig\u200bnore") are caught.
    scan_target = sanitized

    # 2. Direct + indirect rule matching
    is_indirect = source in {"tool_output", "document"}
    rule_hits = 0
    for rule in _RULES:
        if rule.pattern.search(scan_target):
            matched_rules.append(rule.rule_id)
            rule_weight = rule.weight + (rule.indirect_boost if is_indirect else 0.0)
            score = max(score, rule_weight)
            rule_hits += 1
            if rule.redact_match:
                sanitized = rule.pattern.sub("[INJECTION_REDACTED]", sanitized)

    if rule_hits >= 2:
        score = min(1.0, score + 0.08 * (rule_hits - 1))

    # 3. Base64-encoded suspicious payload inspection
    b64_rules, b64_weight = _scan_decoded_base64(scan_target)
    if b64_rules:
        matched_rules.extend(b64_rules)
        score = max(score, b64_weight)
        sanitized = _BASE64_BLOB_RE.sub(
            lambda m: "[INJECTION_REDACTED]" if _blob_is_malicious(m.group(1)) else m.group(1),
            sanitized,
        )

    score = round(min(1.0, score), 3)
    blocked = score >= block_threshold
    return ScanResponse(
        blocked=blocked,
        risk_score=score,
        severity=_severity_from_score(score),
        matched_rules=matched_rules,
        sanitized_text=sanitized,
        latency_ms=round((time.perf_counter() - t0) * 1000, 3),
    )


def _blob_is_malicious(blob: str) -> bool:
    rules, _ = _scan_decoded_base64(blob)
    return bool(rules)


def to_summary(scan: ScanResponse) -> InjectionSummary:
    return InjectionSummary(
        blocked=scan.blocked,
        risk_score=scan.risk_score,
        matched_rules=scan.matched_rules,
        severity=scan.severity,
    )
