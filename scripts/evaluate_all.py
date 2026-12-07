
"""Comprehensive held-out evaluation for AtmoGraph.

Evaluates:
1. Impact classification
2. Delay regression
3. Propagation-hop classification

Uses the existing best checkpoint. Does not retrain the model.
"""

import json
import sys
from pathlib import Path

import numpy as np
import torch


# ---------------------------------------------------------
# Project paths and imports
# ---------------------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT / "src"))

from atmograph.inference import AtmoGraphInference


REPORT_PATH = (
    PROJECT_ROOT
    / "data"
    / "artifacts"
    / "comprehensive_evaluation_report.json"
)


# ---------------------------------------------------------
# Metric helpers
# ---------------------------------------------------------

def classification_metrics(y_true, y_pred, num_classes):
    """Calculate accuracy, precision, recall, F1 and confusion matrix."""

    confusion = np.zeros(
        (num_classes, num_classes),
        dtype=np.int64,
    )

    for true, pred in zip(y_true, y_pred):
        confusion[int(true), int(pred)] += 1

    precision = []
    recall = []
    f1_scores = []

    for class_id in range(num_classes):
        tp = confusion[class_id, class_id]
        fp = confusion[:, class_id].sum() - tp
        fn = confusion[class_id, :].sum() - tp

        class_precision = (
            tp / (tp + fp) if (tp + fp) > 0 else 0.0
        )

        class_recall = (
            tp / (tp + fn) if (tp + fn) > 0 else 0.0
        )

        class_f1 = (
            2 * class_precision * class_recall
            / (class_precision + class_recall)
            if (class_precision + class_recall) > 0
            else 0.0
        )

        precision.append(float(class_precision))
        recall.append(float(class_recall))
        f1_scores.append(float(class_f1))

    accuracy = (
        float(np.trace(confusion) / confusion.sum())
        if confusion.sum() > 0
        else 0.0
    )

    return {
        "accuracy": accuracy,
        "balanced_accuracy": float(np.mean(recall)),
        "macro_precision": float(np.mean(precision)),
        "macro_recall": float(np.mean(recall)),
        "macro_f1": float(np.mean(f1_scores)),
        "per_class": {
            str(class_id): {
                "precision": precision[class_id],
                "recall": recall[class_id],
                "f1": f1_scores[class_id],
                "support": int(confusion[class_id, :].sum()),
            }
            for class_id in range(num_classes)
        },
        "confusion_matrix": confusion.tolist(),
    }


def binary_roc_auc(y_true, scores):
    """Calculate ROC-AUC using pairwise comparisons, without sklearn."""

    positive_scores = scores[y_true == 1]
    negative_scores = scores[y_true == 0]

    if len(positive_scores) == 0 or len(negative_scores) == 0:
        return None

    comparisons = (
        positive_scores[:, None] > negative_scores[None, :]
    )

    ties = (
        positive_scores[:, None] == negative_scores[None, :]
    )

    auc = (
        comparisons.sum() + 0.5 * ties.sum()
    ) / (len(positive_scores) * len(negative_scores))

    return float(auc)


def regression_metrics(y_true, y_pred):
    """Calculate regression metrics."""

    errors = y_pred - y_true
    absolute_errors = np.abs(errors)

    return {
        "mae_days": float(absolute_errors.mean()),
        "rmse_days": float(np.sqrt(np.mean(errors ** 2))),
        "median_absolute_error_days": float(
            np.median(absolute_errors)
        ),
        "mean_error_days": float(errors.mean()),
        "samples": int(len(y_true)),
    }


# ---------------------------------------------------------
# Main evaluation
# ---------------------------------------------------------

def main():

    print("\nLoading existing AtmoGraph checkpoint...")

    engine = AtmoGraphInference()

    graph = engine.graph.to(engine.device)
    model = engine.model
    model.eval()

    # Only held-out test scenarios.
    test_indices = graph.test_idx.long()

    print("Test scenarios:", len(test_indices))
    print("Industries:", graph["industry"].num_nodes)
    print("Running model inference...")

    with torch.inference_mode():
        outputs = model(graph)

    # -----------------------------------------------------
    # Extract predictions and labels
    # -----------------------------------------------------

    scenario_indices = test_indices.to(engine.device)

    impact_probabilities = torch.sigmoid(
        outputs["impact_logits"][scenario_indices]
    )

    predicted_impact = (
        impact_probabilities >= 0.5
    ).long()

    predicted_delay = outputs["delay_days"][scenario_indices]

    predicted_hops = outputs["hops_logits"][
        scenario_indices
    ].argmax(dim=-1)

    true_impact = graph.y_affected[
        scenario_indices
    ].long()

    true_delay = graph.y_delay[
        scenario_indices
    ]

    true_hops = graph.y_hops[
        scenario_indices
    ].long()

    # Move evaluation data to NumPy.
    impact_true = true_impact.cpu().numpy().reshape(-1)
    impact_pred = predicted_impact.cpu().numpy().reshape(-1)
    impact_scores = (
        impact_probabilities.cpu().numpy().reshape(-1)
    )

    delay_true_all = true_delay.cpu().numpy()
    delay_pred_all = predicted_delay.cpu().numpy()

    hops_true_all = true_hops.cpu().numpy()
    hops_pred_all = predicted_hops.cpu().numpy()

    # -----------------------------------------------------
    # 1. IMPACT CLASSIFICATION
    # -----------------------------------------------------

    print("\nEvaluating impact classification...")

    impact_results = classification_metrics(
        impact_true,
        impact_pred,
        num_classes=2,
    )

    impact_results["roc_auc"] = binary_roc_auc(
        impact_true,
        impact_scores,
    )

    impact_results["threshold"] = 0.5

    # -----------------------------------------------------
    # 2. DELAY REGRESSION
    # -----------------------------------------------------

    print("Evaluating delay regression...")

    # Evaluate delay only where the true label is affected.
    affected_mask = true_impact.bool()

    delay_true = true_delay[affected_mask].cpu().numpy()
    delay_pred = predicted_delay[affected_mask].cpu().numpy()

    delay_results = regression_metrics(
        delay_true,
        delay_pred,
    )

    # -----------------------------------------------------
    # 3. PROPAGATION-HOP CLASSIFICATION
    # -----------------------------------------------------

    print("Evaluating propagation-hop classification...")

    # Only affected industries with valid hop labels.
    valid_hop_mask = (
        affected_mask
        & (true_hops >= 0)
        & (true_hops < 4)
    )

    hops_true = (
        true_hops[valid_hop_mask].cpu().numpy()
    )

    hops_pred = (
        predicted_hops[valid_hop_mask].cpu().numpy()
    )

    hop_results = classification_metrics(
        hops_true,
        hops_pred,
        num_classes=4,
    )

    # -----------------------------------------------------
    # Compile report
    # -----------------------------------------------------

    report = {
        "evaluation": {
            "dataset": "held_out_test_split",
            "test_scenarios": int(len(test_indices)),
            "industries_per_scenario": int(
                graph["industry"].num_nodes
            ),
            "impact_samples": int(len(impact_true)),
            "affected_samples_for_delay": int(len(delay_true)),
            "valid_affected_samples_for_hops": int(len(hops_true)),
            "data_provenance": "synthetic_training_data",
            "checkpoint": str(
                PROJECT_ROOT
                / "data"
                / "artifacts"
                / "atmograph_heterogeneous_model.pt"
            ),
        },
        "impact_classification": impact_results,
        "delay_regression": delay_results,
        "propagation_hops": hop_results,
    }

    # -----------------------------------------------------
    # Print readable results
    # -----------------------------------------------------

    print("\n" + "=" * 55)
    print("       ATMOGRAPH COMPREHENSIVE TEST RESULTS")
    print("=" * 55)

    print("\n1. IMPACT CLASSIFICATION")
    print("-" * 40)

    print(f"Accuracy:          {impact_results['accuracy']:.4f}")
    print(
        f"Precision:         {impact_results['macro_precision']:.4f}"
    )
    print(
        f"Recall:            {impact_results['macro_recall']:.4f}"
    )
    print(f"Macro F1:          {impact_results['macro_f1']:.4f}")
    print(
        f"ROC-AUC:           {impact_results['roc_auc']}"
    )
    print("Confusion Matrix:")
    print(np.array(impact_results["confusion_matrix"]))

    print("\n2. DELAY REGRESSION")
    print("-" * 40)

    print(f"MAE:               {delay_results['mae_days']:.4f} days")
    print(f"RMSE:              {delay_results['rmse_days']:.4f} days")
    print(
        "Median Abs Error:  "
        f"{delay_results['median_absolute_error_days']:.4f} days"
    )
    print(
        f"Mean Error:        {delay_results['mean_error_days']:.4f} days"
    )
    print(f"Samples:           {delay_results['samples']}")

    print("\n3. PROPAGATION-HOP CLASSIFICATION")
    print("-" * 40)

    print(f"Accuracy:          {hop_results['accuracy']:.4f}")
    print(
        f"Balanced Accuracy: {hop_results['balanced_accuracy']:.4f}"
    )
    print(
        f"Macro Precision:   {hop_results['macro_precision']:.4f}"
    )
    print(
        f"Macro Recall:      {hop_results['macro_recall']:.4f}"
    )
    print(f"Macro F1:          {hop_results['macro_f1']:.4f}")

    print("\nPer-class results:")

    for class_id, metrics in hop_results["per_class"].items():
        print(
            f"Hop {class_id}: "
            f"Precision={metrics['precision']:.4f}, "
            f"Recall={metrics['recall']:.4f}, "
            f"F1={metrics['f1']:.4f}, "
            f"Support={metrics['support']}"
        )

    print("\nHop Confusion Matrix:")
    print(np.array(hop_results["confusion_matrix"]))

    # -----------------------------------------------------
    # Save JSON report
    # -----------------------------------------------------

    REPORT_PATH.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    with open(REPORT_PATH, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print("\n" + "=" * 55)
    print("Evaluation completed.")
    print("Report saved to:")
    print(REPORT_PATH)
    print("=" * 55)

    print(
        "\nIMPORTANT: These metrics evaluate synthetic labels. "
        "They do not establish real-world predictive performance."
    )


if __name__ == "__main__":
    main()
