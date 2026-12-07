
"""Build a heterogeneous supply-chain graph from AtmoGraph CSV datasets.

Run from the repository root:
    python -m atmograph.data

Creates:
    data/artifacts/heterogeneous_graph.pt
    data/artifacts/heterogeneous_graph_metadata.json
"""

from pathlib import Path
import json

import numpy as np
import pandas as pd
import torch
from torch_geometric.data import HeteroData


# --------------------------------------------------
# PATHS
# --------------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data" / "synthetic"
GENERATED_DIR = DATA_DIR / "generated"
OUTPUT_DIR = PROJECT_ROOT / "data" / "artifacts"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


# --------------------------------------------------
# HELPERS
# --------------------------------------------------

def as_id(value):
    """Normalize CSV IDs so that mapping is consistent."""
    if pd.isna(value):
        raise ValueError("Found a missing ID.")
    return str(value).strip()


def one_hot(values):
    """Create one-hot features and return their column names."""
    values = [str(v) for v in values]
    categories = sorted(set(values))
    category_to_index = {
        category: index
        for index, category in enumerate(categories)
    }

    matrix = np.zeros(
        (len(values), len(categories)),
        dtype=np.float32,
    )

    for row, value in enumerate(values):
        matrix[row, category_to_index[value]] = 1.0

    names = [f"category_{value}" for value in categories]
    return matrix, names, categories


def numeric_features(frame, columns):
    """Convert numeric columns to finite float32 features."""
    if not columns:
        return np.zeros((len(frame), 0), dtype=np.float32), []

    values = frame[columns].apply(
        pd.to_numeric, errors="raise"
    ).to_numpy(dtype=np.float64)

    if not np.isfinite(values).all():
        raise ValueError(f"Non-finite values in columns: {columns}")

    means = values.mean(axis=0)
    stds = values.std(axis=0)
    stds[stds == 0] = 1.0

    normalized = (values - means) / stds

    return normalized.astype(np.float32), list(columns)


def edge_tensor(pairs):
    """Convert source/target pairs into a PyG edge_index."""
    if not pairs:
        return torch.empty((2, 0), dtype=torch.long)

    return torch.tensor(
        pairs,
        dtype=torch.long,
    ).t().contiguous()


def add_relation(
    graph,
    source_type,
    relation,
    target_type,
    pairs,
    edge_attr=None,
    reverse=True,
):
    """Add a canonical relationship and optional reverse message edge."""
    forward_type = (source_type, relation, target_type)

    graph[forward_type].edge_index = edge_tensor(pairs)

    if edge_attr is not None:
        graph[forward_type].edge_attr = torch.tensor(
            np.asarray(edge_attr, dtype=np.float32),
            dtype=torch.float,
        )

    if reverse:
        reverse_type = (
            target_type,
            f"REV_{relation}",
            source_type,
        )

        reversed_pairs = [
            (target, source)
            for source, target in pairs
        ]

        graph[reverse_type].edge_index = edge_tensor(
            reversed_pairs
        )

        if edge_attr is not None:
            graph[reverse_type].edge_attr = graph[
                forward_type
            ].edge_attr.clone()


# --------------------------------------------------
# LOAD DATA
# --------------------------------------------------

def load_data():
    files = {
        "countries": DATA_DIR / "countries.csv",
        "industries": DATA_DIR / "industries.csv",
        "transactions": DATA_DIR / "transactions.csv",
        "ports": DATA_DIR / "ports.csv",
        "routes": DATA_DIR / "shipping_routes.csv",
        "links": DATA_DIR / "industry_port_links.csv",
        "historical_disruptions": DATA_DIR / "disruptions.csv",
        "scenarios": GENERATED_DIR / "scenarios.csv",
        "labels": GENERATED_DIR / "labels.csv",
    }

    tables = {}

    for name, path in files.items():
        if not path.exists():
            raise FileNotFoundError(
                f"Missing {name} file: {path}"
            )

        tables[name] = pd.read_csv(path)

    return tables


# --------------------------------------------------
# VALIDATION
# --------------------------------------------------

def validate_data(t):
    """Validate IDs and foreign-key relationships."""

    id_columns = {
        "countries": "country_id",
        "industries": "industry_id",
        "ports": "port_id",
        "routes": "route_id",
        "scenarios": "scenario_id",
    }

    for table_name, column in id_columns.items():
        frame = t[table_name]

        if frame[column].isna().any():
            raise ValueError(
                f"Missing IDs in {table_name}.{column}"
            )

        if frame[column].map(as_id).duplicated().any():
            raise ValueError(
                f"Duplicate IDs in {table_name}.{column}"
            )

    countries = set(t["countries"]["country_id"].map(as_id))
    industries = set(t["industries"]["industry_id"].map(as_id))
    ports = set(t["ports"]["port_id"].map(as_id))
    routes = set(t["routes"]["route_id"].map(as_id))
    scenarios = set(t["scenarios"]["scenario_id"].map(as_id))

    def require_subset(values, allowed, description):
        values = {as_id(value) for value in values}
        unknown = values - allowed

        if unknown:
            raise ValueError(
                f"Unknown IDs in {description}: {sorted(unknown)}"
            )

    require_subset(
        t["industries"]["country_id"],
        countries,
        "industry country references",
    )

    require_subset(
        t["ports"]["country_id"],
        countries,
        "port country references",
    )

    require_subset(
        t["transactions"]["supplier_industry_id"],
        industries,
        "transaction suppliers",
    )

    require_subset(
        t["transactions"]["buyer_industry_id"],
        industries,
        "transaction buyers",
    )

    require_subset(
        t["links"]["industry_id"],
        industries,
        "industry-port industry references",
    )

    require_subset(
        t["links"]["port_id"],
        ports,
        "industry-port port references",
    )

    require_subset(
        t["routes"]["source_port_id"],
        ports,
        "route source ports",
    )

    require_subset(
        t["routes"]["destination_port_id"],
        ports,
        "route destination ports",
    )

    require_subset(
        t["labels"]["scenario_id"],
        scenarios,
        "label scenario references",
    )

    require_subset(
        t["labels"]["industry_id"],
        industries,
        "label industry references",
    )

    # Validate scenario targets.
    for row in t["scenarios"].itertuples(index=False):
        target_type = str(row.target_type).strip().upper()
        target_id = as_id(row.target_id)

        if target_type == "PORT":
            allowed = ports
        elif target_type == "SHIPPING_ROUTE":
            allowed = routes
        else:
            raise ValueError(
                f"Unsupported scenario target type: {target_type}"
            )

        if target_id not in allowed:
            raise ValueError(
                f"Unknown target {target_id} for {target_type}"
            )

    # Every scenario must have exactly one label per industry.
    if t["labels"].duplicated(
        ["scenario_id", "industry_id"]
    ).any():
        raise ValueError("Duplicate scenario-industry labels.")

    expected = len(scenarios) * len(industries)

    if len(t["labels"]) != expected:
        raise ValueError(
            f"Expected {expected} labels, "
            f"found {len(t['labels'])}."
        )

    delays = pd.to_numeric(
        t["labels"]["delay_days"],
        errors="raise",
    ).to_numpy(dtype=float)

    if not np.isfinite(delays).all() or (delays < 0).any():
        raise ValueError("Invalid delay_days values.")

    hops = pd.to_numeric(
        t["labels"]["propagation_hops"],
        errors="raise",
    ).to_numpy(dtype=int)

    if not set(hops).issubset({-1, 0, 1, 2, 3}):
        raise ValueError("Unexpected propagation_hops values.")

    print("Data validation passed.")


# --------------------------------------------------
# BUILD NODE FEATURES
# --------------------------------------------------

def build_node_features(t, graph):
    """Build separate features for every node type."""

    metadata = {"feature_names": {}}

    # Countries
    countries = t["countries"].copy()
    countries["_id"] = countries["country_id"].map(as_id)
    countries = countries.sort_values("_id").reset_index(drop=True)

    country_ids = countries["_id"].tolist()
    country_to_index = {
        value: index
        for index, value in enumerate(country_ids)
    }

    country_x, country_names, country_categories = one_hot(
        countries["region"].fillna("UNKNOWN")
    )

    graph["country"].x = torch.tensor(
        country_x, dtype=torch.float
    )

    metadata["feature_names"]["country"] = country_names

    # Industries
    industries = t["industries"].copy()
    industries["_id"] = industries["industry_id"].map(as_id)
    industries = industries.sort_values("_id").reset_index(drop=True)

    industry_ids = industries["_id"].tolist()
    industry_to_index = {
        value: index
        for index, value in enumerate(industry_ids)
    }

    industry_x, industry_names, industry_categories = one_hot(
        industries["industry_category"].fillna("UNKNOWN")
    )

    graph["industry"].x = torch.tensor(
        industry_x, dtype=torch.float
    )

    metadata["feature_names"]["industry"] = industry_names

    # Ports
    ports = t["ports"].copy()
    ports["_id"] = ports["port_id"].map(as_id)
    ports = ports.sort_values("_id").reset_index(drop=True)

    port_ids = ports["_id"].tolist()
    port_to_index = {
        value: index
        for index, value in enumerate(port_ids)
    }

    port_numeric, port_names = numeric_features(
        ports,
        ["capacity_index"],
    )

    graph["port"].x = torch.tensor(
        port_numeric, dtype=torch.float
    )

    metadata["feature_names"]["port"] = port_names

    # Shipping routes
    routes = t["routes"].copy()
    routes["_id"] = routes["route_id"].map(as_id)
    routes = routes.sort_values("_id").reset_index(drop=True)

    route_ids = routes["_id"].tolist()
    route_to_index = {
        value: index
        for index, value in enumerate(route_ids)
    }

    route_numeric, route_names = numeric_features(
        routes,
        ["transit_days", "route_capacity_index"],
    )

    graph["shipping_route"].x = torch.tensor(
        route_numeric, dtype=torch.float
    )

    metadata["feature_names"]["shipping_route"] = route_names

    # Scenarios
    scenarios = t["scenarios"].copy()
    scenarios["_id"] = scenarios["scenario_id"].map(as_id)
    scenarios = scenarios.sort_values("_id").reset_index(drop=True)

    scenario_ids = scenarios["_id"].tolist()
    scenario_to_index = {
        value: index
        for index, value in enumerate(scenario_ids)
    }

    event_x, event_names, event_categories = one_hot(
        scenarios["event_type"].fillna("UNKNOWN")
    )

    severity = pd.to_numeric(
        scenarios["severity"], errors="raise"
    ).to_numpy(dtype=np.float32).reshape(-1, 1) / 5.0

    duration = pd.to_numeric(
        scenarios["duration_days"], errors="raise"
    ).to_numpy(dtype=np.float32).reshape(-1, 1) / 30.0

    scenario_x = np.concatenate(
        [event_x, severity, duration],
        axis=1,
    )

    if not np.isfinite(scenario_x).all():
        raise ValueError("Invalid scenario features.")

    graph["scenario"].x = torch.tensor(
        scenario_x, dtype=torch.float
    )

    metadata["feature_names"]["scenario"] = (
        event_names + ["severity_scaled", "duration_scaled"]
    )

    metadata["categories"] = {
        "country_regions": country_categories,
        "industry_categories": industry_categories,
        "scenario_event_types": event_categories,
    }

    mappings = {
        "country": country_to_index,
        "industry": industry_to_index,
        "port": port_to_index,
        "shipping_route": route_to_index,
        "scenario": scenario_to_index,
    }

    ids = {
        "country": country_ids,
        "industry": industry_ids,
        "port": port_ids,
        "shipping_route": route_ids,
        "scenario": scenario_ids,
    }

    return mappings, ids, scenarios, metadata


# --------------------------------------------------
# BUILD HETEROGENEOUS RELATIONSHIPS
# --------------------------------------------------

def build_relationships(t, graph, mappings):
    """Build canonical relationships and reverse message edges."""

    country_map = mappings["country"]
    industry_map = mappings["industry"]
    port_map = mappings["port"]
    route_map = mappings["shipping_route"]
    scenario_map = mappings["scenario"]

    # Country -> Industry
    pairs = []

    for row in t["industries"].itertuples(index=False):
        pairs.append((
            country_map[as_id(row.country_id)],
            industry_map[as_id(row.industry_id)],
        ))

    add_relation(
        graph, "country", "HAS_INDUSTRY", "industry", pairs
    )

    # Industry -> Industry: supplier -> buyer
    transaction_frame = t["transactions"].copy()

    transaction_frame["dependency_strength"] = pd.to_numeric(
        transaction_frame["dependency_strength"],
        errors="raise",
    )

    transaction_frame["transaction_value_usd"] = pd.to_numeric(
        transaction_frame["transaction_value_usd"],
        errors="raise",
    )

    transaction_pairs = []
    transaction_attrs = []

    for row in transaction_frame.itertuples(index=False):
        transaction_pairs.append((
            industry_map[as_id(row.supplier_industry_id)],
            industry_map[as_id(row.buyer_industry_id)],
        ))

        transaction_attrs.append([
            float(row.dependency_strength),
            float(np.log1p(row.transaction_value_usd)),
        ])

    add_relation(
        graph,
        "industry",
        "SUPPLIES",
        "industry",
        transaction_pairs,
        edge_attr=transaction_attrs,
    )

    # Port -> Country
    pairs = []

    for row in t["ports"].itertuples(index=False):
        pairs.append((
            port_map[as_id(row.port_id)],
            country_map[as_id(row.country_id)],
        ))

    add_relation(
        graph, "port", "LOCATED_IN", "country", pairs
    )

    # Industry -> Port
    pairs = []
    attrs = []

    for row in t["links"].itertuples(index=False):
        pairs.append((
            industry_map[as_id(row.industry_id)],
            port_map[as_id(row.port_id)],
        ))

        attrs.append([float(row.share)])

    add_relation(
        graph,
        "industry",
        "USES_PORT",
        "port",
        pairs,
        edge_attr=attrs,
    )

    # Port -> ShippingRoute (source endpoint)
    pairs = []

    for row in t["routes"].itertuples(index=False):
        pairs.append((
            port_map[as_id(row.source_port_id)],
            route_map[as_id(row.route_id)],
        ))

    add_relation(
        graph,
        "port",
        "STARTS_ROUTE",
        "shipping_route",
        pairs,
    )

    # ShippingRoute -> Port (destination endpoint)
    pairs = []

    for row in t["routes"].itertuples(index=False):
        pairs.append((
            route_map[as_id(row.route_id)],
            port_map[as_id(row.destination_port_id)],
        ))

    add_relation(
        graph,
        "shipping_route",
        "ENDS_AT",
        "port",
        pairs,
    )

    # Scenario -> target Port or ShippingRoute
    port_targets = []
    route_targets = []

    for row in t["scenarios"].itertuples(index=False):
        scenario_index = scenario_map[as_id(row.scenario_id)]
        target_type = str(row.target_type).strip().upper()
        target_id = as_id(row.target_id)

        if target_type == "PORT":
            port_targets.append((
                scenario_index,
                port_map[target_id],
            ))

        elif target_type == "SHIPPING_ROUTE":
            route_targets.append((
                scenario_index,
                route_map[target_id],
            ))

    add_relation(
        graph,
        "scenario",
        "TARGETS",
        "port",
        port_targets,
    )

    add_relation(
        graph,
        "scenario",
        "TARGETS",
        "shipping_route",
        route_targets,
    )


# --------------------------------------------------
# BUILD PREDICTION TARGETS
# --------------------------------------------------

def build_labels(t, ids):
    """Align labels into [scenario, industry] matrices."""

    scenario_ids = ids["scenario"]
    industry_ids = ids["industry"]

    scenario_map = {
        value: index
        for index, value in enumerate(scenario_ids)
    }

    industry_map = {
        value: index
        for index, value in enumerate(industry_ids)
    }

    num_scenarios = len(scenario_ids)
    num_industries = len(industry_ids)

    labels = t["labels"].copy()

    y_delay = np.zeros(
        (num_scenarios, num_industries),
        dtype=np.float32,
    )

    y_affected = np.zeros(
        (num_scenarios, num_industries),
        dtype=np.bool_,
    )

    y_hops = np.full(
        (num_scenarios, num_industries),
        -1,
        dtype=np.int64,
    )

    def parse_bool(value):
        if isinstance(value, (bool, np.bool_)):
            return bool(value)

        normalized = str(value).strip().lower()

        if normalized in {"true", "1", "yes"}:
            return True

        if normalized in {"false", "0", "no"}:
            return False

        raise ValueError(f"Invalid boolean label: {value}")

    for row in labels.itertuples(index=False):
        s = scenario_map[as_id(row.scenario_id)]
        n = industry_map[as_id(row.industry_id)]

        y_delay[s, n] = float(row.delay_days)
        y_affected[s, n] = parse_bool(row.is_affected)
        y_hops[s, n] = int(row.propagation_hops)

    # Basic label consistency checks.
    if np.any(y_hops[~y_affected] != -1):
        raise ValueError(
            "Unaffected industries must have propagation_hops = -1."
        )

    if np.any(y_hops[y_affected] < 0):
        raise ValueError(
            "Affected industries must have non-negative propagation hops."
        )

    if np.any(y_delay[~y_affected] != 0):
        raise ValueError(
            "Unaffected industries have non-zero delay labels."
        )

    return y_delay, y_affected, y_hops


# --------------------------------------------------
# SCENARIO SPLIT
# --------------------------------------------------

def split_scenarios(num_scenarios, seed=42):
    rng = np.random.default_rng(seed)

    indices = np.arange(num_scenarios)
    rng.shuffle(indices)

    train_end = int(0.70 * num_scenarios)
    val_end = int(0.85 * num_scenarios)

    return {
        "train_idx": indices[:train_end],
        "val_idx": indices[train_end:val_end],
        "test_idx": indices[val_end:],
    }


# --------------------------------------------------
# BUILD GRAPH
# --------------------------------------------------

def build_heterogeneous_graph(t):
    graph = HeteroData()

    mappings, ids, scenarios, metadata = build_node_features(
        t, graph
    )

    build_relationships(t, graph, mappings)

    y_delay, y_affected, y_hops = build_labels(t, ids)

    splits = split_scenarios(len(ids["scenario"]))

    # Global graph-level prediction targets.
    graph.y_delay = torch.tensor(y_delay, dtype=torch.float)
    graph.y_affected = torch.tensor(y_affected, dtype=torch.bool)
    graph.y_hops = torch.tensor(y_hops, dtype=torch.long)

    graph.train_idx = torch.tensor(
        splits["train_idx"], dtype=torch.long
    )
    graph.val_idx = torch.tensor(
        splits["val_idx"], dtype=torch.long
    )
    graph.test_idx = torch.tensor(
        splits["test_idx"], dtype=torch.long
    )

    graph.scenario_ids = ids["scenario"]
    graph.industry_ids = ids["industry"]

    metadata.update({
        "node_counts": {
            node_type: len(node_ids)
            for node_type, node_ids in ids.items()
        },
        "node_ids": ids,
        "scenario_ids": ids["scenario"],
        "industry_ids": ids["industry"],
        "num_scenarios": len(ids["scenario"]),
        "num_industries": len(ids["industry"]),
        "label_shape": list(y_delay.shape),
        "num_affected": int(y_affected.sum()),
        "num_unaffected": int((~y_affected).sum()),
        "data_provenance": "synthetic",
        "historical_disruption_count": len(
            t["historical_disruptions"]
        ),
        "split_sizes": {
            key: len(value)
            for key, value in splits.items()
        },
    })

    graph.graph_metadata = metadata

    return graph


# --------------------------------------------------
# GRAPH VALIDATION
# --------------------------------------------------

def validate_graph(graph):
    """Check node features, edges and labels."""

    expected_nodes = {
        "country",
        "industry",
        "port",
        "shipping_route",
        "scenario",
    }

    actual_nodes = set(graph.node_types)

    if actual_nodes != expected_nodes:
        raise ValueError(
            f"Node type mismatch: {actual_nodes}"
        )

    for node_type in graph.node_types:
        x = graph[node_type].x

        if x.ndim != 2:
            raise ValueError(
                f"{node_type}.x must be a 2D matrix."
            )

        if not torch.isfinite(x).all():
            raise ValueError(
                f"Non-finite features in {node_type}."
            )

    for edge_type in graph.edge_types:
        edge_index = graph[edge_type].edge_index

        if edge_index.shape[0] != 2:
            raise ValueError(
                f"Invalid edge_index for {edge_type}."
            )

        source_type, _, target_type = edge_type

        if edge_index.numel() > 0:
            if edge_index[0].max() >= graph[source_type].num_nodes:
                raise ValueError(
                    f"Invalid source index in {edge_type}."
                )

            if edge_index[1].max() >= graph[target_type].num_nodes:
                raise ValueError(
                    f"Invalid target index in {edge_type}."
                )

        edge_attr = graph[edge_type].get("edge_attr")

        if edge_attr is not None:
            if edge_attr.shape[0] != edge_index.shape[1]:
                raise ValueError(
                    f"Edge attribute count mismatch: {edge_type}"
                )

            if not torch.isfinite(edge_attr).all():
                raise ValueError(
                    f"Invalid edge attributes: {edge_type}"
                )

    expected_label_shape = (
        graph["scenario"].num_nodes,
        graph["industry"].num_nodes,
    )

    for name in ("y_delay", "y_affected", "y_hops"):
        if tuple(getattr(graph, name).shape) != expected_label_shape:
            raise ValueError(
                f"{name} has an unexpected shape."
            )

    if len(graph.train_idx) + len(graph.val_idx) + len(graph.test_idx) != (
        graph["scenario"].num_nodes
    ):
        raise ValueError("Scenario split size mismatch.")

    print("Heterogeneous graph validation passed.")


# --------------------------------------------------
# MAIN
# --------------------------------------------------

def main():
    print("\nLoading CSV datasets...")
    tables = load_data()

    print("Validating source datasets...")
    validate_data(tables)

    print("Building heterogeneous graph...")
    graph = build_heterogeneous_graph(tables)

    print("Validating heterogeneous graph...")
    validate_graph(graph)

    graph_path = OUTPUT_DIR / "heterogeneous_graph.pt"
    metadata_path = OUTPUT_DIR / "heterogeneous_graph_metadata.json"

    torch.save(graph, graph_path)

    with metadata_path.open("w", encoding="utf-8") as file:
        json.dump(graph.graph_metadata, file, indent=4)

    print("\n========== HETEROGENEOUS GRAPH SUMMARY ==========")

    print("\nNode counts:")
    for node_type in graph.node_types:
        print(
            f"  {node_type}: "
            f"{graph[node_type].num_nodes} nodes | "
            f"{graph[node_type].x.shape[1]} features"
        )

    print("\nRelationships:")
    for edge_type in graph.edge_types:
        print(
            f"  {edge_type}: "
            f"{graph[edge_type].edge_index.shape[1]} edges"
        )

    print("\nPrediction labels:")
    print("  Delay:", tuple(graph.y_delay.shape))
    print("  Affected:", tuple(graph.y_affected.shape))
    print("  Hops:", tuple(graph.y_hops.shape))

    print("\nScenario split:")
    print("  Train:", len(graph.train_idx))
    print("  Validation:", len(graph.val_idx))
    print("  Test:", len(graph.test_idx))

    print("\nSaved graph:", graph_path)
    print("Saved metadata:", metadata_path)


if __name__ == "__main__":
    main()
