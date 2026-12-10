"""Load normalized, source-attributed global CSVs into the existing Neo4j graph."""
from pathlib import Path
import os, sys
import pandas as pd
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from atmograph.graph import GraphBuilder

def main():
    load_dotenv(ROOT / ".env")
    data_dir = ROOT / "data" / "global"
    required = ("countries", "industries", "transactions", "ports",
                "shipping_routes", "industry_port_links")
    tables = {}
    for name in required:
        path = data_dir / f"{name}.csv"
        if not path.exists():
            raise SystemExit(f"Missing {path}. Run scripts/import_global_data.py first.")
        tables[name] = pd.read_csv(path)
    disruption_path = data_dir / "disruptions.csv"
    tables["disruptions"] = (
        pd.read_csv(disruption_path) if disruption_path.exists()
        else pd.DataFrame(columns=["disruption_id","event_type","target_type","target_id",
                                   "severity","start_date","duration_days","is_synthetic"])
    )
    credentials = [os.getenv(k) for k in ("NEO4J_URI","NEO4J_USERNAME","NEO4J_PASSWORD")]
    if not all(credentials):
        raise SystemExit("Set NEO4J_URI, NEO4J_USERNAME and NEO4J_PASSWORD in .env")
    db = GraphBuilder(*credentials, database=os.getenv("NEO4J_DATABASE","neo4j"))
    try:
        db.build(tables)
    finally:
        db.close()
    print("Global source-backed graph upsert completed. Existing nodes are MERGEd, not wholesale deleted.")

if __name__ == "__main__":
    main()
