
"""Inference engine for the AtmoGraph scenario-isolated GNN."""

import copy
from pathlib import Path

import torch

from atmograph.model import AtmoGraphModel
from atmograph.features import prepare_edge_attributes


ROOT = Path(__file__).resolve().parents[2]

GRAPH_PATH = ROOT / "data" / "artifacts" / "heterogeneous_graph.pt"
MODEL_PATH = ROOT / "data" / "artifacts" / "atmograph_heterogeneous_model.pt"


class AtmoGraphInference:

    def __init__(self, model_path=MODEL_PATH, graph_path=GRAPH_PATH):
        self.device = torch.device(
            "cuda" if torch.cuda.is_available() else "cpu"
        )

        print("Loading AtmoGraph inference engine...")

        self.graph = torch.load(
            graph_path,
            map_location="cpu",
            weights_only=False,
        )

        self.checkpoint = torch.load(
            model_path,
            map_location=self.device,
            weights_only=False,
        )

        if self.checkpoint.get("architecture_version") != 2:
            raise ValueError(
                "Incompatible model checkpoint. "
                "Please train the scenario-isolated model first."
            )

        config = self.checkpoint["model_config"]

        self.model = AtmoGraphModel(**config).to(self.device)

        self.model.load_state_dict(
            self.checkpoint["model_state"]
        )

        self.model.eval()

        self.metadata = self.checkpoint["metadata"]

        # Reuse the exact training-time category mappings.
        self.event_categories = self.metadata["categories"][
            "scenario_event_types"
        ]

        self.scenario_ids = self.metadata["node_ids"]["scenario"]
        self.industry_ids = self.metadata["node_ids"]["industry"]
        self.port_ids = self.metadata["node_ids"]["port"]
        self.route_ids = self.metadata["node_ids"]["shipping_route"]

        self.port_to_index = {
            value: index for index, value in enumerate(self.port_ids)
        }

        self.route_to_index = {
            value: index for index, value in enumerate(self.route_ids)
        }

        self.industry_names = {
            str(row["industry_id"]): str(row["industry_name"])
            for row in self._load_industries()
        }

        self.graph = prepare_edge_attributes(
            self.graph, edge_dim=2
        )

        print("AtmoGraph inference engine ready.")
        print("Device:", self.device)

    def _load_industries(self):
        import pandas as pd

        path = ROOT / "data" / "synthetic" / "industries.csv"
        return pd.read_csv(path).to_dict("records")

    def _encode_scenario(self, event_type, severity, duration_days):
        """Use the same feature encoding as training."""

        if event_type not in self.event_categories:
            raise ValueError(
                f"Unknown event type: {event_type}. "
                f"Supported types: {self.event_categories}"
            )

        if not 0 <= severity <= 5:
            raise ValueError("Severity must be between 0 and 5.")

        if duration_days < 0:
            raise ValueError("Duration cannot be negative.")

        event_features = [
            1.0 if category == event_type else 0.0
            for category in self.event_categories
        ]

        features = (
            event_features
            + [float(severity) / 5.0]
            + [float(duration_days) / 30.0]
        )

        return torch.tensor(
            [features], dtype=torch.float
        )

    def predict(
        self,
        event_type,
        target_type,
        target_id,
        severity,
        duration_days,
        top_k=10,
    ):
        """Predict the impact of a new disruption scenario."""

        target_type = target_type.strip().upper()
        target_id = str(target_id).strip()

        scenario_features = self._encode_scenario(
            event_type,
            severity,
            duration_days,
        )

        # Clone the base graph so repeated predictions do not
        # accumulate scenario nodes or target edges.
        graph = copy.deepcopy(self.graph)

        new_scenario_index = graph["scenario"].num_nodes

        graph["scenario"].x = torch.cat(
            [graph["scenario"].x, scenario_features],
            dim=0,
        )

        if target_type == "PORT":
            if target_id not in self.port_to_index:
                raise ValueError(f"Unknown port ID: {target_id}")

            edge_type = ("scenario", "TARGETS", "port")
            target_index = self.port_to_index[target_id]

        elif target_type == "SHIPPING_ROUTE":
            if target_id not in self.route_to_index:
                raise ValueError(f"Unknown route ID: {target_id}")

            edge_type = ("scenario", "TARGETS", "shipping_route")
            target_index = self.route_to_index[target_id]

        else:
            raise ValueError(
                "target_type must be PORT or SHIPPING_ROUTE."
            )

        new_edge = torch.tensor(
            [[new_scenario_index], [target_index]],
            dtype=torch.long,
        )

        graph[edge_type].edge_index = torch.cat(
            [graph[edge_type].edge_index, new_edge],
            dim=1,
        )

        graph = graph.to(self.device)

        with torch.inference_mode():
            outputs = self.model(graph)

        # Select only the newly added scenario.
        impact_probabilities = torch.sigmoid(
            outputs["impact_logits"][new_scenario_index]
        )

        delay_predictions = outputs["delay_days"][
            new_scenario_index
        ]

        hop_predictions = outputs["hops_logits"][
            new_scenario_index
        ].argmax(dim=-1)

        results = []

        for index, industry_id in enumerate(self.industry_ids):
            probability = impact_probabilities[index].item()

            results.append({
                "industry_id": industry_id,
                "industry_name": self.industry_names.get(
                    industry_id, industry_id
                ),
                "impact_probability": round(probability, 4),
                "affected": probability >= 0.5,
                "predicted_delay_days": round(
                    delay_predictions[index].item(), 2
                ),
                "predicted_propagation_hops": int(
                    hop_predictions[index].item()
                ),
            })

        results.sort(
            key=lambda item: item["impact_probability"],
            reverse=True,
        )

        affected_count = sum(
            item["affected"] for item in results
        )

        return {
            "scenario": {
                "event_type": event_type,
                "target_type": target_type,
                "target_id": target_id,
                "severity": severity,
                "duration_days": duration_days,
            },
            "summary": {
                "total_industries": len(results),
                "predicted_affected_industries": affected_count,
            },
            "predictions": results[:top_k],
            "data_provenance": "synthetic_training_data",
        }


if __name__ == "__main__":
    engine = AtmoGraphInference()

    result = engine.predict(
        event_type=engine.event_categories[0],
        target_type="PORT",
        target_id=engine.port_ids[0],
        severity=4,
        duration_days=10,
        top_k=10,
    )

    import json
    print(json.dumps(result, indent=2))
