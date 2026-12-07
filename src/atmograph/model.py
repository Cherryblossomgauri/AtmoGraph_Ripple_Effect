
"""Scenario-isolated heterogeneous multi-task GNN for AtmoGraph."""

import torch
from torch import nn
from torch.nn import functional as F

from torch_geometric.nn import HeteroConv, GINEConv


class AtmoGraphModel(nn.Module):
    """
    Encodes static infrastructure independently.
    Builds scenario-specific context from targeted ports and routes.
    Predicts impact, delay, and propagation hops for each
    scenario-industry pair.
    """

    def __init__(
        self,
        node_input_dims,
        edge_types,
        hidden_dim=64,
        num_hop_classes=4,
        num_layers=3,
        edge_dim=2,
        dropout=0.25,
    ):
        super().__init__()

        self.hidden_dim = hidden_dim
        self.num_hop_classes = num_hop_classes
        self.dropout = dropout

        # Scenario nodes are deliberately excluded from message passing.
        self.static_node_types = [
            n for n in node_input_dims if n != "scenario"
        ]

        self.static_edge_types = [
            e for e in edge_types
            if e[0] != "scenario" and e[2] != "scenario"
        ]

        # Static infrastructure projections.
        self.input_projections = nn.ModuleDict({
            n: nn.Linear(node_input_dims[n], hidden_dim)
            for n in self.static_node_types
        })

        # Static heterogeneous message passing.
        self.convs = nn.ModuleList()
        self.norms = nn.ModuleList()

        for _ in range(num_layers):
            relation_convs = {}

            for edge_type in self.static_edge_types:
                mlp = nn.Sequential(
                    nn.Linear(hidden_dim, hidden_dim),
                    nn.ReLU(),
                    nn.Linear(hidden_dim, hidden_dim),
                )

                relation_convs[edge_type] = GINEConv(
                    nn=mlp,
                    edge_dim=edge_dim,
                )

            self.convs.append(
                HeteroConv(relation_convs, aggr="sum")
            )

            self.norms.append(nn.ModuleDict({
                n: nn.LayerNorm(hidden_dim)
                for n in self.static_node_types
            }))

        # Scenario feature encoder.
        self.scenario_projection = nn.Sequential(
            nn.Linear(node_input_dims["scenario"], hidden_dim),
            nn.ReLU(),
        )

        # Scenario context = scenario features + targeted port
        # embeddings + targeted shipping route embeddings.
        self.scenario_fusion = nn.Sequential(
            nn.Linear(hidden_dim * 3, hidden_dim),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim, hidden_dim),
            nn.ReLU(),
        )

        # Scenario-industry pair encoder.
        self.pair_encoder = nn.Sequential(
            nn.Linear(hidden_dim * 4, hidden_dim),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim, hidden_dim),
            nn.ReLU(),
        )

        self.impact_head = nn.Linear(hidden_dim, 1)
        self.delay_head = nn.Linear(hidden_dim, 1)
        self.hops_head = nn.Linear(hidden_dim, num_hop_classes)

    def _aggregate_targets(
        self, graph, edge_type, target_embeddings, scenario_count
    ):
        """Mean-pool target node embeddings separately per scenario."""

        result = target_embeddings.new_zeros(
            (scenario_count, self.hidden_dim)
        )

        if edge_type not in graph.edge_types:
            return result

        edge_index = graph[edge_type].edge_index

        scenario_indices = edge_index[0]
        target_indices = edge_index[1]

        result.index_add_(
            0,
            scenario_indices,
            target_embeddings[target_indices],
        )

        counts = target_embeddings.new_zeros((scenario_count,))
        counts.index_add_(
            0,
            scenario_indices,
            torch.ones_like(scenario_indices, dtype=counts.dtype),
        )

        return result / counts.clamp(min=1).unsqueeze(-1)

    def forward(self, graph):

        # 1. Encode static infrastructure only.
        x_dict = {
            n: F.relu(self.input_projections[n](graph[n].x))
            for n in self.static_node_types
        }

        edge_index_dict = {
            e: graph[e].edge_index
            for e in self.static_edge_types
        }

        edge_attr_dict = {
            e: graph[e].edge_attr
            for e in self.static_edge_types
        }

        for conv, norm in zip(self.convs, self.norms):
            updated = conv(
                x_dict,
                edge_index_dict,
                edge_attr_dict=edge_attr_dict,
            )

            next_dict = {}

            for n in self.static_node_types:
                message = updated.get(n)

                if message is None:
                    message = torch.zeros_like(x_dict[n])

                combined = x_dict[n] + F.dropout(
                    F.relu(message),
                    p=self.dropout,
                    training=self.training,
                )

                next_dict[n] = norm[n](combined)

            x_dict = next_dict

        # 2. Build isolated context for each scenario.
        scenario_features = self.scenario_projection(
            graph["scenario"].x
        )

        scenario_count = scenario_features.size(0)

        port_context = self._aggregate_targets(
            graph,
            ("scenario", "TARGETS", "port"),
            x_dict["port"],
            scenario_count,
        )

        route_context = self._aggregate_targets(
            graph,
            ("scenario", "TARGETS", "shipping_route"),
            x_dict["shipping_route"],
            scenario_count,
        )

        scenario_embeddings = self.scenario_fusion(
            torch.cat(
                [scenario_features, port_context, route_context],
                dim=-1,
            )
        )

        # 3. Construct scenario-industry pairs.
        industry_embeddings = x_dict["industry"]

        scenario_grid = scenario_embeddings[:, None, :].expand(
            -1, industry_embeddings.size(0), -1
        )

        industry_grid = industry_embeddings[None, :, :].expand(
            scenario_count, -1, -1
        )

        pair_features = torch.cat(
            [
                scenario_grid,
                industry_grid,
                scenario_grid * industry_grid,
                torch.abs(scenario_grid - industry_grid),
            ],
            dim=-1,
        )

        pair_embeddings = self.pair_encoder(pair_features)

        # 4. Multi-task predictions.
        return {
            "impact_logits": self.impact_head(
                pair_embeddings
            ).squeeze(-1),

            "delay_days": F.softplus(
                self.delay_head(pair_embeddings).squeeze(-1)
            ),

            "hops_logits": self.hops_head(pair_embeddings),
        }
