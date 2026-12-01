
"""
Generate hypothetical disruption scenarios
using the existing AtmoGraph synthetic dataset.
"""

import csv
import random
import argparse
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data" / "synthetic"

OUTPUT_DIR = DATA_DIR / "generated"
OUTPUT_FILE = OUTPUT_DIR / "scenarios.csv"


PORT_EVENTS = [
    "PORT_STRIKE",
    "STORM",
    "FLOOD",
    "EQUIPMENT_FAILURE"
]

ROUTE_EVENTS = [
    "ROUTE_CLOSURE",
    "STORM",
    "FLOOD",
    "EQUIPMENT_FAILURE"
]


def read_csv(filename):
    path = DATA_DIR / filename

    if not path.exists():
        raise FileNotFoundError(
            f"Required file not found: {path}"
        )

    with path.open(
        "r",
        newline="",
        encoding="utf-8"
    ) as file:
        return list(csv.DictReader(file))


def generate_scenarios(
    num_scenarios=500,
    seed=42
):
    rng = random.Random(seed)

    ports = read_csv("ports.csv")
    routes = read_csv("shipping_routes.csv")

    if not ports or not routes:
        raise ValueError(
            "Ports or routes dataset is empty."
        )

    scenarios = []

    for i in range(1, num_scenarios + 1):

        # Select a disruption target.
        target_type = rng.choice([
            "PORT",
            "SHIPPING_ROUTE"
        ])

        if target_type == "PORT":
            target = rng.choice(ports)
            event_type = rng.choice(PORT_EVENTS)
            target_id = target["port_id"]

        else:
            target = rng.choice(routes)
            event_type = rng.choice(ROUTE_EVENTS)
            target_id = target["route_id"]

        scenario = {
            "scenario_id": f"SC_{i:05d}",
            "event_type": event_type,
            "target_type": target_type,
            "target_id": target_id,
            "severity": rng.randint(1, 5),
            "duration_days": rng.randint(2, 30),
            "is_synthetic": True
        }

        scenarios.append(scenario)

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    with OUTPUT_FILE.open(
        "w",
        newline="",
        encoding="utf-8"
    ) as file:

        writer = csv.DictWriter(
            file,
            fieldnames=scenarios[0].keys()
        )

        writer.writeheader()
        writer.writerows(scenarios)

    print("\nSCENARIO GENERATION COMPLETE")
    print("--------------------------------")
    print("Total scenarios:", len(scenarios))
    print("Port scenarios:", sum(
        s["target_type"] == "PORT"
        for s in scenarios
    ))
    print("Route scenarios:", sum(
        s["target_type"] == "SHIPPING_ROUTE"
        for s in scenarios
    ))
    print("Output:", OUTPUT_FILE)


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--num-scenarios",
        type=int,
        default=500
    )

    parser.add_argument(
        "--seed",
        type=int,
        default=42
    )

    args = parser.parse_args()

    if args.num_scenarios < 1:
        parser.error("--num-scenarios must be positive")

    generate_scenarios(
        num_scenarios=args.num_scenarios,
        seed=args.seed
    )
