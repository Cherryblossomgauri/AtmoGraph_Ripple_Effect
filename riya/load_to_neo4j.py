import json
import os
from dotenv import load_dotenv
from neo4j import GraphDatabase

load_dotenv()
driver = GraphDatabase.driver(
    os.getenv("NEO4J_URI"),
    auth=(os.getenv("NEO4J_USER"), os.getenv("NEO4J_PASSWORD")),
)

with open("graph.json", encoding="utf-8") as f:
    graph = json.load(f)

def load(tx, graph):
    # Clear the old graph first, so running this again doesn't create duplicates
    tx.run("MATCH (n:Entity) DETACH DELETE n")
    for n in graph["nodes"]:
        tx.run(
            "CREATE (x:Entity {name: $name, risk: $risk})",
            name=n["id"], risk=n["risk"],
        )
    for l in graph["links"]:
        tx.run(
            """
            MATCH (s:Entity {name: $source}), (t:Entity {name: $target})
            CREATE (s)-[:SUPPLIES {weight: $weight}]->(t)
            """,
            source=l["source"], target=l["target"], weight=l["weight"],
        )

with driver.session() as session:
    session.execute_write(load, graph)

driver.close()
print("Graph loaded into Neo4j")