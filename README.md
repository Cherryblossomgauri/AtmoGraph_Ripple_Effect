# AtmoGraph — Supply Chain Ripple Effect Predictor

AtmoGraph is an experimental supply-chain disruption intelligence platform. It represents relationships between countries, ports, shipping routes and industries as a graph, extracts disruption signals from news text, and uses a Graph Neural Network (GNN) to estimate how a supported disruption may affect connected industries.

The project combines a **FastAPI backend**, **NLP extraction and entity resolution**, a **Neo4j graph layer**, a **PyTorch Geometric heterogeneous GNN**, and a **React dashboard**.

> **Important research limitation:** The current graph data, scenario data and model training/evaluation artifacts are synthetic and illustrative. The current GNN has not been validated against observed real-world disruption outcomes. Treat its outputs as experimental model estimates, not operational forecasts.

**Deployed API:** https://atmograph-ripple-effect.onrender.com  
**API documentation:** https://atmograph-ripple-effect.onrender.com/docs

---

## Project objectives

- Represent supply-chain dependencies as interconnected graph entities rather than isolated records.
- Extract disruption-related information from unstructured news text.
- Resolve mentioned countries and supply-chain entities against the project graph.
- Convert supported disruption descriptions into model scenarios.
- Estimate industry-level impact, propagation hops and delay for supported scenarios.
- Present graph structure, NLP results and prediction outputs through an interactive dashboard.

## Main capabilities

### 1. News analysis and NLP

The NLP pipeline combines spaCy-based entity processing, project aliases, graph-aware entity resolution and a transparent rule-based disruption parser. It can identify disruption evidence, target categories, severity and reported duration when the wording provides them.

The parser recognizes event families including factory shutdowns, cyberattacks, fires, earthquakes, floods, storms, labor disruptions, port congestion, route closures, equipment failures, raw-material shortages, trade restrictions and transport disruptions. Unclear events remain `UNKNOWN` rather than being forced into a known class.

**Important distinction:** Detecting an event in text does not mean the GNN can predict it. The current model was trained on five event classes:

- `EQUIPMENT_FAILURE`
- `FLOOD`
- `PORT_STRIKE`
- `ROUTE_CLOSURE`
- `STORM`

Some extracted events have an explicitly marked approximate mapping to a trained class; unsupported events require clarification and should not be presented as directly supported predictions. Check the prediction response's `extraction` details and `warnings` for mappings, assumptions and limitations.

### 2. Graph Neural Network

The GNN is a heterogeneous, scenario-aware model implemented with PyTorch and PyTorch Geometric. It uses graph relationships and scenario context to produce three prediction outputs for industry-level impact:

- **Impact:** estimated impact score/probability.
- **Propagation hops:** predicted propagation depth through the network.
- **Delay:** estimated delay in days.

These are model outputs based on the current training data and should be interpreted as experimental estimates. The current synthetic evaluation does not establish real-world predictive accuracy.

### 3. Supply-chain graph

Neo4j stores the graph entities and their relationships. The API exposes graph data, statistics, schema and connectivity information for the dashboard. NLP entity resolution can use the configured graph source and local project data fallback where supported.

### 4. Interactive frontend

The React dashboard is located in `atmograph-frontend/` and is organized into four workspaces:

| Workspace | Included sections | Purpose |
|---|---|---|
| **Overview** | Global Supply Chain Overview; Disruption Monitor | Risk overview, map, key indicators and disruption monitoring. |
| **Intelligence** | News & NLP Analysis; Ripple Effect & Impact Prediction | Analyze news, inspect extracted entities/events and run supported GNN scenarios. |
| **Network** | Supply Chain Geo-Map & Neo4j Graph; Entities & Network Directory | Explore graph topology and browse countries, ports, routes, industries and disruption entities. |
| **Reports** | Reports & Disruption Analytics; Backend Settings & System Health | Review available analytics, export data, configure the API URL and inspect service health. |

The frontend uses React, TypeScript, Vite, Tailwind CSS, Cytoscape, Recharts and D3-based geographic visualization.

---

## System architecture

```mermaid
flowchart TD
    A[News or disruption text] --> B[NLP extraction]
    B --> C[Entity resolution]
    C <--> D[(Neo4j graph)]
    B --> E[Event, target, severity and duration]
    E --> F[Scenario validation and model compatibility]
    F --> G[Heterogeneous GNN]
    G --> H[Impact, propagation hops and delay]
    D --> I[FastAPI backend]
    H --> I
    I <--> J[React dashboard]
```

### Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS |
| Graph visualization | Cytoscape, D3 geographic utilities |
| Charts | Recharts |
| Backend API | FastAPI, Uvicorn, Pydantic |
| NLP | spaCy, rule-based disruption extraction, entity resolver |
| Graph database | Neo4j |
| GNN / ML | PyTorch, PyTorch Geometric |
| Testing | pytest; frontend TypeScript checks and unit tests |

---

## Repository structure

```text
AtmoGraph/
├── backend/                 FastAPI application and graph endpoints
|─── atmograpgh-frontend           
├── NLP/                     News parsing, entity resolution and NLP-to-GNN bridge
├── src/atmograph/           Graph construction, features, model, training and inference
├── data/
│   ├── synthetic/           Illustrative graph and scenario CSV inputs
│   ├── global/              Instructions for validated source-backed data imports
│   └── artifacts/           Model checkpoints, graph tensors and evaluation reports
├── scripts/                 Data validation, generation, graph loading and model scripts
├── tests/                   Backend and NLP/data tests
├── docs/                    Architecture, graph schema, data dictionary and integration notes
├── notebooks/               Exploratory notebooks
├── atmograph-frontend/      React dashboard and API proxy
├── database.py              Neo4j connection helpers
├── requirements.txt         Python dependencies
└── README.md
```

---

## Development progress

| Week | Focus | Work completed |
|---|---|---|
| **Week 3** | GNN development | Worked on the Graph Neural Network component for modeling supply-chain relationships and estimating disruption impact, propagation hops and delay across connected industries. |
| **Week 4** | Frontend and NLP | Worked on the interactive dashboard and NLP workflow, including news analysis, entity resolution, disruption extraction and presentation of event details such as type, severity and duration. Also worked on frontend-backend integration and debugging. |

---

## Getting started

### Prerequisites

- Python **3.11 or 3.12** is recommended for compatibility with the PyTorch, PyTorch Geometric and spaCy dependencies.
- Node.js 20 or later and npm.
- Neo4j for graph database functionality. The NLP resolver also has configurable local graph-source behavior; some graph API endpoints require a working Neo4j connection.

### 1. Set up the backend

From the repository root:

```bash
python -m venv .venv
```

Activate the environment:

```powershell
# Windows PowerShell
.venv\Scripts\Activate.ps1
```

```bash
# macOS / Linux
source .venv/bin/activate
```

Install dependencies and configure environment variables:

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m spacy download en_core_web_sm
```

Create your local environment file:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux
cp .env.example .env
```

Set your Neo4j credentials in `.env`. Never commit `.env` or publish database credentials.

Start the API:

```bash
uvicorn backend.main:app --reload
```

Useful local URLs:

- API root: http://127.0.0.1:8000/
- Swagger documentation: http://127.0.0.1:8000/docs
- NLP/GNN readiness: http://127.0.0.1:8000/nlp/status
- Graph API: http://127.0.0.1:8000/graph

### 2. Set up the frontend

Open a second terminal:

```bash
cd atmograph-frontend
npm install
```

Create the frontend environment file and set the backend URL:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux
cp .env.example .env
```

Set `VITE_API_BASE_URL` in `atmograph-frontend/.env`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

Run the frontend:

```bash
npm run dev
```

Open the local URL printed by Vite/the development server (the project frontend README documents the configured server port). The backend's `FRONTEND_ORIGINS` must include the frontend origin when the browser calls the API directly.

Useful frontend commands:

```bash
npm run lint    # TypeScript check
npm test        # Frontend unit tests
npm run build   # Production build
```

---

## Data and model workflow

The repository includes synthetic illustrative CSV inputs and model artifacts. If you need to regenerate the baseline from the included synthetic inputs, run the relevant scripts from the repository root:

```bash
python scripts/validate_data.py
python scripts/build_dataset.py
python scripts/train_model.py
```

Optional synthetic data regeneration:

```bash
python scripts/generate_data.py
```

Optional Neo4j loading (requires valid Neo4j environment variables):

```bash
python scripts/load_neo4j.py
```

For importing externally sourced, normalized global datasets, first read [`data/global/README.md`](data/global/README.md) and [`docs/disruption_and_global_data_upgrade.md`](docs/disruption_and_global_data_upgrade.md). The import scripts validate supplied files; they do not create real-world data when source files are absent.

---

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | API status and documentation path. |
| `GET` | `/health`, `/graph/health` | Neo4j connectivity health check. |
| `GET` | `/graph` | Graph nodes and relationships for visualization. |
| `GET` | `/graph/stats` | Node and relationship counts. |
| `GET` | `/graph/schema` | Neo4j labels and relationship types. |
| `GET` | `/nlp/status` | NLP resolver and GNN engine readiness/status. |
| `POST` | `/analyze` | Resolve graph entities and attach disruption extraction results. |
| `POST` | `/disruptions/parse` | Extract disruption signals without requiring a graph match. |
| `POST` | `/predict/natural-language` | Convert text into a scenario and run GNN impact inference. |

### Example: analyze disruption text

```bash
curl -X POST http://127.0.0.1:8000/disruptions/parse \
  -H "Content-Type: application/json" \
  -d '{"text":"A storm disrupted port operations for five days."}'
```

### Example: run an impact prediction

```bash
curl -X POST http://127.0.0.1:8000/predict/natural-language \
  -H "Content-Type: application/json" \
  -d '{"text":"A storm disrupted the port in China for five days.","top_k":5,"allow_proxy_events":true}'
```

The prediction endpoint may return a clarification response when the event is not supported, the target is ambiguous, or the text does not contain enough information. Read the `extraction` object and its `warnings`; defaulted values and proxy mappings must not be mistaken for facts extracted from the news.

---

## Configuration

| Variable | Purpose |
|---|---|
| `NEO4J_URI` | Neo4j connection URI. |
| `NEO4J_USERNAME` | Neo4j username. |
| `NEO4J_PASSWORD` | Neo4j password. |
| `NEO4J_DATABASE` | Neo4j database name. |
| `FRONTEND_ORIGINS` | Comma-separated frontend origins allowed by FastAPI CORS. |
| `ATMOGRAPH_GRAPH_SOURCE` | NLP entity source mode: `auto`, `api` or `csv`. |
| `ATMOGRAPH_GRAPH_API_URL` | Optional graph API URL override for entity resolution. |
| `ATMOGRAPH_SPACY_MODEL` | Optional spaCy model override. |
| `VITE_API_BASE_URL` | Frontend backend base URL (frontend `.env`). |

---

## Limitations and responsible interpretation

- The included graph/scenario data and model artifacts are synthetic and illustrative; they are not a verified representation of global trade flows.
- The GNN has not been validated against historical real-world disruption outcomes. Do not describe the current output as a proven forecast or operational decision.
- The NLP disruption parser is rule-based. It can miss unfamiliar wording and may return `UNKNOWN` when no configured pattern matches.
- The NLP parser supports more event families than the GNN. Only the five trained event classes listed above are native model classes; explicitly marked proxy mappings are approximations.
- Severity and duration should be considered reported only when supported by the input. If the prediction pipeline supplies defaults, inspect the returned warnings.
- Neo4j-dependent graph endpoints require a reachable database and valid credentials.

## Documentation

- [Architecture](docs/architecture.md)
- [Graph schema](docs/graph_schema.md)
- [Data dictionary](docs/data_dictionary.md)
- [NLP and GNN API integration](docs/nlp_gnn_api_integration.md)
- [Disruption extraction and global data upgrade](docs/disruption_and_global_data_upgrade.md)
- [Submission upgrade notes](docs/SUBMISSION_UPGRADE_NOTES.md)
- [Global data import guide](data/global/README.md)
- [Git workflow](docs/github_workflow.md)

---

## License and project status

This repository is an evolving development project. Review the source code, data provenance and model limitations before using outputs outside a demonstration or research setting.
