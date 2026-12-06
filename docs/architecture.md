# AtmoGraph Architecture

```mermaid
flowchart TD
 A[CSV datasets] --> B[Validation]
 B --> C[Neo4j knowledge graph]
 A --> D[Scenario dataset builder]
 D --> E[Node and edge features]
 E --> F[Weighted relational GNN]
 F --> G[Impact, propagation hops, delay]
 H[News text] --> I[NLP entity resolver]
 I --> C
 G --> J[Future API/dashboard integration]
```

## Main components

- `data/synthetic/`: illustrative CSV source data; it is not real-world trade data.
- `scripts/validate_data.py`: checks IDs, references and value ranges.
- `src/atmograph/graph.py`: canonical Neo4j schema and graph loader.
- `src/atmograph/data.py`: creates scenario-level tensors for model training.
- `src/atmograph/features.py`: validates tensors and fits normalization on training scenarios only.
- `src/atmograph/model.py`: weighted relational message passing with three prediction heads.
- `src/atmograph/training.py`: training, validation, checkpointing and test-loss reporting.
- `NLP/`: news entity extraction and graph-based entity resolution used by the API.
- `backend/`: FastAPI endpoints and graph API.

The current scenario labels are synthetic/rule-generated. Model metrics are therefore experimental and must not be represented as real-world predictive performance. The Neo4j graph loader and scenario-training dataset are separate inputs: model training currently uses the CSV-derived scenario tensors, not a live Neo4j graph export.
