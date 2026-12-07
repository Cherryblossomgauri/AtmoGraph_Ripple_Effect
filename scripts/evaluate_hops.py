
import torch

from atmograph.model import AtmoGraphModel
from atmograph.features import prepare_edge_attributes

GRAPH_PATH = "data/artifacts/heterogeneous_graph.pt"
MODEL_PATH = "data/artifacts/atmograph_heterogeneous_model.pt"

graph = torch.load(
    GRAPH_PATH,
    map_location="cpu",
    weights_only=False,
)

checkpoint = torch.load(
    MODEL_PATH,
    map_location="cpu",
    weights_only=False,
)

graph = prepare_edge_attributes(graph, edge_dim=2)

model = AtmoGraphModel(**checkpoint["model_config"])
model.load_state_dict(checkpoint["model_state"])
model.eval()

# Test scenarios are stored at graph level.
scenario_indices = graph.test_idx

with torch.inference_mode():
    output = model(graph)

true_hops = graph.y_hops[scenario_indices]
affected = graph.y_affected[scenario_indices].bool()

predicted_hops = output["hops_logits"][scenario_indices].argmax(dim=-1)

y_true = true_hops[affected]
y_pred = predicted_hops[affected]

print("True hop distribution:")
for hop in range(4):
    print(f"Hop {hop}: {(y_true == hop).sum().item()}")

print("\nPredicted hop distribution:")
for hop in range(4):
    print(f"Hop {hop}: {(y_pred == hop).sum().item()}")

print("\nConfusion matrix (rows=true, columns=predicted):")

for actual in range(4):
    row = []
    for predicted in range(4):
        count = (
            (y_true == actual) & (y_pred == predicted)
        ).sum().item()
        row.append(count)
    print(f"Hop {actual}: {row}")

correct = (y_true == y_pred).sum().item()
total = y_true.numel()

print(f"\nOverall hop accuracy: {correct / total:.4f}")
