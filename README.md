# 🌍 AtmoGraph GNN – Ripple Effect Model & API

![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-GNN-EE4C2C?logo=pytorch&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi&logoColor=white)
![Data](https://img.shields.io/badge/Data-Live%20from%20team%20API-8A2BE2)
![Deploy](https://img.shields.io/badge/Deploy-Render-46E3B7)

> **In one sentence:** you tell the model about **one supply-chain disruption** (what happened, how bad, how long, where), and it tells you **how badly every port 🚢, industry 🏭 and country 🌐 will be hit** (a score from 0 to 1).

This is the **"ripple effect"**: a storm at one port spreads to the industries that use it, then to the industries they supply, then to whole countries.

## 🗺️ Workflow chart

### 1. Big picture: from data to prediction

```mermaid
flowchart LR
    A["🌐 Team API<br/>GET /graph<br/>(live graph data)"]:::api
    B["📥 api_loader.py<br/>downloads and converts<br/>the graph"]:::code
    C["💾 graph_snapshot.json<br/>backup copy"]:::file
    D["🧠 atmograph_gnn.py<br/>trains the GNN"]:::train
    E["📦 atmograph_hetero_gnn.pt<br/>trained weights"]:::file
    F["⚙️ gnn_service.py<br/>loads weights + graph<br/>makes predictions"]:::code
    G["🚀 gnn_api.py<br/>FastAPI endpoints"]:::api
    H["👤 You / a website<br/>POST /gnn/predict"]:::user

    A --> B
    B -. "saves after each good download" .-> C
    C -. "used only if the API is down" .-> B
    B --> D
    D --> E
    B --> F
    E --> F
    F --> G
    H --> G
    G --> H

    classDef api fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    classDef code fill:#dcfce7,stroke:#16a34a,color:#14532d;
    classDef file fill:#fef9c3,stroke:#ca8a04,color:#713f12;
    classDef train fill:#fae8ff,stroke:#a21caf,color:#581c87;
    classDef user fill:#ffe4e6,stroke:#e11d48,color:#881337;
```

### 2. What happens when you send a request

```mermaid
sequenceDiagram
    autonumber
    participant U as 👤 You
    participant A as 🚀 gnn_api.py
    participant S as ⚙️ gnn_service.py
    participant M as 🧠 GNN model

    Note over A,S: At server start: the graph is downloaded once<br/>and the trained weights are loaded
    U->>A: POST /gnn/predict (event, severity, days, target)
    A->>A: check the input (severity 1-5, days 2-30)
    A->>S: predict(...)
    S->>M: build the scenario graph and run the model
    M-->>S: impact for every port, industry, country
    S-->>A: numbers rounded to 4 decimals
    A-->>U: JSON with impacts, top 5 industries and a flat nodes list
```

### 3. The ripple (how the impact spreads)

```mermaid
flowchart LR
    D["⚡ Disruption<br/>(storm, strike...)"]:::d --> R["🛣️ Route"]:::r
    D --> P["🚢 Port"]:::p
    R -- "passes half of its impact<br/>to its two end ports" --> P
    P -- "USES_PORT" --> I["🏭 Industry"]:::i
    I -- "SUPPLIES<br/>(supplier to buyer)" --> I2["🏭 Buyer industry"]:::i
    I --> C["🌐 Country"]:::c
    I2 --> C

    classDef d fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    classDef r fill:#e0e7ff,stroke:#4f46e5,color:#312e81;
    classDef p fill:#cffafe,stroke:#0891b2,color:#164e63;
    classDef i fill:#dcfce7,stroke:#16a34a,color:#14532d;
    classDef c fill:#fef3c7,stroke:#d97706,color:#78350f;
```

> 💡 The charts show on GitHub automatically. In VS Code, install the extension **"Markdown Preview Mermaid Support"** to see them.

---

## 🧩 How it works

1. **📥 Load the graph.** At startup, `api_loader.py` downloads the graph from the team API. It has 5 node types (Country, Industry, Port, ShippingRoute, Disruption) and these links: `HAS_INDUSTRY`, `SUPPLIES`, `USES_PORT`, `LOCATED_IN`, `FROM_PORT`, `TO_PORT`, `AFFECTS`. It is downloaded **once**, not for every request. (Every node and link type is explained in the next section.)
2. **🧠 The model.** A 5-layer graph neural network (hidden size 48). Five layers are used because the country-level ripple needs about 5 hops: disruption → route → port → industry → industry → country. Three output heads predict port, industry and country impact, clamped to 0..1.
3. **🎓 Training.** The model trains on 2,000 random scenarios (1 to 3 targets each), 40 epochs, and keeps the best epoch on a validation set.
4. **📏 Labels (the rule).** The live graph has **no impact scores**, so the training labels come from a rule, `simulate()` in `atmograph_gnn.py`:
   - bigger severity and longer duration mean a bigger hit
   - a port with high capacity loses a little less
   - a route hit passes half of its impact to its two end ports
   - port impact flows to industries, then spreads along supplier links (3 rounds, halved each time), then is averaged per country
5. **⚡ Prediction.** For every request, the model calculates fresh numbers from three things: the **trained weights**, the **graph in memory** and **your request**.

> ⚠️ **Honest note:** the numbers imitate the rule above. They are **not real-world outcomes**. The ranking of affected industries is more reliable than the exact values. The rule constants (severity scale, route share, supplier damping) are assumptions to agree with the team.

---

## 🔗 The graph: nodes and links

The team API describes the world as a **graph**: **nodes** are things, and **links** (also called relationships or edges) say how things are connected. The GNN passes information along these links, which is how the ripple spreads.

### 🟦 The 5 node types

| Node | Emoji | What it is | Data used |
|---|---|---|---|
| **Country** | 🌐 | A country | `country_id`, `region` |
| **Industry** | 🏭 | An industry inside a country, for example `CHN_AUTO` | `industry_id`, `industry_category` |
| **Port** | 🚢 | A seaport, for example `PORT_CHN_01` | `port_id`, `capacity_index` (0 to 100) |
| **ShippingRoute** | 🛣️ | A sea route between two ports | `route_id`, `transit_days`, `route_capacity_index` (0 to 100) |
| **Disruption** | ⚡ | An event such as a storm or strike | `disruption_id`, `event_type`, `severity`, `duration_days` |

### 🟩 The 7 link types

Think of each link as a short sentence that joins two things. The examples use real id names from the live graph to show the idea. Which exact pairs are linked is stored in the team's graph.

| Link | Reads like | What it refers to | Example |
|---|---|---|---|
| **`HAS_INDUSTRY`** | "Country **has** industry" | Which industries belong to which country. It lets the model average industry impacts into one score per country. | `CHN` → `CHN_AUTO` (China has an auto industry) |
| **`SUPPLIES`** | "Industry **sells to** industry" | Business dependence between industries. Direction: **supplier → buyer**. If the supplier is hit, the buyer suffers too. Extra value: `dependency_strength` (how much the buyer depends on it). | `CHN_SEMI` → `CHN_AUTO` (a chip industry supplying a car industry) |
| **`USES_PORT`** | "Industry **ships through** port" | Which port an industry uses to move its goods. This is the link that carries a port problem into industries. Extra value: `share` (how big a part of its shipping goes through that port). | `CHN_AUTO` ↔ `PORT_CHN_01` |
| **`LOCATED_IN`** | "Port **is in** country" | The country a port sits in. | `PORT_CHN_01` ↔ `CHN` |
| **`FROM_PORT`** | "Route **starts at** port" | The starting port of a shipping route. | `ROUTE_001` ↔ its first port |
| **`TO_PORT`** | "Route **ends at** port" | The destination port of a shipping route. With `FROM_PORT`, it gives a route its two end ports, which is how a route problem reaches ports. | `ROUTE_001` ↔ its last port |
| **`AFFECTS`** | "Disruption **hits** port or route" | What an event damages. These are the **targets** you send in `target_ids`. | `DISR_002` (a storm) → `PORT_CHN_01` |

Only `SUPPLIES` has a fixed direction (supplier → buyer). For the others, the loader works out the roles from the node types, so it doesn't matter which way the arrow points in the API. **Reverse links are added automatically**, so information can flow both ways.

### 🧭 Map of all links

```mermaid
flowchart LR
    Dis["⚡ Disruption"]:::d
    Rt["🛣️ ShippingRoute"]:::r
    Pt["🚢 Port"]:::p
    Ind["🏭 Industry"]:::i
    Ctry["🌐 Country"]:::c

    Dis -- "AFFECTS" --> Pt
    Dis -- "AFFECTS" --> Rt
    Rt -- "FROM_PORT" --> Pt
    Rt -- "TO_PORT" --> Pt
    Ind -- "USES_PORT" --> Pt
    Pt -- "LOCATED_IN" --> Ctry
    Ctry -- "HAS_INDUSTRY" --> Ind
    Ind -- "SUPPLIES (supplier to buyer)" --> Ind

    classDef d fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    classDef r fill:#e0e7ff,stroke:#4f46e5,color:#312e81;
    classDef p fill:#cffafe,stroke:#0891b2,color:#164e63;
    classDef i fill:#dcfce7,stroke:#16a34a,color:#14532d;
    classDef c fill:#fef3c7,stroke:#d97706,color:#78350f;
```

### 📖 Example: how the links carry a storm

A storm hits `PORT_CHN_01`:
1. `AFFECTS` marks that port as the target.
2. `USES_PORT` passes the impact to the industries that ship through it, such as `CHN_AUTO`.
3. `SUPPLIES` passes it on to the buyers of those industries, with less strength each round.
4. `HAS_INDUSTRY` groups the hit industries by country, so the country score (for example `CHN` 0.84) can be averaged.

If a **route** is hit instead, `FROM_PORT` and `TO_PORT` pass half of its impact to the route's two end ports, and then the same steps follow.

---

## 📁 Files

| File | What it does |
|---|---|
| `atmograph_gnn.py` | Defines the model, makes the training scenarios, **trains** and saves the weights |
| `api_loader.py` | Downloads the live graph from the team API and converts it for the GNN |
| `gnn_service.py` | Loads weights and graph, checks they match, makes predictions (`AtmoGraphPredictor`) |
| `gnn_api.py` | FastAPI app with all the web endpoints |
| `atmograph_hetero_gnn.pt` | The trained weights (**created by training**) |
| `graph_snapshot.json` | Backup copy of the last good graph (**created automatically**) |
| `requirements.txt` | Python packages |
| `.gitignore` | Files git should ignore |

```
AtmoGraph_abhi/
├── atmograph_gnn.py
├── api_loader.py
├── gnn_service.py
├── gnn_api.py
├── atmograph_hetero_gnn.pt      ← made by training
├── graph_snapshot.json          ← made automatically
├── requirements.txt
├── .gitignore
└── README.md
```

All file names must match exactly (no `(4)` suffixes from repeated downloads), because the code imports them by name.

---

## 🚀 Run it on your computer

**1. Install** (once, inside your virtual environment):
```
pip install -r requirements.txt
```

**2. Train** (only when the model code changes or the team's graph changes its structure):
```
python atmograph_gnn.py
```
Check the output:
- first line: `source: team API (/graph)` ✅
- last line: `saved atmograph_hetero_gnn.pt (trained on: team API (/graph))` ✅

The first run can take a minute while the team's free server wakes up. Messages like `attempt 1/4 failed` are normal if a later attempt works.

**3. Start the API:**
```
python -m uvicorn gnn_api:app --reload
```

**4. Open in your browser:**

| Address | What you get |
|---|---|
| http://127.0.0.1:8000/docs | Interactive page to try every endpoint |
| http://127.0.0.1:8000/health | Is it running, which data source, counts |
| http://127.0.0.1:8000/gnn/options | All valid event types, port ids and route ids |

### 📊 Example training result

The model beats both simple baselines by a large margin (MAE: lower is better; top5: higher is better):

| Model | Port MAE | Industry MAE | Country MAE | Top-5 score |
|---|---|---|---|---|
| Predict zero | 0.1452 | 0.1909 | 0.1909 | 0.10 |
| Per-node average | 0.1595 | 0.1961 | 0.1953 | 0.26 |
| **GNN (5-layer)** | **0.0074** | **0.0194** | **0.0126** | **0.84** |

The live graph has 5 countries, 50 industries, 5 ports, 8 routes and 10 disruptions.

---

## 🔌 Endpoints

### `GET /gnn/options`
Valid event types, port ids, route ids and allowed ranges. **Always check here instead of guessing names.**

### `POST /gnn/predict`
Request:
```json
{
  "event_type": "STORM",
  "severity": 5,
  "duration_days": 21,
  "target_ids": ["PORT_CHN_01"]
}
```

| Field | Rule |
|---|---|
| `event_type` | One of the values from `/gnn/options` |
| `severity` | 1 (mild) to 5 (severe) |
| `duration_days` | 2 to 30 (the range the model was trained on) |
| `target_ids` | One or more port or route ids. Both `PORT_CHN_01` and `Port:PORT_CHN_01` work |

Response (shortened):
```json
{
  "input": {"event_type": "STORM", "severity": 5, "duration_days": 21, "targets": ["PORT_CHN_01"]},
  "port_impact": {"PORT_CHN_01": 0.6712, "PORT_DEU_01": 0},
  "industry_impact": {"CHN_AUTO": 1, "CHN_SEMI": 0.9116},
  "country_impact": {"CHN": 0.8448, "DEU": 0.0163},
  "top_industries": [{"id": "CHN_AUTO", "impact": 1}, {"id": "CHN_SEMI", "impact": 0.9116}],
  "nodes": [{"id": "Port:PORT_CHN_01", "type": "Port", "impact": 0.6712}]
}
```
- `top_industries` holds the 5 most affected industries.
- `nodes` is one flat list for a node-graph frontend. Its ids use the same `Type:ID` form as the team's `/graph`, so each impact matches a node directly. Routes get no impact score, because the model predicts ports, industries and countries only.
- Errors return **HTTP 422** with a message listing what is allowed.

### `POST /gnn/reload`
Re-reads the team's graph **now**, without restarting. If the reload fails (API down, or new categories the weights don't know), the old graph keeps being used and the error is shown. If `RELOAD_TOKEN` is set, send it in the header `X-Reload-Token`.

### `GET /health`
```json
{
  "status": "ok",
  "data_source": "team API (/graph)",
  "graph_loaded_at": "2026-12-01T11:30:39+00:00",
  "counts": {"I": 50, "P": 5, "R": 8, "C": 5},
  "last_reload_error": null
}
```

---

## ☁️ Deploy on Render

Your own live address: **https://atmograph-gnn.onrender.com**

1. Push the project to GitHub (branch `abhi_`). Make sure `atmograph_hetero_gnn.pt` and `graph_snapshot.json` are included.
2. On render.com: **New + → Web Service** → connect the repo.
3. Fill in:

| Setting | Value |
|---|---|
| Branch | `abhi_` |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn gnn_api:app --host 0.0.0.0 --port $PORT` |
| Environment variable | `PYTHON_VERSION` = `3.14.7` |

4. Click **Create Web Service**, wait for the build, then open `/health` and `/docs` on your address.

📝 Good to know:
- 😴 The **free plan sleeps** when idle, so the first request after a break can take up to a minute.
- 🧠 Free Render has about 512 MB of memory. If the deploy runs out of memory, use a bigger instance.
- This is a **separate service** from the team's API. The team's service only provides the graph.

---

## ⚙️ Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `API_BASE` | `https://atmograph-ripple-effect.onrender.com` | Address of the team API that provides `/graph` |
| `API_SNAPSHOT` | `graph_snapshot.json` | Where the backup copy of the graph is saved |
| `GNN_WEIGHTS` | `atmograph_hetero_gnn.pt` | Weights file to save (training) or load (API) |
| `GRAPH_REFRESH_MINUTES` | `0` (off) | Re-read the team's graph automatically every N minutes |
| `RELOAD_TOKEN` | none | If set, `/gnn/reload` needs the header `X-Reload-Token` |
| `CORS_ORIGINS` | `*` (everyone) | Websites allowed to call the API from a browser, comma-separated |
| `PYTHON_VERSION` | (Render default) | Set on Render only |

---

## 🔄 When the team's data changes

| What changed | What to do |
|---|---|
| Values changed, same structure | Call `POST /gnn/reload` (or set `GRAPH_REFRESH_MINUTES`) |
| New industries, ports, regions, categories or event types | **Retrain** with `python atmograph_gnn.py`, then commit and push the new `.pt` |
| The team's `/graph` JSON format changed | Update `api_loader.py` |

The `.pt` file stores the layers, regions, categories and event types it was trained on. At startup, `gnn_service.py` compares them with the loaded graph and stops with a clear message if they differ.

---

## 🛠️ Common errors

| Error | Fix |
|---|---|
| `ModuleNotFoundError: numpy` (or torch, fastapi) | Activate your `.venv`, then run `pip install -r requirements.txt` |
| `ModuleNotFoundError: api_loader` / `atmograph_gnn` | The file is missing, or still has a download suffix like `(8)`. Rename it |
| `FileNotFoundError ... .pt` | Run `python atmograph_gnn.py` first |
| `The /graph data does not have the expected shape` | The team's graph is missing something. The message lists what. Fix the data or update `api_loader.py` |
| `ConnectionError: could not download ...` | The team's server is down or asleep and there is no `graph_snapshot.json`. Open the team's `/graph` in a browser, wait, and retry |
| `Weights/data mismatch` | The `.pt` was trained on a different graph. Run `python atmograph_gnn.py`, then restart the API |
| HTTP 422 on `/gnn/predict` | Check allowed values with `GET /gnn/options` |
| `favicon.ico 404` in the log | Harmless. Browsers ask for a tab icon and the API has none |
| Render deploy killed or out of memory | Use a bigger instance type |

---

# Ports and Disruptions

## Ports

  Port            Related information
  --------------- -----------------------
  `PORT_IND_01`   India (`IND`)
  `PORT_CHN_01`   China (`CHN`)
  `PORT_DEU_01`   Germany (`DEU`)
  `PORT_USA_01`   United States (`USA`)
  `PORT_JPN_01`   Japan (`JPN`)

## Disruptions

  -----------------------------------------------------------------------
  Disruption                          Related information
  ----------------------------------- -----------------------------------
  `PORT_STRIKE`                       A strike or labour action at a port
                                      that may interrupt loading,
                                      unloading, or other port
                                      operations.

  `FLOOD`                             Flooding that affects port
                                      facilities, access roads, storage
                                      areas, or nearby transport
                                      infrastructure.

  `EQUIPMENT_FAILURE`                 A breakdown or malfunction of port
                                      or cargo-handling equipment, such
                                      as cranes or loading systems.

  `PORT_STRIKE`                       A strike or labour action at a port
                                      that may interrupt loading,
                                      unloading, or other port
                                      operations.

  `FLOOD`                             Flooding that affects port
                                      facilities, access roads, storage
                                      areas, or nearby transport
                                      infrastructure.

  `EQUIPMENT_FAILURE`                 A breakdown or malfunction of port
                                      or cargo-handling equipment, such
                                      as cranes or loading systems.

  `STORM`                             Severe weather that may make port
                                      operations or vessel movements
                                      unsafe or delayed.

  `ROUTE_CLOSURE`                     A transport route is closed or
                                      blocked, preventing or delaying
                                      cargo movement.
  -----------------------------------------------------------------------
