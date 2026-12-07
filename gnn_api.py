"""
gnn_api.py - API-only FastAPI service for the AtmoGraph GNN (no dashboard).

Needs, in the same folder: atmograph_gnn.py, atmograph_hetero_gnn.pt, gnn_service.py, api_loader.py
(the graph is downloaded live from the team API at startup, so no CSV files are needed).

Run alone:
    python -m uvicorn gnn_api:app --reload
    open http://127.0.0.1:8000/docs

Run on Render (start command):
    uvicorn gnn_api:app --host 0.0.0.0 --port $PORT

Following changes in the team's API (USE_API=1):
    POST /gnn/reload                    re-read the graph now (swaps the model data in, no restart)
    GRAPH_REFRESH_MINUTES=30            optional: re-read automatically every 30 minutes (0 = off, default)
    RELOAD_TOKEN=secret                 optional: /gnn/reload then needs the header  X-Reload-Token: secret
A reload that fails (API down, new categories the weights do not know) keeps the old data and reports why.

Plug into the team's FastAPI app instead of running separately:
    from gnn_api import router as gnn_router, preload, start_auto_refresh
    app.include_router(gnn_router)
    # and call preload() (and start_auto_refresh()) once in the team's startup/lifespan
"""
import os
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, FastAPI, Header, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import gnn_service
from gnn_service import AtmoGraphPredictor

# The model was trained on durations of 2 to 30 days (DUR_MAX in atmograph_gnn.py).
DUR_MIN, DUR_MAX = 2, 30
REFRESH_MINUTES = float(os.getenv("GRAPH_REFRESH_MINUTES", "0"))
RELOAD_TOKEN = os.getenv("RELOAD_TOKEN", "")

_lock = threading.Lock()
_state = {"predictor": None, "loaded_at": None, "last_error": None}


def get_predictor() -> AtmoGraphPredictor:
    """The loaded model + graph. The first call loads it; later calls just return it (never blocks)."""
    if _state["predictor"] is None:
        with _lock:
            if _state["predictor"] is None:
                _state["predictor"] = AtmoGraphPredictor()  # first load: errors are shown, not hidden
                _state["loaded_at"] = time.time()
    return _state["predictor"]


def preload():
    get_predictor()


def reload_graph() -> AtmoGraphPredictor:
    """Re-read the graph (from the team API when USE_API=1) and swap it in.
    If anything fails, the old data stays in use and the error is remembered."""
    with _lock:
        try:
            new = AtmoGraphPredictor()
        except Exception as e:
            _state["last_error"] = f"{type(e).__name__}: {e}"
            raise
        _state.update(predictor=new, loaded_at=time.time(), last_error=None)
        return new


def _refresher():
    """Background loop: every GRAPH_REFRESH_MINUTES, re-read the graph and swap it in.
    If a reload fails, the old graph stays in use and the error is printed."""
    while True:
        time.sleep(REFRESH_MINUTES * 60)
        try:
            reload_graph()
            print("[gnn_api] graph reloaded")
        except Exception as e:
            print(f"[gnn_api] reload failed, keeping the old graph: {e}")


def start_auto_refresh():
    if REFRESH_MINUTES > 0:
        threading.Thread(target=_refresher, daemon=True).start()


def _source() -> str:
    g = gnn_service.g
    return "team API (/graph)" if getattr(g, "USE_API", False) else ("Neo4j" if g.USE_NEO4J else "CSV files")


class PredictRequest(BaseModel):
    event_type: str = Field(..., examples=["PORT_STRIKE"], description="One of the values from GET /gnn/options")
    severity: int = Field(..., ge=1, le=5, description="1 (mild) to 5 (severe)")
    duration_days: int = Field(..., ge=DUR_MIN, le=DUR_MAX, description="Days the disruption lasts (2 to 30)")
    target_ids: List[str] = Field(..., min_length=1, examples=[["PORT_IND_01"]],
                                  description="Port ids and/or route ids hit by the disruption, e.g. PORT_IND_01 or "
                                              "Port:PORT_IND_01, ROUTE_001")


router = APIRouter(prefix="/gnn", tags=["GNN"])


@router.get("/options")
def options():
    """Valid inputs: event types, port ids, route ids and allowed ranges."""
    p = get_predictor()
    return {
        "event_types": p.S["etypes"],
        "ports": list(p.S["ids"]["port"].keys()),
        "routes": list(p.S["ids"]["route"].keys()),
        "severity_range": [1, 5],
        "duration_days_range": [DUR_MIN, DUR_MAX],
    }


@router.post("/predict")
def predict(req: PredictRequest):
    """One disruption in, predicted impact (0..1) on every port, industry and country out."""
    # Accept both "PORT_IND_01" and the graph's own form "Port:PORT_IND_01".
    target_ids = [t.split(":", 1)[-1].strip() for t in req.target_ids]
    try:
        out = get_predictor().predict(req.event_type, req.severity, req.duration_days, target_ids)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    top = sorted(out["industry_impact"].items(), key=lambda kv: kv[1], reverse=True)[:5]
    out["top_industries"] = [{"id": k, "impact": v} for k, v in top]
    # One flat list for the node-graph frontend. The ids use the same "Type:ID" form as GET /graph
    # (e.g. "Industry:IND_AGRI"), so each impact can be matched to a node directly.
    # Routes get no impact: the model predicts ports, industries and countries only.
    out["nodes"] = [{"id": f"{label}:{k}", "type": label, "impact": v}
                    for label, key in (("Port", "port_impact"), ("Industry", "industry_impact"),
                                       ("Country", "country_impact"))
                    for k, v in out[key].items()]
    return out


@router.post("/reload")
def reload(x_reload_token: Optional[str] = Header(default=None)):
    """Re-read the graph now, so changes in the team's API show up without restarting."""
    if RELOAD_TOKEN and x_reload_token != RELOAD_TOKEN:
        raise HTTPException(status_code=403, detail="missing or wrong X-Reload-Token header")
    try:
        p = reload_graph()
    except Exception as e:
        # The old graph is still being served. Typical causes: API unreachable, or the data now has
        # categories / event types the saved weights have not seen (then retrain: python atmograph_gnn.py).
        raise HTTPException(status_code=409, detail=f"reload failed, still using the previous graph: {e}")
    return {"status": "reloaded", "source": _source(), "counts": p.S["n"], "event_types": p.S["etypes"]}


@asynccontextmanager
async def lifespan(app: FastAPI):
    preload()
    start_auto_refresh()
    yield


app = FastAPI(title="AtmoGraph GNN API", lifespan=lifespan)

# CORS lives on the app, not the router. Set CORS_ORIGINS="https://my-frontend.com,https://other.com"
# to restrict who may call this API from a browser. The default "*" allows everyone.
_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST"], allow_headers=["*"])

app.include_router(router)


@app.get("/health")
def health():
    p, t = _state["predictor"], _state["loaded_at"]
    return {
        "status": "ok" if p is not None else "loading",
        "data_source": _source(),
        "graph_loaded_at": datetime.fromtimestamp(t, timezone.utc).isoformat() if t else None,
        "counts": p.S["n"] if p is not None else None,
        "last_reload_error": _state["last_error"],
    }


@app.get("/", include_in_schema=False)
def root():
    return {"service": "AtmoGraph GNN API", "docs": "/docs",
            "endpoints": ["/gnn/options", "/gnn/predict", "/gnn/reload", "/health"]}

from fastapi import Response

# Browsers request /favicon.ico automatically. Returning 204 (no content) avoids 404 noise in the logs.
@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)
