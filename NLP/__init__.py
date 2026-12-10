"""AtmoGraph NLP package.

Importing this package puts the project root and ``src/`` on ``sys.path`` so
``atmograph.*`` (GNN code) and ``database`` can be imported no matter whether
the API is started from the project root, an IDE, or a hosting platform.
"""
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]

for _path in (PROJECT_ROOT, PROJECT_ROOT / "src"):
    if str(_path) not in sys.path:
        sys.path.insert(0, str(_path))
