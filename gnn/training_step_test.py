
import torch
import torch.nn as nn
import torch.optim as optim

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

# Disable dropout for this controlled test
model.eval()

# 4. Define loss function and optimizer
loss_function = nn.SmoothL1Loss()

optimizer = optim.Adam(
    model.parameters(),
    lr=0.001
)

# 5. Calculate initial loss
predictions_before = model(
    x,
    dataset["edge_index"],
    dataset["edge_type"],
    dataset["edge_weight"]
)

initial_loss = loss_function(
    predictions_before,
    actual_delays
)

# 6. Backpropagation
optimizer.zero_grad()

initial_loss.backward()

# 7. Inspect gradients
gradient_norm = 0.0

for parameter in model.parameters():
    if parameter.grad is not None:
        gradient_norm += parameter.grad.norm().item()

# 8. Update model parameters
optimizer.step()

# 9. Calculate loss after update
model.eval()

with torch.no_grad():
    predictions_after = model(
        x,
        dataset["edge_index"],
        dataset["edge_type"],
        dataset["edge_weight"]
    )

    updated_loss = loss_function(
        predictions_after,
        actual_delays
    )

# 10. Display results
print("\n========== TRAINING STEP TEST ==========")

print("Scenario ID:", scenario_idx)
print("Initial Loss:", initial_loss.item())
print("Gradient Norm:", gradient_norm)
print("Loss After Update:", updated_loss.item())

print(
    "Loss Reduced:",
    updated_loss.item() < initial_loss.item()
)
