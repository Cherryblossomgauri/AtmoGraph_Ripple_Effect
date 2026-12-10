"""Everyday-language aliases for graph entities.

News text rarely uses graph names such as ``Synthetic China Port``. These aliases
let phrases like "Chinese port", "the U.S." or "Port of China" resolve to graph
nodes. Add rows here when you load more countries (keys are ``country_id``
values from ``countries.csv``). Graph nodes that carry an ``aliases`` property
are merged with these automatically.

Aliases listed in ``CASE_SENSITIVE_ALIASES`` only match with exactly that
capitalisation, so the pronoun "us" is never read as the United States.
"""
from __future__ import annotations

COUNTRY_ALIASES: dict[str, list[str]] = {
    "IND": ["Indian", "Republic of India", "Bharat"],
    "CHN": ["Chinese", "PRC", "People's Republic of China", "Mainland China"],
    "DEU": ["German", "Deutschland", "Federal Republic of Germany"],
    "USA": [
        "USA", "U.S.", "U.S.A.", "US", "United States of America",
        "America", "American",
    ],
    "JPN": ["Japanese", "Nippon"],
}

CASE_SENSITIVE_ALIASES = {"US", "UK", "UAE"}

# Words that, when they directly follow a country alias, mean it is NOT a
# country mention (for example "Indian Ocean").
NOT_A_COUNTRY_NEXT_WORDS = {"ocean"}

_NAME_PREFIXES = ("synthetic ",)


def derive_port_aliases(port_name: str) -> list[str]:
    """Return natural alternatives for a port name.

    "Synthetic China Port" -> ["China Port", "Port of China"].
    """
    name = str(port_name).strip()
    stripped = name
    for prefix in _NAME_PREFIXES:
        if stripped.casefold().startswith(prefix):
            stripped = stripped[len(prefix):].strip()
    aliases: list[str] = []
    if stripped and stripped.casefold() != name.casefold():
        aliases.append(stripped)
    base = stripped
    if base.casefold().endswith(" port"):
        base = base[:-5].strip()
        if base:
            aliases.append(f"Port of {base}")
    return aliases
