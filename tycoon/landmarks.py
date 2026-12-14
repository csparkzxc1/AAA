"""Stage 5: hand-made fixes for landmarks the generic rules get wrong.

Landmarks are located by coordinate (lon, lat) and matched to the OSM footprint
that contains / is nearest to that point, so this keeps working when ids change."""
import numpy as np
from shapely.geometry import Point
from shapely.geometry.polygon import orient

from .config import P
from .osm import TO_5179

LM = {
    "tower": (126.98823, 37.55117),         # N Seoul Tower
    "old_station": (126.97170, 37.55600),   # Culture Station Seoul 284 (1925 station)
    "new_station": (126.97060, 37.55470),   # KTX Seoul Station
    "junghwajeon": (126.97500, 37.56580),   # Deoksugung main hall
    "daehanmun": (126.97690, 37.56505),     # Deoksugung main gate
    "cityhall": (126.97800, 37.56670),      # Seoul City Hall (new glass building)
    "library": (126.97775, 37.56625),       # old City Hall = Seoul Metropolitan Library
    "plaza": (126.97790, 37.56550),         # Seoul Plaza lawn
    "ddp": (127.00940, 37.56670),           # Dongdaemun Design Plaza
}
STONE_NAMES = ("석조전", "국립현대미술관", "중명전")
_state = {}


def pt(name):
    return Point(*TO_5179.transform(*LM[name]))


def _find(blds, name, maxd=30, parts=False):
    """Largest building footprint within `maxd` m of the landmark point (parts excluded)."""
    p = pt(name)
    cand = [b for b in blds if "sprite" not in b and (parts or b["parent"] is None)
            and b["cls"] not in ("roof",) and b["poly"].distance(p) < maxd]
    # a footprint containing the point wins (largest first), otherwise the nearest one
    cand.sort(key=lambda b: (0, -b["poly"].area) if b["poly"].distance(p) < 0.5 else (1, b["poly"].distance(p)))
    return cand[0] if cand else None


def _family(blds, b):
    return [x for x in blds if "sprite" not in x and (x is b or x["parent"] == b["id"])]


def patch_ground(polys, view):
    # Seoul Plaza is tagged leisure=park -> plain lawn instead of a wooded park
    p = pt("plaza")
    for g in list(polys["park"]):
        if g.area < 9000 and g.contains(p):
            polys["park"].remove(g)
            polys["pitch_g"].append(g)
    # Deoksugung: the palace compound is the park polygon around Junghwajeon
    p = pt("junghwajeon")
    pal = [g for g in polys["park"] if g.area < 150000 and g.contains(p)]
    if pal:
        _state["palace"] = pal[0]
        polys["sand"].append(p.buffer(42).intersection(pal[0]))            # granite/sand court
        polys["sand"].append(pt("daehanmun").buffer(22).intersection(pal[0].buffer(15)))


def patch_buildings(blds, view):
    out = list(blds)
    report = []

    # ---- N Seoul Tower: replace the mapped parts with a hand-built tower ------
    b = _find(out, "tower")
    if b:
        fam = _family(out, b)
        out = [x for x in out if all(x is not f for f in fam)]
        b.update(h=6.0, style="block", src="landmark",
                 col=dict(wall=("grey5", "grey3"), roof="grey4", edge="grey2", stripe=("grey2", "grey1"), pitch=4))
        out.append(b)
        c = np.array(pt("tower").coords[0])

        def tower(p, item, c=c):
            zref = p.zref_of(np.array([c]))
            d = int(p.view.ground([c])[0, 1]) + 12
            conc = dict(wall=("grey5", "grey3"), roof="grey4", edge="grey2", stripe=None, pitch=0)
            glass = dict(wall=("glass1", "glass0"), roof="grey4", edge="grey2", stripe=None, pitch=0)
            white = dict(wall=("white", "grey4"), roof="grey5", edge="grey3", stripe=None, pitch=0)
            p.circle(c, 9.0, conc, 14, 6, zref, d)            # base drum
            p.circle(c, 6.0, conc, 92, 14, zref, d)           # shaft
            p.circle(c, 8.5, white, 100, 92, zref, d)         # flare under the pod
            p.circle(c, 13.0, glass, 104, 100, zref, d)       # observation decks
            p.circle(c, 14.0, white, 107, 104, zref, d)
            p.circle(c, 13.5, glass, 111, 107, zref, d)
            p.circle(c, 12.0, white, 115, 111, zref, d)
            p.circle(c, 8.0, conc, 121, 115, zref, d)
            z, k = 121.0, 0
            while z < 228:                                    # red / white antenna mast
                seg = dict(wall=(("red1", "red0") if k % 2 == 0 else ("white", "grey4")),
                           roof="grey3", edge="grey2", stripe=None, pitch=0)
                p.circle(c, 2.4 if z < 180 else 1.7, seg, z + 9, z, zref, d)
                z, k = z + 9, k + 1
            p.circle(c, 0.9, dict(wall=("red1", "red0"), roof="red1", edge="red0", stripe=None, pitch=0), 236.7, z, zref, d)

        out.append(dict(key=(b["key"][0] + 0.5, 2, 0), sprite=tower))
        report.append("N Seoul Tower")

    # ---- Seoul Station ---------------------------------------------------------
    b = _find(out, "old_station")
    if b:
        brick = dict(wall=("red2", "red0"), roof="grey2", edge="grey1", stripe=("sand", "soil1"), pitch=4)
        for x in _family(out, b):
            x.update(h=15.0 if x is b else 16.5, min_h=0.0, style="brick", col=brick, src="landmark")
        c = np.array(b["poly"].centroid.coords[0])
        ring = np.asarray(b["poly"].exterior.coords)[:-1]

        def dome(p, item, c=c, ring=ring):
            zref = p.zref_of(ring)
            d = int(p.view.ground(ring)[:, 1].max())
            cu = dict(wall=("teal", "green0"), roof="teal", edge="green0", stripe=None, pitch=0)
            p.circle(c, 8.5, dict(wall=("sand", "soil2"), roof="grey2", edge="grey1", stripe=None, pitch=0), 19, 15, zref, d)
            p.dome(c, 8.0, cu, 19, 8, zref, d)
            p.circle(c, 1.0, cu, 30, 27, zref, d)

        out.append(dict(key=(b["key"][0], 3, 0), sprite=dome))
        report.append("old Seoul Station")
    b = _find(out, "new_station")
    if b:
        b.update(h=21.0, style="glass", src="landmark",
                 col=dict(wall=("glass2", "water1"), roof="grey5", edge="white", stripe=("white", "glass1"), pitch=4))
        report.append("Seoul Station (KTX)")

    # ---- Deoksugung --------------------------------------------------------------
    pal = _state.get("palace")
    if pal is not None:
        zone = pal.buffer(12)
        hanok = dict(wall=("red1", "red0"), roof="grey1", roof_lit="grey2", edge="outline", stripe=None, pitch=0)
        stone = dict(wall=("white", "grey4"), roof="grey3", edge="grey5", stripe=("grey4", "grey3"), pitch=4)
        stone_ids = {x["id"] for x in out if "sprite" not in x and any(n in x["name"] for n in STONE_NAMES)}
        n = 0
        for x in out:
            if "sprite" in x or not zone.contains(x["poly"].centroid):
                continue
            if x["id"] in stone_ids or x["parent"] in stone_ids:
                x.update(style="stone", col=stone)
                if x["src"].startswith("estimate"):
                    x["h"] = 14.0 if "+parts" not in x["src"] else x["h"]
                continue
            a = x["poly"].area
            x.update(style="hanok", col=hanok, eaves=1.6 if a > 60 else 0.8, src="landmark",
                     h=9.0 if "중화전" in x["name"] else 6.5 if a > 250 else 4.5 if a > 60 else 3.0)
            n += 1
        report.append(f"Deoksugung ({n} halls)")

    # ---- Seoul City Hall + old City Hall (library) ---------------------------
    b = _find(out, "cityhall")
    if b:
        b.update(h=52.0, style="glass", src="landmark",
                 col=dict(wall=("glass2", "water1"), roof="glass2", edge="white", stripe=("white", "glass1"), pitch=3))
        # drop the big canopy polygon mapped over it
        out = [x for x in out if "sprite" in x or not (x["cls"] == "roof" and x["poly"].intersects(b["poly"])
                                                      and x["poly"].area > 1000)]
        report.append("Seoul City Hall")
    b = _find(out, "library")
    if b:
        old = dict(wall=("sand", "ochre"), roof="grey2", edge="grey1", stripe=("soil2", "soil1"), pitch=4)
        fam = _family(out, b)
        for x in fam:
            x.update(style="stone", col=old, src="landmark")
        c = np.array(b["poly"].centroid.coords[0])
        ring = np.asarray(b["poly"].exterior.coords)[:-1]

        def turret(p, item, c=c, ring=ring):
            zref = p.zref_of(ring)
            d = int(p.view.ground(ring)[:, 1].max())
            p.circle(c, 4.0, dict(old, stripe=None), 27, 19, zref, d)
            p.dome(c, 4.0, dict(wall=("teal", "green0"), roof="teal", edge="green0", stripe=None, pitch=0), 27, 4, zref, d, n=3)

        out.append(dict(key=(b["key"][0], 3, 0), sprite=turret))
        report.append("old City Hall / Seoul Library")

    # ---- DDP: silver blob built from inset contour layers -----------------------
    b = _find(out, "ddp")
    if b:
        out = [x for x in out if x is not b]
        poly = b["poly"].simplify(0.8)

        def ddp(p, item, poly=poly):
            ring0 = np.asarray(poly.exterior.coords)[:-1]
            zref = p.zref_of(ring0)
            d = int(p.view.ground(ring0)[:, 1].max())
            insets = [0, 2.5, 6, 10, 15, 21, 28, 36]
            tops = [9, 15, 20, 24, 27, 29, 30.5, 31.5]
            z0 = None
            for k, (ins, zt) in enumerate(zip(insets, tops)):
                g = poly.buffer(-ins, join_style="round")
                for q in getattr(g, "geoms", [g]):
                    if q.is_empty or q.area < 60:
                        continue
                    col = dict(wall=("white", "grey3"), roof="grey5" if k % 2 == 0 else "grey4",
                               edge="white" if k % 2 == 0 else "grey5", stripe=None, pitch=0)
                    p.prism(np.asarray(orient(q, 1.0).exterior.coords)[:-1], col, zt, z_bot=z0, zref=zref, depth=d,
                            stripes=False)
                z0 = zt

        out.append(dict(key=b["key"], sprite=ddp))
        report.append("DDP")
    print("[landmarks] patched:", ", ".join(report))
    return out


def sprites(view, terr):
    return ()


# ---------------------------------------------------------------- other cities
MOUND_WORDS = ("고분", "왕릉", "대총", "천마총", "봉황대")


def generic(blds, view, landuse):
    """Landmarks that can be found by name in the map data of any city:
    Silla burial mounds and Cheomseongdae (Gyeongju), the roof garden of the government complex (Sejong).
    -> (buildings, extra sprites)"""
    out, extra, report = list(blds), [], []
    grass = dict(wall=("green4", "green2"), roof="green4", edge="green3", stripe=None, pitch=0)
    stone = dict(wall=("grey5", "grey3"), roof="grey4", edge="grey2", stripe=None, pitch=0)
    n = 0
    for t, g, _ in landuse:
        name = t.get("name", "")
        if not any(w in name for w in MOUND_WORDS) or not 300 < g.area < 12000 or g.geom_type != "Polygon":
            continue
        c = np.array(g.centroid.coords[0])
        r = float(np.sqrt(g.area / np.pi)) * 0.8
        try:
            hgt = float(t.get("height") or 0) or r * 0.45
        except ValueError:
            hgt = r * 0.45

        def mound(p, item, c=c, r=r, hgt=hgt):
            p.dome(c, r, grass, 0.0, hgt, p.zref_of(np.array([c])), int(p.view.ground([c])[0, 1]) + int(r), n=6)
        extra.append(dict(key=(float(view.ground([c])[0, 1]), 0, hgt), sprite=mound))
        n += 1
    if n:
        report.append(f"{n} burial mounds")
    for b in list(out):
        if "sprite" in b:
            continue
        if b["name"] == "첨성대":
            c = np.array(b["poly"].centroid.coords[0])
            out.remove(b)

            def tower(p, item, c=c):
                zref, d = p.zref_of(np.array([c])), int(p.view.ground([c])[0, 1]) + 4
                p.circle(c, 3.4, stone, 1.2, 0.0, zref, d)             # plinth
                for k, r in enumerate((2.6, 2.5, 2.3, 2.0, 1.7, 1.5)):   # bottle-shaped body
                    p.circle(c, r, stone, 1.2 + (k + 1) * 1.3, 1.2 + k * 1.3, zref, d)
                p.circle(c, 1.8, stone, 9.6, 9.0, zref, d)             # square top frame
            extra.append(dict(key=b["key"], sprite=tower))
            report.append("Cheomseongdae")
        elif b["name"].startswith("정부세종청사") and b["poly"].area > 9000 and "정류장" not in b["name"] and "체육관" not in b["name"]:
            b["col"] = dict(b["col"], roof="green3", roof_lit="green4", edge="green1")
            b["style"] = "garden"                                      # no machine rooms: the roof is a park
            report.append("government complex roof garden")
    print("[landmarks] generic:", ", ".join(report) or "none")
    return out, extra
