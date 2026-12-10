"""Shared severity and duration extraction used by the parser and GNN bridge.

Both functions only report what the wording supports. They never invent a value;
callers decide what default (if any) to apply and must disclose it.
"""
from __future__ import annotations

import re
from typing import Any

NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
    "twenty": 20, "thirty": 30, "forty": 40, "sixty": 60, "ninety": 90,
    "a": 1, "an": 1,
}
_ARTICLES = {"a", "an"}

UNIT_DAYS = {
    "hour": 1 / 24, "hr": 1 / 24, "day": 1.0, "week": 7.0,
    "fortnight": 14.0, "month": 30.0,
}

_NUM = r"(?:\d+(?:\.\d+)?|" + "|".join(
    sorted(NUMBER_WORDS, key=len, reverse=True)
) + r")"
_UNIT = r"(?:hours?|hrs?|days?|weeks?|fortnights?|months?)"

_DURATION_RE = re.compile(
    rf"(?<![\w.])(?P<num>{_NUM})"
    rf"(?:\s*(?:-|–|to)\s*(?P<num2>{_NUM}))?"
    rf"[\s-]*(?P<unit>{_UNIT})\b",
    re.IGNORECASE,
)
_CUE_BEFORE_RE = re.compile(
    r"(?:for|lasting|lasted|lasts?|last|another|up\s+to|about|around|"
    r"approximately|nearly|almost|duration\s+of|extended|extends?|"
    r"continu\w+|expected\s+to\s+last|over|than)\s+(?:the\s+)?$",
    re.IGNORECASE,
)
_PAST_BEFORE_RE = re.compile(
    r"(?:last|past|previous|prior|since|every|each|per)\s+$", re.IGNORECASE
)
_AGO_AFTER_RE = re.compile(r"^\s*(?:ago|earlier|before)\b", re.IGNORECASE)


def _to_float(token: str) -> float:
    token = token.lower()
    return float(token) if token.replace(".", "", 1).isdigit() else float(NUMBER_WORDS[token])


def _unit_days(unit: str) -> float:
    unit = unit.lower().rstrip("s")
    if unit.startswith("hr") or unit.startswith("hour"):
        return UNIT_DAYS["hour"]
    for key, factor in UNIT_DAYS.items():
        if unit.startswith(key):
            return factor
    return 1.0


def extract_duration(text: str) -> dict[str, Any]:
    """Find an explicit duration ("10 days", "10-day", "12 hours", "for a week")."""
    text = re.sub(r"\ba\s+couple\s+of\b", "two", str(text), flags=re.IGNORECASE)
    best = None
    for match in _DURATION_RE.finditer(text):
        before = text[: match.start()]
        after = text[match.end():]
        if _AGO_AFTER_RE.match(after) or _PAST_BEFORE_RE.search(before):
            continue
        has_cue = bool(_CUE_BEFORE_RE.search(before))
        first = match.group("num").lower()
        # "a day"/"an hour" is only a duration with a cue ("for a week") or as
        # "a week-long ...", otherwise it is just ordinary prose.
        if first in _ARTICLES and not (has_cue or after.lower().startswith("-long")):
            continue
        values = [_to_float(first)]
        if match.group("num2"):
            values.append(_to_float(match.group("num2")))
        days = max(values) * _unit_days(match.group("unit"))
        candidate = {
            "value_days": round(days, 3),
            "status": "reported",
            "source_text": match.group(0).strip(),
            "is_range": len(values) > 1,
            "_cue": has_cue,
        }
        if best is None or (candidate["_cue"] and not best["_cue"]):
            best = candidate
    if best is None:
        return {"value_days": None, "status": "unknown", "source_text": None}
    best.pop("_cue")
    return best


# ---------------------------------------------------------------------------
# Severity
# ---------------------------------------------------------------------------
SEVERITY_WORDS = {
    5.0: ("catastrophic", "devastating", "critical", "extreme", "severe",
          "crippling", "massive"),
    4.0: ("major", "serious", "significant", "substantial", "heavy", "grave",
          "considerable", "high"),
    3.0: ("moderate", "medium", "partial", "notable"),
    2.0: ("limited", "light", "small", "modest"),
    1.0: ("minor", "slight", "negligible", "low"),
}
_WORD_VALUE = {word: value for value, words in SEVERITY_WORDS.items() for word in words}
_ADJ = "|".join(sorted(_WORD_VALUE, key=len, reverse=True))
_IMPACT_NOUNS = (
    r"storms?|typhoons?|hurricanes?|cyclones?|floods?|flooding|strikes?|walkouts?|"
    r"disruptions?|damage|delays?|impacts?|severity|closures?|failures?|outages?|"
    r"breakdowns?|blockages?|congestion|incidents?|interruptions?|shortages?|"
    r"unrest|stoppages?|shutdowns?|effects?|consequences?|problems?|weather|"
    r"rain|rainfall|winds?\s+(?:damage|gusts)"
)

# "severe storm", "minor delays", "moderate disruption to ..."
_ATTRIBUTIVE_RE = re.compile(
    rf"\b(?P<adj>{_ADJ})\b(?:[\s-]+\w+){{0,2}}?[\s-]+(?:{_IMPACT_NOUNS})\b",
    re.IGNORECASE,
)
# "impact severe", "impact is expected to be high", "damage: minor"
_PREDICATIVE_RE = re.compile(
    r"\b(?:impact|damage|disruption|delays?|severity|situation|effects?)\b"
    r"[\s:,-]*(?:(?:is|are|was|were|remains?|looks?|appears?|"
    r"expected\s+to\s+be|described\s+as|rated)\s+)?"
    r"(?:(?:very|quite|extremely|highly|fairly|relatively)\s+)?"
    rf"(?P<adj>{_ADJ})\b",
    re.IGNORECASE,
)
_NUMERIC_RE = re.compile(
    r"\b(?:severity|impact\s+level|severity\s+level)\s*(?:level\s*)?"
    r"(?:of|is|:|=)?\s*([0-5](?:\.\d+)?)\b(?:\s*(?:/|out\s+of)\s*5)?",
    re.IGNORECASE,
)
_CATEGORY_RE = re.compile(r"\bcategory\s*([1-5])\b", re.IGNORECASE)


def extract_severity(text: str) -> dict[str, Any]:
    """Return a 0-5 severity only if the text states or clearly implies one."""
    text = str(text)
    numeric = _NUMERIC_RE.search(text)
    if numeric and 0 <= float(numeric.group(1)) <= 5:
        return {"value": float(numeric.group(1)), "status": "reported",
                "source": "explicit_numeric", "candidates": []}
    category = _CATEGORY_RE.search(text)
    if category:
        return {"value": float(category.group(1)), "status": "reported",
                "source": "explicit_category", "candidates": []}

    candidates: dict[str, float] = {}
    for regex in (_ATTRIBUTIVE_RE, _PREDICATIVE_RE):
        for match in regex.finditer(text):
            word = match.group("adj").lower()
            candidates.setdefault(word, _WORD_VALUE[word])
    if candidates:
        # Several descriptors: use the highest and list all of them.
        word = max(candidates, key=lambda key: candidates[key])
        return {"value": candidates[word], "status": "inferred_from_wording",
                "source": f"textual_{word}", "candidates": sorted(candidates)}
    return {"value": None, "status": "unknown", "source": None, "candidates": []}
