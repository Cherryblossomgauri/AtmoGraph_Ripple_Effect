import os
from contextlib import contextmanager

from dotenv import load_dotenv
from neo4j import GraphDatabase

# Load .env during local development.
# Render provides these values through its Environment settings.
load_dotenv()

URI = os.getenv("NEO4J_URI")
USERNAME = os.getenv("NEO4J_USERNAME")
PASSWORD = os.getenv("NEO4J_PASSWORD")
DATABASE = os.getenv("NEO4J_DATABASE", "neo4j")

_driver = None


def get_driver():
    """Create the shared Neo4j driver on first use.

    Creating it lazily lets the API start (and the NLP endpoints run on the
    local CSV graph) even when Neo4j credentials are not configured yet.
    """
    global _driver
    if _driver is None:
        missing = [
            name
            for name, value in (
                ("NEO4J_URI", URI),
                ("NEO4J_USERNAME", USERNAME),
                ("NEO4J_PASSWORD", PASSWORD),
            )
            if not value
        ]
        if missing:
            raise RuntimeError(
                f"Missing required environment variables: {', '.join(missing)}"
            )
        _driver = GraphDatabase.driver(URI, auth=(USERNAME, PASSWORD))
    return _driver


@contextmanager
def get_database_session():
    """Open and automatically close a session for the configured database."""
    with get_driver().session(database=DATABASE) as session:
        yield session


def verify_connection():
    """Verify that Neo4j is reachable and can execute a simple query."""
    get_driver().verify_connectivity()
    with get_database_session() as session:
        session.run("RETURN 1 AS result").single()


def close_connection():
    """Close the shared Neo4j driver when the API shuts down."""
    global _driver
    if _driver is not None:
        _driver.close()
        _driver = None
