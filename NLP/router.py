import traceback
from functools import lru_cache

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from NLP.disruption_parser import parse_disruption
from NLP.gnn_bridge import ScenarioNeedsClarification, build_scenario

router = APIRouter(tags=["NLP"])


class AnalyzeRequest(BaseModel):
    text: str = Field(
        ...,
        min_length=1,
        description="News article or disruption text",
    )


class PredictRequest(AnalyzeRequest):
    top_k: int = Field(10, ge=1, le=50, description="Number of industries to return")
    allow_proxy_events: bool = Field(
        True,
        description=(
            "Allow nearest-class approximations (for example FIRE or CYBERATTACK "
            "scored as EQUIPMENT_FAILURE). Approximations are flagged in warnings."
        ),
    )


@lru_cache(maxsize=1)
def get_resolver():
    """Load the NLP pipeline once and reuse it."""
    from NLP.entity_resolver import EntityResolver

    return EntityResolver()


@lru_cache(maxsize=1)
def get_engine():
    """Load the GNN inference engine once and reuse it."""
    from atmograph.inference import AtmoGraphInference

    return AtmoGraphInference()


def _log_error(title):
    print(f"\n========== {title} ==========")
    traceback.print_exc()
    print("================================\n")


def _resolver_or_503():
    try:
        return get_resolver()
    except Exception as error:
        _log_error("NLP RESOLVER ERROR")
        raise HTTPException(
            status_code=503,
            detail=(
                f"NLP entity resolver is unavailable: {error}. Check that the graph "
                "is reachable (or set ATMOGRAPH_GRAPH_SOURCE=csv) and that the spaCy "
                "model is installed: python -m spacy download en_core_web_sm"
            ),
        ) from error


def _engine_or_503():
    try:
        return get_engine()
    except Exception as error:
        _log_error("GNN ENGINE ERROR")
        raise HTTPException(
            status_code=503,
            detail=(
                f"GNN inference engine is unavailable: {error}. Install torch and "
                "torch-geometric, then run scripts/build_dataset.py and "
                "scripts/train_model.py to create data/artifacts/*.pt"
            ),
        ) from error


@router.post("/analyze")
def analyze_news(request: AnalyzeRequest):
    resolver = _resolver_or_503()
    try:
        result = resolver.analyze(request.text)
        result["disruption_extraction"] = parse_disruption(request.text)
        return result
    except Exception as error:
        _log_error("NLP ERROR")
        raise HTTPException(
            status_code=500,
            detail=f"NLP analysis failed: {error}",
        ) from error


@router.post("/disruptions/parse")
def parse_disruption_news(request: AnalyzeRequest):
    """Extract disruption signals without requiring a matching graph node."""
    try:
        return parse_disruption(request.text)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.post("/predict/natural-language")
def predict_from_text(request: PredictRequest):
    """Text -> graph entities -> scenario -> GNN impact prediction."""
    resolver = _resolver_or_503()
    engine = _engine_or_503()

    try:
        analysis = resolver.analyze(request.text)
    except Exception as error:
        _log_error("NLP ERROR")
        raise HTTPException(
            status_code=500, detail=f"NLP analysis failed: {error}"
        ) from error

    nlp_summary = {
        "entities": analysis["entities"],
        "other_entities": analysis["other_entities"],
        "geo": analysis["geo"],
        "graph_source": resolver.graph_source,
    }

    try:
        scenario = build_scenario(
            request.text,
            analysis,
            engine,
            allow_proxy_events=request.allow_proxy_events,
        )
    except ScenarioNeedsClarification as error:
        return {
            "success": False,
            "needs_clarification": True,
            "message": str(error),
            "extracted": error.extracted,
            "countries": [c["node_name"] for c in analysis["geo"]["countries"]],
            "nlp": nlp_summary,
        }
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    try:
        prediction = engine.predict(
            event_type=scenario["event_type"],
            target_type=scenario["target_type"],
            target_id=scenario["target_id"],
            severity=scenario["severity"],
            duration_days=scenario["duration_days"],
            top_k=request.top_k,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except Exception as error:
        _log_error("GNN PREDICTION ERROR")
        raise HTTPException(
            status_code=500, detail=f"GNN prediction failed: {error}"
        ) from error

    return {
        "success": True,
        "scenario": {k: v for k, v in scenario.items() if k != "extraction"},
        "extraction": scenario["extraction"],
        "prediction": prediction,
        "nlp": nlp_summary,
    }


@router.get("/nlp/status")
def nlp_status():
    """Diagnose the NLP -> GNN pipeline (what is loaded, and what is missing)."""
    status = {"resolver": {"ready": False}, "engine": {"ready": False}}

    try:
        resolver = get_resolver()
        from NLP.entity_dictionary import SPACY_MODEL, build_nlp

        status["resolver"] = {
            "ready": True,
            "graph_source": resolver.graph_source,
            "spacy_model": SPACY_MODEL if build_nlp.has_model else "MISSING (blank fallback)",
            "entity_counts": {k: len(v) for k, v in resolver.entities.items()},
        }
    except Exception as error:
        status["resolver"]["error"] = str(error)

    try:
        engine = get_engine()
        status["engine"] = {
            "ready": True,
            "supported_event_types": list(engine.event_categories),
            "ports": len(engine.port_ids),
            "routes": len(engine.route_ids),
            "device": str(engine.device),
        }
    except Exception as error:
        status["engine"]["error"] = str(error)

    return status
