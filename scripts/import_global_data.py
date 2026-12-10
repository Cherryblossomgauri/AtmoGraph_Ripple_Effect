"""Validate and stage source-backed global datasets for AtmoGraph.

This importer intentionally accepts normalized CSVs. It does not fabricate missing
trade edges, port capacity, routes, or disruption outcomes from entity names.
"""
from __future__ import annotations
import argparse
from pathlib import Path
import shutil
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_INPUT = ROOT / "data" / "raw" / "global"
DEFAULT_OUTPUT = ROOT / "data" / "global"

REQUIRED = {
    "countries.csv": ["country_id", "country_name", "region"],
    "industries.csv": ["industry_id", "industry_name", "country_id", "industry_category"],
    "transactions.csv": ["transaction_id", "supplier_industry_id", "buyer_industry_id",
                         "transaction_value_usd", "dependency_strength", "product_category",
                         "reference_year"],
    "ports.csv": ["port_id", "port_name", "country_id", "capacity_index"],
    "shipping_routes.csv": ["route_id", "source_port_id", "destination_port_id",
                            "transit_days", "route_capacity_index"],
    "industry_port_links.csv": ["link_id", "industry_id", "port_id", "usage_type", "share"],
}
OPTIONAL = {"disruptions.csv": ["disruption_id", "event_type", "target_type",
                                 "target_id", "severity", "start_date", "duration_days"]}

def _read(path: Path, required: list[str]) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(f"Required source file missing: {path}")
    frame = pd.read_csv(path)
    missing = sorted(set(required) - set(frame.columns))
    if missing:
        raise ValueError(f"{path.name} is missing columns: {missing}")
    if frame.empty:
        raise ValueError(f"{path.name} contains no records")
    return frame

def validate(tables: dict[str, pd.DataFrame]) -> None:
    def ids(name, col):
        values = tables[name][col].astype(str).str.strip()
        if values.eq("").any() or values.duplicated().any():
            raise ValueError(f"{name}.{col} contains blank or duplicate IDs")
        return set(values)
    countries = ids("countries.csv", "country_id")
    industries = ids("industries.csv", "industry_id")
    ports = ids("ports.csv", "port_id")
    routes = ids("shipping_routes.csv", "route_id")
    ids("transactions.csv", "transaction_id")
    ids("industry_port_links.csv", "link_id")
    if not set(tables["industries.csv"].country_id.astype(str)).issubset(countries):
        raise ValueError("industries.csv references an unknown country_id")
    if not set(tables["ports.csv"].country_id.astype(str)).issubset(countries):
        raise ValueError("ports.csv references an unknown country_id")
    tx = tables["transactions.csv"]
    if not set(tx.supplier_industry_id.astype(str)).issubset(industries) or not set(tx.buyer_industry_id.astype(str)).issubset(industries):
        raise ValueError("transactions.csv references an unknown industry_id")
    links = tables["industry_port_links.csv"]
    if not set(links.industry_id.astype(str)).issubset(industries) or not set(links.port_id.astype(str)).issubset(ports):
        raise ValueError("industry_port_links.csv contains an unknown endpoint")
    routes_df = tables["shipping_routes.csv"]
    if not set(routes_df.source_port_id.astype(str)).issubset(ports) or not set(routes_df.destination_port_id.astype(str)).issubset(ports):
        raise ValueError("shipping_routes.csv contains an unknown port")
    for name, frame, cols in (
        ("transactions.csv", tx, ["transaction_value_usd", "dependency_strength"]),
        ("ports.csv", tables["ports.csv"], ["capacity_index"]),
        ("shipping_routes.csv", routes_df, ["transit_days", "route_capacity_index"]),
        ("industry_port_links.csv", links, ["share"]),
    ):
        for col in cols:
            frame[col] = pd.to_numeric(frame[col], errors="raise")
            if not frame[col].map(lambda x: pd.notna(x) and abs(float(x)) != float("inf")).all():
                raise ValueError(f"{name}.{col} contains non-finite values")
    if ((tx.transaction_value_usd < 0).any() or
        (~tx.dependency_strength.between(0, 1)).any() or
        (routes_df.transit_days <= 0).any() or
        (~links.share.between(0, 1)).any()):
        raise ValueError("One or more numeric values are outside valid ranges")
    if "disruptions.csv" in tables:
        d = tables["disruptions.csv"]
        valid = (
            ((d.target_type == "PORT") & d.target_id.astype(str).isin(ports)) |
            ((d.target_type == "SHIPPING_ROUTE") & d.target_id.astype(str).isin(routes)) |
            ((d.target_type == "INDUSTRY") & d.target_id.astype(str).isin(industries))
        )
        if not valid.all():
            raise ValueError("disruptions.csv has an unsupported target or unknown target_id")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--source-name", default="user_supplied_global_dataset")
    args = parser.parse_args()
    tables = {}
    for filename, columns in REQUIRED.items():
        tables[filename] = _read(args.input / filename, columns)
    optional = args.input / "disruptions.csv"
    if optional.exists():
        tables["disruptions.csv"] = _read(optional, OPTIONAL["disruptions.csv"])
    validate(tables)
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = {"source_name": args.source_name, "records": {}, "synthetic": False}
    for filename, frame in tables.items():
        frame = frame.copy()
        frame["source_name"] = args.source_name
        frame["is_synthetic"] = False
        if "source_record_id" not in frame.columns:
            key = next((c for c in ("country_id","industry_id","port_id","route_id","transaction_id","link_id","disruption_id") if c in frame.columns), None)
            if key:
                frame["source_record_id"] = frame[key].astype(str)
        frame.to_csv(args.output / filename, index=False)
        manifest["records"][filename] = len(frame)
    import json
    (args.output / "source_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Validated and staged {len(tables)} source tables in {args.output}")
    for filename, count in manifest["records"].items():
        print(f"  {filename}: {count:,} rows")
    print("No synthetic records or disruption labels were generated.")

if __name__ == "__main__":
    main()
