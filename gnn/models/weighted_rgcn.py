
import torch
import torch.nn as nn
import torch.nn.functional as F


class WeightedRelationalConv(nn.Module):

    def __init__(self, in_channels, out_channels, num_relations):
        super().__init__()

        self.num_relations = num_relations

        # Separate transformation for each relationship type
        self.rel_weights = nn.Parameter(
            torch.empty(num_relations, in_channels, out_channels)
        )

        # Self-loop transformation
        self.root = nn.Linear(in_channels, out_channels)

        self.reset_parameters()

    def reset_parameters(self):
        nn.init.xavier_uniform_(self.rel_weights)
        self.root.reset_parameters()

    def forward(self, x, edge_index, edge_type, edge_weight):

        src, dst = edge_index
        num_nodes = x.size(0)

        out = x.new_zeros((num_nodes, self.rel_weights.size(-1)))
        degree = x.new_zeros(num_nodes)

        # Process each relationship type
        for relation in range(self.num_relations):

            mask = edge_type == relation

            if mask.sum() == 0:
                continue

            source = src[mask]
            target = dst[mask]
            weights = edge_weight[mask]

            messages = x[source] @ self.rel_weights[relation]
            messages = messages * weights.unsqueeze(-1)

            out.index_add_(0, target, messages)
            degree.index_add_(0, target, weights)

        # Normalize incoming messages
        out = out / degree.clamp(min=1).unsqueeze(-1)

        # Add each node's own information
        out = out + self.root(x)

        return F.relu(out)
