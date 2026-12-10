# Disruption and global-data upgrade

## What changed
- Added `POST /disruptions/parse`, a graph-independent disruption extraction endpoint.
- Existing `POST /analyze` keeps its entity-resolution output and now also returns `disruption_extraction`.
- Added event families for factory/plant shutdown, cyberattack, fire/explosion, earthquake, flood, storm, labor disruption, port congestion, route closure, equipment failure, raw-material shortage, trade restrictions and transport disruption.
- Missing duration and severity remain explicitly unknown; no invented default is inserted.
- Graph entity dictionary now uses `ATMOGRAPH_GRAPH_API_URL` (defaults to the local API) and can add aliases stored in each graph node's `aliases` property.
- Added validated, source-attributed global CSV intake and a Neo4j upsert command. Industry disruptions can now be linked to `Industry` nodes.

## Important model boundary
The parser is a transparent rule-based baseline, not a trained open-world model. A detected event category is not automatically supported by the existing GNN. The bundled checkpoint was trained on synthetic scenarios and its prediction head estimates industry impact; it has not been retrained or validated on global real-world disruptions. Do not present its output as a real-world validated forecast.

The global intake command requires normalized source-backed CSVs. This ZIP does not contain OECD ICIO, UN Comtrade or World Port Index raw datasets, nor does it contain observed disruption outcome labels. The importer therefore does not invent those data. Real data must be downloaded under the applicable provider terms and transformed to the documented canonical schema, with mappings and provenance retained.

## Run
```powershell
# Use the existing virtual environment.
pip install -r requirements.txt

# Test event extraction without Neo4j.
python -m pytest tests/test_disruption_parser.py -q

# Start existing FastAPI app.
uvicorn backend.main:app --reload

# Open http://127.0.0.1:8000/docs
# Try POST /disruptions/parse or POST /analyze

# After placing normalized real data CSVs in data/raw/global:
python scripts/import_global_data.py --source-name OECD_ICIO_UN_COMTRADE_WPI
python scripts/load_global_neo4j.py
```

The import step is separate from the synthetic graph/model artifacts. It does not delete existing Neo4j nodes; it uses MERGE/upsert behavior. Review the target database before mixing source datasets into an existing graph.
