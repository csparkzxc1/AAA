"""Ground layer: classify OSM features, rasterise them into a class map (no AA),
then colour the class map (flat colours, or pixel textures from stage 4 on)."""
import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.ops import unary_union

from .config import P, SEED

CLASSES = ["void", "base", "lot", "apt_ground", "school", "construction", "railyard", "park", "grass", "forest", "sand",
           "rock", "pitch_o", "pitch_g", "plaza", "water", "path", "sidewalk", "curb", "road_minor",
           "road_major", "lane", "lane_c", "zebra", "railbed", "rail", "bridge_curb", "bridge_road"]
LINE_CLASSES = ("lane", "lane_c", "rail")
EXTRA = {"lane_c": [], "street_trees": []}     # centre lines and kerb-side trees found by classify()
C = {n: i for i, n in enumerate(CLASSES)}

FLAT_COLOURS = {
    "void": "void", "base": "ground", "lot": "ground2", "apt_ground": "green5", "sidewalk": "grey5",
    "lane_c": "yellow", "zebra": "white", "school": "sand", "construction": "soil2", "railyard": "soil1",
    "park": "green4", "grass": "green4", "forest": "green1", "sand": "sand", "rock": "grey4",
    "pitch_o": "ochre", "pitch_g": "green3", "plaza": "grey5", "water": "water1", "path": "ground2",
    "curb": "grey1", "road_minor": "grey3", "road_major": "grey2", "lane": "grey2",
    "railbed": "soil1", "rail": "grey5", "bridge_curb": "grey1", "bridge_road": "grey2",
}

# half-widths are derived from these full widths in metres
ROAD_W = {"motorway": 20, "trunk": 20, "primary": 19, "secondary": 15, "tertiary": 11,
          "unclassified": 7, "residential": 5.5, "living_street": 4.5, "service": 3.6, "pedestrian": 5,
          "footway": 2.2, "path": 2.2, "steps": 2.2, "cycleway": 2.2, "track": 3}
MAJOR = {"motorway", "trunk", "primary", "secondary"}
MINOR = {"tertiary", "unclassified", "residential", "living_street", "service"}
PATHS = {"pedestrian", "footway", "path", "steps", "cycleway", "track"}
GREEN_SPORTS = {"soccer", "baseball", "golf", "football", "rugby", "field_hockey"}


def landuse_class(t):
    lu, le, na, am = t.get("landuse"), t.get("leisure"), t.get("natural"), t.get("amenity")
    if na == "wood" or lu == "forest":
        return "forest"
    if le in ("pitch", "track"):
        surf, sport = t.get("surface", ""), t.get("sport", "")
        if surf in ("grass", "artificial_turf") or (not surf and sport in GREEN_SPORTS):
            return "pitch_g"
        return "pitch_o"
    if le in ("park", "golf_course", "playground") or na in ("scrub", "heath"):
        return "park"
    if lu in ("grass", "meadow", "flowerbed", "village_green", "cemetery", "farmland") or le == "garden" \
            or na in ("grassland", "wetland"):
        return "grass"
    if na in ("sand", "beach"):
        return "sand"
    if na in ("bare_rock", "rock"):
        return "rock"
    if am in ("school", "university", "college", "kindergarten"):
        return "school"
    if lu in ("construction", "brownfield", "greenfield"):
        return "construction"
    if lu == "railway":
        return "railyard"
    if t.get("highway") == "pedestrian" or t.get("ov:class") == "plaza":
        return "plaza"
    return None


def classify(landuse, water, highways, railways):
    """-> {class name: [polygons]}, [tree points], [lane-mark lines], [rail lines]"""
    polys = {n: [] for n in CLASSES}
    trees, lanes, rails = [], [], []
    majors, centre, kerb_trees = [], [], []
    for t, g, _ in landuse:
        if g.geom_type == "Point":
            if t.get("natural") == "tree":
                trees.append((g.x, g.y))
            continue
        if g.geom_type in ("LineString", "MultiLineString"):
            if t.get("natural") == "tree_row":
                for d in np.arange(0, g.length, 7.0):
                    p = g.interpolate(d)
                    trees.append((p.x, p.y))
            continue
        k = landuse_class(t)
        if k:
            polys[k].append(g)
    for t, g, _ in water:
        if t.get("water") in ("now empty",) or t.get("natural") in ("spring", "bay"):
            continue
        if g.geom_type in ("Polygon", "MultiPolygon"):
            polys["water"].append(g)
        elif g.geom_type in ("LineString", "MultiLineString") and "_tunnel" not in t:
            w = {"river": 24, "stream": 7, "canal": 8}.get(t.get("waterway"))
            if w:
                polys["water"].append(g.buffer(w / 2, cap_style="flat"))
    for t, g, _ in highways:
        hw = t.get("highway")
        if "_tunnel" in t or hw not in ROAD_W or g.geom_type not in ("LineString", "MultiLineString"):
            continue
        if t.get("subclass") in ("crosswalk", "sidewalk", "cycle_crossing"):
            continue
        w = ROAD_W[hw] * (0.6 if t.get("subclass") == "link" else 1.0)
        if "lanes" in t:
            try:
                w = max(w * 0.6, min(float(t["lanes"]) * 3.3 + 2, 40))
            except ValueError:
                pass
        br = "_bridge" in t and hw not in PATHS
        if hw in PATHS:
            polys["path"].append(g.buffer(w / 2, cap_style="flat", quad_segs=2))
        elif hw in MAJOR:
            polys["bridge_curb" if br else "curb"].append(g.buffer(w / 2 + 1.6, quad_segs=3))
            polys["bridge_road" if br else "road_major"].append(g.buffer(w / 2, quad_segs=3))
            if not br:
                polys["sidewalk"].append(g.buffer(w / 2 + 5.5, quad_segs=3))
            if t.get("subclass") != "link":
                centre.append(g)                      # yellow centre line
                if w >= 18:                           # dashed lane lines either side of it
                    for off in (w / 4, -w / 4):
                        o = g.offset_curve(off) if g.geom_type == "LineString" else None
                        if o is not None and not o.is_empty:
                            lanes.append(o)
                if not br:
                    for ln in getattr(g, "geoms", [g]):
                        majors.append((ln, w))
        else:
            polys["bridge_road" if br else "road_minor"].append(g.buffer(w / 2, quad_segs=3))
            if not br and hw != "service":
                polys["sidewalk"].append(g.buffer(w / 2 + 1.6, quad_segs=2))
            if br:
                polys["bridge_curb"].append(g.buffer(w / 2 + 1.2, quad_segs=3))
    for t, g, _ in railways:
        if "_tunnel" in t or t.get("railway") not in ("rail", "light_rail", "tram", "narrow_gauge"):
            continue
        if g.geom_type in ("LineString", "MultiLineString"):
            polys["railbed"].append(g.buffer(2.6, cap_style="flat", quad_segs=2))
            rails.append(g)
    polys["zebra"] = _crosswalks(majors)
    for ln, w in majors:                               # street trees on the pavement, both sides
        for d in np.arange(7.0, ln.length - 7.0, 13.0):
            p, q = ln.interpolate(d), ln.interpolate(d + 1.0)
            tx, ty = q.x - p.x, q.y - p.y
            n = np.hypot(tx, ty) or 1.0
            for sgn in (1, -1):
                kerb_trees.append((p.x - ty / n * sgn * (w / 2 + 3.6), p.y + tx / n * sgn * (w / 2 + 3.6)))
    EXTRA["lane_c"], EXTRA["street_trees"] = centre, kerb_trees
    return polys, trees, lanes, rails


def _crosswalks(majors):
    """Zebra crossings on every arm of a junction of main roads (3 or more arms)."""
    from shapely.geometry import Polygon
    if not majors:
        return []
    geoms = np.asarray([g for g, _ in majors], dtype=object)
    tree, done = shapely.STRtree(geoms), []
    a, b = tree.query(geoms, predicate="intersects")
    at = {}
    for i, j in zip(a, b):
        if i >= j:
            continue
        x = geoms[i].intersection(geoms[j])
        for p in getattr(x, "geoms", [x]):
            if p.geom_type == "Point":
                at.setdefault((round(p.x / 3), round(p.y / 3)), {}).update({i: p, j: p})
    out = []
    for lines in at.values():
        arms, wmax = 0, max(majors[i][1] for i in lines)
        for i, p in lines.items():
            s = geoms[i].project(p)
            arms += 1 if s < 1.5 or s > geoms[i].length - 1.5 else 2
        if arms < 3:
            continue
        for i, p in lines.items():
            g, w = majors[i]
            s = g.project(p)
            for sgn in (1, -1):
                t = s + sgn * (wmax / 2 + 5.0)
                if not 0.5 < t < g.length - 0.5:
                    continue
                c, q = g.interpolate(t), g.interpolate(t + 0.5)
                near = tree.query(c.buffer(25.0))                      # not inside the junction itself
                if any(k != i and geoms[k].distance(c) < majors[k][1] / 2 + 2.0 for k in near):
                    continue
                if any(c.distance(o) < 14.0 for o in done):
                    continue
                done.append(c)
                ux, uy = q.x - c.x, q.y - c.y
                n = np.hypot(ux, uy) or 1.0
                ux, uy = ux / n, uy / n
                hw_, th = w / 2, 1.8
                out.append(Polygon([(c.x - uy * hw_ - ux * th, c.y + ux * hw_ - uy * th), (c.x + uy * hw_ - ux * th, c.y - ux * hw_ - uy * th),
                                    (c.x + uy * hw_ + ux * th, c.y - ux * hw_ + uy * th), (c.x - uy * hw_ + ux * th, c.y + ux * hw_ + uy * th)]))
    return out


def _draw_poly(draw, view, geom, fill):
    for poly in getattr(geom, "geoms", [geom]):
        if poly.geom_type != "Polygon" or poly.is_empty:
            continue
        draw.polygon([tuple(p) for p in view.ground(np.asarray(poly.exterior.coords))], fill=fill)
        for hole in poly.interiors:
            draw.polygon([tuple(p) for p in view.ground(np.asarray(hole.coords))], fill=0)


def _draw_lines(draw, view, lines, fill):
    for g in lines:
        for ln in getattr(g, "geoms", [g]):
            draw.line([tuple(p) for p in view.ground(np.asarray(ln.coords))], fill=fill, width=1)


def rasterise(view, polys, lanes, rails):
    """uint8 class map on the flat ground raster."""
    H, W = view.Hf, view.W
    cls = np.zeros((H, W), np.uint8)
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    _draw_poly(d, view, view.bbox_poly, 1)
    inside = np.asarray(mask) > 0
    cls[inside] = C["base"]
    for name in CLASSES[2:]:
        if name in LINE_CLASSES:
            lines = lanes if name == "lane" else rails if name == "rail" else (EXTRA["lane_c"] if lanes else [])
            layer = Image.new("L", (W, H), 0)
            _draw_lines(ImageDraw.Draw(layer), view, lines, 1)
            m = np.asarray(layer) > 0
            if name != "rail":                      # keep marks on plain road surface only
                m &= cls == C["road_major"]
            cls[m] = C[name]
            continue
        if not polys[name]:
            continue
        geom = unary_union(shapely.make_valid(np.asarray(polys[name], dtype=object)))
        layer = Image.new("L", (W, H), 0)
        _draw_poly(ImageDraw.Draw(layer), view, geom, 1)
        m = np.asarray(layer) > 0
        if name == "zebra":
            m = m & np.isin(cls, [C["road_major"], C["lane"], C["lane_c"]]) if lanes else np.zeros_like(m)
        cls[m] = C[name]
    cls[~inside] = 0
    return cls


def _lut(names):
    return np.array([P[n] for n in names], np.uint8)


def colourise(cls, textured, view=None, trees=()):
    """class map -> RGB. `textured` adds the pixel-art detail (trees, dither, lane dashes...)."""
    H, W = cls.shape
    rgb = _lut([FLAT_COLOURS[n] for n in CLASSES])[cls]
    if not textured:
        return rgb
    rng = np.random.default_rng(SEED)
    noise = rng.random((H, W), dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    put = lambda m, name: rgb.__setitem__(m, P[name])
    is_ = lambda n: cls == C[n]

    def tree_layer(cw, ch, prob):
        """jittered grid of tree tops -> (highlight, crown, shadow) masks"""
        ny, nx = H // ch, W // cw
        gy, gx = np.mgrid[0:ny, 0:nx]
        keep = rng.random((ny, nx)) < prob
        ty = (gy * ch + rng.integers(0, ch, (ny, nx)))[keep]
        tx = (gx * cw + rng.integers(0, cw, (ny, nx)))[keep]
        top = np.zeros((H + 4, W + 4), bool)
        top[ty, tx] = True
        crown = top.copy()
        crown[:, 1:] |= top[:, :-1]
        crown[1:, :] |= top[:-1, :]
        crown[1:, 1:] |= top[:-1, :-1]
        shadow = np.zeros_like(top)
        shadow[2:, 1:] |= top[:-2, :-1]
        shadow[1:, 2:] |= top[:-1, :-2]
        shadow[2:, 2:] |= top[:-2, :-2]
        return top[:H, :W], crown[:H, :W], shadow[:H, :W] & ~crown[:H, :W]

    # open land: bare earth with grassy patches; built-up lots: paving; apartment grounds: lawn and trees
    from scipy import ndimage
    low = ndimage.gaussian_filter(rng.random((H // 2 + 1, W // 2 + 1), dtype=np.float32), (4, 8))      # soft organic patches
    low = np.kron(low, np.ones((2, 2), np.float32))[:H, :W]
    q = np.quantile(low[::7, ::7], [0.12, 0.38, 0.9])
    low = np.select([low < q[0], low < q[1], low > q[2]], [0.0, 0.2, 1.0], 0.5).astype(np.float32)
    base = is_("base")
    put(base & (noise < 0.05), "ground2")
    put(base & (low < 0.38) & ((xx + yy) % 2 == 0), "green5")
    put(base & (low < 0.12) & (noise < 0.5), "green4")
    put(base & (low > 0.9) & (noise < 0.3), "sand")
    put(is_("lot") & (noise < 0.10), "grey4")
    put(is_("lot") & (noise > 0.95), "ground")
    apt = is_("apt_ground")
    put(apt & (noise < 0.30), "green4")
    put(apt & (noise > 0.93), "ground")
    top, crown, shadow = tree_layer(8, 6, 0.30)
    put(apt & shadow, "green3")
    put(apt & crown, "green2")
    put(apt & top, "green3")
    put(is_("sidewalk") & ((xx + 2 * yy) % 5 == 0), "grey4")
    put(is_("school") & (noise < 0.06), "ochre")
    put(is_("construction") & (noise < 0.25), "ochre")
    put(is_("railyard") & (noise < 0.22), "soil2")
    put(is_("railbed") & (noise < 0.25), "soil2")
    put(is_("sand") & (noise < 0.10), "ochre")
    put(is_("rock") & (noise < 0.3), "grey3")
    put(is_("plaza") & ((xx + 2 * yy) % 6 == 0), "grey4")
    # grass: checker dither; park: light green + speckle + scattered trees
    put(is_("grass") & ((xx + yy) % 2 == 0), "green5")
    put(is_("grass") & (noise < 0.04), "green3")
    park = is_("park")
    put(park & (noise < 0.14), "green5")
    put(park & (noise > 0.97), "green3")
    top, crown, shadow = tree_layer(9, 6, 0.45)
    put(park & shadow, "green2")
    put(park & crown, "green2")
    put(park & top, "green3")
    # forest: dark base, dense little trees
    forest = is_("forest")
    top, crown, shadow = tree_layer(4, 3, 0.93)
    put(forest & shadow, "green0")
    put(forest & crown, "green2")
    put(forest & top, "green3")
    # pitches
    put(is_("pitch_g") & ((xx // 6) % 2 == 0), "green4")
    put(is_("pitch_o") & (noise < 0.07), "sand")
    # water: two-blue ordered dither driven by low-frequency noise + sparkles
    water = is_("water")
    low = np.kron(rng.random((H // 8 + 1, W // 8 + 1), dtype=np.float32), np.ones((8, 8), np.float32))[:H, :W]
    put(water & ((xx + yy) % 2 == 0) & (low < 0.5), "water0")
    put(water & ((xx + yy) % 2 == 0) & (low > 0.8), "water2")
    spark = (noise > 0.965)
    spark[:, 1:] |= spark[:, :-1].copy()
    put(water & spark, "water2")
    # roads: asphalt specks, dashed lane marks; rails: sleepers
    put(is_("road_major") & (noise < 0.03), "grey1")
    put(is_("road_minor") & (noise < 0.03), "grey4")
    put(is_("bridge_road") & (noise < 0.03), "grey3")
    put(is_("lane") & ((xx // 3) % 2 == 0), "white")
    put(is_("lane") & ((xx // 3) % 2 == 1), "grey2")
    put(is_("zebra") & ((xx // 2) % 2 == 0), "grey2")
    put(is_("rail") & ((xx + yy) % 3 == 0), "grey1")
    put(is_("path") & (noise < 0.15), "sand")
    # individually mapped trees and kerb-side trees: 3x3 sprites
    for pts, only in ((trees, None), (EXTRA["street_trees"], "sidewalk")):
        if view is None or not len(pts):
            continue
        p = np.rint(view.ground(np.asarray(pts))).astype(int)
        ok = (p[:, 0] > 2) & (p[:, 0] < W - 3) & (p[:, 1] > 3) & (p[:, 1] < H - 2)
        x, y = p[ok, 0], p[ok, 1]
        ok = cls[y, x] != 0 if only is None else cls[y, x] == C[only]
        x, y = x[ok], y[ok]
        for dx, dy, name in [(1, 1, "green0"), (2, 0, "green0"), (-1, 0, "green2"), (0, 0, "green2"), (1, 0, "green2"),
                             (-1, -1, "green2"), (0, -1, "green2"), (1, -1, "green2"), (0, -2, "green2"),
                             (0, -1, "green3"), (-1, -1, "green3"), (0, -2, "green3")]:
            rgb[y + dy, x + dx] = P[name]
    return rgb
