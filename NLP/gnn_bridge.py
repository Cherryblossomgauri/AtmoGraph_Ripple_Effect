"""Bridge natural-language entity analysis to AtmoGraph GNN inference.

News scraping is intentionally outside this module. The bridge accepts text and
an already-produced NLP analysis (``EntityResolver.analyze``), resolves exactly
one graph target, extracts the scenario fields, and returns arguments for
``AtmoGraphInference.predict``.

Design rules
  * Never guess silently. Defaults and approximations are reported in
    ``extraction`` and ``warnings``.
  * One prediction needs exactly one port or route; zero or several is an error.
  * Event wording is scored (strength of evidence plus cause-vs-effect cues),
    not matched first-come-first-served.
"""
from __future__ import annotations

import re
from typing import Any

from NLP.disruption_parser import GNN_EVENT_MAP, _FALSE_POSITIVE_RE, parse_disruption
from NLP.text_utils import extract_duration, extract_severity

# Range of the synthetic training scenarios (data/synthetic/disruptions.csv).
TRAIN_DURATION_RANGE = (2.0, 28.0)
DEFAULT_SEVERITY = 3.0
DEFAULT_DURATION_DAYS = 7.0


class ScenarioNeedsClarification(ValueError):
    """Raised when text describes a disruption but not a supported cause."""

    def __init__(self, message: str, *, extracted: dict[str, Any] | None = None):
        super().__init__(message)
        self.extracted = extracted or {}


# ---------------------------------------------------------------------------
# Event evidence: (regex, weight). Higher weight = stronger evidence.
# ---------------------------------------------------------------------------
_FAILURE = (
    r"(?:failure|failures|breakdown|breakdowns|malfunction\w*|outage|outages|"
    r"fault|faults|glitch\w*|collapse[ds]?)"
)
_RAW_PATTERNS: dict[str, list[tuple[str, float]]] = {
    "EQUIPMENT_FAILURE": [
        (rf"\b(?:equipment|machinery|machine|mechanical|crane|cranes|gantry|"
         rf"conveyor|scanner|electrical|software|system|systems|power|terminal|"
         rf"cargo[- ]handling|loading|unloading)\s+{_FAILURE}\b", 3.0),
        (r"\b(?:cranes?|gantr(?:y|ies)|equipment|machinery|conveyors?)\s+"
         r"(?:\w+\s+){0,2}?(?:broke|broken|failed|failing|collapsed|"
         r"malfunctioned|stopped\s+working|went\s+down)\b", 3.0),
        (r"\bpower\s+(?:cuts?|blackouts?)\b|\bblackout\b", 2.0),
    ],
    "FLOOD": [
        (r"\b(?:flash|coastal|river|urban)\s+floods?\b", 3.0),
        (r"\bflood(?:s|ed|ing|waters?)?\b", 3.0),
        (r"\b(?:inundat(?:ed|ion)|waterlogg\w+|submerged)\b", 2.0),
        (r"\b(?:torrential|heavy|incessant|intense)\s+(?:rain|rains|rainfall|downpours?)\b", 1.5),
        (r"\bmonsoon\s+(?:rain|rains|floods?)\w*\b", 2.0),
    ],
    "PORT_STRIKE": [
        (r"\b(?:port|dock|docks|harbou?r|terminal)\s+(?:\w+\s+){0,1}?"
         r"(?:strikes?|walk-?outs?|stoppages?|industrial\s+action|go-slow|lockouts?)\b", 3.0),
        (r"\b(?:dock|port|harbou?r|terminal|longshore\w*|stevedores?|dockers?|"
         r"dockworkers?|workers?|labou?rers?|unions?|crews?|truckers?|staff|employees)\b"
         r"(?:\s+\w+){0,5}?\s+(?:strikes?|struck|striking|walk(?:ed|s|ing)?\s*-?\s*out|"
         r"walkouts?|downed\s+tools|industrial\s+action|work-to-rule|go-slow)\b", 3.0),
        (r"\b(?:went|go|going|gone|are|were|is|been|remain\w*)\s+on\s+strike\b|\bon\s+strike\b", 3.0),
        (r"\b(?:labou?r|union|industrial)\s+(?:unrest|disputes?|action|stoppages?|trouble)\b", 3.0),
        (r"\bwalk(?:ed|s|ing)?\s*-?\s*out\b|\bwalkouts?\b", 2.5),
        (r"\bstrikes?\b|\bstriking\b", 2.0),
    ],
    "ROUTE_CLOSURE": [
        (r"\b(?:route|lane|strait|canal|channel|passage|waterway|corridor)\s+"
         r"(?:\w+\s+){0,6}?(?:closed|closure|blocked|blockage|shut|shutdown|"
         r"impassable|suspended|halted|obstructed|disrupted)\b", 3.0),
        (r"\b(?:closure|blockage|blocking|obstruction|shutdown)\s+of\s+(?:the\s+)?"
         r"(?:\w+\s+){0,2}?(?:route|lane|strait|canal|channel|passage|waterway|corridor)\b", 3.0),
        (r"\b(?:cannot|can't|unable\s+to|barred\s+from)\s+(?:pass|transit|sail|cross|navigate)\b", 3.0),
        (r"\b(?:strait|canal)\s+(?:\w+\s+){0,1}?(?:blocked|closed|shut|closure)\b", 3.0),
        (r"\b(?:transit|navigation)\s+(?:through|via)\b.{0,60}\b(?:suspended|halted|blocked|banned)\b", 3.0),
        (r"\bblockade\b", 3.0),
        (r"\b(?:ran|run|running)\s+aground\b", 2.0),
        (r"\b(?:vessels?|ships?|tankers?)\s+(?:are\s+|were\s+|being\s+)*(?:rerouted|diverted)\b", 2.0),
    ],
    "STORM": [
        (r"\b(?:typhoons?|hurricanes?|cyclones?|tropical\s+(?:storm|cyclone|depression)|"
         r"tempest|gales?|squalls?|blizzards?|tornado(?:es)?|monsoon|storm\s+surge)\b", 3.0),
        (r"\bstorms?\b|\bstormy\b", 2.5),
        (r"\b(?:high|strong|gale-?force|hurricane-?force)\s+winds?\b", 2.0),
        (r"\b(?:extreme|severe|adverse|bad|heavy)\s+weather\b", 2.0),
        (r"\b(?:dense|thick|heavy)\s+fog\b", 1.5),
    ],
}
EVENT_PATTERNS = {
    event: [(re.compile(pattern, re.IGNORECASE), weight) for pattern, weight in items]
    for event, items in _RAW_PATTERNS.items()
}

# Wording that marks an event as the cause ("storm caused ...", "after the storm")
# or as the consequence ("... caused flooding").
_CAUSE_AFTER = re.compile(
    r"^\W*(?:\w+\s+){0,3}?(?:caus(?:ed|es|ing)|trigger(?:ed|s|ing)|led\s+to|"
    r"leading\s+to|result(?:ed|s|ing)\s+in|forc(?:ed|es|ing)|prompt(?:ed|s|ing)|"
    r"shut(?:s|ting)?\s+down|halt(?:ed|s|ing)|paralys\w+|crippl\w+|suspend\w*|disrupt\w*)\b",
    re.IGNORECASE,
)
_CAUSE_BEFORE = re.compile(
    r"(?:due\s+to|because\s+of|owing\s+to|after|following|amid|triggered\s+by|"
    r"caused\s+by|in\s+the\s+wake\s+of|as\s+a\s+result\s+of|hit\s+by|"
    r"struck\s+by|battered\s+by|hampered\s+by)\s+(?:\w+\s+){0,3}$",
    re.IGNORECASE,
)
_CONSEQUENCE_BEFORE = re.compile(
    r"(?:caus(?:ed|es|ing)|led\s+to|leading\s+to|result(?:ed|ing)\s+in|"
    r"resulting\s+from|brought\s+on|triggered)\s+(?:\w+\s+){0,3}$",
    re.IGNORECASE,
)

GENERIC_DISRUPTION_PATTERNS = (
    r"\b(?:port|harbou?r|terminal)\s+(?:operations?\s+)?(?:disruption|disrupted|shutdown|stoppage)\b",
    r"\b(?:port|terminal)\s+(?:congestion|delays?|backlog)\b",
    r"\b(?:cargo|freight|shipping|maritime)\s+(?:disruption|delays?|bottleneck)\b",
    r"\b(?:supply\s+chain|logistics)\s+(?:disruption|shock|interruption)\b",
    r"\b(?:halted|suspended|paralys\w+|standstill|grind(?:s|ing)?\s+to\s+a\s+halt)\b",
    r"\bdisrupt(?:ion|ed|s)\b",
)


def _detect_generic_disruption(text: str) -> bool:
    return any(re.search(p, text, flags=re.IGNORECASE) for p in GENERIC_DISRUPTION_PATTERNS)


def _mask(text: str) -> str:
    """Blank out military strikes / idioms while keeping character offsets."""
    return _FALSE_POSITIVE_RE.sub(lambda m: " " * len(m.group(0)), text)


def _score_events(text: str, supported: set[str]) -> dict[str, dict[str, Any]]:
    scan = _mask(text)
    scored: dict[str, dict[str, Any]] = {}
    for event in supported:
        # An exact enum name in the text ("PORT_STRIKE", "port strike") is explicit.
        explicit = re.search(
            rf"(?<![A-Za-z0-9]){re.escape(event).replace('_', r'[_\s]')}(?![A-Za-z0-9])",
            scan, flags=re.IGNORECASE,
        )
        hits = []
        if explicit:
            hits.append((explicit.start(), explicit.end(), 5.0))
        for regex, weight in EVENT_PATTERNS.get(event, []):
            for match in regex.finditer(scan):
                hits.append((match.start(), match.end(), weight))
        if not hits:
            continue
        best_score, best_hit = -99.0, None
        for start, end, weight in hits:
            before = scan[max(0, start - 60):start]
            after = scan[end:end + 60]
            score = weight
            if _CAUSE_BEFORE.search(before):
                score += 1.5
            if _CAUSE_AFTER.match(after):
                score += 1.5
            if _CONSEQUENCE_BEFORE.search(before):
                score -= 1.0
            if score > best_score:
                best_score, best_hit = score, (start, end)
        distinct = len({(s, e) for s, e, _ in hits})
        scored[event] = {
            "score": best_score + min(1.0, 0.25 * (distinct - 1)),
            "start": best_hit[0],
            "evidence": text[best_hit[0]:best_hit[1]].strip(),
        }
    return scored


def _extract_event(text: str, supported_types: list[str], allow_proxy: bool = True) -> dict[str, Any]:
    """Pick the event class the text supports, or raise ScenarioNeedsClarification."""
    supported = {item.upper() for item in supported_types}
    scored = _score_events(text, supported)

    if scored:
        ranked = sorted(scored.items(), key=lambda kv: (-kv[1]["score"], kv[1]["start"]))
        event, info = ranked[0]
        return {
            "event_type": event,
            "event_source": "text_pattern",
            "event_evidence": info["evidence"],
            "secondary_events": [name for name, _ in ranked[1:]],
            "event_scores": {name: round(data["score"], 2) for name, data in ranked},
        }

    # Nothing in the five trained classes matched. Ask the broader parser what
    # the text is about, so the user gets a specific explanation.
    parsed = parse_disruption(text)
    detected = [t for t in parsed["event_types"] if t != "UNKNOWN"]

    if allow_proxy:
        for event_type in detected:
            mapped = GNN_EVENT_MAP.get(event_type)
            if mapped and mapped[0] in supported:
                evidence = next(
                    (m["evidence"] for m in parsed["event_evidence"] if m["event_type"] == event_type),
                    event_type,
                )
                return {
                    "event_type": mapped[0],
                    "event_source": "parser_proxy" if mapped[1] == "proxy" else "parser_equivalent",
                    "event_evidence": evidence,
                    "secondary_events": [],
                    "event_mapping": {
                        "detected_event_type": event_type,
                        "scored_as": mapped[0],
                        "mode": mapped[1],
                    },
                }

    if detected:
        raise ScenarioNeedsClarification(
            "The text describes " + ", ".join(detected) + ", which the current GNN was "
            "not trained on. It can score only: " + ", ".join(sorted(supported))
            + ". Mention one of those causes if it applies, or retrain the model with "
            "a class for this event type.",
            extracted={
                "event_type": None,
                "event_status": "unsupported_by_model",
                "detected_event_types": detected,
                "supported_event_types": sorted(supported),
                "requires_clarification": True,
            },
        )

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
                "supported_event_types": sorted(supported),
                "requires_clarification": True,
            },
        )

    raise ScenarioNeedsClarification(
        "I couldn't identify a disruption cause in the text. Describe what happened "
        "in ordinary language; the supported model categories are: "
        + ", ".join(sorted(supported)),
        extracted={
            "event_type": None,
            "event_status": "unrecognized",
            "supported_event_types": sorted(supported),
            "requires_clarification": True,
        },
    )


def _extract_event_type(text: str, supported_types: list[str]) -> str:
    """Backward-compatible wrapper returning only the event name."""
    return _extract_event(text, supported_types)["event_type"]


def _extract_severity(text: str) -> tuple[float, str]:
    result = extract_severity(text)
    if result["value"] is None:
        # Disclosed neutral prototype default, never presented as extracted.
        return DEFAULT_SEVERITY, "default_assumption"
    return result["value"], result["source"]


def _extract_duration_days(text: str) -> tuple[float, str]:
    result = extract_duration(text)
    if result["value_days"] is None:
        return DEFAULT_DURATION_DAYS, "default_assumption"
    return float(result["value_days"]), "explicit_text"


def _raw_graph_id(node_id: str) -> str:
    """Convert API display IDs like 'Port:PORT_CHN_01' to model IDs."""
    value = str(node_id)
    return value.split(":", 1)[1] if ":" in value else value


# ---------------------------------------------------------------------------
# Target resolution
# ---------------------------------------------------------------------------
def _valid_ids(engine, target_type: str):
    return engine.port_to_index if target_type == "PORT" else engine.route_to_index


def _explicit_targets(nlp_analysis, engine):
    targets, unresolved = [], []
    for entity in nlp_analysis.get("entities", []):
        label = entity.get("label")
        if label not in {"PORT", "SHIPPING_ROUTE"}:
            continue
        if entity.get("status") != "matched":
            unresolved.append(entity)
            continue
        target_id = _raw_graph_id(entity.get("node_id", ""))
        if target_id in _valid_ids(engine, label):
            targets.append({
                "target_type": label,
                "target_id": target_id,
                "target_name": entity.get("node_name", target_id),
                "source_entity": entity.get("text"),
                "resolution": "explicit_entity",
            })
    unique, seen = [], set()
    for target in targets:
        key = (target["target_type"], target["target_id"])
        if key not in seen:
            seen.add(key)
            unique.append(target)
    return unique, unresolved


def _infer_target(nlp_analysis, event_type: str, engine):
    """Resolve a target named only by country, e.g. "China's port"."""
    geo = nlp_analysis.get("geo") or {}
    countries = geo.get("countries", [])
    known = ", ".join(geo.get("known_countries", [])) or "none loaded"

    if not countries:
        unknown = geo.get("unknown_locations", [])
        if unknown:
            raise ValueError(
                f"{', '.join(unknown)} is not in the AtmoGraph graph. Countries in the "
                f"graph: {known}. Name a graph port, route or country."
            )
        raise ValueError(
            "No port, shipping route or country from the graph was found in the text. "
            f"Countries in the graph: {known}. Mention a port, a route, or a country."
        )

    ctx = geo.get("context", {})
    if ctx.get("route") and not ctx.get("port"):
        wanted, basis = "SHIPPING_ROUTE", "text_mentions_route"
    elif ctx.get("port") and not ctx.get("route"):
        wanted, basis = "PORT", "text_mentions_port"
    elif event_type == "ROUTE_CLOSURE":
        wanted, basis = "SHIPPING_ROUTE", "event_type_default"
    else:
        wanted, basis = "PORT", "event_type_default"

    raw_candidates = geo.get("candidate_ports" if wanted == "PORT" else "candidate_routes", [])
    candidates = [c for c in raw_candidates if _raw_graph_id(c["node_id"]) in _valid_ids(engine, wanted)]
    names = ", ".join(c["node_name"] for c in countries)

    if len(candidates) == 1:
        c = candidates[0]
        return {
            "target_type": wanted,
            "target_id": _raw_graph_id(c["node_id"]),
            "target_name": c["node_name"],
            "source_entity": names,
            "resolution": "inferred_from_country",
            "resolution_basis": basis,
        }
    if not candidates:
        raise ValueError(
            f"No {wanted.lower().replace('_', ' ')} in the graph matches {names}. "
            "Name a specific port or route."
        )
    options = ", ".join(c["node_name"] for c in candidates)
    raise ValueError(
        f"{names} matches several {wanted.lower().replace('_', ' ')}s ({options}). "
        "Please name one."
    )


def build_scenario(text: str, nlp_analysis: dict[str, Any], engine, allow_proxy_events: bool = True):
    """Convert resolver output into a validated GNN scenario."""
    event = _extract_event(text, engine.event_categories, allow_proxy=allow_proxy_events)
    event_type = event["event_type"]

    unique_targets, unresolved = _explicit_targets(nlp_analysis, engine)
    if len(unique_targets) > 1:
        raise ValueError(
            "Multiple possible disruption targets were found. Please specify one "
            "port or shipping route per prediction. Resolved targets: "
            + ", ".join(f"{t['target_type']}:{t['target_id']}" for t in unique_targets)
        )
    if unique_targets:
        target = unique_targets[0]
    elif unresolved:
        raise ValueError(
            "A port or route was mentioned but is ambiguous or not in the graph: "
            + ", ".join(str(e.get("text")) for e in unresolved)
            + ". Use its graph name or ID."
        )
    else:
        target = _infer_target(nlp_analysis, event_type, engine)

    severity_info = extract_severity(text)
    severity = severity_info["value"] if severity_info["value"] is not None else DEFAULT_SEVERITY
    severity_source = severity_info["source"] or "default_assumption"
    duration_info = extract_duration(text)
    duration_days = duration_info["value_days"] if duration_info["value_days"] is not None else DEFAULT_DURATION_DAYS
    duration_source = "explicit_text" if duration_info["value_days"] is not None else "default_assumption"

    warnings = []
    if event.get("event_mapping", {}).get("mode") == "proxy":
        mapping = event["event_mapping"]
        warnings.append(
            f"{mapping['detected_event_type']} is not a trained class; it was scored as "
            f"{mapping['scored_as']} (approximation). Send allow_proxy_events=false to disable."
        )
    if event.get("secondary_events"):
        warnings.append("Other event types were also mentioned: " + ", ".join(event["secondary_events"]) + ".")
    if severity_source == "default_assumption":
        warnings.append(f"No severity in the text; assumed {DEFAULT_SEVERITY}/5.")
    if duration_source == "default_assumption":
        warnings.append(f"No duration in the text; assumed {DEFAULT_DURATION_DAYS:g} days.")
    elif not TRAIN_DURATION_RANGE[0] <= duration_days <= TRAIN_DURATION_RANGE[1]:
        warnings.append(
            f"Duration {duration_days:g} days is outside the {TRAIN_DURATION_RANGE[0]:g}-"
            f"{TRAIN_DURATION_RANGE[1]:g} day range of the synthetic training data, so the "
            "prediction is an extrapolation."
        )
    if target["resolution"] == "inferred_from_country":
        warnings.append(
            f"Target was inferred from the country mention ({target['source_entity']}) "
            f"as {target['target_name']}."
        )

    extraction = {
        "event_source": event["event_source"],
        "event_evidence": event["event_evidence"],
        "secondary_events": event.get("secondary_events", []),
        "severity_source": severity_source,
        "severity_candidates": severity_info["candidates"],
        "duration_source": duration_source,
        "duration_evidence": duration_info["source_text"],
        "target_name": target["target_name"],
        "target_resolution": target["resolution"],
        "warnings": warnings,
    }
    for optional in ("event_scores", "event_mapping"):
        if optional in event:
            extraction[optional] = event[optional]
    if "resolution_basis" in target:
        extraction["target_resolution_basis"] = target["resolution_basis"]

    return {
        "event_type": event_type,
        "target_type": target["target_type"],
        "target_id": target["target_id"],
        "severity": severity,
        "duration_days": duration_days,
        "extraction": extraction,
    }
