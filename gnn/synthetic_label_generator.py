
"""
Generate synthetic industry-level delay labels
for AtmoGraph disruption scenarios.

Inputs:
    data/synthetic/generated/scenarios.csv
    data/synthetic/industries.csv
    data/synthetic/ports.csv
    data/synthetic/shipping_routes.csv
    data/synthetic/industry_port_links.csv
    data/synthetic/transactions.csv

Output:
    data/synthetic/generated/labels.csv

This is a rule-based prototype, not real-world delay data.
"""

import csv
import argparse
from pathlib import Path
from collections import defaultdict


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data" / "synthetic"
GENERATED_DIR = DATA_DIR / "generated"

SCENARIO_FILE = GENERATED_DIR / "scenarios.csv"
OUTPUT_FILE = GENERATED_DIR / "labels.csv"

MAX_HOPS = 3
PROPAGATION_FACTOR = 0.65

EVENT_FACTORS = {
    "PORT_STRIKE": 1.00,
    "ROUTE_CLOSURE": 1.15,
    "STORM": 0.90,
    "FLOOD": 0.85,
    "EQUIPMENT_FAILURE": 0.80,
}


def read_csv(path):
    if not path.exists():
        raise FileNotFoundError(f"File not found: {path}")

    with path.open("r", newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def number(value, default=0.0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def normalize(value, values):
    """
    Min-max normalization.
    Returns 0.5 when all values are identical.
    """
    if not values:
        return 0.5

    low = min(values)
    high = max(values)

    if high == low:
        return 0.5

    return max(0.0, min(1.0, (value - low) / (high - low)))


def build_data():
    industries = read_csv(DATA_DIR / "industries.csv")
    ports = read_csv(DATA_DIR / "ports.csv")
    routes = read_csv(DATA_DIR / "shipping_routes.csv")
    links = read_csv(DATA_DIR / "industry_port_links.csv")
    transactions = read_csv(DATA_DIR / "transactions.csv")
    scenarios = read_csv(SCENARIO_FILE)

    industry_ids = {
        row["industry_id"] for row in industries
    }

    ports_by_id = {
        row["port_id"]: row for row in ports
    }

    routes_by_id = {
        row["route_id"]: row for row in routes
    }

    # Map each port to industries using that port.
    port_industries = defaultdict(list)

    for link in links:
        industry_id = link["industry_id"]
        port_id = link["port_id"]

        if industry_id not in industry_ids:
            continue

        port_industries[port_id].append({
            "industry_id": industry_id,
            "share": max(0.0, min(1.0, number(link["share"])))
        })

    # Supplier -> buyer dependency graph.
    dependency_graph = defaultdict(list)

    for transaction in transactions:
        supplier = transaction["supplier_industry_id"]
        buyer = transaction["buyer_industry_id"]

        if supplier not in industry_ids or buyer not in industry_ids:
            continue

        strength = max(
            0.0,
            min(1.0, number(transaction["dependency_strength"]))
        )

        dependency_graph[supplier].append(
            (buyer, strength)
        )

    capacity_values = [
        number(row["capacity_index"]) for row in ports
    ]

    route_capacity_values = [
        number(row["route_capacity_index"]) for row in routes
    ]

    transit_values = [
        number(row["transit_days"]) for row in routes
    ]

    return {
        "industries": industries,
        "industry_ids": industry_ids,
        "ports": ports_by_id,
        "routes": routes_by_id,
        "port_industries": port_industries,
        "dependency_graph": dependency_graph,
        "capacity_values": capacity_values,
        "route_capacity_values": route_capacity_values,
        "transit_values": transit_values,
        "scenarios": scenarios,
    }


def get_direct_impacts(scenario, data):
    """
    Find industries directly connected to the disrupted
    port or to either endpoint of the disrupted route.
    """

    target_type = scenario["target_type"]
    target_id = scenario["target_id"]

    impacted = {}

    if target_type == "PORT":

        port = data["ports"].get(target_id)

        if port is None:
            raise ValueError(f"Unknown port ID: {target_id}")

        capacity = number(port["capacity_index"])

        capacity_score = normalize(
            capacity,
            data["capacity_values"]
        )

        vulnerability = 1.0 - capacity_score

        affected_links = data["port_industries"].get(
            target_id, []
        )

        transit_factor = 1.0

    elif target_type == "SHIPPING_ROUTE":

        route = data["routes"].get(target_id)

        if route is None:
            raise ValueError(f"Unknown route ID: {target_id}")

        capacity = number(route["route_capacity_index"])

        capacity_score = normalize(
            capacity,
            data["route_capacity_values"]
        )

        vulnerability = 1.0 - capacity_score

        source_port = route["source_port_id"]
        destination_port = route["destination_port_id"]

        affected_links = (
            data["port_industries"].get(source_port, [])
            + data["port_industries"].get(destination_port, [])
        )

        transit = number(route["transit_days"])

        transit_score = normalize(
            transit,
            data["transit_values"]
        )

        transit_factor = 0.75 + (0.5 * transit_score)

    else:
        raise ValueError(
            f"Unsupported target type: {target_type}"
        )

    severity = number(scenario["severity"])
    duration = number(scenario["duration_days"])

    event_type = scenario["event_type"]
    event_factor = EVENT_FACTORS.get(event_type, 0.8)

    # Combine repeated links to the same industry
    # without counting the industry twice.
    industry_shares = {}

    for link in affected_links:
        industry_id = link["industry_id"]
        share = link["share"]

        industry_shares[industry_id] = max(
            industry_shares.get(industry_id, 0.0),
            share
        )

    for industry_id, share in industry_shares.items():

        delay = (
            duration
            * (severity / 5.0)
            * event_factor
            * (0.5 + 0.5 * vulnerability)
            * (0.75 + 0.25 * share)
            * transit_factor
        )

        impacted[industry_id] = {
            "delay": round(delay, 4),
            "hops": 0,
        }

    return impacted


def propagate_impacts(direct_impacts, dependency_graph):
    """
    Propagate delays from suppliers to downstream buyers.

    A buyer receives a fraction of its supplier's delay,
    weighted by dependency strength.
    """

    final_impacts = dict(direct_impacts)
    frontier = dict(direct_impacts)

    for hop in range(1, MAX_HOPS + 1):

        next_frontier = {}

        for supplier_id, supplier_info in frontier.items():

            supplier_delay = supplier_info["delay"]

            for buyer_id, strength in dependency_graph.get(
                supplier_id, []
            ):

                propagated_delay = (
                    supplier_delay
                    * strength
                    * PROPAGATION_FACTOR
                )

                if propagated_delay <= 0:
                    continue

                previous = final_impacts.get(buyer_id)

                # Keep the strongest impact found so far.
                if (
                    previous is None
                    or propagated_delay > previous["delay"]
                ):
                    impact = {
                        "delay": round(propagated_delay, 4),
                        "hops": hop,
                    }

                    final_impacts[buyer_id] = impact
                    next_frontier[buyer_id] = impact

        frontier = next_frontier

        if not frontier:
            break

    return final_impacts


def generate_labels(data):
    labels = []

    for scenario in data["scenarios"]:

        direct_impacts = get_direct_impacts(
            scenario,
            data
        )

        all_impacts = propagate_impacts(
            direct_impacts,
            data["dependency_graph"]
        )

        for industry_id in sorted(data["industry_ids"]):

            impact = all_impacts.get(industry_id)

            delay = impact["delay"] if impact else 0.0
            hops = impact["hops"] if impact else -1

            labels.append({
                "scenario_id": scenario["scenario_id"],
                "industry_id": industry_id,
                "delay_days": round(delay, 4),
                "is_affected": bool(impact),
                "propagation_hops": hops,
                "is_synthetic": True,
            })

    return labels


def main():
    data = build_data()

    if not data["scenarios"]:
        raise ValueError("No scenarios found.")

    labels = generate_labels(data)

    GENERATED_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    fieldnames = [
        "scenario_id",
        "industry_id",
        "delay_days",
        "is_affected",
        "propagation_hops",
        "is_synthetic",
    ]

    with OUTPUT_FILE.open(
        "w",
        newline="",
        encoding="utf-8"
    ) as f:

        writer = csv.DictWriter(
            f,
            fieldnames=fieldnames
        )

        writer.writeheader()
        writer.writerows(labels)

    affected_count = sum(
        row["is_affected"] for row in labels
    )

    print("\nSYNTHETIC LABEL GENERATION COMPLETE")
    print("-----------------------------------")
    print("Scenarios:", len(data["scenarios"]))
    print("Industries:", len(data["industry_ids"]))
    print("Total labels:", len(labels))
    print("Affected industry labels:", affected_count)
    print("Unaffected industry labels:", len(labels) - affected_count)
    print("Output:", OUTPUT_FILE)


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    args = parser.parse_args()

    main()
