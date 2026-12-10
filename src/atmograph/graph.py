"""Neo4j graph schema and CSV-to-Neo4j loader."""

from neo4j import GraphDatabase

NODE_LABELS = ["Country", "Industry", "Port", "ShippingRoute", "Disruption"]
RELATIONSHIPS = ["HAS_INDUSTRY", "SUPPLIES", "LOCATED_IN", "FROM_PORT", "TO_PORT", "USES_PORT", "AFFECTS"]


class GraphBuilder:
    def __init__(self, uri, username, password, database="neo4j"):
        self.driver = GraphDatabase.driver(uri, auth=(username, password))
        self.database = database

    def close(self):
        self.driver.close()

    def _run(self, query, rows):
        if not rows:
            return
        with self.driver.session(database=self.database) as session:
            session.execute_write(lambda tx: tx.run(query, rows=rows).consume())

    def build(self, tables):
        """Upsert all graph entities. Run scripts/validate_data.py first."""
        self._run("""UNWIND $rows AS row
            MERGE (c:Country {country_id: row.country_id})
            SET c.country_name=row.country_name, c.region=row.region,
                c.source_name=row.source_name, c.source_record_id=row.source_record_id,
                c.is_synthetic=coalesce(row.is_synthetic, true)""", tables["countries"].to_dict("records"))
        self._run("""UNWIND $rows AS row
            MATCH (c:Country {country_id: row.country_id})
            MERGE (i:Industry {industry_id: row.industry_id})
            SET i.industry_name=row.industry_name, i.industry_category=row.industry_category,
                i.source_name=row.source_name, i.source_record_id=row.source_record_id,
                i.is_synthetic=coalesce(row.is_synthetic, true)
            MERGE (c)-[:HAS_INDUSTRY]->(i)""", tables["industries"].to_dict("records"))
        self._run("""UNWIND $rows AS row
            MATCH (s:Industry {industry_id: row.supplier_industry_id})
            MATCH (b:Industry {industry_id: row.buyer_industry_id})
            MERGE (s)-[r:SUPPLIES {transaction_id: row.transaction_id}]->(b)
            SET r.transaction_value_usd=toFloat(row.transaction_value_usd),
                r.dependency_strength=toFloat(row.dependency_strength),
                r.product_category=row.product_category, r.reference_year=toInteger(row.reference_year),
                r.is_synthetic=coalesce(row.is_synthetic, true), r.source_name=row.source_name, r.source_record_id=row.source_record_id""", tables["transactions"].to_dict("records"))
        self._run("""UNWIND $rows AS row
            MATCH (c:Country {country_id: row.country_id})
            MERGE (p:Port {port_id: row.port_id})
            SET p.port_name=row.port_name, p.capacity_index=toFloat(row.capacity_index), p.is_synthetic=coalesce(row.is_synthetic, true), p.source_name=row.source_name, p.source_record_id=row.source_record_id
            MERGE (p)-[:LOCATED_IN]->(c)""", tables["ports"].to_dict("records"))
        self._run("""UNWIND $rows AS row
            MATCH (a:Port {port_id: row.source_port_id})
            MATCH (b:Port {port_id: row.destination_port_id})
            MERGE (r:ShippingRoute {route_id: row.route_id})
            SET r.transit_days=toInteger(row.transit_days), r.route_capacity_index=toFloat(row.route_capacity_index),
                r.is_synthetic=coalesce(row.is_synthetic, true), r.source_name=row.source_name, r.source_record_id=row.source_record_id
            MERGE (a)-[:FROM_PORT]->(r)
            MERGE (r)-[:TO_PORT]->(b)""", tables["shipping_routes"].to_dict("records"))
        self._run("""UNWIND $rows AS row
            MATCH (i:Industry {industry_id: row.industry_id})
            MATCH (p:Port {port_id: row.port_id})
            MERGE (i)-[r:USES_PORT {link_id: row.link_id}]->(p)
            SET r.usage_type=row.usage_type, r.share=toFloat(row.share), r.is_synthetic=coalesce(row.is_synthetic, true), r.source_name=row.source_name, r.source_record_id=row.source_record_id""", tables["industry_port_links"].to_dict("records"))
        events = tables["disruptions"].to_dict("records")
        common = "SET d.event_type=row.event_type, d.severity=toInteger(row.severity), d.start_date=date(row.start_date), d.duration_days=toInteger(row.duration_days), d.is_synthetic=coalesce(row.is_synthetic, false)"
        target_specs = (
            ("PORT", "Port", "port_id"),
            ("SHIPPING_ROUTE", "ShippingRoute", "route_id"),
            ("INDUSTRY", "Industry", "industry_id"),
        )
        for target_type, label, id_field in target_specs:
            rows = [r for r in events if str(r.get("target_type", "")).upper() == target_type]
            query = f"""UNWIND $rows AS row
                MATCH (t:{label} {{{id_field}: row.target_id}})
                MERGE (d:Disruption {{disruption_id: row.disruption_id}})
                {common}
                SET d.source_name=row.source_name,
                    d.source_record_id=row.source_record_id,
                    d.is_synthetic=coalesce(row.is_synthetic, false)
                MERGE (d)-[:AFFECTS]->(t)"""
            self._run(query, rows)
