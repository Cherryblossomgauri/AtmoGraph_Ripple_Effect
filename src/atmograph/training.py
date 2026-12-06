"""Train and evaluate the AtmoGraph multi-task relational GNN."""

import json
from pathlib import Path
import torch
from torch import nn
from torch.nn import functional as F
from torch.optim import AdamW

from atmograph.features import apply_normalizer, fit_normalizer, validate_dataset
from atmograph.model import AtmoGraphModel

ROOT = Path(__file__).resolve().parents[2]
DATA_PATH = ROOT / "data" / "artifacts" / "scenario_dataset.pt"
MODEL_PATH = ROOT / "data" / "artifacts" / "atmograph_model.pt"


def task_loss(outputs, batch, scenario_index):
    affected = batch["is_affected"][scenario_index]
    hops = batch["propagation_hops"][scenario_index]
    delays = batch["y"][scenario_index]
    impact_loss = F.binary_cross_entropy_with_logits(outputs["impact_logits"], affected.float())
    if affected.any():
        # Labels use -1 for unaffected and 0..3 for direct/indirect propagation.
        hop_loss = F.cross_entropy(outputs["hops_logits"][affected], hops[affected].clamp(0, 3))
        delay_loss = F.smooth_l1_loss(outputs["delay_days"][affected], delays[affected])
    else:
        hop_loss = outputs["hops_logits"].sum() * 0.0
        delay_loss = outputs["delay_days"].sum() * 0.0
    total = impact_loss + 0.5 * hop_loss + 0.5 * delay_loss
    return total, (impact_loss.detach(), hop_loss.detach(), delay_loss.detach())


def run_epoch(model, dataset, x, indices, optimizer=None, device="cpu"):
    training = optimizer is not None
    model.train(training)
    totals = torch.zeros(4, device=device)
    with torch.set_grad_enabled(training):
        for index in indices.tolist():
            outputs = model(x[index], dataset["edge_index"], dataset["edge_type"], dataset["edge_weight"])
            loss, parts = task_loss(outputs, dataset, index)
            if training:
                optimizer.zero_grad(set_to_none=True)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
                optimizer.step()
            totals += torch.stack((loss.detach(), *parts))
    return (totals / max(len(indices), 1)).cpu()


def main(epochs=100, learning_rate=1e-3):
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found: {DATA_PATH}. Build it first with scripts/build_dataset.py")
    dataset = torch.load(DATA_PATH, map_location="cpu", weights_only=False)
    validate_dataset(dataset)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    train_idx, val_idx, test_idx = (dataset["splits"][k] for k in ("train_idx", "val_idx", "test_idx"))
    stats = fit_normalizer(dataset["X"], train_idx)
    x = apply_normalizer(dataset["X"], stats).to(device)
    for key in ("edge_index", "edge_type", "edge_weight", "y", "is_affected", "propagation_hops"):
        dataset[key] = dataset[key].to(device)
    model = AtmoGraphModel(x.size(-1), int(dataset["edge_type"].max().item()) + 1).to(device)
    optimizer = AdamW(model.parameters(), lr=learning_rate, weight_decay=1e-4)
    best_val = float("inf")
    history = []
    for epoch in range(1, epochs + 1):
        train_metrics = run_epoch(model, dataset, x, train_idx, optimizer, device)
        val_metrics = run_epoch(model, dataset, x, val_idx, None, device)
        history.append({"epoch": epoch, "train_loss": train_metrics[0].item(), "val_loss": val_metrics[0].item()})
        if val_metrics[0].item() < best_val:
            best_val = val_metrics[0].item()
            MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
            torch.save({"model_state": model.state_dict(), "input_features": x.size(-1),
                        "relation_count": model.conv1.relation_weights.size(0),
                        "normalizer": stats, "metadata": dataset.get("metadata", {})}, MODEL_PATH)
        if epoch == 1 or epoch % 10 == 0:
            print(f"Epoch {epoch:03d}/{epochs} | train {train_metrics[0]:.4f} | val {val_metrics[0]:.4f}")
    checkpoint = torch.load(MODEL_PATH, map_location=device, weights_only=False)
    model.load_state_dict(checkpoint["model_state"])
    test_metrics = run_epoch(model, dataset, x, test_idx, None, device)
    report = {"best_validation_loss": best_val, "test_total_loss": test_metrics[0].item(),
              "test_impact_loss": test_metrics[1].item(), "test_hops_loss": test_metrics[2].item(),
              "test_delay_loss": test_metrics[3].item(), "epochs": epochs,
              "device": str(device), "label_provenance": dataset.get("metadata", {}).get("data_provenance", "unknown"),
              "history": history}
    (MODEL_PATH.parent / "training_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("Saved model:", MODEL_PATH)
    print("Test losses:", {k: round(v, 4) for k, v in report.items() if k.startswith("test_")})
    print("Note: these scores evaluate the supplied labels; current labels are synthetic.")


if __name__ == "__main__":
    main()
