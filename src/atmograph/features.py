"""Feature validation and train-split-only normalization."""

import torch


def fit_normalizer(features, train_indices):
    """Fit feature statistics using training scenarios only."""
    train = features[train_indices]
    flat = train.reshape(-1, train.shape[-1])
    mean = flat.mean(dim=0)
    std = flat.std(dim=0, unbiased=False).clamp_min(1e-6)
    return {"mean": mean, "std": std}


def apply_normalizer(features, stats):
    mean, std = stats["mean"], stats["std"]
    if features.shape[-1] != mean.numel():
        raise ValueError("Feature count does not match saved normalization statistics.")
    return (features - mean) / std


def validate_dataset(dataset):
    required = {"X", "y", "is_affected", "propagation_hops", "edge_index", "edge_type", "edge_weight", "splits"}
    missing = required.difference(dataset)
    if missing:
        raise ValueError(f"Dataset is missing fields: {sorted(missing)}")
    x = dataset["X"]
    if x.ndim != 3 or not torch.isfinite(x).all():
        raise ValueError("X must be a finite [scenarios, nodes, features] tensor.")
    if dataset["y"].shape != x.shape[:2]:
        raise ValueError("Delay labels must have shape [scenarios, nodes].")
    if dataset["is_affected"].shape != x.shape[:2] or dataset["propagation_hops"].shape != x.shape[:2]:
        raise ValueError("Impact and hop labels must match scenario/node dimensions.")
    return True
