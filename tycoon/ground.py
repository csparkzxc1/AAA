"""Ground layer: classify OSM features, rasterise them into a class map (no AA),
then colour the class map (flat colours, or pixel textures from stage 4 on)."""
import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.ops import unary_union

from .config import P, SEED

CLASSES = ["void", "base", "school", "construction", "railyard", "park", "grass", "forest", "sand",
           "rock", "pitch_o", "pitch_g", "plaza", "water", "path", "curb", "road_minor",
           "road_major", "lane", "railbed", "rail", "bridge_curb", "bridge_road"]
C = {n: i for i, n in enumerate(CLASSES)}

FLAT_COLOURS = {
    "void": "void", "base": "ground", "school": "sand", "construction": "soil2", "railyard": "soil1",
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
            if t.get("subclass") != "link":
                lanes.append(g)
        else:
            polys["bridge_road" if br else "road_minor"].append(g.buffer(w / 2, quad_segs=3))
            if br:
                polys["bridge_curb"].append(g.buffer(w / 2 + 1.2, quad_segs=3))
    for t, g, _ in railways:
        if "_tunnel" in t or t.get("railway") not in ("rail", "light_rail", "tram", "narrow_gauge"):
            continue
        if g.geom_type in ("LineString", "MultiLineString"):
            polys["railbed"].append(g.buffer(2.6, cap_style="flat", quad_segs=2))
            rails.append(g)
    return polys, trees, lanes, rails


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
        if name in ("lane", "rail"):
            lines = lanes if name == "lane" else rails
            layer = Image.new("L", (W, H), 0)
            _draw_lines(ImageDraw.Draw(layer), view, lines, 1)
            m = np.asarray(layer) > 0
            if name == "lane":                      # keep marks on plain road surface only
                m &= cls == C["road_major"]
            cls[m] = C[name]
            continue
        if not polys[name]:
            continue
        geom = unary_union(shapely.make_valid(np.asarray(polys[name], dtype=object)))
        layer = Image.new("L", (W, H), 0)
        _draw_poly(ImageDraw.Draw(layer), view, geom, 1)
        cls[np.asarray(layer) > 0] = C[name]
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

    # base paving: sparse specks
    put(is_("base") & (noise < 0.05), "ground2")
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
    put(is_("rail") & ((xx + yy) % 3 == 0), "grey1")
    put(is_("path") & (noise < 0.15), "sand")
    # individually mapped trees (street trees): 3x3 sprites
    if view is not None and len(trees):
        p = np.rint(view.ground(np.asarray(trees))).astype(int)
        ok = (p[:, 0] > 2) & (p[:, 0] < W - 3) & (p[:, 1] > 3) & (p[:, 1] < H - 2)
        x, y = p[ok, 0], p[ok, 1]
        ok = cls[y, x] != 0
        x, y = x[ok], y[ok]
        for dx, dy, name in [(1, 1, "green0"), (2, 0, "green0"), (-1, 0, "green2"), (0, 0, "green2"), (1, 0, "green2"),
                             (-1, -1, "green2"), (0, -1, "green2"), (1, -1, "green2"), (0, -2, "green2"),
                             (0, -1, "green3"), (-1, -1, "green3"), (0, -2, "green3")]:
            rgb[y + dy, x + dx] = P[name]
    return rgb
