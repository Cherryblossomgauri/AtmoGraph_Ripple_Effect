"""Validate and load the synthetic CSV graph into Neo4j."""
import os
from pathlib import Path
from dotenv import load_dotenv
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))
from atmograph.graph import GraphBuilder
from scripts.validate_data import validate
import pandas as pd

FILES = ("countries", "industries", "transactions", "ports", "shipping_routes", "industry_port_links", "disruptions")

def main():
    load_dotenv(ROOT / ".env")
    errors = validate()
    if errors:
        raise SystemExit("Validation failed:\n" + "\n".join(errors))
    credentials = [os.getenv(k) for k in ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD")]
    if not all(credentials):
        raise SystemExit("Set NEO4J_URI, NEO4J_USERNAME and NEO4J_PASSWORD in .env")
    data_dir = ROOT / "data" / "synthetic"
    tables = {name: pd.read_csv(data_dir / f"{name}.csv") for name in FILES}
    db = GraphBuilder(*credentials, database=os.getenv("NEO4J_DATABASE", "neo4j"))
    try:
        db.build(tables)
    finally:
        db.close()
    print("Neo4j graph loading completed.")

if __name__ == "__main__":
    main()
