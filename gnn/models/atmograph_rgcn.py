
import torch
import torch.nn as nn
import torch.nn.functional as F

from gnn.models.weighted_rgcn import WeightedRelationalConv


class AtmoGraphRGCN(nn.Module):

    def __init__(
        self,
        in_channels=35,
        hidden_channels=32,
        num_relations=7,
        dropout=0.3
    ):
        super().__init__()

        self.conv1 = WeightedRelationalConv(
            in_channels,
            hidden_channels,
            num_relations
        )

        self.conv2 = WeightedRelationalConv(
            hidden_channels,
            hidden_channels,
            num_relations
        )

        self.dropout = dropout

        # One continuous delay prediction per industry
        self.output_layer = nn.Linear(hidden_channels, 1)

    def forward(self, x, edge_index, edge_type, edge_weight):

        x = self.conv1(x, edge_index, edge_type, edge_weight)

        x = F.dropout(
            x,
            p=self.dropout,
            training=self.training
        )

        x = self.conv2(x, edge_index, edge_type, edge_weight)

        output = self.output_layer(x)

        return F.softplus(output.squeeze(-1))
