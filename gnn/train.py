
import torch
import torch.nn as nn
import torch.optim as optim

from models.atmograph_rgcn import AtmoGraphRGCN


# ==========================================
# 1. CONFIGURATION
# ==========================================

LEARNING_RATE = 0.001
EPOCHS = 50
WEIGHT_DECAY = 1e-5

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


# ==========================================
# 2. LOAD DATASET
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

train_idx = dataset["splits"]["train_idx"]
val_idx = dataset["splits"]["val_idx"]


# ==========================================
# 3. MOVE DATA TO DEVICE
# ==========================================

X = X.to(DEVICE)
y = y.to(DEVICE)

edge_index = edge_index.to(DEVICE)
edge_type = edge_type.to(DEVICE)
edge_weight = edge_weight.to(DEVICE)


# ==========================================
# 4. INITIALIZE MODEL
# ==========================================

model = AtmoGraphRGCN().to(DEVICE)

loss_function = nn.SmoothL1Loss()

optimizer = optim.Adam(
    model.parameters(),
    lr=LEARNING_RATE,
    weight_decay=WEIGHT_DECAY
)



# ==========================================
# 5. TRAINING LOOP
# ==========================================

best_val_loss = float("inf")

train_history = []
val_history = []

print("\n========== STARTING TRAINING ==========\n")

for epoch in range(EPOCHS):

    # ------------------------------
    # TRAINING
    # ------------------------------

    model.train()

    total_train_loss = 0.0

    for scenario_idx in train_idx:

        scenario_idx = scenario_idx.item()

        x = X[scenario_idx]
        actual_delays = y[scenario_idx]

        # Clear previous gradients
        optimizer.zero_grad(set_to_none=True)

        # Forward pass
        predictions = model(
            x,
            edge_index,
            edge_type,
            edge_weight
        )

        # Calculate loss
        loss = loss_function(
            predictions,
            actual_delays
        )

        # Backpropagation
        loss.backward()

        # Update model weights
        optimizer.step()

        total_train_loss += loss.item()

    avg_train_loss = total_train_loss / len(train_idx)


    # ------------------------------
    # VALIDATION
    # ------------------------------

    model.eval()

    total_val_loss = 0.0

    with torch.no_grad():

        for scenario_idx in val_idx:

            scenario_idx = scenario_idx.item()

            x = X[scenario_idx]
            actual_delays = y[scenario_idx]

            predictions = model(
                x,
                edge_index,
                edge_type,
                edge_weight
            )

            loss = loss_function(
                predictions,
                actual_delays
            )

            total_val_loss += loss.item()

    avg_val_loss = total_val_loss / len(val_idx)


    # ------------------------------
    # RECORD HISTORY
    # ------------------------------

    train_history.append(avg_train_loss)
    val_history.append(avg_val_loss)


    # ------------------------------
    # SAVE BEST MODEL
    # ------------------------------

    if avg_val_loss < best_val_loss:

        best_val_loss = avg_val_loss

        torch.save(
            model.state_dict(),
            "gnn/best_rgcn_model.pt"
        )


    # ------------------------------
    # DISPLAY PROGRESS
    # ------------------------------

    print(
        f"Epoch [{epoch + 1}/{EPOCHS}] "
        f"| Train Loss: {avg_train_loss:.4f} "
        f"| Val Loss: {avg_val_loss:.4f}"
    )


# ==========================================
# 6. TRAINING SUMMARY
# ==========================================

print("\n========== TRAINING COMPLETED ==========")

print("Best Validation Loss:", round(best_val_loss, 4))

print("Model saved at: gnn/best_rgcn_model.pt")
