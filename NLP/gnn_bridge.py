"""Bridge natural-language entity analysis to AtmoGraph GNN inference.

News scraping is intentionally outside this module. The bridge accepts text
(or an already-produced NLP analysis), resolves a single graph target, extracts
scenario fields, and calls the existing AtmoGraphInference engine.
"""

import re
from typing import Any


class ScenarioNeedsClarification(ValueError):
    """Raised when text describes a disruption but not a supported cause."""

    def __init__(self, message: str, *, extracted: dict[str, Any] | None = None):
        super().__init__(message)
        self.extracted = extracted or {}


# Event triggers are deliberately broader than the model labels. News language
# varies; these aliases map only when the wording provides evidence for a class.
EVENT_PATTERNS = {
    "EQUIPMENT_FAILURE": (
        r"\bequipment\s+(?:failure|breakdown|malfunction)\b",
        r"\bmachinery\s+(?:failure|breakdown)\b",
        r"\bmachine\s+failure\b",
        r"\b(?:crane|gantry|terminal|cargo-handling|loading|unloading)\s+(?:equipment\s+)?(?:failure|breakdown|malfunction)\b",
        r"\bmechanical\s+(?:failure|breakdown)\b",
        r"\bpower\s+(?:outage|failure)\b.*\bport\b",
    ),
    "FLOOD": (
        r"\bflood(?:ing)?\b",
        r"\b(?:flash\s+flood|coastal\s+flood|river\s+flood)\b",
        r"\b(?:inundat(?:ed|ion))\b.*\b(port|terminal|harbou?r)\b",
    ),
    "PORT_STRIKE": (
        r"\bport\s+strike\b",
        r"\b(?:dock|port)\s+workers?\s+strike\b",
        r"\blabou?r\s+strike\b.*\bport\b",
        r"\b(?:workers?|dockworkers?|stevedores?)\s+(?:walkout|protest|industrial action)\b.*\b(port|terminal)\b",
        r"\b(?:port|dock)\s+(?:workers?\s+)?(?:walkout|industrial action)\b",
        r"\b(?:labor|labour)\s+action\b.*\b(port|terminal)\b",
    ),
    "ROUTE_CLOSURE": (
        r"\b(?:shipping|trade|sea)\s+(?:route|lane)\s+(?:closure|closed|shutdown)\b",
        r"\broute\s+(?:closure|closed|shutdown)\b",
        r"\bshipping\s+lane\s+closed\b",
        r"\b(?:shipping|maritime|sea|trade)\s+(?:route|lane|corridor)\s+(?:blocked|disrupted|impassable|suspended)\b",
        r"\b(?:vessels?|ships?)\s+(?:cannot|unable to)\s+(?:pass|transit|sail)\b",
        r"\b(?:transit|navigation)\s+(?:through|via)\b.*\b(?:suspended|halted|blocked)\b",
        r"\b(?:strait|canal)\s+(?:blocked|closed|shut|closure)\b",
    ),
    "STORM": (
        r"\bstorm(?:s)?\b",
        r"\bcyclone\b",
        r"\btyphoon\b",
        r"\bhurricane\b",
        r"\btropical\s+cyclone\b",
        r"\b(?:extreme|severe)\s+weather\b.*\b(port|shipping|vessel|maritime)\b",
    ),
}

SEVERITY_WORDS = {
    "low": 1.0,
    "minor": 1.0,
    "moderate": 3.0,
    "medium": 3.0,
    "high": 4.0,
    "severe": 5.0,
    "critical": 5.0,
    "extreme": 5.0,
}

NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "fourteen": 14, "fifteen": 15,
    "twenty": 20, "thirty": 30,
}


GENERIC_DISRUPTION_PATTERNS = (
    r"\b(?:port|harbou?r|terminal)\s+(?:operations?\s+)?(?:disruption|disrupted|shutdown|stoppage)\b",
    r"\b(?:port|terminal)\s+(?:congestion|delays?|backlog)\b",
    r"\b(?:cargo|freight|shipping|maritime)\s+(?:disruption|delays?|bottleneck)\b",
    r"\b(?:supply\s+chain|logistics)\s+(?:disruption|shock|interruption)\b",
    r"\bdisruption\b",
)


def _detect_generic_disruption(text: str) -> bool:
    return any(
        re.search(pattern, text, flags=re.IGNORECASE)
        for pattern in GENERIC_DISRUPTION_PATTERNS
    )


def _extract_event_type(text: str, supported_types: list[str]) -> str:
    normalized_supported = {item.upper() for item in supported_types}
    for event_type, patterns in EVENT_PATTERNS.items():
        if event_type not in normalized_supported:
            continue
        if any(re.search(pattern, text, flags=re.IGNORECASE) for pattern in patterns):
            return event_type

    # Accept an exact supported event name appearing in user text.
    upper_text = text.upper()
    for event_type in supported_types:
        if re.search(rf"(?<![A-Z0-9]){re.escape(event_type.upper())}(?![A-Z0-9])", upper_text):
            return event_type

    if _detect_generic_disruption(text):
        raise ScenarioNeedsClarification(
            "The text describes a disruption, but does not state its cause. "
            "AtmoGraph cannot safely infer whether it is an equipment failure, "
            "flood, port strike, route closure, or storm. Add the cause if known; "
            "otherwise this incident can be retained as an unclassified news event "
            "but cannot yet be scored by the current five-class GNN.",
            extracted={
                "event_type": None,
                "event_status": "unspecified",
                "supported_event_types": supported_types,
                "requires_clarification": True,
            },
        )

    raise ScenarioNeedsClarification(
        "I couldn't identify a disruption cause in the text. Describe what happened "
        "in ordinary language; the supported model categories are: "
        + ", ".join(supported_types),
        extracted={
            "event_type": None,
            "event_status": "unrecognized",
            "supported_event_types": supported_types,
            "requires_clarification": True,
        },
    )


def _extract_severity(text: str) -> tuple[float, str]:
    numeric = re.search(
        r"\bseverity\s*(?:of|is|:|=)?\s*([0-5](?:\.\d+)?)\s*(?:/\s*5)?\b",
        text,
        flags=re.IGNORECASE,
    )
    if numeric:
        value = float(numeric.group(1))
        if 0 <= value <= 5:
            return value, "explicit_numeric"

    for word, value in SEVERITY_WORDS.items():
        if re.search(rf"\b{word}\b", text, flags=re.IGNORECASE):
            return value, f"textual_{word}"

    # Explicitly disclose a neutral prototype default rather than pretending
    # that severity was extracted from the source text.
    return 3.0, "default_assumption"


def _extract_duration_days(text: str) -> tuple[float, str]:
    number_pattern = r"(\d+(?:\.\d+)?|" + "|".join(NUMBER_WORDS) + r")"
    match = re.search(
        rf"\b(?:for\s+)?{number_pattern}\s*(days?|weeks?|months?)\b",
        text,
        flags=re.IGNORECASE,
    )
    if match:
        raw_number = match.group(1).lower()
        value = float(raw_number) if raw_number.replace('.', '', 1).isdigit() else float(NUMBER_WORDS[raw_number])
        unit = match.group(2).lower()
        if unit.startswith("week"):
            value *= 7
        elif unit.startswith("month"):
            value *= 30
        return value, "explicit_text"

    return 7.0, "default_assumption"


def _raw_graph_id(node_id: str) -> str:
    """Convert API display IDs like 'Port:PORT_CHN_01' to model IDs."""
    value = str(node_id)
    return value.split(":", 1)[1] if ":" in value else value


def build_scenario(text: str, nlp_analysis: dict[str, Any], engine):
    """Convert resolver output into a validated GNN scenario."""
    event_type = _extract_event_type(text, engine.event_categories)

    targets = []
    unresolved_target_mentions = []
    for entity in nlp_analysis.get("entities", []):
        label = entity.get("label")
        if label not in {"PORT", "SHIPPING_ROUTE"}:
            continue
        if entity.get("status") != "matched":
            unresolved_target_mentions.append(entity)
            continue

        target_type = "PORT" if label == "PORT" else "SHIPPING_ROUTE"
        target_id = _raw_graph_id(entity.get("node_id", ""))
        valid_ids = engine.port_to_index if target_type == "PORT" else engine.route_to_index
        if target_id in valid_ids:
            targets.append({
                "target_type": target_type,
                "target_id": target_id,
                "target_name": entity.get("node_name", target_id),
                "source_entity": entity.get("text"),
            })

    # Deduplicate targets while preserving order.
    unique_targets = []
    seen = set()
    for target in targets:
        key = (target["target_type"], target["target_id"])
        if key not in seen:
            seen.add(key)
            unique_targets.append(target)

    if not unique_targets:
        detail = (
            "No uniquely resolved port or shipping-route entity matched the GNN graph. "
            "Mention a known graph entity by its name or ID."
        )
        if unresolved_target_mentions:
            detail += " Some target mentions were ambiguous or unmatched."
        raise ValueError(detail)

    if len(unique_targets) > 1:
        raise ValueError(
            "Multiple possible disruption targets were found. Please specify one "
            "port or shipping route per prediction. Resolved targets: "
            + ", ".join(f"{t['target_type']}:{t['target_id']}" for t in unique_targets)
        )

    target = unique_targets[0]
    severity, severity_source = _extract_severity(text)
    duration_days, duration_source = _extract_duration_days(text)

    return {
        "event_type": event_type,
        "target_type": target["target_type"],
        "target_id": target["target_id"],
        "severity": severity,
        "duration_days": duration_days,
        "extraction": {
            "severity_source": severity_source,
            "duration_source": duration_source,
            "target_name": target["target_name"],
        },
    }
