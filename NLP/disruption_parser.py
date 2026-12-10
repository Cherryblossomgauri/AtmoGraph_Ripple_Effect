"""Open-vocabulary-style disruption extraction for AtmoGraph.

This is a transparent rule-based baseline, not a trained classifier. It extracts
an event family and evidence phrases; unseen/uncertain events remain UNKNOWN.
"""
from __future__ import annotations

import re
from typing import Any

from NLP.text_utils import extract_duration, extract_severity

# Phrases that look like events but are not (military strikes, idioms).
_FALSE_POSITIVE_RE = re.compile(
    r"\b(?:air|missile|drone|rocket|military|lightning|pre-?emptive)\s*-?\s*strikes?\b"
    r"|\b(?:brain|perfect|political|media)\s*storm\b"
    r"|\bstorm\s+of\s+(?:protest|criticism|controversy|outrage)\b"
    r"|\bcease-?\s*fire\b",
    re.IGNORECASE,
)

# How parser event types relate to the five classes the GNN was trained on.
# "equivalent": same concept. "proxy": nearest trained class (approximate).
# Anything absent cannot be scored by the current model.
GNN_EVENT_MAP = {
    "FLOOD": ("FLOOD", "equivalent"),
    "STORM": ("STORM", "equivalent"),
    "LABOR_DISRUPTION": ("PORT_STRIKE", "equivalent"),
    "ROUTE_CLOSURE": ("ROUTE_CLOSURE", "equivalent"),
    "EQUIPMENT_FAILURE": ("EQUIPMENT_FAILURE", "equivalent"),
    "FIRE": ("EQUIPMENT_FAILURE", "proxy"),
    "CYBERATTACK": ("EQUIPMENT_FAILURE", "proxy"),
    "EARTHQUAKE": ("EQUIPMENT_FAILURE", "proxy"),
}

EVENT_PATTERNS = {
    "FACTORY_SHUTDOWN": [
        r"\bfactory (?:shutdown|shut down|closed|closure)\b",
        r"\bplant (?:shutdown|shut down|closed|closure)\b",
        r"\bproduction (?:halted|stopped|suspended)\b",
        r"\bmanufacturing (?:halted|suspended)\b",
    ],
    "CYBERATTACK": [
        r"\bcyber(?:attack|-attack| incident)\b",
        r"\bransomware\b", r"\bcomputer systems? (?:hacked|breached)\b",
    ],
    "FIRE": [r"\bfires?\b", r"\bblaze\b", r"\bexplosions?\b", r"\bwildfire\b"],
    "EARTHQUAKE": [r"\bearthquake\b", r"\bseismic activity\b"],
    "FLOOD": [r"\bflood(?:s|ed|ing|waters?)?\b", r"\binundat(?:ed|ion)\b"],
    "STORM": [r"\bstorms?\b", r"\btyphoons?\b", r"\bhurricanes?\b", r"\bcyclones?\b"],
    "LABOR_DISRUPTION": [
        r"\bstrik(?:e|es|ing)\b", r"\bon strike\b", r"\bwalk(?:ed)?[ -]?out\b",
        r"\bwalkouts?\b", r"\blabou?r (?:dispute|unrest|action)\b",
        r"\bwork stoppage\b", r"\bindustrial action\b",
    ],
    "PORT_CONGESTION": [
        r"\bport congestion\b", r"\bvessel backlog\b",
        r"\bcontainer backlog\b", r"\bships? waiting\b",
    ],
    "ROUTE_CLOSURE": [
        r"\b(?:shipping|trade|sea) (?:route|lane) (?:closed|closure|blocked)\b",
        r"\bcanal (?:closed|closure|blocked)\b",
        r"\bblocked (?:the |a )?(?:shipping|trade|sea) (?:route|lane)\b",
    ],
    "EQUIPMENT_FAILURE": [
        r"\b(?:equipment|crane|machinery|system|power) (?:failure|breakdown|outage|malfunction)\b",
        r"\bbreakdown of (?:the )?(?:crane|equipment|machinery|machine|engine|system)s?\b",
        r"\b(?:cranes?|equipment|machinery) (?:broke down|failed|malfunctioned)\b",
    ],
    "RAW_MATERIAL_SHORTAGE": [
        r"\braw material shortage\b", r"\bmaterial shortage\b",
        r"\bshortage of (?:lithium|chips|semiconductors|steel|gas|oil)\b",
    ],
    "TRADE_RESTRICTION": [
        r"\bsanctions?\b", r"\bexport ban\b", r"\bimport ban\b",
        r"\btrade restriction\b", r"\bexport controls?\b", r"\btariffs?\b",
    ],
    "TRANSPORT_DISRUPTION": [
        r"\brail(?:way)? disruption\b", r"\btruck(?:ing)? disruption\b",
        r"\bairport closure\b", r"\btransport disruption\b",
    ],
}

TARGET_PATTERNS = {
    "PORT": r"\b(port|harbou?r|terminal|dock)\b",
    "SHIPPING_ROUTE": r"\b(shipping lane|sea lane|shipping route|trade route|canal)\b",
    "INDUSTRY": r"\b(factory|plant|facility|industry|production|manufacturing|mine|refinery)\b",
}

def parse_disruption(text: str) -> dict[str, Any]:
    if not isinstance(text, str) or not text.strip():
        raise ValueError("text must be a non-empty string")

    normalized = re.sub(r"\s+", " ", text).strip()
    # Blank out idioms/military strikes (same length keeps offsets valid).
    scan_text = _FALSE_POSITIVE_RE.sub(lambda m: " " * len(m.group(0)), normalized)
    matches = []
    for event_type, patterns in EVENT_PATTERNS.items():
        for pattern in patterns:
            match = re.search(pattern, scan_text, re.I)
            if match:
                matches.append({
                    "event_type": event_type,
                    "evidence": match.group(0),
                    "start": match.start(),
                    "end": match.end(),
                })
                break

    matches.sort(key=lambda item: item["start"])
    event_types = list(dict.fromkeys(item["event_type"] for item in matches))
    target_types = [
        target for target, pattern in TARGET_PATTERNS.items()
        if re.search(pattern, normalized, re.I)
    ]
    severity = extract_severity(normalized)

    return {
        "input_text": text,
        "event_types": event_types or ["UNKNOWN"],
        "event_status": "detected" if matches else "unclassified",
        "event_evidence": matches,
        "target_types": target_types,
        "severity": {
            "value": severity["value"],
            "status": severity["status"],
            "source": severity["source"],
        },
        "duration": extract_duration(normalized),
        "model_compatibility": {
            "status": "not_checked",
            "note": (
                "Event extraction does not mean the GNN has been trained "
                "to predict this event type."
            ),
        },
    }
