
"""Validation and preparation utilities for the heterogeneous AtmoGraph graph."""

import torch


def validate_heterogeneous_graph(graph):
    """Validate node features, relationships, labels, and scenario splits."""

    required_node_types = {
        "country",
        "industry",
        "port",
        "shipping_route",
        "scenario",
    }

    if set(graph.node_types) != required_node_types:
        raise ValueError(
            f"Unexpected node types: {graph.node_types}"
        )

    for node_type in graph.node_types:
        if "x" not in graph[node_type]:
            raise ValueError(f"Missing features for node type: {node_type}")

        x = graph[node_type].x

        if x.ndim != 2 or not torch.isfinite(x).all():
            raise ValueError(
                f"Invalid features for node type: {node_type}"
            )

    for edge_type in graph.edge_types:
        store = graph[edge_type]
        edge_index = store.edge_index

        if edge_index.ndim != 2 or edge_index.size(0) != 2:
            raise ValueError(f"Invalid edge_index: {edge_type}")

        source_type, _, target_type = edge_type

        if edge_index.numel():
            if edge_index[0].min() < 0:
                raise ValueError(f"Negative source index: {edge_type}")

            if edge_index[1].min() < 0:
                raise ValueError(f"Negative target index: {edge_type}")

            if edge_index[0].max() >= graph[source_type].num_nodes:
                raise ValueError(f"Source index out of bounds: {edge_type}")

            if edge_index[1].max() >= graph[target_type].num_nodes:
                raise ValueError(f"Target index out of bounds: {edge_type}")

        if "edge_attr" in store:
            edge_attr = store.edge_attr

            if edge_attr.ndim != 2:
                raise ValueError(f"Invalid edge_attr: {edge_type}")

            if edge_attr.size(0) != edge_index.size(1):
                raise ValueError(
                    f"Edge attribute count mismatch: {edge_type}"
                )

            if not torch.isfinite(edge_attr).all():
                raise ValueError(f"Non-finite edge attributes: {edge_type}")

    expected_shape = (
        graph["scenario"].num_nodes,
        graph["industry"].num_nodes,
    )

    for label_name in ("y_delay", "y_affected", "y_hops"):
        labels = getattr(graph, label_name, None)

        if labels is None or tuple(labels.shape) != expected_shape:
            raise ValueError(
                f"{label_name} must have shape {expected_shape}"
            )

    if not torch.isfinite(graph.y_delay).all():
        raise ValueError("Delay labels contain non-finite values.")

    if not torch.isfinite(graph.y_affected.float()).all():
        raise ValueError("Affected labels contain non-finite values.")

    if not torch.isfinite(graph.y_hops.float()).all():
        raise ValueError("Hop labels contain non-finite values.")

    train_idx = graph.train_idx
    val_idx = graph.val_idx
    test_idx = graph.test_idx

    all_indices = torch.cat([train_idx, val_idx, test_idx])

    if all_indices.numel() != graph["scenario"].num_nodes:
        raise ValueError("Scenario splits do not cover all scenarios.")

    if all_indices.unique().numel() != all_indices.numel():
        raise ValueError("Scenario splits overlap.")

    if all_indices.min() < 0 or all_indices.max() >= graph["scenario"].num_nodes:
        raise ValueError("Scenario split index is out of bounds.")

    return True


def prepare_edge_attributes(graph, edge_dim=2):
    """
    Ensure every relation has an edge_attr tensor of the same width.

    Existing attributes are preserved. Missing dimensions are padded with zero.
    """

    for edge_type in graph.edge_types:
        store = graph[edge_type]
        edge_count = store.edge_index.size(1)

        if "edge_attr" in store:
            edge_attr = store.edge_attr.float()

            if edge_attr.size(1) > edge_dim:
                raise ValueError(
                    f"{edge_type} has {edge_attr.size(1)} edge features; "
                    f"expected at most {edge_dim}."
                )

            if edge_attr.size(1) < edge_dim:
                padding = edge_attr.new_zeros(
                    (edge_count, edge_dim - edge_attr.size(1))
                )
                edge_attr = torch.cat([edge_attr, padding], dim=1)
        else:
            edge_attr = torch.zeros(edge_count, edge_dim)

        store.edge_attr = edge_attr

    return graph
