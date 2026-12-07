# AtmoGraph — Supply Chain Ripple Effect Predictor

AtmoGraph represents supply-chain dependencies as a graph and explores how disruptions at ports or shipping routes can affect connected industries.

> **Data note:** the included CSVs and scenario labels are synthetic and illustrative. They are not observed global trade or shipping data.

## Architecture

```mermaid
flowchart LR
 A[CSV data] --> B[Validation]
 B --> C[Neo4j knowledge graph]
 A --> D[Scenario tensor builder]
 D --> E[Weighted relational GNN]
 E --> F[Impact + hops + delay]
 G[News text] --> H[NLP entity resolution]
 H --> C
```

## Compact project structure

```text
AtmoGraph/
├── backend/                 # FastAPI application
├── NLP/                     # Entity extraction and resolution
├── data/
│   ├── synthetic/           # Versioned illustrative CSV inputs
│   └── artifacts/           # Generated tensors, checkpoints and reports
├── docs/                    # Architecture, schema and data dictionary
├── notebooks/               # Exploration
├── scripts/                 # Validation, data generation, loading and run commands
├── src/atmograph/           # Core graph, data, features, model and training code
├── tests/
├── database.py              # Shared Neo4j connection for API
└── requirements.txt
```

## Setup (Windows PowerShell)

Use Python 3.11 or 3.12 for the PyTorch ecosystem. Create and activate an environment:

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m spacy download en_core_web_sm
Copy-Item .env.example .env
```

Fill `.env` with your Neo4j credentials. Never commit `.env`.

## Run the project

Validate the CSV inputs:

```powershell
python scripts/validate_data.py
```

Generate the synthetic CSV inputs (optional):

```powershell
python scripts/generate_data.py
```

Load the knowledge graph into Neo4j:

```powershell
python scripts/load_neo4j.py
```

Build scenario-level model tensors:

```powershell
python scripts/build_dataset.py
```

Train the new multi-task weighted relational GNN:

```powershell
python scripts/train_model.py
```

The dataset and model outputs are written under `data/artifacts/` and are intentionally git-ignored.

Start the API:

```powershell
uvicorn backend.main:app --reload
```

API docs: `http://127.0.0.1:8000/docs`.

### Prediction API

The existing graph endpoints and `/analyze` NLP endpoint remain available. The GNN is loaded once at API startup and is exposed through:

- `GET /model/health` — GNN checkpoint readiness and device.
- `GET /model/metadata` — supported event types, model port/route IDs, and industries.
- `POST /predict` — structured scenario to GNN prediction.
- `POST /predict/natural-language` — user-written disruption text through the existing graph-backed spaCy entity resolver, scenario extraction, and GNN inference.

Example natural-language request:

```json
{
  "text": "A severe equipment failure at Synthetic China Port is expected to last 10 days.",
  "top_k": 10
}
```

The natural-language bridge recognizes the five event types used by the current checkpoint. If severity or duration is omitted, it applies explicit prototype defaults (severity 3/5 and duration 7 days) and reports those assumptions in `extracted_scenario.extraction`. A single unambiguous port or shipping route must resolve to an ID present in the trained GNN graph.

For local development, `ATMOGRAPH_GRAPH_API_URL` defaults to `http://127.0.0.1:8000/graph`. Set it to the deployed `/graph` URL in the hosting environment. The news scraper/news-to-NER feed is intentionally not included; your teammate can later pass its extracted text or structured events into this API contract.

The current model and scenario labels are synthetic; prediction values are prototype outputs, not validated real-world forecasts.

## Model outputs

The model has a shared graph encoder and three heads:

1. **Impact:** probability/logit that an industry is affected.
2. **Propagation depth:** direct impact or 1–3 downstream hops, trained only on affected industries.
3. **Delay:** non-negative estimated delay in days, trained only on affected industries.

Normalization statistics are fitted on training scenarios and reused for validation/test. The current synthetic labels only support prototype experiments; real-world validation requires reliable observed disruption outcomes.

## Git branch workflow

Keep `main` stable and develop this architecture on `refactor/atmograph-new-architecture`. See `docs/github_workflow.md` for commands.


### Generic news language and clarification

The natural-language endpoint accepts ordinary news phrasing rather than requiring model enum labels. The bridge recognizes broader evidence-backed wording for equipment failures, floods, port strikes, route closures, and storms. If a report only says “port disruption”, “port congestion”, or another generic disruption without identifying its cause, the API returns `success: false` and `needs_clarification: true` with extracted country mentions where available. It does not guess a cause or send an unsupported class to the GNN. The current checkpoint is trained on five event classes only; genuinely unspecified incidents need a separately trained general-disruption class before they can be scored.
