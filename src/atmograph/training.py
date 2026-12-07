
"""Train and evaluate the scenario-isolated AtmoGraph GNN."""

import json
import random
from pathlib import Path

import torch
from torch.nn import functional as F
from torch.optim import AdamW

from atmograph.features import (
    prepare_edge_attributes,
    validate_heterogeneous_graph,
)
from atmograph.model import AtmoGraphModel


ROOT = Path(__file__).resolve().parents[2]

DATA_PATH = ROOT / "data" / "artifacts" / "heterogeneous_graph.pt"
MODEL_PATH = ROOT / "data" / "artifacts" / "atmograph_heterogeneous_model.pt"
REPORT_PATH = ROOT / "data" / "artifacts" / "heterogeneous_training_report.json"

SEED = 42
PATIENCE = 15
MAX_EPOCHS = 100
NUM_HOP_CLASSES = 4


def set_seed(seed=SEED):
    random.seed(seed)
    torch.manual_seed(seed)

    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def calculate_hop_class_weights(graph, train_idx):
    """Calculate inverse-frequency weights using training labels only."""

    affected = graph.y_affected[train_idx].bool()
    hops = graph.y_hops[train_idx].long()

    valid_mask = affected & (hops >= 0) & (hops < NUM_HOP_CLASSES)
    valid_hops = hops[valid_mask]

    counts = torch.bincount(
        valid_hops,
        minlength=NUM_HOP_CLASSES,
    ).float()

    if (counts == 0).any():
        raise ValueError(
            f"A hop class has no training examples. Counts: {counts.tolist()}"
        )

    # Inverse-frequency weighting, normalized to mean 1.
    weights = counts.sum() / (NUM_HOP_CLASSES * counts)

    print("\nTraining hop-class distribution:")
    for hop, count in enumerate(counts.tolist()):
        print(f"Hop {hop}: {int(count)}")

    print("\nHop-class weights:")
    for hop, weight in enumerate(weights.tolist()):
        print(f"Hop {hop}: {weight:.4f}")

    return weights


def task_loss(outputs, graph, scenario_indices, hop_class_weights):
    """Calculate impact, delay, and weighted propagation-hop losses."""

    impact_logits = outputs["impact_logits"][scenario_indices]
    delay_predictions = outputs["delay_days"][scenario_indices]
    hops_logits = outputs["hops_logits"][scenario_indices]

    affected = graph.y_affected[scenario_indices].float()
    delays = graph.y_delay[scenario_indices].float()
    hops = graph.y_hops[scenario_indices].long()

    impact_loss = F.binary_cross_entropy_with_logits(
        impact_logits,
        affected,
    )

    affected_mask = affected.bool()

    if affected_mask.any():
        delay_loss = F.smooth_l1_loss(
            delay_predictions[affected_mask],
            delays[affected_mask],
        )
    else:
        delay_loss = delay_predictions.sum() * 0.0

    valid_hop_mask = (
        affected_mask & (hops >= 0) & (hops < NUM_HOP_CLASSES)
    )

    if valid_hop_mask.any():
        hop_loss = F.cross_entropy(
            hops_logits[valid_hop_mask],
            hops[valid_hop_mask],
            weight=hop_class_weights,
        )
    else:
        hop_loss = hops_logits.sum() * 0.0

    total_loss = (
        impact_loss
        + 0.5 * delay_loss
        + 0.5 * hop_loss
    )

    return total_loss, {
        "impact_loss": impact_loss.detach(),
        "delay_loss": delay_loss.detach(),
        "hop_loss": hop_loss.detach(),
    }


def calculate_metrics(
    outputs,
    graph,
    scenario_indices,
    hop_class_weights,
):
    """Calculate task losses and evaluation metrics."""

    loss, parts = task_loss(
        outputs,
        graph,
        scenario_indices,
        hop_class_weights,
    )

    impact_logits = outputs["impact_logits"][scenario_indices]
    delay_predictions = outputs["delay_days"][scenario_indices]
    hops_logits = outputs["hops_logits"][scenario_indices]

    affected = graph.y_affected[scenario_indices].bool()
    delays = graph.y_delay[scenario_indices].float()
    hops = graph.y_hops[scenario_indices].long()

    predicted_impact = impact_logits >= 0

    impact_accuracy = (
        predicted_impact == affected
    ).float().mean()

    if affected.any():
        delay_mae = (
            delay_predictions[affected] - delays[affected]
        ).abs().mean()
    else:
        delay_mae = torch.tensor(0.0, device=loss.device)

    valid_hop_mask = (
        affected & (hops >= 0) & (hops < NUM_HOP_CLASSES)
    )

    if valid_hop_mask.any():
        predicted_hops = hops_logits.argmax(dim=-1)

        hop_accuracy = (
            predicted_hops[valid_hop_mask]
            == hops[valid_hop_mask]
        ).float().mean()
    else:
        hop_accuracy = torch.tensor(0.0, device=loss.device)

    return {
        "total_loss": loss.detach(),
        "impact_loss": parts["impact_loss"],
        "delay_loss": parts["delay_loss"],
        "hop_loss": parts["hop_loss"],
        "impact_accuracy": impact_accuracy.detach(),
        "delay_mae": delay_mae.detach(),
        "hop_accuracy": hop_accuracy.detach(),
    }


def run_epoch(
    model,
    graph,
    scenario_indices,
    hop_class_weights,
    optimizer=None,
):
    """Run one training or evaluation epoch."""

    training = optimizer is not None
    model.train(training)

    with torch.set_grad_enabled(training):
        outputs = model(graph)

        loss, _ = task_loss(
            outputs,
            graph,
            scenario_indices,
            hop_class_weights,
        )

        if training:
            optimizer.zero_grad(set_to_none=True)
            loss.backward()

            torch.nn.utils.clip_grad_norm_(
                model.parameters(),
                max_norm=2.0,
            )

            optimizer.step()

    metrics = calculate_metrics(
        outputs,
        graph,
        scenario_indices,
        hop_class_weights,
    )

    return {
        key: value.detach().item()
        for key, value in metrics.items()
    }


def main(
    epochs=MAX_EPOCHS,
    learning_rate=1e-3,
    hidden_dim=64,
):
    set_seed()

    if not DATA_PATH.exists():
        raise FileNotFoundError(
            f"Graph not found: {DATA_PATH}\n"
            "Build it using: python -m atmograph.data"
        )

    print("Loading heterogeneous graph...")

    graph = torch.load(
        DATA_PATH,
        map_location="cpu",
        weights_only=False,
    )

    print("Validating graph...")
    validate_heterogeneous_graph(graph)

    print("Preparing edge attributes...")
    graph = prepare_edge_attributes(graph, edge_dim=2)

    device = torch.device(
        "cuda" if torch.cuda.is_available() else "cpu"
    )

    print("Using device:", device)

    node_input_dims = {
        node_type: graph[node_type].x.size(-1)
        for node_type in graph.node_types
    }

    edge_types = list(graph.edge_types)

    train_idx = graph.train_idx.long()
    val_idx = graph.val_idx.long()
    test_idx = graph.test_idx.long()

    # Calculate weights before moving the graph to the device.
    hop_class_weights = calculate_hop_class_weights(
        graph,
        train_idx,
    ).to(device)

    graph = graph.to(device)

    train_idx = train_idx.to(device)
    val_idx = val_idx.to(device)
    test_idx = test_idx.to(device)

    model_config = {
        "node_input_dims": node_input_dims,
        "edge_types": edge_types,
        "hidden_dim": hidden_dim,
        "num_hop_classes": NUM_HOP_CLASSES,
        "num_layers": 3,
        "edge_dim": 2,
        "dropout": 0.25,
    }

    model = AtmoGraphModel(**model_config).to(device)

    optimizer = AdamW(
        model.parameters(),
        lr=learning_rate,
        weight_decay=1e-4,
    )

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)

    best_val_loss = float("inf")
    epochs_without_improvement = 0
    history = []

    print("\nStarting weighted scenario-isolated GNN training...\n")

    for epoch in range(1, epochs + 1):

        train_metrics = run_epoch(
            model,
            graph,
            train_idx,
            hop_class_weights,
            optimizer,
        )

        val_metrics = run_epoch(
            model,
            graph,
            val_idx,
            hop_class_weights,
        )

        history.append({
            "epoch": epoch,
            "train": train_metrics,
            "validation": val_metrics,
        })

        if val_metrics["total_loss"] < best_val_loss:
            best_val_loss = val_metrics["total_loss"]
            epochs_without_improvement = 0

            checkpoint = {
                "architecture": "scenario_isolated_heterogeneous_gnn",
                "architecture_version": 2,
                "seed": SEED,
                "model_config": model_config,
                "model_state": model.state_dict(),
                "metadata": graph.graph_metadata,
                "hop_class_weights": hop_class_weights.cpu(),
                "best_validation_loss": best_val_loss,
            }

            torch.save(checkpoint, MODEL_PATH)

        else:
            epochs_without_improvement += 1

        if epoch == 1 or epoch % 10 == 0:
            print(
                f"Epoch {epoch:03d}/{epochs} | "
                f"Train loss: {train_metrics['total_loss']:.4f} | "
                f"Val loss: {val_metrics['total_loss']:.4f} | "
                f"Val impact acc: {val_metrics['impact_accuracy']:.4f} | "
                f"Val delay MAE: {val_metrics['delay_mae']:.4f} | "
                f"Val hop acc: {val_metrics['hop_accuracy']:.4f}"
            )

        if epochs_without_improvement >= PATIENCE:
            print(f"\nEarly stopping at epoch {epoch}")
            break

    print("\nLoading best validation checkpoint...")

    checkpoint = torch.load(
        MODEL_PATH,
        map_location=device,
        weights_only=False,
    )

    model.load_state_dict(checkpoint["model_state"])

    print("Evaluating held-out test scenarios...")

    test_metrics = run_epoch(
        model,
        graph,
        test_idx,
        hop_class_weights,
    )

    report = {
        "architecture": checkpoint["architecture"],
        "architecture_version": checkpoint["architecture_version"],
        "seed": SEED,
        "best_validation_loss": best_val_loss,
        "test_metrics": test_metrics,
        "hop_class_weights": hop_class_weights.cpu().tolist(),
        "epochs_completed": len(history),
        "device": str(device),
        "node_input_dims": node_input_dims,
        "num_node_types": len(graph.node_types),
        "num_edge_types": len(graph.edge_types),
        "num_train_scenarios": len(train_idx),
        "num_validation_scenarios": len(val_idx),
        "num_test_scenarios": len(test_idx),
        "label_provenance": graph.graph_metadata.get(
            "data_provenance", "unknown"
        ),
        "history": history,
    }

    REPORT_PATH.write_text(
        json.dumps(report, indent=2),
        encoding="utf-8",
    )

    print("\n========== TEST RESULTS ==========")

    for metric_name, value in test_metrics.items():
        print(f"{metric_name}: {value:.4f}")

    print("\nSaved model:", MODEL_PATH)
    print("Saved report:", REPORT_PATH)

    print(
        "\nNote: Current labels are synthetic. "
        "These metrics do not establish real-world performance."
    )


if __name__ == "__main__":
    main()
