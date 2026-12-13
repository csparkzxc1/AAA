"""Fallback OSM source: Overture Maps GeoParquet on AWS S3 (no key needed).

Overture's buildings / transportation / base themes are built from OpenStreetMap.
We only pull the row groups whose bbox statistics touch our area (HTTP range
requests), so a few tens of MB are transferred instead of the whole planet.
Rows are converted to plain {"tags": {...OSM-style...}, "wkb": hex} records.
"""
import io
import re
from concurrent.futures import ThreadPoolExecutor

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import requests

from .config import LAT0, LAT1, LON0, LON1

BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com"
UA = {"User-Agent": "junggu-tycoon-map/0.1 (python-requests)"}


class HttpFile(io.RawIOBase):
    """Minimal seekable file over HTTP range requests (enough for pyarrow)."""

    def __init__(self, url):
        self.url, self.pos, self.sess = url, 0, requests.Session()
        self.sess.headers.update(UA)
        self.size = int(self.sess.head(url, timeout=60).headers["Content-Length"])

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def read(self, n=-1):
        if n < 0:
            n = self.size - self.pos
        if n == 0:
            return b""
        for attempt in range(4):
            try:
                r = self.sess.get(self.url, timeout=180,
                                  headers={"Range": f"bytes={self.pos}-{self.pos + n - 1}"})
                r.raise_for_status()
                break
            except requests.RequestException:
                if attempt == 3:
                    raise
        self.pos += len(r.content)
        return r.content

    def readinto(self, b):
        d = self.read(len(b))
        b[:len(d)] = d
        return len(d)


def _list(prefix):
    keys, token = [], None
    while True:
        url = f"{BUCKET}/?list-type=2&prefix={prefix}" + (f"&continuation-token={requests.utils.quote(token, safe='')}" if token else "")
        x = requests.get(url, headers=UA, timeout=60).text
        keys += re.findall(r"<Key>([^<]+)</Key>", x)
        m = re.search(r"<NextContinuationToken>([^<]+)<", x)
        if not m:
            return keys
        token = m.group(1)


def latest_release():
    x = requests.get(f"{BUCKET}/?list-type=2&prefix=release/&delimiter=/", headers=UA, timeout=60).text
    return sorted(re.findall(r"<Prefix>release/([^<]+)/</Prefix>", x))[-1]


def _scan(key, columns):
    f = HttpFile(f"{BUCKET}/{key}")
    pf = pq.ParquetFile(f)
    md = pf.metadata
    idx = {md.row_group(0).column(i).path_in_schema: i for i in range(md.num_columns)}
    hits = []
    for g in range(md.num_row_groups):
        rg = md.row_group(g)
        st = {k: rg.column(idx[f"bbox.{k}"]).statistics for k in ("xmin", "xmax", "ymin", "ymax")}
        if (st["xmin"].min <= LON1 and st["xmax"].max >= LON0 and
                st["ymin"].min <= LAT1 and st["ymax"].max >= LAT0):
            hits.append(g)
    if not hits:
        return None
    cols = [c for c in columns if c in pf.schema_arrow.names] + ["bbox"]
    t = pf.read_row_groups(hits, columns=cols)
    b = t["bbox"].combine_chunks()
    m = pc.and_(pc.and_(pc.less_equal(b.field("xmin"), LON1), pc.greater_equal(b.field("xmax"), LON0)),
                pc.and_(pc.less_equal(b.field("ymin"), LAT1), pc.greater_equal(b.field("ymax"), LAT0)))
    return t.filter(m).drop_columns(["bbox"])


def query(release, theme, typ, columns):
    keys = [k for k in _list(f"release/{release}/theme={theme}/type={typ}/") if k.endswith(".parquet")]
    print(f"[overture] {theme}/{typ}: scanning {len(keys)} file footers ...", flush=True)
    with ThreadPoolExecutor(24) as ex:
        tabs = [t for t in ex.map(lambda k: _scan(k, columns), keys) if t is not None and t.num_rows]
    t = pa.concat_tables(tabs, promote_options="default") if tabs else None
    print(f"[overture]   {t.num_rows if t else 0} rows")
    return t.to_pylist() if t else []


# ---------------------------------------------------------------- conversion
RAIL = {"standard_gauge": "rail", "narrow_gauge": "rail", "unknown": "rail"}


def _name(r):
    n = r.get("names") or {}
    return n.get("primary")


def _dataset(r):
    return ",".join(sorted({s.get("dataset", "") for s in (r.get("sources") or [])}))


def _rec(tags, r):
    return {"id": r["id"], "tags": {k: str(v) for k, v in tags.items() if v not in (None, "")},
            "wkb": r["geometry"].hex()}


def _spans(rules, pred):
    """[(a, b)] linear-reference intervals of the rules matching `pred`."""
    out = []
    for rule in rules or []:
        if pred(rule):
            bt = rule.get("between") or [0.0, 1.0]
            out.append((float(bt[0]), float(bt[1])))
    return out


def fetch_theme(name, release=None):
    release = release or latest_release()
    out = []
    if name == "buildings":
        cols = ["id", "geometry", "sources", "names", "subtype", "class", "height", "num_floors",
                "min_height", "is_underground", "has_parts", "roof_shape", "building_id"]
        for r in query(release, "buildings", "building", cols):
            out.append(_rec({"building": r.get("class") or "yes", "subtype": r.get("subtype"),
                             "height": r.get("height"), "building:levels": r.get("num_floors"),
                             "min_height": r.get("min_height"), "name": _name(r),
                             "roof:shape": r.get("roof_shape"), "has_parts": "yes" if r.get("has_parts") else None,
                             "location": "underground" if r.get("is_underground") else None,
                             "dataset": _dataset(r)}, r))
        for r in query(release, "buildings", "building_part", cols):
            out.append(_rec({"building:part": "yes", "height": r.get("height"),
                             "building:levels": r.get("num_floors"), "min_height": r.get("min_height"),
                             "name": _name(r), "roof:shape": r.get("roof_shape"),
                             "parent": r.get("building_id")}, r))
    elif name in ("highways", "railways"):
        want = "road" if name == "highways" else "rail"
        cols = ["id", "geometry", "names", "subtype", "class", "subclass", "road_flags", "rail_flags",
                "level_rules", "road_surface", "width_rules"]
        for r in query(release, "transportation", "segment", cols):
            if r.get("subtype") != want:
                continue
            flags = r.get("road_flags") or r.get("rail_flags") or []
            tun = _spans(flags, lambda f: "is_tunnel" in (f.get("values") or []))
            tun += _spans(r.get("level_rules"), lambda f: (f.get("value") or 0) < 0)
            bri = _spans(flags, lambda f: "is_bridge" in (f.get("values") or []))
            cls = r.get("class") or "unclassified"
            tags = {"name": _name(r), "subclass": r.get("subclass")}
            if want == "road":
                tags["highway"] = cls
            else:
                tags["railway"] = RAIL.get(cls, cls)
            rec = _rec(tags, r)
            if tun:
                rec["tunnel_spans"] = tun
            if bri:
                rec["bridge_spans"] = bri
            out.append(rec)
    elif name == "water":
        for r in query(release, "base", "water", ["id", "geometry", "names", "subtype", "class", "source_tags", "is_intermittent"]):
            tags = dict(r.get("source_tags") or [])
            tags.setdefault("ov:subtype", r.get("subtype"))
            tags.setdefault("ov:class", r.get("class"))
            tags.setdefault("name", _name(r))
            out.append(_rec(tags, r))
    elif name == "landuse":
        for typ in ("land_use", "land"):
            for r in query(release, "base", typ, ["id", "geometry", "names", "subtype", "class", "source_tags", "surface"]):
                tags = dict(r.get("source_tags") or [])
                tags.setdefault("ov:type", typ)
                tags.setdefault("ov:subtype", r.get("subtype"))
                tags.setdefault("ov:class", r.get("class"))
                tags.setdefault("name", _name(r))
                out.append(_rec(tags, r))
    return {"source": f"overture:{release}", "features": out}
