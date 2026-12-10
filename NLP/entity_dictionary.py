"""Load graph entities and build the spaCy phrase-matching pipeline.

Graph source (``ATMOGRAPH_GRAPH_SOURCE``):
  * ``auto`` (default): try the running API's ``/graph`` endpoint, then fall back
    to the local ``data/synthetic`` CSV files.
  * ``api``: API only (fail if unreachable).
  * ``csv``: local CSV files only (no Neo4j or running server needed).
"""
import os
import time
from collections import defaultdict
from pathlib import Path

import requests
import spacy

from NLP.aliases import (
    CASE_SENSITIVE_ALIASES,
    COUNTRY_ALIASES,
    derive_port_aliases,
)

ROOT = Path(__file__).resolve().parents[1]
SYNTHETIC_DIR = ROOT / "data" / "synthetic"
SPACY_MODEL = os.getenv("ATMOGRAPH_SPACY_MODEL", "en_core_web_sm")

ENTITY_LABELS = {
    "Country": ("COUNTRY", "country_name"),
    "Industry": ("INDUSTRY", "industry_name"),
    "Port": ("PORT", "port_name"),
    "ShippingRoute": ("SHIPPING_ROUTE", "route_id"),
    "Disruption": ("DISRUPTION", "event_type"),
}


def graph_api_url():
    """Where to fetch /graph from. Honors PORT so hosted deployments work."""
    explicit = os.getenv("ATMOGRAPH_GRAPH_API_URL")
    if explicit:
        return explicit
    return f"http://127.0.0.1:{os.getenv('PORT', '8000')}/graph"


# --------------------------------------------------------------------------
# Graph loading
# --------------------------------------------------------------------------
def _load_from_api(attempts=2):
    url = graph_api_url()
    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            print(f"Connecting to AtmoGraph API {url} ({attempt}/{attempts})...")
            response = requests.get(url, timeout=(3, 30))
            response.raise_for_status()
            graph_data = response.json()
            if "nodes" not in graph_data:
                raise RuntimeError("Graph API response does not contain 'nodes'.")
            graph_data["source"] = "api"
            return graph_data
        except (requests.exceptions.RequestException, ValueError, RuntimeError) as error:
            last_error = error
            print(f"API request failed: {error}")
            if attempt < attempts:
                time.sleep(1)
    raise RuntimeError(f"Could not retrieve graph data from {url}.") from last_error


def load_graph_from_csv(data_dir=None):
    """Build the same node/relationship structure as ``GET /graph`` from CSVs."""
    import pandas as pd

    data_dir = Path(data_dir or SYNTHETIC_DIR)

    def read(name):
        path = data_dir / f"{name}.csv"
        if not path.exists():
            raise RuntimeError(f"Missing graph CSV: {path}")
        return pd.read_csv(path).where(lambda frame: frame.notna(), None)

    nodes, relationships = [], []

    def add_node(label, id_field, name_field, row):
        properties = {k: v for k, v in row.items() if v is not None}
        nodes.append({
            "id": f"{label}:{row[id_field]}",
            "label": str(row.get(name_field) or row[id_field]),
            "labels": [label],
            "type": label,
            "properties": properties,
        })

    def add_rel(source, rel_type, target):
        relationships.append({
            "id": f"{source}|{rel_type}|{target}",
            "source": source, "target": target,
            "type": rel_type, "properties": {},
        })

    for row in read("countries").to_dict("records"):
        add_node("Country", "country_id", "country_name", row)
    for row in read("industries").to_dict("records"):
        add_node("Industry", "industry_id", "industry_name", row)
        if row.get("country_id"):
            add_rel(f"Country:{row['country_id']}", "HAS_INDUSTRY", f"Industry:{row['industry_id']}")
    for row in read("ports").to_dict("records"):
        add_node("Port", "port_id", "port_name", row)
        add_rel(f"Port:{row['port_id']}", "LOCATED_IN", f"Country:{row['country_id']}")
    for row in read("shipping_routes").to_dict("records"):
        add_node("ShippingRoute", "route_id", "route_id", row)
        route = f"ShippingRoute:{row['route_id']}"
        add_rel(f"Port:{row['source_port_id']}", "FROM_PORT", route)
        add_rel(route, "TO_PORT", f"Port:{row['destination_port_id']}")
    target_labels = {"PORT": "Port", "SHIPPING_ROUTE": "ShippingRoute", "INDUSTRY": "Industry"}
    for row in read("disruptions").to_dict("records"):
        add_node("Disruption", "disruption_id", "event_type", row)
        label = target_labels.get(str(row.get("target_type", "")).upper())
        if label:
            add_rel(f"Disruption:{row['disruption_id']}", "AFFECTS", f"{label}:{row['target_id']}")

    print(f"Loaded graph from local CSV files in {data_dir}.")
    return {"nodes": nodes, "relationships": relationships, "source": "csv"}


def load_graph_data():
    """Return graph data from the API or the local CSV fallback."""
    mode = os.getenv("ATMOGRAPH_GRAPH_SOURCE", "auto").strip().lower()
    if mode == "csv":
        return load_graph_from_csv()
    try:
        return _load_from_api()
    except RuntimeError:
        if mode == "api":
            raise
        print("Falling back to local CSV graph (set ATMOGRAPH_GRAPH_SOURCE=api to disable).")
        return load_graph_from_csv()


# --------------------------------------------------------------------------
# Entities and spaCy pipeline
# --------------------------------------------------------------------------
def _as_list(aliases):
    if isinstance(aliases, str):
        return [part.strip() for part in aliases.split("|") if part.strip()]
    return [str(item) for item in (aliases or []) if str(item).strip()]


def load_entities(graph_data=None):
    """Build entity records (with everyday-language aliases) from graph nodes."""
    if graph_data is None:
        graph_data = load_graph_data()

    entities = defaultdict(list)
    for node in graph_data.get("nodes", []):
        node_type = node.get("type")
        if not node_type:
            labels = node.get("labels", [])
            node_type = labels[0] if labels else None
        if node_type not in ENTITY_LABELS:
            continue

        entity_label, property_name = ENTITY_LABELS[node_type]
        properties = node.get("properties", {})
        value = properties.get(property_name)
        if not value:
            continue
        if node_type == "Disruption":
            value = str(value).replace("_", " ")
        name = str(value).strip()

        aliases = _as_list(properties.get("aliases"))
        if node_type == "Country":
            business_id = properties.get("country_id") or str(node["id"]).split(":", 1)[-1]
            aliases += COUNTRY_ALIASES.get(str(business_id), [])
        elif node_type == "Port":
            aliases += derive_port_aliases(name)

        entities[entity_label].append({
            "name": name,
            "node_id": node["id"],
            "node_type": node_type,
            "is_synthetic": properties.get("is_synthetic", False),
            "aliases": list(dict.fromkeys(aliases)),
        })

    print(f"Loaded {sum(len(items) for items in entities.values())} entity records from the graph.")
    return entities


def _load_spacy():
    """Load the spaCy model; fall back to a blank pipeline if it is missing."""
    try:
        return spacy.load(SPACY_MODEL), True
    except OSError:
        print(
            f"WARNING: spaCy model '{SPACY_MODEL}' is not installed. Run "
            f"`python -m spacy download {SPACY_MODEL}`. Using a blank English "
            "pipeline: graph entities still resolve, but generic place/date "
            "recognition is disabled."
        )
        nlp = spacy.blank("en")
        nlp.add_pipe("sentencizer")
        return nlp, False


def build_nlp(entities=None):
    nlp, has_model = _load_spacy()
    build_nlp.has_model = has_model

    if entities is None:
        entities = load_entities()

    patterns, seen = [], set()
    for label, records in entities.items():
        for record in records:
            for term in [record["name"], *_as_list(record.get("aliases"))]:
                key = (label, term.casefold(), term in CASE_SENSITIVE_ALIASES)
                if not term or key in seen:
                    continue
                seen.add(key)
                if term in CASE_SENSITIVE_ALIASES:
                    patterns.append({"label": label, "pattern": [{"TEXT": term}]})
                else:
                    patterns.append({"label": label, "pattern": term})

    ruler_kwargs = {"before": "ner"} if "ner" in nlp.pipe_names else {}
    ruler = nlp.add_pipe(
        "entity_ruler",
        config={"phrase_matcher_attr": "LOWER", "overwrite_ents": True},
        **ruler_kwargs,
    )
    ruler.add_patterns(patterns)
    return nlp


build_nlp.has_model = None
