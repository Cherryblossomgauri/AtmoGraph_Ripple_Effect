"""Regression tests for the NLP -> GNN path (no torch or Neo4j needed)."""
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import pandas as pd  # noqa: E402

from NLP.gnn_bridge import (  # noqa: E402
    ScenarioNeedsClarification,
    _extract_duration_days,
    _extract_event,
    _extract_severity,
    build_scenario,
)
from NLP.text_utils import extract_duration, extract_severity  # noqa: E402

EVENTS = ["EQUIPMENT_FAILURE", "FLOOD", "PORT_STRIKE", "ROUTE_CLOSURE", "STORM"]


class FakeEngine:
    """Stands in for AtmoGraphInference so tests do not need torch."""

    event_categories = EVENTS
    device = "cpu"
    port_ids = list(pd.read_csv(ROOT / "data/synthetic/ports.csv").port_id)
    route_ids = list(pd.read_csv(ROOT / "data/synthetic/shipping_routes.csv").route_id)
    port_to_index = {v: i for i, v in enumerate(port_ids)}
    route_to_index = {v: i for i, v in enumerate(route_ids)}

    def predict(self, **kwargs):
        return {"scenario": kwargs, "summary": {}, "predictions": [],
                "data_provenance": "fake"}


# ---------------------------------------------------------------- text utils
@pytest.mark.parametrize("text,days", [
    ("lasting 10 days", 10), ("a 10-day closure", 10), ("for 12 hours", 0.5),
    ("for two weeks", 14), ("for a week", 7), ("a week-long strike", 7),
    ("for a couple of days", 2), ("2-3 days of delays", 3),
    ("Port congestion continued for 3 days.", 3),
])
def test_duration_phrasings(text, days):
    assert extract_duration(text)["value_days"] == days


@pytest.mark.parametrize("text", [
    "3 days ago", "in the last 3 days", "a day after the storm", "no duration here",
])
def test_duration_ignores_non_durations(text):
    assert extract_duration(text)["value_days"] is None


def test_severity_uses_highest_descriptor_not_dict_order():
    assert extract_severity("A severe storm hit; moderate delays expected")["value"] == 5.0


def test_severity_ignores_unrelated_low_and_high():
    assert extract_severity("low wages and high winds were reported")["value"] is None
    assert extract_severity("Strike at port, impact severe, low wages cited.")["value"] == 5.0


def test_severity_numeric_and_category():
    assert extract_severity("severity 4/5")["value"] == 4.0
    assert extract_severity("a Category 5 typhoon")["value"] == 5.0


def test_bridge_defaults_are_disclosed():
    assert _extract_severity("nothing here") == (3.0, "default_assumption")
    assert _extract_duration_days("nothing here") == (7.0, "default_assumption")


# -------------------------------------------------------------- event typing
@pytest.mark.parametrize("text,expected", [
    ("Workers went on strike at the port.", "PORT_STRIKE"),
    ("Dockworkers walked out at the terminal.", "PORT_STRIKE"),
    ("Labour unrest shut down the port.", "PORT_STRIKE"),
    ("A typhoon is battering the port.", "STORM"),
    ("Storm caused flooding and crane failure at the port.", "STORM"),
    ("Flash flooding closed the port.", "FLOOD"),
    ("A crane collapsed at the terminal.", "EQUIPMENT_FAILURE"),
    ("The shipping route between India and China was blocked.", "ROUTE_CLOSURE"),
    ("A cyberattack crippled port systems.", "EQUIPMENT_FAILURE"),  # proxy
])
def test_event_type_from_generic_language(text, expected):
    assert _extract_event(text, EVENTS)["event_type"] == expected


def test_proxy_events_can_be_disabled():
    with pytest.raises(ScenarioNeedsClarification):
        _extract_event("A cyberattack crippled port systems.", EVENTS, allow_proxy=False)


def test_military_strike_is_not_a_port_strike():
    with pytest.raises(ScenarioNeedsClarification):
        _extract_event("An air strike hit the area near the port.", EVENTS)


def test_unsupported_and_generic_events_ask_for_clarification():
    with pytest.raises(ScenarioNeedsClarification) as congestion:
        _extract_event("Port congestion hit the harbour.", EVENTS)
    assert congestion.value.extracted["event_status"] == "unsupported_by_model"
    with pytest.raises(ScenarioNeedsClarification) as generic:
        _extract_event("Shipping was halted at the port for a week.", EVENTS)
    assert generic.value.extracted["event_status"] == "unspecified"


# ----------------------------------------------- resolver + target inference
@pytest.fixture(scope="module")
def resolver():
    pytest.importorskip("spacy")
    previous = os.environ.get("ATMOGRAPH_GRAPH_SOURCE")
    os.environ["ATMOGRAPH_GRAPH_SOURCE"] = "csv"
    try:
        from NLP.entity_resolver import EntityResolver
        yield EntityResolver()
    finally:
        if previous is None:
            os.environ.pop("ATMOGRAPH_GRAPH_SOURCE", None)
        else:
            os.environ["ATMOGRAPH_GRAPH_SOURCE"] = previous


def scenario(resolver, text, **kwargs):
    return build_scenario(text, resolver.analyze(text), FakeEngine(), **kwargs)


def test_exact_graph_name(resolver):
    s = scenario(resolver, "A severe storm hit Synthetic China Port for 10 days.")
    assert (s["event_type"], s["target_id"], s["severity"], s["duration_days"]) == (
        "STORM", "PORT_CHN_01", 5.0, 10.0)
    assert s["extraction"]["target_resolution"] == "explicit_entity"


@pytest.mark.parametrize("text,port", [
    ("Chinese port workers walked out for 3 days.", "PORT_CHN_01"),
    ("A typhoon is battering China's port.", "PORT_CHN_01"),
    ("Crane failure at the U.S. port.", "PORT_USA_01"),
    ("A flood hit the port of Germany.", "PORT_DEU_01"),
])
def test_target_inferred_from_country_or_alias(resolver, text, port):
    assert scenario(resolver, text)["target_id"] == port


def test_route_between_two_countries(resolver):
    s = scenario(resolver, "The shipping route between India and China was blocked for 5 days.")
    assert (s["event_type"], s["target_type"], s["target_id"]) == (
        "ROUTE_CLOSURE", "SHIPPING_ROUTE", "ROUTE_001")
    assert s["extraction"]["target_resolution"] == "inferred_from_country"


def test_ambiguous_or_unknown_targets_are_refused(resolver):
    with pytest.raises(ValueError, match="several"):
        scenario(resolver, "A shipping lane closure near India.")
    with pytest.raises(ValueError, match="Singapore"):
        scenario(resolver, "A storm hit the coast of Singapore.")
    with pytest.raises(ValueError, match="Multiple"):
        scenario(resolver, "Flooding at Synthetic China Port and Synthetic India Port.")


def test_port_substring_bug_fixed(resolver):
    """'reports', 'airport' and 'export' must not count as port context."""
    geo = resolver.analyze("Reports say a flood hit the airport; export controls tightened.")["geo"]
    assert geo["context"]["port"] is False


def test_indian_ocean_is_not_india(resolver):
    assert resolver.analyze("Flooding across the Indian Ocean.")["geo"]["countries"] == []


def test_pronoun_us_is_not_a_country(resolver):
    geo = resolver.analyze("Please help us after the storm hit the port.")["geo"]
    assert geo["countries"] == []


def test_spacy_labels_are_not_looked_up_in_graph(resolver):
    result = resolver.analyze("A storm hit Synthetic China Port on 5 March, delaying 3 ships.")
    assert {e["label"] for e in result["entities"]} <= {
        "COUNTRY", "INDUSTRY", "PORT", "SHIPPING_ROUTE", "DISRUPTION"}
    assert any(e["label"] == "DATE" for e in result["other_entities"])


# ------------------------------------------------------------------ the API
@pytest.fixture()
def client(resolver, monkeypatch):
    from fastapi.testclient import TestClient

    from backend.main import app
    from NLP import router as nlp_router

    monkeypatch.setattr(nlp_router, "get_resolver", lambda: resolver)
    monkeypatch.setattr(nlp_router, "get_engine", lambda: FakeEngine())
    return TestClient(app)


def test_api_predict_success(client):
    body = client.post("/predict/natural-language", json={
        "text": "Dockworkers walked out at China's port for a week.", "top_k": 3}).json()
    assert body["success"] is True
    assert body["scenario"]["event_type"] == "PORT_STRIKE"
    assert body["scenario"]["target_id"] == "PORT_CHN_01"
    assert body["scenario"]["duration_days"] == 7
    assert body["extraction"]["target_resolution"] == "inferred_from_country"


def test_api_clarification_is_http_200(client):
    response = client.post("/predict/natural-language", json={
        "text": "Port congestion hit Synthetic India Port."})
    assert response.status_code == 200
    assert response.json()["needs_clarification"] is True


def test_api_unresolvable_target_is_422(client):
    response = client.post("/predict/natural-language", json={
        "text": "A storm hit the coast of Singapore."})
    assert response.status_code == 422


def test_api_status_and_existing_routes(client):
    assert client.get("/nlp/status").json()["resolver"]["ready"] is True
    assert client.post("/disruptions/parse", json={"text": "A storm hit."}).status_code == 200
    assert "disruption_extraction" in client.post(
        "/analyze", json={"text": "A storm hit Synthetic China Port."}).json()
