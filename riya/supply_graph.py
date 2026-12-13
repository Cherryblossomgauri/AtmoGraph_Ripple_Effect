import json
import pandas as pd

shipments = pd.read_csv("shipments.csv", encoding="utf-8")
shipments["supplier"] = shipments["supplier"].str.strip()
shipments["destination"] = shipments["destination"].str.strip()

# Every country or company becomes a node. Risk starts at 0.
names = sorted(set(shipments["supplier"]) | set(shipments["destination"]))
nodes = [{"id": name, "risk": 0.0} for name in names]

# Each route becomes one link. Repeated routes are added together.
routes = shipments.groupby(["supplier", "destination"], as_index=False)["quantity"].sum()
links = [
    {"source": r.supplier, "target": r.destination, "weight": int(r.quantity)}
    for r in routes.itertuples()
]

with open("graph.json", "w", encoding="utf-8") as f:
    json.dump({"nodes": nodes, "links": links}, f, indent=2, ensure_ascii=False)

print(f"{len(nodes)} nodes and {len(links)} links written to graph.json")