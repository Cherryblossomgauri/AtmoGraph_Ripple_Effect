"""
gnn_api.py - API-only FastAPI service for the AtmoGraph GNN (no dashboard).

Needs, in the same folder: atmograph_gnn.py, atmograph_hetero_gnn.pt, gnn_service.py, data/synthetic/

Run alone:
    python -m uvicorn gnn_api:app --reload
    open http://127.0.0.1:8000/docs

Run on Render (start command):
    uvicorn gnn_api:app --host 0.0.0.0 --port $PORT

Plug into the team's FastAPI app instead of running separately:
    from gnn_api import router as gnn_router, preload
    app.include_router(gnn_router)
    # and call preload() once in the team's startup/lifespan
"""
import os
from contextlib import asynccontextmanager
from functools import lru_cache
from typing import List

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from gnn_service import AtmoGraphPredictor

# The model was trained on durations of 2 to 30 days (DUR_MAX in atmograph_gnn.py).
DUR_MIN, DUR_MAX = 2, 30


# Loads the model once, on first use, and reuses it for every later request.
@lru_cache(maxsize=1)
def get_predictor() -> AtmoGraphPredictor:
    return AtmoGraphPredictor()


# Call at server start so the first request is not slow.
def preload():
    get_predictor()


class PredictRequest(BaseModel):
    event_type: str = Field(..., examples=["PORT_STRIKE"], description="One of the values from GET /gnn/options")
    severity: int = Field(..., ge=1, le=5, description="1 (mild) to 5 (severe)")
    duration_days: int = Field(..., ge=DUR_MIN, le=DUR_MAX, description="Days the disruption lasts (2 to 30)")
    target_ids: List[str] = Field(..., min_length=1, examples=[["P1"]],
                                  description="Port ids (P..) and/or route ids (R..) hit by the disruption")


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
    try:
        out = get_predictor().predict(req.event_type, req.severity, req.duration_days, req.target_ids)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    top = sorted(out["industry_impact"].items(), key=lambda kv: kv[1], reverse=True)[:5]
    out["top_industries"] = [{"id": k, "impact": v} for k, v in top]
    return out


@asynccontextmanager
async def lifespan(app: FastAPI):
    preload()
    yield


app = FastAPI(title="AtmoGraph GNN API", lifespan=lifespan)

# CORS lives on the app, not the router. Set CORS_ORIGINS="https://my-frontend.com,https://other.com"
# to restrict who may call this API from a browser. The default "*" allows everyone.
_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST"], allow_headers=["*"])

app.include_router(router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/", include_in_schema=False)
def root():
    return {"service": "AtmoGraph GNN API", "docs": "/docs", "endpoints": ["/gnn/options", "/gnn/predict", "/health"]}
