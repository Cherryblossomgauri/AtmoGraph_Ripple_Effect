"""Multi-task weighted relational GNN for supply-chain ripple effects."""

import torch
from torch import nn
from torch.nn import functional as F


class WeightedRelationalConv(nn.Module):
    def __init__(self, in_features, out_features, relation_count):
        super().__init__()
        self.relation_weights = nn.Parameter(torch.empty(relation_count, in_features, out_features))
        self.self_projection = nn.Linear(in_features, out_features)
        nn.init.xavier_uniform_(self.relation_weights)

    def forward(self, x, edge_index, edge_type, edge_weight):
        source, target = edge_index
        messages = x.new_zeros((x.size(0), self.self_projection.out_features))
        degree = x.new_zeros(x.size(0))
        for relation in range(self.relation_weights.size(0)):
            mask = edge_type == relation
            if not torch.any(mask):
                continue
            src, dst, weight = source[mask], target[mask], edge_weight[mask]
            msg = (x[src] @ self.relation_weights[relation]) * weight.unsqueeze(-1)
            messages.index_add_(0, dst, msg)
            degree.index_add_(0, dst, weight)
        messages = messages / degree.clamp_min(1.0).unsqueeze(-1)
        return F.relu(messages + self.self_projection(x))


class AtmoGraphModel(nn.Module):
    """Predict impact, propagation depth and delay for every industry node."""
    def __init__(self, input_features, relation_count, hidden_features=64, dropout=0.25):
        super().__init__()
        self.conv1 = WeightedRelationalConv(input_features, hidden_features, relation_count)
        self.conv2 = WeightedRelationalConv(hidden_features, hidden_features, relation_count)
        self.dropout = dropout
        self.impact_head = nn.Linear(hidden_features, 1)
        self.hops_head = nn.Linear(hidden_features, 4)
        self.delay_head = nn.Linear(hidden_features, 1)

    def forward(self, x, edge_index, edge_type, edge_weight):
        x = self.conv1(x, edge_index, edge_type, edge_weight)
        x = F.dropout(x, p=self.dropout, training=self.training)
        x = self.conv2(x, edge_index, edge_type, edge_weight)
        return {
            "impact_logits": self.impact_head(x).squeeze(-1),
            "hops_logits": self.hops_head(x),
            "delay_days": F.softplus(self.delay_head(x).squeeze(-1)),
        }
