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

## Model outputs

The model has a shared graph encoder and three heads:

1. **Impact:** probability/logit that an industry is affected.
2. **Propagation depth:** direct impact or 1–3 downstream hops, trained only on affected industries.
3. **Delay:** non-negative estimated delay in days, trained only on affected industries.

Normalization statistics are fitted on training scenarios and reused for validation/test. The current synthetic labels only support prototype experiments; real-world validation requires reliable observed disruption outcomes.

## Git branch workflow

Keep `main` stable and develop this architecture on `refactor/atmograph-new-architecture`. See `docs/github_workflow.md` for commands.
