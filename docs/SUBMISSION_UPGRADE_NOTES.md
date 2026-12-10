# AtmoGraph upgrade package — submission notes

## Implemented in this package
1. A graph-independent disruption parser with explicit `UNKNOWN` output and evidence spans.
2. `POST /disruptions/parse`; existing `POST /analyze` is retained and now includes `disruption_extraction`.
3. Graph-derived entity aliases are used during NLP matching; graph URL is configurable through `ATMOGRAPH_GRAPH_API_URL`.
4. Graph ingestion accepts disruption targets of type `PORT`, `SHIPPING_ROUTE`, and `INDUSTRY`.
5. A validated normalized-CSV intake pipeline stages global source-backed entities/relationships, writes a provenance manifest, and supports Neo4j upserts.
6. Tests cover event extraction and the source-data import contract.

## Verified
- Modified Python modules compile.
- Focused tests: `6 passed`.
- The tests do not require a live Neo4j instance.

## Not claimed / remaining before a real-world prediction submission
- The package does not include OECD ICIO, UN Comtrade, or World Port Index source downloads. The importer expects those datasets to be mapped into the documented canonical CSV schema.
- Mapping these sources is a data-engineering task: their identifiers and data grains differ. Do not infer port-industry links or routes without a defensible source.
- The existing GNN checkpoint remains synthetic-trained. It has not been retrained or validated against historical real-world disruption outcomes.
- The parser is a transparent rule-based baseline, not a trained transformer or open-world event classifier.
- A successful local parser test does not prove Neo4j, the deployed API, the frontend, or checkpoint inference works end-to-end.

## Run locally
```powershell
# Activate your existing virtual environment first.
python -m pytest tests/test_disruption_parser.py tests/test_global_data_import.py -q
uvicorn backend.main:app --reload
```

Open `http://127.0.0.1:8000/docs` and test `POST /disruptions/parse`.

To load real graph data, place the normalized CSVs in `data/raw/global/`, then run the two commands in `data/global/README.md`. Back up the target Neo4j database before importing.
