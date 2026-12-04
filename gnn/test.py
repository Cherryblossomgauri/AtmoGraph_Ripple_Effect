
import torch
import torch.nn as nn

from models.atmograph_rgcn import AtmoGraphRGCN


# ==========================================
# 1. LOAD DATASET
# ==========================================

dataset = torch.load(
    "gnn/scenario_dataset.pt",
    map_location="cpu",
    weights_only=False
)

X = dataset["X"]
y = dataset["y"]

edge_index = dataset["edge_index"]
edge_type = dataset["edge_type"]
edge_weight = dataset["edge_weight"]

test_idx = dataset["splits"]["test_idx"]


# ==========================================
# 2. LOAD TRAINED MODEL
# ==========================================

model = AtmoGraphRGCN()

model.load_state_dict(
    torch.load(
        "gnn/best_rgcn_model.pt",
        map_location="cpu",
        weights_only=True
    )
)

model.eval()


# ==========================================
# 3. GENERATE TEST PREDICTIONS
# ==========================================

all_predictions = []
all_actuals = []

with torch.no_grad():

    for scenario_idx in test_idx:

        scenario_idx = scenario_idx.item()

        predictions = model(
            X[scenario_idx],
            edge_index,
            edge_type,
            edge_weight
        )

        actual_delays = y[scenario_idx]

        all_predictions.append(predictions)
        all_actuals.append(actual_delays)


predictions = torch.cat(all_predictions)
actuals = torch.cat(all_actuals)


# ==========================================
# 4. CALCULATE REGRESSION METRICS
# ==========================================

errors = predictions - actuals

mae = torch.mean(torch.abs(errors))

rmse = torch.sqrt(torch.mean(errors ** 2))

ss_res = torch.sum(errors ** 2)
ss_tot = torch.sum((actuals - actuals.mean()) ** 2)

r2 = 1 - (ss_res / ss_tot)


# ==========================================
# 5. EVALUATE AFFECTED INDUSTRIES
# ==========================================

affected_mask = actuals > 0

affected_predictions = predictions[affected_mask]
affected_actuals = actuals[affected_mask]

affected_mae = torch.mean(
    torch.abs(affected_predictions - affected_actuals)
)


# ==========================================
# 6. ZERO-DELAY BASELINE
# ==========================================

baseline_predictions = torch.zeros_like(actuals)

baseline_mae = torch.mean(
    torch.abs(baseline_predictions - actuals)
)


# ==========================================
# 7. DISPLAY RESULTS
# ==========================================

print("\n========== ATMOGRAPH TEST RESULTS ==========")

print("Test scenarios:", len(test_idx))
print("Total predictions:", len(actuals))

print("\n--- Overall Regression Metrics ---")

print("MAE:", round(mae.item(), 4), "days")
print("RMSE:", round(rmse.item(), 4), "days")
print("R2 Score:", round(r2.item(), 4))

print("\n--- Affected Industries ---")

print("Affected industries:", affected_mask.sum().item())
print("Affected-only MAE:", round(affected_mae.item(), 4), "days")

print("\n--- Baseline Comparison ---")

print("Zero-baseline MAE:", round(baseline_mae.item(), 4), "days")
print("R-GCN MAE:", round(mae.item(), 4), "days")

print("\n--- Sample Predictions ---")

for i in range(10):

    print(
        f"Actual: {actuals[i].item():.2f} days"
        f" | Predicted: {predictions[i].item():.2f} days"
    )
