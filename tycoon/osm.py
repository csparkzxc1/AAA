"""Turn cached raw data (Overpass JSON or the Overture fallback) into
(tags, shapely geometry in EPSG:5179) features."""
import json

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, substring, unary_union

from . import fetch, overture
from .config import DATA

TO_5179 = Transformer.from_crs(4326, 5179, always_xy=True)
TO_WGS = Transformer.from_crs(5179, 4326, always_xy=True)
SOURCES = {}


def _project(geoms):
    def f(c):
        x, y = TO_5179.transform(c[:, 0], c[:, 1])
        return np.column_stack([x, y])
    return shapely.transform(np.asarray(geoms, dtype=object), f)


def _ring(pts):
    return [(p["lon"], p["lat"]) for p in pts]


def _from_overpass(js, area):
    feats = []
    for el in js["elements"]:
        tags = el.get("tags", {})
        g = None
        if el["type"] == "way" and "geometry" in el:
            pts = _ring(el["geometry"])
            closed = len(pts) >= 4 and pts[0] == pts[-1]
            is_area = closed and (area or tags.get("area") == "yes") and tags.get("area") != "no"
            g = Polygon(pts) if is_area else (LineString(pts) if len(pts) >= 2 else None)
        elif el["type"] == "relation":
            outer, inner = [], []
            for m in el.get("members", []):
                if m["type"] == "way" and "geometry" in m and len(m["geometry"]) >= 2:
                    (inner if m.get("role") == "inner" else outer).append(LineString(_ring(m["geometry"])))
            polys = list(polygonize(unary_union(outer))) if outer else []
            if polys:
                g = unary_union(polys)
                holes = list(polygonize(unary_union(inner))) if inner else []
                if holes:
                    g = g.difference(unary_union(holes))
        if g is not None and not g.is_empty:
            tags = dict(tags)
            if tags.get("tunnel") not in (None, "no") or tags.get("location") == "underground":
                tags["_tunnel"] = "yes"
            if tags.get("bridge") not in (None, "no"):
                tags["_bridge"] = "yes"
            feats.append((tags, g, f"{el['type'][0]}{el['id']}"))
    return feats


def _cut(line, spans, keep_inside):
    """Split a line by normalised [a,b] spans; return the parts inside / outside them."""
    spans = sorted(spans)
    parts, pos = [], 0.0
    for a, b in spans:
        if keep_inside:
            parts.append(substring(line, a, b, normalized=True))
        elif a > pos + 1e-6:
            parts.append(substring(line, pos, a, normalized=True))
        pos = max(pos, b)
    if not keep_inside and pos < 1 - 1e-6:
        parts.append(substring(line, pos, 1.0, normalized=True))
    return [p for p in parts if p.geom_type == "LineString" and p.length > 0]


def _from_overture(js):
    feats = []
    recs = js["features"]
    geoms = shapely.from_wkb([bytes.fromhex(r["wkb"]) for r in recs])
    for r, g in zip(recs, geoms):
        tags = r["tags"]
        tun, bri = r.get("tunnel_spans"), r.get("bridge_spans")
        if (tun or bri) and g.geom_type == "LineString":
            # Overture marks tunnels/bridges as linear-referenced spans: split the line
            cuts = sorted(set([0.0, 1.0] + [v for s in (tun or []) + (bri or []) for v in s]))
            for a, b in zip(cuts[:-1], cuts[1:]):
                if b - a < 1e-6:
                    continue
                mid = (a + b) / 2
                t = dict(tags)
                if any(s[0] <= mid <= s[1] for s in tun or []):
                    t["_tunnel"] = "yes"
                if any(s[0] <= mid <= s[1] for s in bri or []):
                    t["_bridge"] = "yes"
                part = substring(g, a, b, normalized=True)
                if part.geom_type == "LineString":
                    feats.append((t, part, r["id"]))
        else:
            if tags.get("location") == "underground":
                tags = dict(tags, _tunnel="yes")
            feats.append((tags, g, r["id"]))
    return feats


def load(theme, area=True):
    """Features of one theme. Order of preference: cached Overpass, cached Overture,
    live Overpass, live Overture (when no Overpass server is reachable)."""
    op, ov = DATA / f"osm_{theme}.json", DATA / f"overture_{theme}.json"
    if op.exists():
        feats, src = _from_overpass(json.loads(op.read_text()), area), "overpass"
    elif ov.exists():
        js = json.loads(ov.read_text())
        feats, src = _from_overture(js), js["source"]
    else:
        try:
            feats, src = _from_overpass(fetch.overpass(theme), area), "overpass"
        except RuntimeError as e:
            print(f"[osm] {e}; falling back to Overture Maps on S3")
            js = overture.fetch_theme(theme)
            DATA.mkdir(parents=True, exist_ok=True)
            ov.write_text(json.dumps(js, ensure_ascii=False))
            feats, src = _from_overture(js), js["source"]
    SOURCES[theme] = src
    if not feats:
        return []
    geoms = _project([f[1] for f in feats])
    geoms = shapely.make_valid(geoms)
    return [(t, g, i) for (t, _, i), g in zip(feats, geoms) if not g.is_empty]
