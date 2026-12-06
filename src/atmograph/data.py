"""Build scenario-level graph tensors from the project CSV datasets.

Run from the repository root: python -m atmograph.data (with src on PYTHONPATH),
or use the scripts/build_dataset.py wrapper.
"""

from pathlib import Path
import json

import numpy as np
import pandas as pd
import torch


# --------------------------------------------------
# PATHS
# --------------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data" / "synthetic"
GENERATED_DIR = DATA_DIR / "generated"
OUTPUT_DIR = PROJECT_ROOT / "data" / "artifacts"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


# --------------------------------------------------
# LOAD DATA
# --------------------------------------------------

def load_data():
    files = {
        "industries": DATA_DIR / "industries.csv",
        "transactions": DATA_DIR / "transactions.csv",
        "ports": DATA_DIR / "ports.csv",
        "routes": DATA_DIR / "shipping_routes.csv",
        "links": DATA_DIR / "industry_port_links.csv",
        "scenarios": GENERATED_DIR / "scenarios.csv",
        "labels": GENERATED_DIR / "labels.csv",
    }

    for name, path in files.items():
        if not path.exists():
            raise FileNotFoundError(f"Missing {name} file: {path}")

    return {
        name: pd.read_csv(path)
        for name, path in files.items()
    }


# --------------------------------------------------
# VALIDATE DATA
# --------------------------------------------------

def validate_data(t):
    industries = t["industries"]
    transactions = t["transactions"]
    scenarios = t["scenarios"]
    labels = t["labels"]

    if industries["industry_id"].duplicated().any():
        raise ValueError("Duplicate industry IDs found.")

    if scenarios["scenario_id"].duplicated().any():
        raise ValueError("Duplicate scenario IDs found.")

    if labels.duplicated(["scenario_id", "industry_id"]).any():
        raise ValueError("Duplicate scenario-industry labels found.")

    industry_ids = set(industries["industry_id"])
    scenario_ids = set(scenarios["scenario_id"])

    if not set(transactions["supplier_industry_id"]).issubset(industry_ids):
        raise ValueError("Unknown supplier industry ID.")

    if not set(transactions["buyer_industry_id"]).issubset(industry_ids):
        raise ValueError("Unknown buyer industry ID.")

    if set(labels["industry_id"]) != industry_ids:
        raise ValueError("Label industry IDs do not match graph industries.")

    if set(labels["scenario_id"]) != scenario_ids:
        raise ValueError("Label scenario IDs do not match scenarios.")

    expected_rows = len(scenarios) * len(industries)

    if len(labels) != expected_rows:
        raise ValueError(
            f"Expected {expected_rows} labels, found {len(labels)}."
        )

    if not np.isfinite(labels["delay_days"].to_numpy(dtype=float)).all():
        raise ValueError("Non-finite delay values found.")

    if (labels["delay_days"] < 0).any():
        raise ValueError("Negative delay values found.")

    valid_targets = {"PORT", "SHIPPING_ROUTE"}
    actual_targets = set(scenarios["target_type"].astype(str))

    if not actual_targets.issubset(valid_targets):
        raise ValueError(f"Unexpected target types: {actual_targets}")

    print("Data validation passed.")


# --------------------------------------------------
# INDUSTRY GRAPH
# --------------------------------------------------

def build_industry_graph(t):
    industries = t["industries"].copy()
    transactions = t["transactions"].copy()

    industries = industries.sort_values("industry_id").reset_index(drop=True)

    industry_ids = industries["industry_id"].tolist()
    node_to_index = {
        industry_id: index
        for index, industry_id in enumerate(industry_ids)
    }

    # One-hot categorical industry features
    country_features = pd.get_dummies(
        industries["country_id"],
        prefix="country",
        dtype=float
    )

    category_features = pd.get_dummies(
        industries["industry_category"],
        prefix="category",
        dtype=float
    )

    # Aggregate transaction features
    transactions["transaction_value_usd"] = pd.to_numeric(
        transactions["transaction_value_usd"]
    )

    transactions["dependency_strength"] = pd.to_numeric(
        transactions["dependency_strength"]
    )

    transactions["log_transaction_value"] = np.log1p(
        transactions["transaction_value_usd"]
    )

    outgoing = transactions.groupby("supplier_industry_id").agg(
        outgoing_count=("transaction_id", "count"),
        outgoing_dependency=("dependency_strength", "mean"),
        outgoing_value=("log_transaction_value", "mean"),
    )

    incoming = transactions.groupby("buyer_industry_id").agg(
        incoming_count=("transaction_id", "count"),
        incoming_dependency=("dependency_strength", "mean"),
        incoming_value=("log_transaction_value", "mean"),
    )

    outgoing = outgoing.reindex(industry_ids).fillna(0)
    incoming = incoming.reindex(industry_ids).fillna(0)

    numeric_features = pd.concat(
        [outgoing, incoming],
        axis=1
    )

    # Normalize transaction statistics
    means = numeric_features.mean()
    stds = numeric_features.std().replace(0, 1)

    numeric_features = (
        numeric_features - means
    ) / stds

    static_features = pd.concat(
        [
            country_features.reset_index(drop=True),
            category_features.reset_index(drop=True),
            numeric_features.reset_index(drop=True),
        ],
        axis=1
    )

    # Build directed supplier -> buyer edges
    edge_pairs = []
    edge_weights = []
    edge_categories = []

    product_categories = sorted(
        transactions["product_category"].astype(str).unique()
    )

    category_to_index = {
        category: index
        for index, category in enumerate(product_categories)
    }

    for row in transactions.itertuples(index=False):
        source = node_to_index[row.supplier_industry_id]
        target = node_to_index[row.buyer_industry_id]

        edge_pairs.append([source, target])
        edge_weights.append(float(row.dependency_strength))
        edge_categories.append(
            category_to_index[str(row.product_category)]
        )

    edge_index = torch.tensor(
        edge_pairs,
        dtype=torch.long
    ).t().contiguous()

    edge_weight = torch.tensor(
        edge_weights,
        dtype=torch.float
    )

    edge_type = torch.tensor(
        edge_categories,
        dtype=torch.long
    )

    return (
        industries,
        industry_ids,
        static_features.to_numpy(dtype=np.float32),
        edge_index,
        edge_weight,
        edge_type,
        product_categories,
        list(static_features.columns),
        node_to_index,
    )


# --------------------------------------------------
# PORT AND ROUTE EXPOSURE
# --------------------------------------------------

def build_exposure_maps(t):
    links = t["links"]
    routes = t["routes"]
    ports = t["ports"]

    # Industry -> port exposure share
    port_to_industries = {}

    for row in links.itertuples(index=False):
        port_to_industries.setdefault(
            row.port_id, []
        ).append(
            (row.industry_id, float(row.share))
        )

    # Route -> endpoint ports
    route_to_ports = {}

    for row in routes.itertuples(index=False):
        route_to_ports[row.route_id] = [
            row.source_port_id,
            row.destination_port_id,
        ]

    port_capacity = {
        row.port_id: float(row.capacity_index)
        for row in ports.itertuples(index=False)
    }

    route_context = {}

    for row in routes.itertuples(index=False):
        route_context[row.route_id] = {
            "transit_days": float(row.transit_days),
            "route_capacity": float(row.route_capacity_index),
            "source_capacity": port_capacity[row.source_port_id],
            "destination_capacity": port_capacity[row.destination_port_id],
        }

    return port_to_industries, route_to_ports, port_capacity, route_context


# --------------------------------------------------
# SCENARIO FEATURES
# --------------------------------------------------

def build_scenario_features(
    t,
    industry_ids,
    static_features,
    port_to_industries,
    route_to_ports,
    port_capacity,
    route_context,
):
    scenarios = t["scenarios"].copy()

    event_types = sorted(
        scenarios["event_type"].astype(str).unique()
    )

    target_types = sorted(
        scenarios["target_type"].astype(str).unique()
    )

    event_to_index = {
        value: index for index, value in enumerate(event_types)
    }

    target_to_index = {
        value: index for index, value in enumerate(target_types)
    }

    scenario_features = []
    scenario_ids = []

    for scenario in scenarios.itertuples(index=False):
        exposure = np.zeros(len(industry_ids), dtype=np.float32)

        target_type = str(scenario.target_type)
        target_id = str(scenario.target_id)

        # A port disruption affects industries linked to that port.
        if target_type == "PORT":
            affected_ports = [(target_id, 1.0)]

        # A route disruption affects industries linked to either endpoint.
        elif target_type == "SHIPPING_ROUTE":
            if target_id not in route_to_ports:
                raise ValueError(f"Unknown route: {target_id}")

            source_port, destination_port = route_to_ports[target_id]

            affected_ports = [
                (source_port, 0.5),
                (destination_port, 0.5),
            ]

        else:
            raise ValueError(f"Unsupported target type: {target_type}")

        for port_id, endpoint_weight in affected_ports:
            for industry_id, share in port_to_industries.get(port_id, []):
                node_index = industry_ids.index(industry_id)

                exposure[node_index] += (
                    share * endpoint_weight
                )

        exposure = np.clip(exposure, 0, 1)

        # Scenario-level features
        event_vector = np.zeros(len(event_types), dtype=np.float32)
        event_vector[event_to_index[str(scenario.event_type)]] = 1.0

        target_vector = np.zeros(len(target_types), dtype=np.float32)
        target_vector[target_to_index[target_type]] = 1.0

        severity = float(scenario.severity) / 5.0
        duration = float(scenario.duration_days) / 30.0

        # Additional route/port infrastructure context
        if target_type == "PORT":
            infrastructure_context = [
                0.0,  # transit days
                0.0,  # route capacity
                port_capacity.get(target_id, 0.0) / 100.0,
                0.0,  # destination port capacity
            ]
        else:
            context = route_context[target_id]

            infrastructure_context = [
                context["transit_days"] / 30.0,
                context["route_capacity"] / 100.0,
                context["source_capacity"] / 100.0,
                context["destination_capacity"] / 100.0,
            ]

        context_vector = np.array(
            event_vector.tolist()
            + target_vector.tolist()
            + [severity, duration]
            + infrastructure_context,
            dtype=np.float32
        )

        # Repeat scenario context for each industry.
        repeated_context = np.tile(
            context_vector,
            (len(industry_ids), 1)
        )

        # Final node features for this scenario.
        scenario_matrix = np.concatenate(
            [
                static_features,
                exposure.reshape(-1, 1),
                repeated_context,
            ],
            axis=1
        )

        scenario_features.append(scenario_matrix)
        scenario_ids.append(str(scenario.scenario_id))

    return (
        np.stack(scenario_features),
        scenario_ids,
        event_types,
        target_types,
    )


# --------------------------------------------------
# LABEL TENSORS
# --------------------------------------------------

def build_labels(t, scenario_ids, industry_ids):
    labels = t["labels"].copy()

    scenario_to_index = {
        value: index
        for index, value in enumerate(scenario_ids)
    }

    industry_to_index = {
        value: index
        for index, value in enumerate(industry_ids)
    }

    num_scenarios = len(scenario_ids)
    num_industries = len(industry_ids)

    y = np.zeros(
        (num_scenarios, num_industries),
        dtype=np.float32
    )

    is_affected = np.zeros(
        (num_scenarios, num_industries),
        dtype=np.bool_
    )

    propagation_hops = np.full(
        (num_scenarios, num_industries),
        -1,
        dtype=np.int64
    )

    for row in labels.itertuples(index=False):
        s = scenario_to_index[str(row.scenario_id)]
        n = industry_to_index[str(row.industry_id)]

        y[s, n] = float(row.delay_days)
        is_affected[s, n] = str(row.is_affected).lower() == "true"
        propagation_hops[s, n] = int(row.propagation_hops)

    return y, is_affected, propagation_hops


# --------------------------------------------------
# SCENARIO-LEVEL SPLIT
# --------------------------------------------------

def split_scenarios(scenario_ids, seed=42):
    rng = np.random.default_rng(seed)

    indices = np.arange(len(scenario_ids))
    rng.shuffle(indices)

    train_end = int(0.70 * len(indices))
    val_end = int(0.85 * len(indices))

    return {
        "train_idx": indices[:train_end],
        "val_idx": indices[train_end:val_end],
        "test_idx": indices[val_end:],
    }


# --------------------------------------------------
# MAIN
# --------------------------------------------------

def main():
    print("\nLoading CSV files...")
    tables = load_data()

    print("Validating data...")
    validate_data(tables)

    print("\nBuilding industry graph...")
    (
        industries,
        industry_ids,
        static_features,
        edge_index,
        edge_weight,
        edge_type,
        product_categories,
        static_feature_names,
        node_to_index,
    ) = build_industry_graph(tables)

    print("Building port and route exposure maps...")
    (
        port_to_industries,
        route_to_ports,
        port_capacity,
        route_context,
    ) = build_exposure_maps(tables)

    print("Building scenario feature matrices...")
    X, scenario_ids, event_types, target_types = build_scenario_features(
        tables,
        industry_ids,
        static_features,
        port_to_industries,
        route_to_ports,
        port_capacity,
        route_context,
    )

    print("Building prediction targets...")
    y, is_affected, propagation_hops = build_labels(
        tables,
        scenario_ids,
        industry_ids,
    )

    splits = split_scenarios(scenario_ids)

    scenario_feature_names = (
        ["exposure"]
        + [f"event_{x}" for x in event_types]
        + [f"target_{x}" for x in target_types]
        + [
            "severity",
            "duration",
            "transit_days",
            "route_capacity",
            "source_port_capacity",
            "destination_port_capacity",
        ]
    )

    metadata = {
        "industry_ids": industry_ids,
        "scenario_ids": scenario_ids,
        "static_feature_names": static_feature_names,
        "scenario_feature_names": scenario_feature_names,
        "product_categories": product_categories,
        "event_types": event_types,
        "target_types": target_types,
        "num_industries": len(industry_ids),
        "num_scenarios": len(scenario_ids),
        "num_features": int(X.shape[2]),
        "num_relations": len(product_categories),
        "data_provenance": "synthetic",
    }

    dataset = {
        "X": torch.tensor(X, dtype=torch.float),
        "y": torch.tensor(y, dtype=torch.float),
        "is_affected": torch.tensor(is_affected, dtype=torch.bool),
        "propagation_hops": torch.tensor(
            propagation_hops,
            dtype=torch.long
        ),
        "edge_index": edge_index,
        "edge_weight": edge_weight,
        "edge_type": edge_type,
        "splits": {
            key: torch.tensor(value, dtype=torch.long)
            for key, value in splits.items()
        },
        "metadata": metadata,
    }

    output_path = OUTPUT_DIR / "scenario_dataset.pt"
    metadata_path = OUTPUT_DIR / "scenario_dataset_metadata.json"

    torch.save(dataset, output_path)

    with metadata_path.open("w", encoding="utf-8") as file:
        json.dump(metadata, file, indent=4)

    print("\n========== DATASET SUMMARY ==========")
    print("Scenarios:", X.shape[0])
    print("Industries:", X.shape[1])
    print("Features per industry:", X.shape[2])
    print("Supply-chain edges:", edge_index.shape[1])
    print("Product relation types:", len(product_categories))
    print("Train scenarios:", len(splits["train_idx"]))
    print("Validation scenarios:", len(splits["val_idx"]))
    print("Test scenarios:", len(splits["test_idx"]))
    print("Affected labels:", int(is_affected.sum()))
    print("Unaffected labels:", int((~is_affected).sum()))
    print("Target delay range:", float(y.min()), "to", float(y.max()))

    print("\nSaved dataset:", output_path)
    print("Saved metadata:", metadata_path)


if __name__ == "__main__":
    main()
