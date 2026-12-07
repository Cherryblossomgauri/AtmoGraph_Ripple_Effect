"""
api_loader.py - read the team's graph from its /graph API and return the same `raw` dict
that atmograph_gnn.load_from_csv() returns, so the rest of the GNN code does not change.

How it is used (see the two small edits in atmograph_gnn.py and gnn_service.py):
    USE_API=1 python atmograph_gnn.py        # train on the API graph
    USE_API=1 python -m uvicorn gnn_api:app  # serve with the API graph

Design rules:
  * The graph is downloaded ONCE at start-up, never per prediction.
  * Every good download is saved to graph_snapshot.json. If the API is asleep or down later,
    the saved copy is used (a warning is printed), so your service still starts.
  * A graph that downloads but has the wrong shape raises a clear error, it is NOT silently
    replaced by the old snapshot.
  * Only the standard library is used (no new pip packages).

Property names come from Mayank's builder.py (graph/builder.py):
  Country(country_id, region)            Industry(industry_id, industry_category)
  Port(port_id, capacity_index)          ShippingRoute(route_id, transit_days, route_capacity_index)
  Disruption(disruption_id, event_type, severity, duration_days)
  SUPPLIES(dependency_strength)  USES_PORT(share)   direction of SUPPLIES = supplier -> buyer
"""
import json
import os
import time
import urllib.request

API_BASE = os.getenv("API_BASE", "https://atmograph-ripple-effect.onrender.com")
SNAPSHOT = os.getenv("API_SNAPSHOT", "graph_snapshot.json")

NODE_TYPES = ("Country", "Industry", "Port", "ShippingRoute", "Disruption")
ID_PROP = {"Country": "country_id", "Industry": "industry_id", "Port": "port_id",
           "ShippingRoute": "route_id", "Disruption": "disruption_id"}


def _rel_type(r):
    """Return the relationship type in upper case (e.g. "SUPPLIES").
    Reads 'type', 'label' or 'rel_type', and falls back to the middle part of the relationship id."""
    t = r.get("type") or r.get("label") or r.get("rel_type")
    if not t:  # fall back to the middle part of ids like "Country:IND|HAS_INDUSTRY|Industry:IND_AGRI"
        parts = str(r.get("id", "")).split("|")
        t = parts[1] if len(parts) >= 3 else ""
    return str(t).strip().upper()


def _pick(a, b, want_a, want_b):
    """a, b = (type, id). Return (id_of_want_a, id_of_want_b) whichever way the arrow points."""
    if a[0] == want_a and b[0] == want_b:
        return a[1], b[1]
    if a[0] == want_b and b[0] == want_a:
        return b[1], a[1]
    return None


def raw_from_graph(g, cap_scale=100.0):
    """Convert the /graph JSON ({'nodes': [...], 'relationships': [...]}) into the `raw` dict."""
    if not isinstance(g, dict) or "nodes" not in g or "relationships" not in g:
        raise ValueError("graph JSON must have 'nodes' and 'relationships' lists")
    problems = []
    info = {}  # graph node id -> (type, local id)
    raw = {k: [] for k in ("country", "industry", "port", "route", "disruption", "has_industry", "supplies",
                           "uses_port", "located_in", "from_port", "to_port", "affects")}

    def prop(n, name):
        return (n.get("properties") or {}).get(name)

    def need(n, ntype, lid, name, cast=None):
        v = prop(n, name)
        if v is None or v == "":
            problems.append(f"{ntype} {lid}: missing property '{name}'")
            return None
        try:
            return cast(v) if cast else v
        except (TypeError, ValueError):
            problems.append(f"{ntype} {lid}: property '{name}' has bad value {v!r}")
            return None

    for n in g["nodes"]:
        ntype = n.get("type") or (n.get("labels") or [None])[0]
        if ntype not in NODE_TYPES:
            continue  # ignore node types we do not use
        lid = prop(n, ID_PROP[ntype])
        lid = str(lid).strip() if lid not in (None, "") else str(n["id"]).split(":", 1)[-1].strip()
        key = str(n["id"]).strip()
        if key in info:
            problems.append(f"duplicate node id {key}")
            continue
        info[key] = (ntype, lid)
        if ntype == "Country":
            raw["country"].append({"id": lid, "region": need(n, ntype, lid, "region")})
        elif ntype == "Industry":
            raw["industry"].append({"id": lid, "category": need(n, ntype, lid, "industry_category")})
        elif ntype == "Port":
            c = need(n, ntype, lid, "capacity_index", float)
            raw["port"].append({"id": lid, "cap": None if c is None else c / cap_scale})
        elif ntype == "ShippingRoute":
            c = need(n, ntype, lid, "route_capacity_index", float)
            raw["route"].append({"id": lid, "transit_days": need(n, ntype, lid, "transit_days", int),
                                 "cap": None if c is None else c / cap_scale})
        else:
            raw["disruption"].append({"id": lid, "event_type": need(n, ntype, lid, "event_type"),
                                      "severity": need(n, ntype, lid, "severity", int),
                                      "duration_days": need(n, ntype, lid, "duration_days", int)})

    for r in g["relationships"]:
        rt = _rel_type(r)
        s, t = info.get(str(r.get("source")).strip()), info.get(str(r.get("target")).strip())
        if rt not in ("HAS_INDUSTRY", "SUPPLIES", "USES_PORT", "LOCATED_IN", "FROM_PORT", "TO_PORT", "AFFECTS"):
            continue
        if s is None or t is None:
            problems.append(f"relationship {r.get('id')}: source or target node not found in nodes")
            continue
        rid = r.get("id")
        w = None
        if rt in ("SUPPLIES", "USES_PORT"):
            name = "dependency_strength" if rt == "SUPPLIES" else "share"
            w = (r.get("properties") or {}).get(name)
            try:
                w = float(w)
            except (TypeError, ValueError):
                problems.append(f"relationship {rid}: missing or bad property '{name}'")
                continue
        if rt == "SUPPLIES":
            if s[0] == "Industry" and t[0] == "Industry":
                raw["supplies"].append((s[1], t[1], w))  # source = supplier, target = buyer
            else:
                problems.append(f"relationship {rid}: SUPPLIES must join two Industry nodes")
            continue
        spec = {"HAS_INDUSTRY": ("Country", "Industry", "has_industry"),
                "USES_PORT": ("Industry", "Port", "uses_port"),
                "LOCATED_IN": ("Port", "Country", "located_in"),
                "FROM_PORT": ("ShippingRoute", "Port", "from_port"),
                "TO_PORT": ("ShippingRoute", "Port", "to_port")}
        if rt in spec:
            want_a, want_b, out_key = spec[rt]
            ends = _pick(s, t, want_a, want_b)  # direction-agnostic: FROM_PORT points port -> route
            if ends is None:
                problems.append(f"relationship {rid}: {rt} joins {s[0]} and {t[0]}, expected {want_a} and {want_b}")
            else:
                raw[out_key].append(ends + ((w,) if w is not None else ()))
        else:  # AFFECTS: disruption -> port or route
            ends = _pick(s, t, "Disruption", "Port") or _pick(s, t, "Disruption", "ShippingRoute")
            if ends is None:
                problems.append(f"relationship {rid}: AFFECTS must join a Disruption and a Port or ShippingRoute")
            else:
                raw["affects"].append(ends)

    for key, label in (("country", "Country"), ("industry", "Industry"), ("port", "Port"), ("route", "ShippingRoute")):
        if not raw[key]:
            problems.append(f"no {label} nodes found in the graph")
    if problems:
        shown = "\n  - ".join(problems[:15])
        more = f"\n  ... and {len(problems) - 15} more" if len(problems) > 15 else ""
        raise ValueError("The /graph data does not have the expected shape:\n  - " + shown + more)

    for k in ("country", "industry", "port", "route", "disruption"):  # stable order, whatever the API returns
        raw[k].sort(key=lambda r: r["id"])
    for k in ("has_industry", "supplies", "uses_port", "located_in", "from_port", "to_port", "affects"):
        raw[k].sort()
    return raw


def _download(base, tries, wait, timeout):
    """Download <base>/graph and return the parsed JSON.
    Retries up to `tries` times, waiting `wait` seconds between attempts, because a free Render
    server may be asleep. Raises ConnectionError if every attempt fails."""
    url = base.rstrip("/") + "/graph"
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:  # sleeping server, timeout, bad JSON ...
            last = e
            print(f"[api_loader] attempt {i + 1}/{tries} failed: {e}")
            if i < tries - 1:
                time.sleep(wait)
    raise ConnectionError(f"could not download {url}: {last}")


def fetch_from_api(base=None, snapshot=None, tries=4, wait=6, timeout=90, cap_scale=100.0):
    """Download /graph (with retries), save a snapshot, return `raw`. Falls back to the snapshot."""
    base, snapshot = base or API_BASE, snapshot or SNAPSHOT
    try:
        g = _download(base, tries, wait, timeout)
    except ConnectionError as e:
        if os.path.isfile(snapshot):
            print(f"[api_loader] WARNING: {e}\n[api_loader] using the saved snapshot {snapshot}")
            with open(snapshot, encoding="utf-8") as f:
                return raw_from_graph(json.load(f), cap_scale)
        raise
    raw = raw_from_graph(g, cap_scale)  # validate BEFORE overwriting the snapshot
    with open(snapshot, "w", encoding="utf-8") as f:
        json.dump(g, f)
    print(f"[api_loader] loaded the live graph from {base} ({len(g['nodes'])} nodes, "
          f"{len(g['relationships'])} relationships)")
    return raw
