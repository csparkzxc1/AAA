"""Buildings: height / style guessing and painter's-algorithm extrusion."""
import zlib

import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient
from shapely import affinity

from .config import P, ZS

APT = {"apartments", "dormitory"}
HOUSE = {"house", "detached", "terrace", "residential", "semidetached_house", "hut", "bungalow"}
SCHOOL = {"school", "university", "college", "kindergarten"}
CHURCH = {"church", "cathedral", "chapel"}
CANOPY = {"roof", "shelter", "pavilion", "carport"}
COMMERCIAL = {"commercial", "office", "retail", "hotel"}

HOUSE_ROOFS = [  # (dark half, lit half, edge)
    ("red1", "red2", "red0"), ("red1", "red2", "red0"),
    ("orange1", "orange2", "red1"), ("orange1", "orange2", "soil1"),
    ("water1", "water2", "glass1"), ("water1", "water2", "glass1"), ("water0", "water1", "glass0"),
]
BLOCK_WALLS = [("white", "grey4"), ("grey5", "grey3"), ("sand", "ochre"), ("grey4", "grey2"), ("grey5", "grey4")]
BLOCK_ROOFS = [("grey4", "grey2"), ("grey3", "grey1"), ("grey5", "grey3"), ("ground2", "grey2")]


def _f(v):
    try:
        return float(str(v).replace("m", "").strip())
    except (TypeError, ValueError):
        return None


def _rnd(bid, n=4):
    h = zlib.crc32(str(bid).encode())
    return [((h >> (8 * i)) & 255) / 255.0 for i in range(n)]


def estimate_height(cls, area, zone, r):
    """Height in metres when OSM has neither height nor building:levels."""
    if cls in CANOPY:
        return 4.5
    if zone == "forest":            # huts, pavilions and park offices in the woods
        return 3.0 * (1 + round(r)) if area < 600 else 9.0
    if cls in HOUSE:
        fl = 2 + round(r * 1.4)
    elif cls in APT:
        fl = 12 + round(r * 8) if area > 400 else 4 + round(r * 2)
    elif cls in SCHOOL:
        fl = 4 + round(r)
    elif cls in CHURCH:
        fl = 4 + round(r * 2)
    else:
        if area < 60:
            fl = 1 + round(r * 1.2)
        elif area < 150:
            fl = 2 + round(r * 1.5)
        elif area < 300:
            fl = 3 + round(r * 2)
        elif area < 800:
            fl = 4 + round(r * 4)
        elif area < 2000:
            fl = 5 + round(r * 7)
        else:
            fl = 4 + round(r * 6)
        if zone == "commercial" or cls in COMMERCIAL:
            fl = round(fl * 1.35)
    return fl * 3.0


def style_of(cls, h, area, zone, r):
    if cls in CANOPY:
        return "canopy"
    if cls in APT or (cls == "residential" and h >= 18):
        return "apt"
    if h >= 34:
        return "glass" if r < 0.8 else "tower"
    if cls in HOUSE:
        return "house"
    if cls in SCHOOL:
        return "school"
    if cls in CHURCH:
        return "church"
    if cls == "yes" and h <= 12.5 and area < 260 and zone != "commercial":
        return "house"
    if cls in COMMERCIAL and h >= 22:
        return "glass" if r < 0.5 else "block"
    return "block"


def colours(style, r):
    """Colour set for a style. wall = (lit, dark); stripe = (lit, dark) or None."""
    pick = lambda seq, v: seq[min(int(v * len(seq)), len(seq) - 1)]
    if style == "house":
        dk, lt, edge = pick(HOUSE_ROOFS, r[1])
        return dict(wall=("grey5", "grey4"), roof=dk, roof_lit=lt, edge=edge, stripe=None, pitch=0)
    if style == "apt":
        return dict(wall=("white", "grey4"), roof="grey5", edge="grey3", stripe=("grey3", "grey2"), pitch=3)
    if style == "glass":
        if r[1] < 0.6:
            return dict(wall=("glass1", "glass0"), roof="grey3", edge="grey5", stripe=("glass2", "glass1"), pitch=3)
        return dict(wall=("water1", "glass1"), roof="grey4", edge="white", stripe=("glass2", "glass0"), pitch=4)
    if style == "tower":
        return dict(wall=("grey5", "grey3"), roof="grey4", edge="grey2", stripe=("glass1", "glass0"), pitch=4)
    if style == "school":
        return dict(wall=("sand", "soil2"), roof="teal", edge="green0", stripe=("soil1", "soil0"), pitch=4)
    if style == "church":
        return dict(wall=("red2", "red0"), roof="grey1", edge="outline", stripe=None, pitch=0)
    if style == "canopy":
        return dict(wall=("grey3", "grey2"), roof="grey5", edge="grey3", stripe=None, pitch=0)
    wl = pick(BLOCK_WALLS, r[1])
    rf, edge = pick(BLOCK_ROOFS, r[2])
    return dict(wall=wl, roof=rf, edge=edge, stripe=("grey2", "grey1"), pitch=4)


def _zones(landuse, pts):
    """'residential' / 'commercial' / None for every point, from landuse polygons."""
    out = np.full(len(pts), None, dtype=object)
    for name, keys in (("residential", {"residential"}), ("commercial", {"commercial", "retail"}),
                       ("forest", {"forest", "wood"})):
        polys = [g for t, g, _ in landuse if (t.get("landuse") in keys or t.get("natural") in keys)
                 and g.geom_type in ("Polygon", "MultiPolygon")]
        if polys:
            tree = shapely.STRtree(polys)
            idx = tree.query(pts, predicate="within")
            out[idx[0]] = name
    return out


def prepare(feats, view, landuse):
    """-> list of building dicts ready to draw (unsorted)."""
    feats = [(t, g, i) for t, g, i in feats
             if "_tunnel" not in t and g.geom_type in ("Polygon", "MultiPolygon") and g.area >= 8]
    cents = shapely.centroid(np.asarray([g for _, g, _ in feats], dtype=object))
    inside = shapely.within(cents, view.bbox_poly)
    zones = _zones(landuse, cents)
    parents = {i: (t, g) for t, g, i in feats if "building" in t}
    with_parts = {t.get("parent") for t, g, i in feats if "building:part" in t}
    out = []
    for (t, g, bid), c, ok, zone in zip(feats, cents, inside, zones):
        if not ok:
            continue
        r = _rnd(bid)
        is_part = "building:part" in t
        cls = t.get("building", "yes")
        h = _f(t.get("height"))
        lv = _f(t.get("building:levels"))
        src = "height" if h else "levels" if lv else "estimate"
        if is_part:
            pt, pg = parents.get(t.get("parent"), ({}, g))
            cls = pt.get("building", "yes")
            if not h:
                h = lv * 3.0 if lv else _f(pt.get("height")) or 9.0
            anchor = pg.centroid
            area = pg.area
        else:
            area = g.area
            if not h:
                h = lv * 3.0 if lv else estimate_height(cls, area, zone, r[0])
            anchor = c
        h = max(h, 2.5)
        min_h = min(_f(t.get("min_height")) or 0.0, h - 1.0)
        style = style_of(cls, h, area, zone, r[3])
        if bid in with_parts and not is_part:
            # the parts carry the real shape: keep the outline only as a low plinth
            h, src = min(h, 4.0), src + "+parts"
        depth = float(view.ground([[anchor.x, anchor.y]])[0, 1])
        for poly in getattr(g, "geoms", [g]):
            if poly.area < 8:
                continue
            poly = orient(poly, 1.0)
            out.append(dict(id=bid, parent=t.get("parent"), name=t.get("name", ""), cls=cls, poly=poly, h=h, min_h=min_h, style=style,
                            col=colours(style, r), r=r, src=src,
                            key=(depth, 1 if is_part else 0, h)))
    return out


def declutter(blds, road_major, road_minor):
    """Keep buildings off the roads.
    * footprints with no height/levels tag that sit mostly on a main road (bus-stop
      canopies, false ML footprints, deck structures) are dropped;
    * returns the minor-road surface with all remaining footprints cut out, so an
      over-wide alley never runs underneath a house."""
    geoms = np.asarray([b["poly"] for b in blds], dtype=object)
    shapely.prepare(road_major)
    frac = shapely.area(shapely.intersection(geoms, road_major)) / shapely.area(geoms)
    drop = (frac > 0.5) & np.array([b["src"].startswith("estimate") for b in blds])
    kept = [b for b, d in zip(blds, drop) if not d]
    foot = shapely.union_all(shapely.buffer(np.asarray([b["poly"] for b in kept], dtype=object), 0.7))
    return kept, int(drop.sum()), road_minor.difference(foot)


# ------------------------------------------------------------------ drawing
class Painter:
    """Draws extruded prisms into the scene and, in parallel, into a depth image so
    terrain that lies in front of a building can win afterwards."""

    def __init__(self, scene, view, terr, textured):
        self.view, self.terr, self.textured = view, terr, textured
        self.img = Image.fromarray(scene)
        self.d = ImageDraw.Draw(self.img)
        self.dimg = Image.new("I", (scene.shape[1], scene.shape[0]), -1)
        self.dd = ImageDraw.Draw(self.dimg)

    def screen(self, xy):
        """metres -> (integer flat px, terrain height px per vertex)"""
        g = self.view.ground(xy)
        return np.rint(g).astype(int), self.terr.dz_at(g)

    def prism(self, ring, col, z_top, z_bot=None, zref=None, depth=None, stripes=True):
        """ring: CCW (N,2) metres without the closing point. z_* in metres above `zref`
        (terrain px under the footprint; computed when None). z_bot None = walls reach the ground."""
        g, dzv = self.screen(ring)
        if zref is None:
            zref = int(round(dzv.mean()))
            z_top = max(z_top, (dzv.max() - zref) / ZS + 2.5)     # never sink into a slope
        top = self.terr.top
        ty = g[:, 1] + top - zref - int(round(z_top * ZS))
        by = g[:, 1] + top - (dzv if z_bot is None else zref + int(round(z_bot * ZS)))
        by = np.maximum(by, ty + 1)
        gx = g[:, 0]
        if depth is None:
            depth = int(g[:, 1].max())
        nxt = np.roll(np.arange(len(ring)), -1)
        e = ring[nxt] - ring
        nrm = np.column_stack([e[:, 1], -e[:, 0]])                 # outward for CCW rings
        facing = nrm @ (-self.view.look) > 1e-9
        lit = nrm @ self.view.right < 0
        order = [i for i in np.argsort(g[:, 1] + g[nxt, 1]) if facing[i]]
        d, dd = self.d, self.dd
        for i in order:
            j = nxt[i]
            quad = [(gx[i], by[i]), (gx[j], by[j]), (gx[j], ty[j]), (gx[i], ty[i])]
            k = 0 if lit[i] else 1
            d.polygon(quad, fill=P[col["wall"][k]])
            dd.polygon(quad, fill=depth)
            if self.textured and stripes and col["stripe"] and abs(gx[j] - gx[i]) >= 3:
                pitch = col["pitch"]
                n = int(min(by[i] - ty[i], by[j] - ty[j]) - 1) // pitch
                fill = P[col["stripe"][k]]
                for s in range(1, n + 1):
                    d.line([(gx[i], ty[i] + s * pitch), (gx[j], ty[j] + s * pitch)], fill=fill)
            # crisp vertical corner where two walls meet
            d.line([(gx[i], ty[i]), (gx[i], by[i])], fill=P[col["wall"][1]])
        roof = [(int(x), int(y)) for x, y in zip(gx, ty)]
        d.polygon(roof, fill=P[col["roof"]], outline=P[col["edge"]])
        dd.polygon(roof, fill=depth)
        return zref, depth

    def zref_of(self, ring):
        return int(round(self.screen(ring)[1].mean()))

    def circle(self, c, r, col, z_top, z_bot, zref, depth=None):
        ring = np.asarray(orient(shapely.Point(c).buffer(r, quad_segs=5), 1.0).exterior.coords)[:-1]
        return self.prism(ring, col, z_top, z_bot=z_bot, zref=zref, depth=depth, stripes=False)

    def dome(self, c, r, col, z0, height, zref, depth=None, n=5):
        """Stack of shrinking discs -> stepped pixel dome."""
        for k in range(n):
            a0, a1 = k / n, (k + 1) / n
            self.circle(c, r * np.sqrt(1 - a0 * a0), col, z0 + height * a1, z0 + height * a0, zref, depth)

    def building(self, b):
        poly, col, h = b["poly"], b["col"], b["h"]
        ring = np.asarray(poly.exterior.coords)[:-1]
        zref, depth = self.prism(ring, col, h, z_bot=b["min_h"] if b["min_h"] > 0 else None)
        if b.get("eaves"):
            # hanok: tiled roof slab that overhangs the walls
            poly = orient(poly.buffer(b["eaves"], join_style="mitre"), 1.0)
            rc = dict(col, wall=("grey2", "outline"), stripe=None)
            self.prism(np.asarray(poly.exterior.coords)[:-1], rc, h + 1.6, z_bot=h, zref=zref, depth=depth)
            h += 1.6
        top = self.terr.top
        to_roof = lambda xy: [(int(x), int(y) + top - zref - int(round(h * ZS)))
                              for x, y in np.rint(self.view.ground(xy)).astype(int)]
        for hole in poly.interiors:                               # courtyards
            if Polygon(hole).area > 30:
                self.d.polygon(to_roof(np.asarray(hole.coords)[:-1]), fill=P["grey1"], outline=P[col["edge"]])
        if not self.textured:
            return
        if b["style"] in ("house", "hanok") and poly.area > 30:
            # two-tone "gabled" roof: split along the long axis, lit half towards the light
            rect = poly.minimum_rotated_rectangle
            if rect.geom_type == "Polygon":
                rc = np.asarray(rect.exterior.coords)
                e1, e2 = rc[1] - rc[0], rc[2] - rc[1]
                axis = e1 if e1 @ e1 >= e2 @ e2 else e2
                axis = axis / (np.hypot(*axis) + 1e-9)
                nrm = np.array([-axis[1], axis[0]])
                if nrm @ self.view.right > 0:
                    nrm = -nrm
                c = np.array(rect.centroid.coords[0])
                far = 500.0
                half = Polygon([c - axis * far, c + axis * far, c + axis * far + nrm * far, c - axis * far + nrm * far])
                part = poly.intersection(half)
                for q in getattr(part, "geoms", [part]):
                    if q.geom_type == "Polygon" and q.area > 3:
                        self.d.polygon(to_roof(np.asarray(q.exterior.coords)[:-1]),
                                       fill=P[col["roof_lit"]], outline=P[col["edge"]])
        elif b["style"] in ("block", "glass", "apt", "tower", "school") and poly.area > 140 and b["r"][2] < 0.8:
            # roof-top stair / machine room
            rect = poly.minimum_rotated_rectangle
            c = poly.centroid
            if rect.geom_type == "Polygon" and poly.contains(c):
                rc = np.asarray(rect.exterior.coords)
                ang = np.degrees(np.arctan2(*(rc[1] - rc[0])[::-1]))
                s = float(np.clip(np.sqrt(poly.area) * 0.22, 3.0, 12.0))
                bx = affinity.rotate(box(c.x - s / 2, c.y - s * 0.35, c.x + s / 2, c.y + s * 0.35), ang, origin=(c.x, c.y))
                if poly.contains(bx):
                    cc = dict(wall=("grey4", "grey2"), roof="grey5" if col["roof"] != "grey5" else "white",
                              edge="grey2", stripe=None, pitch=0)
                    self.prism(np.asarray(orient(bx, 1.0).exterior.coords)[:-1], cc, h + 3.0, z_bot=h,
                               zref=zref, depth=depth)

    def finish(self, scene, depth):
        arr = np.asarray(self.img).copy()
        bd = np.asarray(self.dimg)
        hide = (bd >= 0) & (depth > bd + 3)        # terrain nearer to the camera than the building
        arr[hide] = scene[hide]
        self.bdepth = np.where(hide, -1, bd)      # per pixel: flat row of the building drawn there, -1 = none
        return arr


def draw(scene, depth, blds, view, terr, textured, extra=()):
    p = Painter(scene, view, terr, textured)
    items = sorted(list(blds) + list(extra), key=lambda b: b["key"])
    for b in items:
        if "sprite" in b:
            b["sprite"](p, b)
        else:
            p.building(b)
    out = p.finish(scene, depth)
    draw.building_depth = p.bdepth            # kept for the game export (occlusion mask)
    return out
