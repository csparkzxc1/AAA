"""Buildings: height / style guessing and painter's-algorithm extrusion."""
import math
import os
import zlib

import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient
from shapely import affinity

from .config import KY, P, SCALE, ZS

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
    ("rgreen0", "rgreen1", "green0"), ("grey2", "grey3", "grey1"), ("brown", "soil2", "soil0"),
]
# Korean apartment paint. One scheme per complex: body wall, base (lowest floors), cap (top floor),
# accent (vertical band on the windowless side wall). All pairs are (lit, dark).
APT_SCHEMES = {
    "ivory":   dict(wall=("cream1", "ground"), accent=("soil2", "soil1"), cap=None, base=("ground2", "grey3"), roof="grey4"),            # 70-80s public housing
    "apricot": dict(wall=("apricot1", "apricot0"), accent=("soil2", "soil1"), cap=("red2", "red1"), base=("soil2", "soil1"), roof="grey4"),     # 90s pastel
    "mint":    dict(wall=("mint1", "mint0"), accent=("rgreen1", "rgreen0"), cap=("rgreen1", "rgreen0"), base=("rgreen1", "rgreen0"), roof="grey4"),
    "navy":    dict(wall=("ground", "ground2"), accent=("navy", "glass0"), cap=("navy", "glass0"), base=("grey2", "grey1"), roof="grey4"),   # 2000s brand look
    "wine":    dict(wall=("sand", "ochre"), accent=("wine", "red0"), cap=("wine", "red0"), base=("soil2", "soil1"), roof="grey4"),
    "teal":    dict(wall=("grey4", "grey3"), accent=("teal", "rgreen0"), cap=("teal", "rgreen0"), base=("grey2", "grey1"), roof="grey5"),
    "grey":    dict(wall=("grey4", "grey3"), accent=("grey1", "outline"), cap=("grey1", "outline"), base=("grey2", "grey1"), roof="grey5"),     # 2010s
    "warm":    dict(wall=("apricot0", "soil2"), accent=("brown", "soil0"), cap=("brown", "soil0"), base=("brown", "soil0"), roof="grey4"),
    "orange":  dict(wall=("ground", "ground2"), accent=("orange1", "soil2"), cap=("grey2", "grey1"), base=("grey2", "grey1"), roof="grey4"),
}
APT_BY_ERA = {"old": ["ivory", "ivory", "apricot", "mint"], "mid": ["apricot", "mint", "apricot", "navy", "wine", "teal", "ivory"],
              "new": ["navy", "grey", "warm", "teal", "wine", "orange", "grey", "warm"]}
SIGNS = ["red1", "orange1", "yellow", "teal", "water1", "green3", "wine", "white"]
ROOF_PAINT = ("rgreen1", "rgreen0")       # green waterproofing paint on flat roofs


def apt_scheme(c, h):
    """Same paint for every block of a complex: complexes are approximated by a 260 m grid."""
    era = "old" if h < 20 else "mid" if h < 62 else "new"
    k = zlib.crc32(f"{int(c.x // 260)}:{int(c.y // 260)}:{era}".encode())
    return APT_BY_ERA[era][k % len(APT_BY_ERA[era])]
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


PUBLIC = {"civic", "public", "government", "hospital", "library", "post_office", "fire_station", "police", "train_station",
          "transportation", "townhall", "museum", "stadium", "sports_centre"} | CHURCH | {"temple", "shrine"}
INDUSTRY = {"industrial", "warehouse", "factory", "manufacture", "greenhouse", "cowshed", "shed", "farm_auxiliary"}
SHOPS = COMMERCIAL | {"supermarket", "parking", "service"}


def category(cls, style, h, area, zone):
    """Land-use category for the game's mini map: res / com / edu / pub / ind / etc.
    Most footprints are tagged just building=yes, so the tag is backed up by the
    surrounding land use and by what the building looks like."""
    if cls in SCHOOL or zone == "school":
        return "edu"
    if cls in PUBLIC:
        return "pub"
    if cls in INDUSTRY:
        return "ind"
    if cls in APT or cls in HOUSE or style in ("apt", "house"):
        return "res"
    if cls in SHOPS or style in ("glass", "tower") or zone == "commercial" or h >= 20:
        return "com"
    if zone == "residential":
        return "res"
    return "etc"


GLASS = [
    (0.20, "glass1", "glass0", "glass2", "glass1", "grey3", "grey5", 3),     # blue
    (0.12, "water1", "glass1", "glass2", "glass0", "grey4", "white", 4),     # light blue
    (0.15, "teal", "rgreen0", "mint1", "rgreen1", "grey3", "grey5", 3),      # green glass
    (0.15, "grey1", "outline", "grey3", "grey2", "grey2", "grey4", 3),       # black glass
    (0.10, "navy", "glass0", "water2", "water1", "grey3", "grey5", 4),       # navy with bright bands
    (0.11, "brown", "soil0", "ochre", "soil2", "grey3", "sand", 3),          # bronze
    (0.17, "grey5", "grey3", "glass2", "water1", "grey4", "white", 3),       # silver with glass bands
]


def colours(style, r, scheme=None):
    """Colour set for a style. wall = (lit, dark); stripe = (lit, dark) or None."""
    pick = lambda seq, v: seq[min(int(v * len(seq)), len(seq) - 1)]
    if style == "house":
        dk, lt, edge = pick(HOUSE_ROOFS, r[1])
        return dict(wall=("grey5", "grey4"), roof=dk, roof_lit=lt, edge=edge, stripe=None, pitch=0)
    if style == "apt":
        sc = APT_SCHEMES[scheme or "ivory"]
        return dict(wall=sc["wall"], roof=sc["roof"], edge="grey2", stripe=("grey2", "grey1"), pitch=3,
                    accent=sc["accent"], cap=sc["cap"], base=sc["base"], apt=True)
    if style == "glass":
        # curtain walls come in more than blue: (share, lit wall, dark wall, stripe lit, stripe dark, roof, edge, pitch)
        v, acc = r[1], 0.0
        for share, w1, w0, s1, s0, rf, ed, pitch in GLASS:
            acc += share
            if v < acc:
                break
        return dict(wall=(w1, w0), roof=rf, edge=ed, stripe=(s1, s0), pitch=pitch)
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
    if r[3] < 0.3:                      # flat roof painted green
        rf, edge = ROOF_PAINT
    sign = pick(SIGNS, r[0]) if r[2] > 0.35 else None      # shop sign band above the ground floor
    return dict(wall=wl, roof=rf, edge=edge, stripe=("grey2", "grey1"), pitch=4, sign=sign)


def _zones(landuse, pts):
    """'residential' / 'commercial' / None for every point, from landuse polygons."""
    out = np.full(len(pts), None, dtype=object)
    for name, keys in (("residential", {"residential"}), ("commercial", {"commercial", "retail"}),
                       ("forest", {"forest", "wood"}), ("school", SCHOOL)):
        polys = [g for t, g, _ in landuse if (t.get("landuse") in keys or t.get("natural") in keys or t.get("amenity") in keys)
                 and g.geom_type in ("Polygon", "MultiPolygon")]
        if polys:
            tree = shapely.STRtree(polys)
            idx = tree.query(pts, predicate="within")
            out[idx[0]] = name
    return out


REGULAR = os.environ.get("TYCOON_REGULAR", "1") != "0"      # snap small footprints to clean pixel directions (see regularise)


def regularise(poly, view, max_area=600.0, min_fill=0.72):
    """Small footprints become rectangles turned to the nearest 'clean' pixel direction.
    Without anti-aliasing only a few slopes draw as even staircases: horizontal, vertical
    and 2:1. On the ground those are the camera's right/look axes and their diagonals, so
    the long side is snapped to the nearest multiple of 45 deg (at most 22.5 deg of turn)
    and the corners are put on the pixel lattice that makes every edge exactly such a line.
    Returns the new polygon, or None to keep the surveyed outline."""
    if poly.area > max_area or poly.interiors:
        return None
    mrr = poly.minimum_rotated_rectangle
    if mrr.geom_type != "Polygon" or mrr.area <= 0 or poly.area / mrr.area < min_fill:
        return None
    c = np.asarray(mrr.exterior.coords)[:4]
    e1, e2 = c[1] - c[0], c[3] - c[0]
    if np.hypot(*e1) < np.hypot(*e2):
        e1, e2 = e2, e1
    L, Wd = np.hypot(*e1), np.hypot(*e2)
    k = (poly.area / (L * Wd)) ** 0.5 * 0.97            # keep the floor area (a little less: fewer overlaps)
    L, Wd = L * k, Wd * k
    ang = math.atan2(e1 @ view.look, e1 @ view.right)    # long side in the (right, look) frame
    q = int(round(ang / (math.pi / 4))) % 4
    cen = np.rint(view.ground([np.asarray(mrr.centroid.coords[0])]))[0]
    if q % 2 == 0:                                       # along the screen axes: an upright rectangle
        a, b = (L, Wd) if q == 0 else (Wd, L)
        hx, hy = max(1, round(a * SCALE / 2)), max(1, round(b * SCALE * KY / 2))
        px = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    else:                                                # along the diagonals: every edge a 2:1 staircase
        a, b = (L, Wd) if q == 1 else (Wd, L)            # a runs along (2,-1) px, b along (2,1) px
        f = SCALE / (2 * math.sqrt(2)) / 2
        na, nb = max(1, round(a * f)), max(1, round(b * f))
        u, v = np.array([2, -1]) * na, np.array([2, 1]) * nb
        px = [-u - v, u - v, u + v, -u + v]
    out = Polygon(view.ground_inv(np.asarray(px, dtype=float) + cen))
    return orient(out, 1.0) if out.is_valid and out.area >= 8 else None


def align(poly, view, max_area=6000.0, min_share=0.7, tol=9.0):
    """Larger right-angled footprints keep their shape but are turned (at most 22.5 deg, about the
    centroid) so that their walls run along the clean pixel directions, like regularise() does
    for small ones. Returns None when the outline has no dominant pair of directions."""
    if poly.area > max_area:
        return None
    ring = np.asarray(poly.exterior.coords)
    e = ring[1:] - ring[:-1]
    ln = np.hypot(e[:, 0], e[:, 1])
    if ln.sum() <= 0:
        return None
    ang = np.arctan2(e @ view.look, e @ view.right)            # in the (right, look) frame
    q = np.pi / 2
    # length-weighted mean direction modulo 90 deg
    m = np.arctan2((ln * np.sin(4 * ang)).sum(), (ln * np.cos(4 * ang)).sum()) / 4
    dev = np.abs((ang - m + q / 2) % q - q / 2)
    if ln[dev < np.radians(tol)].sum() < min_share * ln.sum():
        return None
    turn = round(m / (np.pi / 4)) * (np.pi / 4) - m              # to the nearest multiple of 45 deg
    if abs(turn) < np.radians(1.0):
        return None
    sgn = 1.0 if (view.right[0] * view.look[1] - view.right[1] * view.look[0]) > 0 else -1.0
    out = affinity.rotate(poly, sgn * turn, origin="centroid", use_radians=True)
    return orient(out, 1.0) if out.is_valid else None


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
            if REGULAR and not is_part and bid not in with_parts and not t.get("name"):
                poly = regularise(poly, view) or align(poly, view) or poly
            out.append(dict(id=bid, parent=t.get("parent"), name=t.get("name", ""), cls=cls, poly=poly, h=h, min_h=min_h, style=style,
                            col=colours(style, r, apt_scheme(anchor, h) if style == "apt" else None), r=r, src=src,
                            cat=category(cls, style, h, area, zone),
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


def grounds(blds):
    """Ground under and around the buildings: paved lots, and lawns around apartment blocks."""
    lot = [b["poly"] for b in blds if b["style"] != "apt"]
    apt = [b["poly"] for b in blds if b["style"] == "apt"]
    mk = lambda g, r: [shapely.union_all(shapely.buffer(np.asarray(g, dtype=object), r, quad_segs=2))] if g else []
    return mk(lot, 7.0), mk(apt, 20.0)


def shadow_mask(blds, view, length=0.9, cap=80.0):
    """Shadows on the ground raster: every footprint swept away from the light
    (the light comes from screen-left, so shadows fall to the right and a little towards the camera)."""
    d = view.right * 0.9 - view.look * 0.45
    d = d / np.hypot(*d)
    img = Image.new("L", (view.W, view.Hf), 0)
    dr = ImageDraw.Draw(img)
    for b in blds:
        ring = np.asarray(b["poly"].exterior.coords)
        sh = min(b["h"] * length, cap)
        hull = shapely.MultiPoint(np.vstack([ring, ring + d * sh])).convex_hull
        if hull.geom_type == "Polygon":
            dr.polygon([tuple(p) for p in view.ground(np.asarray(hull.exterior.coords))], fill=1)
    return np.asarray(img) > 0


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
        self.iimg = Image.new("I", (scene.shape[1], scene.shape[0]), -1)   # which building covers each pixel (for the game: tap a building)
        self.idd = ImageDraw.Draw(self.iimg)
        self.cur = -1
        self.wimg = Image.new("L", (scene.shape[1], scene.shape[0]), 0)    # 255 on wall pixels, 0 on roofs (for night lights)
        self.wd = ImageDraw.Draw(self.wimg)
        self.simg = Image.new("L", (scene.shape[1], scene.shape[0]), 0)    # 255 where a taller neighbour shades a roof
        self.sd = ImageDraw.Draw(self.simg)
        self.tree = None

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
        elen = np.hypot(e[:, 0], e[:, 1])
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
            self.idd.polygon(quad, fill=self.cur)
            wpx, hpx = abs(gx[j] - gx[i]), int(min(by[i] - ty[i], by[j] - ty[j]))
            self.wd.polygon(quad, fill=255 if hpx >= 5 and wpx >= 3 else 0)
            self.sd.polygon(quad, fill=0)
            side = col.get("apt") and elen[i] < 17.0 and elen[i] < 0.6 * elen.max()     # windowless gable wall
            if self.textured and stripes and col["stripe"] and wpx >= 3 and not side:
                pitch = col["pitch"]
                n = (hpx - 1) // pitch
                fill = P[col["stripe"][k]]
                for s in range(1, n + 1):
                    d.line([(gx[i], ty[i] + s * pitch), (gx[j], ty[j] + s * pitch)], fill=fill)
            if self.textured and stripes and wpx >= 3 and hpx >= 8:
                band = lambda a, b, c_: d.polygon([(gx[i], ty[i] + a), (gx[j], ty[j] + a), (gx[j], ty[j] + b), (gx[i], ty[i] + b)], fill=P[c_])
                if col.get("apt"):
                    if side and col["accent"] and wpx >= 5:       # painted band down the side wall
                        x0, x1 = sorted((gx[i], gx[j])); m0, m1 = x0 + (x1 - x0) * 0.34, x0 + (x1 - x0) * 0.66
                        yat = lambda x, y_: y_[i] + (y_[j] - y_[i]) * (x - gx[i]) / (gx[j] - gx[i])
                        d.polygon([(m0, yat(m0, ty) + 1), (m1, yat(m1, ty) + 1), (m1, yat(m1, by)), (m0, yat(m0, by))], fill=P[col["accent"][k]])
                    if side and wpx >= 6 and hpx >= 14:           # block number near the top
                        xm = (gx[i] + gx[j]) // 2; ym = (ty[i] + ty[j]) // 2 + 4
                        d.line([(xm - 1, ym), (xm + 1, ym)], fill=P["outline"]); d.point((xm, ym + 2), fill=P["outline"])
                    if col["cap"] and hpx >= 20:
                        band(1, 5, col["cap"][k])
                    if col["base"] and hpx >= 20:
                        d.polygon([(gx[i], by[i] - 6), (gx[j], by[j] - 6), (gx[j], by[j]), (gx[i], by[i])], fill=P[col["base"][k]])
                elif col.get("sign") and lit[i] and hpx >= 7 and wpx >= 5:
                    d.polygon([(gx[i], by[i] - 5), (gx[j], by[j] - 5), (gx[j], by[j] - 3), (gx[i], by[i] - 3)], fill=P[col["sign"]])
            # crisp vertical corner where two walls meet, dark line where the wall meets the ground
            d.line([(gx[i], ty[i]), (gx[i], by[i])], fill=P[col["wall"][1]])
            if self.textured and z_bot is None and hpx >= 4:
                d.line([(gx[i], by[i]), (gx[j], by[j])], fill=P["grey1"])
        if self.textured and z_bot is None and order:                  # dark silhouette edges left and right
            ends = [k_ for i in order for k_ in (i, nxt[i])]
            for k_ in (min(ends, key=lambda q: gx[q]), max(ends, key=lambda q: gx[q])):
                if by[k_] - ty[k_] >= 6:
                    d.line([(gx[k_], ty[k_]), (gx[k_], by[k_])], fill=P["outline"])
        roof = [(int(x), int(y)) for x, y in zip(gx, ty)]
        d.polygon(roof, fill=P[col["roof"]], outline=P[col["edge"]])
        dd.polygon(roof, fill=depth)
        self.idd.polygon(roof, fill=self.cur)
        self.wd.polygon(roof, fill=0)
        self.sd.polygon(roof, fill=0)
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
        if self.textured and self.tree is not None and b["min_h"] <= 0:
            self.roof_shadow(b, poly, h, to_roof)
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
                    cc = dict(wall=col.get("cap") or ("grey4", "grey2"), roof="grey5" if col["roof"] != "grey5" else "white",
                              edge="grey2", stripe=None, pitch=0)
                    self.prism(np.asarray(orient(bx, 1.0).exterior.coords)[:-1], cc, h + 3.0, z_bot=h,
                               zref=zref, depth=depth)

        if b["style"] in ("block", "glass", "tower", "school") and poly.area > 450:
            # roof-top plant: a few cooling units
            x0, y0, x1, y1 = poly.bounds
            for q in range(3 + int(poly.area > 1500) * 3):
                rr = _rnd(f"{b['id']}:{q}")
                cx, cy = x0 + (x1 - x0) * rr[0], y0 + (y1 - y0) * rr[1]
                bx = box(cx - 1.6, cy - 1.1, cx + 1.6, cy + 1.1)
                if poly.contains(bx.buffer(1.5)):
                    cc = dict(wall=("grey4", "grey2"), roof="white" if rr[2] < 0.6 else "grey5", edge="grey2", stripe=None, pitch=0)
                    self.prism(np.asarray(orient(bx, 1.0).exterior.coords)[:-1], cc, h + 1.6, z_bot=h, zref=zref, depth=depth)
        if b["style"] in ("block", "house") and 40 < poly.area <= 260 and b["r"][0] < 0.3:
            # roof-top water tank
            c = poly.representative_point()
            tank = dict(wall=("yellow", "orange1") if b["r"][1] < 0.6 else ("water2", "water1"), roof="white", edge="grey2", stripe=None, pitch=0)
            self.circle((c.x, c.y), 1.3, tank, h + 2.2, h, zref, depth)

    def roof_shadow(self, b, poly, h, to_roof, length=0.9, cap=80.0):
        """Mark the part of this roof that taller neighbours shade (same light as shadow_mask)."""
        tree, polys, hs = self.tree
        for k in tree.query(poly.buffer(cap)):
            dh = hs[k] - h
            if dh < 4.0 or polys[k] is b["poly"]:
                continue
            ring = np.asarray(polys[k].exterior.coords)
            hull = shapely.MultiPoint(np.vstack([ring, ring + self.sdir * min(dh * length, cap)])).convex_hull
            part = hull.intersection(poly) if hull.geom_type == "Polygon" else None
            for q in getattr(part, "geoms", [part] if part is not None else []):
                if q.geom_type == "Polygon" and q.area > 4:
                    self.sd.polygon(to_roof(np.asarray(q.exterior.coords)[:-1]), fill=255)

    def finish(self, scene, depth):
        arr = np.asarray(self.img).copy()
        sm = np.asarray(self.simg) > 0
        if sm.any():                                   # shaded roofs: each colour to the nearest darker palette colour
            pal = np.array(list(P.values()), np.int32)
            px = arr[sm].astype(np.int32)
            key = px[:, 0] << 16 | px[:, 1] << 8 | px[:, 2]
            uniq, inv = np.unique(key, return_inverse=True)
            lut = np.zeros((len(uniq), 3), np.uint8)
            for n, u in enumerate(uniq):
                c = np.array([u >> 16, (u >> 8) & 255, u & 255])
                t = c * 0.68
                dark = pal[pal.sum(1) < c.sum() - 20]
                lut[n] = dark[((dark - t) ** 2).sum(1).argmin()] if len(dark) else c
            arr[sm] = lut[inv]
        bd = np.asarray(self.dimg)
        hide = (bd >= 0) & (depth > bd + 3)        # terrain nearer to the camera than the building
        arr[hide] = scene[hide]
        self.bdepth = np.where(hide, -1, bd)      # per pixel: flat row of the building drawn there, -1 = none
        self.walls = (np.asarray(self.wimg) > 0) & ~hide
        self.bid = np.where(hide, -1, np.asarray(self.iimg))
        return arr


def draw(scene, depth, blds, view, terr, textured, extra=()):
    p = Painter(scene, view, terr, textured)
    real = [b for b in blds if "sprite" not in b and b.get("min_h", 0) <= 0]
    if textured and real:
        d = view.right * 0.9 - view.look * 0.45
        p.sdir = d / np.hypot(*d)
        polys = [b["poly"] for b in real]
        p.tree = (shapely.STRtree(polys), polys, np.array([b["h"] for b in real]))
    items = sorted(list(blds) + list(extra), key=lambda b: b["key"])
    for n, b in enumerate(items):
        if "sprite" in b:
            p.cur = -1
            b["sprite"](p, b)
        else:
            p.cur = b["_pid"] = n
            p.building(b)
    out = p.finish(scene, depth)
    draw.building_depth = p.bdepth            # kept for the game export (occlusion mask)
    draw.walls = p.walls
    draw.bid = p.bid
    return out
