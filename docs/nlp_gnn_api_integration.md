# NLP → GNN API integration

News scraping and the news-to-NER ingestion workflow are intentionally out of scope. The graph-backed spaCy entity resolver is reused by the API.

## Flow

`POST /predict/natural-language` → `EntityResolver.analyze()` → `gnn_bridge.build_scenario()` → `AtmoGraphInference.predict()`

1. **Resolve entities** against the graph. Names and aliases (`NLP/aliases.py`, plus derived names such as "China Port" and "Port of China") are matched with spaCy.
2. **Pick the event class** by scoring evidence for each of the five trained classes. A cause cue ("storm caused…", "after the typhoon") outranks a consequence ("…caused flooding"). Military strikes and idioms are masked.
3. **Pick exactly one target.** An explicit port or route entity wins. Otherwise the target is inferred from country mentions only when exactly one graph node fits: "China's port" → the one port in China; "the route between India and China" → the one route that touches both.
4. **Extract severity and duration** (`NLP/text_utils.py`). Anything not in the text is defaulted and reported.
5. **Predict** with the GNN.

## Endpoint contract

Request:

```json
{
  "text": "Dockworkers walked out at China's port for a week.",
  "top_k": 10,
  "allow_proxy_events": true
}
```

Responses:

| Status | Meaning |
|---|---|
| 200, `success: true` | `scenario`, `extraction`, `prediction`, `nlp` |
| 200, `success: false`, `needs_clarification: true` | No scoreable cause (`unspecified`, `unrecognized`, or `unsupported_by_model`). Nothing is sent to the GNN. |
| 422 | The target is missing, ambiguous, outside the graph, or the GNN rejected a value. |
| 503 | Resolver or GNN engine could not load; the message names the missing piece. |

`extraction` fields: `event_source` (`text_pattern`, `parser_proxy`, `parser_equivalent`), `event_evidence`, `secondary_events`, `severity_source` (`explicit_numeric`, `explicit_category`, `textual_<word>`, `default_assumption`), `duration_source`, `target_resolution` (`explicit_entity` or `inferred_from_country`) and `warnings`.

### Event mapping

The parser knows 14 event families; the GNN was trained on five. `FLOOD`, `STORM`, `LABOR_DISRUPTION` (→ `PORT_STRIKE`), `ROUTE_CLOSURE` and `EQUIPMENT_FAILURE` map directly. `FIRE`, `CYBERATTACK` and `EARTHQUAKE` are approximated as `EQUIPMENT_FAILURE` and flagged as a warning (disable with `allow_proxy_events=false`). `PORT_CONGESTION`, `TRADE_RESTRICTION`, `RAW_MATERIAL_SHORTAGE`, `FACTORY_SHUTDOWN` and `TRANSPORT_DISRUPTION` cannot be scored without retraining and return `needs_clarification`. The mapping lives in `GNN_EVENT_MAP` in `NLP/disruption_parser.py`.

## Runtime configuration

| Variable | Default | Purpose |
|---|---|---|
| `ATMOGRAPH_GRAPH_SOURCE` | `auto` | `auto` = running API's `/graph`, then local CSV; `api`; `csv` |
| `ATMOGRAPH_GRAPH_API_URL` | `http://127.0.0.1:$PORT/graph` | Override where `/graph` is fetched from |
| `ATMOGRAPH_SPACY_MODEL` | `en_core_web_sm` | spaCy model name |

## Diagnostics

`GET /nlp/status` reports the graph source, spaCy model, entity counts, supported event types and the exact load error for the resolver or GNN engine.

## Existing teammate news pipeline

The scraper/news-to-NER module can call the same bridge/API after producing text or an agreed structured scenario. Do not add scraping code to this backend integration.
