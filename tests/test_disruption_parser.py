import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from NLP.disruption_parser import parse_disruption


def test_factory_shutdown_and_unknown_duration():
    result = parse_disruption(
        "A fire forced a semiconductor factory shutdown in Taiwan."
    )
    assert "FACTORY_SHUTDOWN" in result["event_types"]
    assert "FIRE" in result["event_types"]
    assert result["duration"]["value_days"] is None
    assert result["duration"]["status"] == "unknown"


def test_port_congestion_and_reported_duration():
    result = parse_disruption("Port congestion continued for 3 days.")
    assert result["event_types"] == ["PORT_CONGESTION"]
    assert result["target_types"] == ["PORT"]
    assert result["duration"]["value_days"] == 3
    assert result["duration"]["status"] == "reported"


def test_trade_restriction_and_route():
    result = parse_disruption("Export controls blocked a shipping route.")
    assert "TRADE_RESTRICTION" in result["event_types"]
    assert "ROUTE_CLOSURE" in result["event_types"]
    assert "SHIPPING_ROUTE" in result["target_types"]


def test_unknown_event_not_forced_into_known_class():
    result = parse_disruption("An unexpected supply chain incident was reported.")
    assert result["event_types"] == ["UNKNOWN"]
    assert result["event_status"] == "unclassified"


def test_industry_target_and_duration_hours():
    result = parse_disruption("A plant shutdown lasted 12 hours.")
    assert "INDUSTRY" in result["target_types"]
    assert result["duration"]["value_days"] == 0.5
