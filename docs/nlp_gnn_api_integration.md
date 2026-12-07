# NLP → GNN API integration

News scraping and the news-to-NER ingestion workflow are intentionally out of scope. The existing graph-backed spaCy entity resolver is reused by the API.

## Flow

`POST /predict/natural-language` → existing `EntityResolver.analyze()` → resolve exactly one graph port/route → extract event type/severity/duration → `AtmoGraphInference.predict()`.

## Endpoint contract

Request:

```json
{
  "text": "A severe equipment failure at Synthetic China Port is expected to last 10 days.",
  "top_k": 10
}
```

The resolver must match a port or shipping-route entity in the Neo4j graph. The resolved API node IDs have the form `Port:PORT_CHN_01`; the bridge strips the label prefix and verifies the raw ID exists in the GNN checkpoint.

Supported GNN event types are read from the checkpoint. The bridge currently recognizes `EQUIPMENT_FAILURE`, `FLOOD`, `PORT_STRIKE`, `ROUTE_CLOSURE`, and `STORM` using text patterns. If severity or duration is omitted, explicit defaults are used (3/5 and 7 days); the response reports whether values were extracted or defaulted.

If zero or multiple graph targets are resolved, the endpoint returns HTTP 422 rather than guessing. A single target is required for one prediction request.

## Existing teammate news pipeline

The scraper/news-to-NER module can later call the same GNN bridge/API after producing text or an agreed structured scenario. Do not add scraping code to this backend integration. If the teammate has already extracted entities, adapt them to the resolver result shape or add a small adapter; do not duplicate scraping.

## Runtime configuration

`ATMOGRAPH_GRAPH_API_URL` points to the existing `/graph` endpoint. Local default is `http://127.0.0.1:8000/graph` (or the current `PORT` environment value). Set this variable explicitly in hosting environments if necessary.

## Run

```powershell
uvicorn backend.main:app --reload
```

Open `http://127.0.0.1:8000/docs`.


### Generic news language and clarification

The natural-language endpoint accepts ordinary news phrasing rather than requiring model enum labels. The bridge recognizes broader evidence-backed wording for equipment failures, floods, port strikes, route closures, and storms. If a report only says “port disruption”, “port congestion”, or another generic disruption without identifying its cause, the API returns `success: false` and `needs_clarification: true` with extracted country mentions where available. It does not guess a cause or send an unsupported class to the GNN. The current checkpoint is trained on five event classes only; genuinely unspecified incidents need a separately trained general-disruption class before they can be scored.
