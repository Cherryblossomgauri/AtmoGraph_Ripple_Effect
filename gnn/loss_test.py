
import torch
import torch.nn as nn

from models.atmograph_rgcn import AtmoGraphRGCN


# 1. Load dataset
dataset = torch.load(
    "gnn/scenario_dataset.pt",
    map_location="cpu",
    weights_only=False
)

# 2. Select one training scenario
scenario_idx = dataset["splits"]["train_idx"][0].item()

x = dataset["X"][scenario_idx]
actual_delays = dataset["y"][scenario_idx]

# 3. Initialize model
model = AtmoGraphRGCN()
model.eval()

# 4. Generate predictions
with torch.no_grad():
    predicted_delays = model(
        x,
        dataset["edge_index"],
        dataset["edge_type"],
        dataset["edge_weight"]
    )

# 5. Define loss function
loss_function = nn.SmoothL1Loss()

# 6. Calculate loss
loss = loss_function(predicted_delays, actual_delays)

# 7. Display results
print("\n========== LOSS FUNCTION TEST ==========")

print("Scenario ID:", scenario_idx)
print("Input shape:", x.shape)
print("Predictions shape:", predicted_delays.shape)
print("Actual delays shape:", actual_delays.shape)

print("\nFirst 5 predictions:")
print(predicted_delays[:5])

print("\nFirst 5 actual delays:")
print(actual_delays[:5])

print("\nSmoothL1 Loss:", loss.item())
