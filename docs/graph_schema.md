# Neo4j Graph Schema

**Nodes:** `Country`, `Industry`, `Port`, `ShippingRoute`, `Disruption`.

**Relationships:**
- `Country -HAS_INDUSTRY-> Industry`
- `Industry -SUPPLIES-> Industry` (supplier to buyer)
- `Port -LOCATED_IN-> Country`
- `Industry -USES_PORT-> Port`
- `Port -FROM_PORT-> ShippingRoute -TO_PORT-> Port`
- `Disruption -AFFECTS-> Port or ShippingRoute`

The canonical relationship list is defined in `src/atmograph/graph.py`. Stable business IDs and `MERGE` are used by the loader.
