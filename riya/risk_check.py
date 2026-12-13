import json
import re
import sys
from collections import deque

DISRUPTION_WORDS = ["tsunami", "earthquake", "flood", "strike", "fire", "storm", "closure", "sanction"]
DECAY = 0.5     # each step away from the event keeps half the risk
MAX_HOPS = 3    # how far the ripple travels


def propagate(graph, start_nodes):
    neighbors = {}
    for link in graph["links"]:
        neighbors.setdefault(link["source"], set()).add(link["target"])
        neighbors.setdefault(link["target"], set()).add(link["source"])

    risk = {node["id"]: 0.0 for node in graph["nodes"]}
    seen = set(start_nodes)
    queue = deque()
    for name in start_nodes:
        risk[name] = 1.0
        queue.append((name, 0))

    while queue:
        name, hops = queue.popleft()
        if hops >= MAX_HOPS:
            continue
        for nxt in neighbors.get(name, set()):
            if nxt not in seen:
                seen.add(nxt)
                risk[nxt] = round(DECAY ** (hops + 1), 3)
                queue.append((nxt, hops + 1))
    return risk


def main():
    text = " ".join(sys.argv[1:]) or input("Type a news sentence: ")
    lowered = text.lower()

    if not any(re.search(r"\b" + word, lowered) for word in DISRUPTION_WORDS):
        print("No disruption word found. Try words like tsunami, strike, flood, earthquake.")
        return

    with open("graph.json", encoding="utf-8") as f:
        graph = json.load(f)

    hits = [node["id"] for node in graph["nodes"] if node["id"].lower() in lowered]
    if not hits:
        print("No country or company from your graph was found in that sentence.")
        return

    risk = propagate(graph, hits)
    for node in graph["nodes"]:
        node["risk"] = risk[node["id"]]

    with open("graph.json", "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2, ensure_ascii=False)

    print(f"Hit directly: {', '.join(hits)}")
    print("Risk by node:")
    for name, value in sorted(risk.items(), key=lambda item: -item[1]):
        if value > 0:
            print(f"  {name:15} {value}")
    print("Updated graph.json. Refresh graph.html to see it.")


if __name__ == "__main__":
    main()