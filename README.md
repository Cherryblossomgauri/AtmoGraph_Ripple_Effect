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
 H --> I[Scenario extraction: event, target, severity, duration]
 I --> E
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

## Requirements

- **Python 3.11 or 3.12** (PyTorch, torch-geometric and spaCy wheels may not exist yet for newer versions such as 3.14).
- **Neo4j** is optional. It is only needed for the graph endpoints (`/graph`, `/health`) and `scripts/load_neo4j.py`. The NLP → GNN endpoint can run from the local CSV files instead.

## 1. Setup

**Windows (PowerShell)**

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m spacy download en_core_web_sm
Copy-Item .env.example .env
```

**macOS / Linux**

```bash
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m spacy download en_core_web_sm
cp .env.example .env
```

> `torch-geometric` and the spaCy model `en_core_web_sm` are both required. The model **cannot** be installed from `requirements.txt`, so the `spacy download` command is a separate step.

Edit `.env` if you use Neo4j (never commit it). To run **without Neo4j**, leave the Neo4j values as they are and set:

```text
ATMOGRAPH_GRAPH_SOURCE=csv
```

## 2. Prepare data and model

Run these from the project root, in order. If `data/artifacts/*.pt` already exist you can skip steps 4 and 5.

```powershell
python scripts/validate_data.py      # 1. check the CSV inputs
python scripts/generate_data.py      # 2. (optional) regenerate synthetic CSVs
python scripts/load_neo4j.py         # 3. (optional, needs Neo4j credentials in .env)
python scripts/build_dataset.py      # 4. build graph tensors -> data/artifacts/heterogeneous_graph.pt
python scripts/train_model.py        # 5. train the GNN       -> data/artifacts/atmograph_heterogeneous_model.pt
```

Artifacts under `data/artifacts/` are git-ignored on purpose.

## 3. Start the API

```powershell
uvicorn backend.main:app --reload
```

- Interactive docs: <http://127.0.0.1:8000/docs>
- Pipeline check: <http://127.0.0.1:8000/nlp/status> shows which graph source, spaCy model and GNN checkpoint are loaded, and the exact error if any is missing. **Open this first if something fails.**

Hosting platforms that assign a port through `PORT` work without extra settings. Set `ATMOGRAPH_GRAPH_API_URL` only if the API is reachable at a different address from itself.

## 4. Try the natural-language prediction

```powershell
$body = @{ text = "Dockworkers walked out at China's port for a week, severe impact."; top_k = 5 } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/predict/natural-language -ContentType "application/json" -Body $body
```

```bash
curl -X POST http://127.0.0.1:8000/predict/natural-language \
  -H "Content-Type: application/json" \
  -d '{"text": "A typhoon is battering China'"'"'s port, severe delays for 10 days.", "top_k": 5}'
```

Ordinary news wording works; you do not need graph names or model labels:

| You write | The system understands |
|---|---|
| "workers went on strike", "dockworkers walked out", "labour unrest" | `PORT_STRIKE` |
| "typhoon", "hurricane", "heavy weather", "high winds" | `STORM` |
| "flash flooding", "inundated" | `FLOOD` |
| "crane collapsed", "power outage", "equipment breakdown" | `EQUIPMENT_FAILURE` |
| "the route between India and China was blocked" | `ROUTE_CLOSURE` on the matching route |
| "China's port", "the Japanese port", "Port of Germany", "U.S. port" | the one port in that country |
| "for a week", "10-day", "12 hours", "two weeks" | duration in days |
| "severe storm", "minor delays", "severity 4/5", "Category 4" | severity 1–5 |

What the response tells you:

- `success: true` returns `scenario`, `prediction`, and `extraction`. Always read `extraction.warnings`: it lists every value that was **defaulted** (severity 3/5, duration 7 days), **approximated** (e.g. a fire or cyberattack scored as `EQUIPMENT_FAILURE`) or **inferred** (target picked from a country name).
- `success: false, needs_clarification: true` (HTTP 200) means the text has no cause the GNN can score, or the cause is one it was not trained on (for example port congestion, sanctions). The response says which.
- HTTP **422** means the target could not be resolved to exactly one graph port or route (none found, several found, or a place that is not in the graph). The message lists the valid choices.
- Send `"allow_proxy_events": false` to turn off nearest-class approximations.

The model was trained on **synthetic** scenarios (durations 2–28 days, severity 1–5). Longer durations are accepted but flagged as extrapolation.

## 5. Run the tests

```powershell
python -m pytest
```

The tests use a stand-in for the GNN, so they run without torch, Neo4j or trained artifacts.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `Can't find model 'en_core_web_sm'` | Run `python -m spacy download en_core_web_sm`. The pipeline still starts with a blank model but loses place/date recognition (see `/nlp/status`). |
| `No module named 'torch_geometric'` or `torch` | `pip install -r requirements.txt` inside the activated virtual environment, on Python 3.11 or 3.12. |
| `/predict/natural-language` returns 503 "GNN inference engine is unavailable" | Missing torch or checkpoint. Run steps 4 and 5 in section 2. |
| `/analyze` or `/predict` returns 503 "resolver is unavailable" | The graph source failed. Set `ATMOGRAPH_GRAPH_SOURCE=csv`, or fix Neo4j credentials in `.env`. |
| Log says `Falling back to local CSV graph` | The API could not read Neo4j, so the NLP used `data/synthetic/*.csv`. Expected without Neo4j. Set `ATMOGRAPH_GRAPH_SOURCE=api` to make it an error instead. |
| 422 "matches several ports/routes" | The text names a country with more than one candidate. Name the port or route (for example `ROUTE_001`). |
| 422 "X is not in the AtmoGraph graph" | The place is not a graph country. The message lists the countries that are. |
| `success: false` with `unsupported_by_model` | The cause is real but the GNN has only 5 trained classes. Retrain with a new class or mention a supported cause. |
| A country or port in the news is not recognised | Add its everyday names to `NLP/aliases.py` (`COUNTRY_ALIASES`, keyed by `country_id`), then restart the API. |

## Model outputs

The model has a shared graph encoder and three heads:

1. **Impact:** probability/logit that an industry is affected.
2. **Propagation depth:** direct impact or 1–3 downstream hops, trained only on affected industries.
3. **Delay:** non-negative estimated delay in days, trained only on affected industries.

Normalization statistics are fitted on training scenarios and reused for validation/test. The current synthetic labels only support prototype experiments; real-world validation requires reliable observed disruption outcomes.

## Git branch workflow

Keep `main` stable and develop this architecture on `refactor/atmograph-new-architecture`. See `docs/github_workflow.md` for commands.


## Disruption extraction and global source-data intake

The NLP API exposes:

| Endpoint | Purpose |
|---|---|
| `POST /predict/natural-language` | text → graph target → scenario → GNN impact prediction |
| `POST /analyze` | graph entity resolution plus a `disruption_extraction` object; also returns `geo` (countries, candidate ports/routes) and `other_entities` (places, dates) |
| `POST /disruptions/parse` | graph-independent event extraction (14 event families) |
| `GET /nlp/status` | what is loaded, and why anything failed |

The extraction is a rule-based baseline: it only reports what the wording supports, and unknown duration/severity stay unset in `/disruptions/parse`. The GNN endpoint discloses any default or approximation it applies. See `docs/nlp_gnn_api_integration.md`.

For source-backed global graph data, see `data/global/README.md` and `docs/disruption_and_global_data_upgrade.md`. The importer accepts normalized source CSVs, validates referential integrity, and retains source provenance. It does not fabricate real-world routes, port-industry links, or disruption outcome labels.

**Submission limitation:** the existing GNN checkpoint remains trained on synthetic scenarios. It has not been retrained or validated against real-world disruption outcomes. Do not describe the new parser as a globally trained predictive model.
