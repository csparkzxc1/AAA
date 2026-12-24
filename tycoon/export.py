"""Export game data from the renderer's own view/terrain objects, so the game and the
map share one transformation:  game/data/{projection,roads,demand}.json + game/tiles/."""
import json
import math
import shutil

import numpy as np
import shapely
from PIL import Image, ImageDraw

from .config import (CITY, DATA, KY, LAT0, LAT1, LON0, LON1, ROOT, SCALE, VIEW_AZIMUTH, ZS)
from .osm import TO_5179, TO_WGS

from .ground import ROAD_W
GAME = ROOT / "game" if CITY == "junggu" else ROOT / "game" / "cities" / CITY   # the first city stays at the game root
DRIVE = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential"}
MAJOR = {"motorway", "trunk", "primary", "secondary", "tertiary"}
TILE = 1024
HSTEP = 24          # height grid spacing in flat px
CELL = 100.0        # demand grid in metres

# hubs that are not in the station data: (name, kind, lon, lat, weight)
HUBS_BY_CITY = {}
HUBS_BY_CITY["junggu"] = [
    ("남대문시장", "market", 126.9774, 37.5592, 90), ("광장시장", "market", 126.9997, 37.5701, 80),
    ("동대문시장", "market", 127.0075, 37.5693, 80), ("방산시장", "market", 127.0010, 37.5683, 45),
    ("중부시장", "market", 127.0010, 37.5646, 45), ("서울중앙시장", "market", 127.0190, 37.5665, 55),
    ("명동거리", "tour", 126.9850, 37.5636, 110), ("N서울타워", "tour", 126.98823, 37.55117, 70),
    ("덕수궁", "tour", 126.9750, 37.5658, 55), ("DDP", "tour", 127.0094, 37.5667, 80),
    ("남산골한옥마을", "tour", 126.9937, 37.5592, 45), ("숭례문", "tour", 126.9753, 37.5600, 40),
    ("청계광장", "tour", 126.9779, 37.5692, 50), ("장충체육관", "tour", 127.0068, 37.5582, 40),
]
# Gyeongju: coordinates placed by hand from memory of the city, good to a block or so
HUBS_BY_CITY["gyeongju"] = [
    ("시외버스터미널", "station", 129.2028, 35.8393, 170), ("성동시장·옛 경주역", "market", 129.2176, 35.8447, 110),
    ("중앙시장", "market", 129.2087, 35.8430, 90), ("중심상가", "market", 129.2110, 35.8425, 80),
    ("황리단길", "tour", 129.2096, 35.8377, 120), ("대릉원", "tour", 129.2125, 35.8383, 90),
    ("첨성대", "tour", 129.2190, 35.8347, 80), ("동궁과 월지", "tour", 129.2266, 35.8347, 90),
    ("국립경주박물관", "tour", 129.2283, 35.8293, 70), ("월정교", "tour", 129.2180, 35.8295, 50),
    ("경주시청", "office", 129.2247, 35.8562, 60), ("동국대 캠퍼스", "school", 129.1945, 35.8625, 110),
    ("황성공원", "tour", 129.2120, 35.8650, 50),
]
# Sejong: coordinates placed by hand from memory of the city, good to a few blocks
HUBS_BY_CITY["sejong"] = [
    ("정부세종청사", "office", 127.2620, 36.5045, 200), ("정부청사 남측", "office", 127.2690, 36.5005, 120),
    ("세종시청", "office", 127.2890, 36.4800, 90), ("국책연구단지", "office", 127.3080, 36.4800, 90),
    ("고속시외버스터미널", "station", 127.2735, 36.4694, 170), ("나성동 중심상가", "market", 127.2580, 36.4870, 140),
    ("도담동 상가", "market", 127.2600, 36.5150, 80), ("종촌동 상가", "market", 127.2470, 36.5020, 70),
    ("세종충남대병원", "office", 127.2600, 36.5205, 90), ("세종호수공원", "tour", 127.2720, 36.4985, 90),
    ("국립세종수목원", "tour", 127.2850, 36.4980, 80), ("국립세종도서관", "tour", 127.2684, 36.4989, 50),
    ("첫마을 상가", "market", 127.2550, 36.4760, 60),
]
# Dongtan: coordinates placed by hand from memory of the city, good to a few blocks
HUBS_BY_CITY["dongtan"] = [
    ("동탄역", "station", 127.0957, 37.2003, 220), ("삼성전자 화성캠퍼스", "office", 127.0620, 37.2200, 220),
    ("삼성전자 남문", "office", 127.0650, 37.2120, 120), ("동탄1 중심상가", "market", 127.0720, 37.2010, 130),
    ("한림대병원", "office", 127.0760, 37.2165, 90), ("동탄테크노밸리", "office", 127.1030, 37.2120, 150),
    ("북광장 상가", "market", 127.0990, 37.2070, 80), ("동탄호수공원", "tour", 127.1080, 37.1690, 90),
    ("센트럴파크", "tour", 127.0640, 37.2030, 50), ("청계중앙공원", "tour", 127.1095, 37.2007, 50),
]
# Geomdan and Songdo: coordinates placed by hand from memory, good to a few blocks
HUBS_BY_CITY["geomdan"] = [
    ("검단사거리역", "station", 126.6570, 37.6017, 150), ("완정역", "station", 126.6730, 37.5925, 110),
    ("마전역", "station", 126.6660, 37.5975, 80), ("아라역 중심상가", "station", 126.7130, 37.5930, 150),
    ("신검단중앙역", "station", 126.7090, 37.6040, 120), ("검단호수공원역", "station", 126.7200, 37.6130, 90),
    ("계양역", "station", 126.7365, 37.5713, 220), ("원당사거리 상가", "market", 126.6900, 37.5960, 70),
    ("당하동 상가", "market", 126.6730, 37.5850, 60),
]
HUBS_BY_CITY["songdo"] = [
    ("인천대입구역", "station", 126.6390, 37.3860, 180), ("센트럴파크", "tour", 126.6400, 37.3920, 100),
    ("센트럴파크역", "station", 126.6345, 37.3930, 110), ("국제업무지구역", "station", 126.6300, 37.3995, 90),
    ("테크노파크역", "station", 126.6560, 37.3820, 130), ("캠퍼스타운역", "station", 126.6615, 37.3880, 110),
    ("지식정보단지역", "station", 126.6500, 37.3780, 90), ("송도컨벤시아", "office", 126.6440, 37.3890, 100),
    ("트리플스트리트·아울렛", "market", 126.6590, 37.3810, 140), ("연세대 국제캠퍼스", "school", 126.6690, 37.3820, 130),
    ("인천대학교", "school", 126.6325, 37.3750, 120), ("바이오단지", "office", 126.6650, 37.3755, 180),
    ("달빛축제공원", "tour", 126.6280, 37.4070, 50),
]
# Jeonju, Busan, Gangnam, Jeju: placed by hand, then checked against OpenStreetMap names with tools/checkhubs.py
# (stations and most markets are within 100 m; streets and districts without a named feature are still approximate)
HUBS_BY_CITY["jeonju"] = [
    ("전주한옥마을", "tour", 127.1530, 35.8150, 130), ("경기전·전동성당", "tour", 127.1497, 35.8153, 80),
    ("남부시장", "market", 127.1468, 35.8118, 90), ("객사길·영화의거리", "market", 127.1435, 35.8185, 100),
    ("전주시청", "office", 127.1480, 35.8242, 60), ("고속·시외버스터미널", "station", 127.1320, 35.8344, 170),
    ("전북대학교", "school", 127.1295, 35.8468, 130), ("전주역", "station", 127.1624, 35.8501, 150),
    ("덕진공원", "tour", 127.1215, 35.8475, 50), ("모래내시장", "market", 127.1436, 35.8333, 60),
    ("전북도청", "office", 127.1085, 35.8203, 80),
]
HUBS_BY_CITY["busan"] = [
    ("자갈치시장", "market", 129.0289, 35.0971, 110), ("국제시장·BIFF광장", "market", 129.0282, 35.1005, 110),
    ("용두산공원·부산타워", "tour", 129.0325, 35.1005, 60), ("영도대교", "tour", 129.0370, 35.0950, 40),
    ("차이나타운·초량이바구길", "tour", 129.0390, 35.1160, 50), ("부산항국제여객터미널", "station", 129.0490, 35.1175, 80),
    ("부산진시장", "market", 129.0587, 35.1364, 60), ("문현금융단지", "office", 129.0670, 35.1470, 100),
    ("서면 지하상가·전포카페거리", "market", 129.0600, 35.1570, 130), ("부전시장", "market", 129.0609, 35.1626, 80),
    ("부산시민공원", "tour", 129.0577, 35.1689, 60), ("부산시청", "office", 129.0750, 35.1798, 90),
    ("부산역", "station", 129.0399, 35.1157, 200), ("서면역", "station", 129.0593, 35.1578, 180), ("남포역", "station", 129.0349, 35.0979, 90),
    ("범일역", "station", 129.0593, 35.1408, 70), ("부전역", "station", 129.0603, 35.1645, 80), ("양정역", "station", 129.0712, 35.1730, 60),
    ("부산진역", "station", 129.0492, 35.1290, 50), ("토성역", "station", 129.0195, 35.1005, 50),
]
HUBS_BY_CITY["gangnam"] = [
    ("코엑스", "tour", 127.0590, 37.5120, 130), ("강남대로 상권", "market", 127.0268, 37.5015, 110),
    ("테헤란로", "office", 127.0440, 37.5030, 110), ("가로수길", "market", 127.0230, 37.5205, 80),
    ("압구정로데오", "market", 127.0400, 37.5270, 70), ("봉은사", "tour", 127.0575, 37.5148, 40),
    ("선정릉", "tour", 127.0490, 37.5090, 30), ("잠실종합운동장", "tour", 127.0730, 37.5150, 70),
    ("대치동 학원가", "school", 127.0625, 37.4995, 90), ("서울남부터미널", "station", 127.0160, 37.4850, 90),
    ("강남세브란스병원", "office", 127.0463, 37.4928, 50), ("삼성서울병원", "office", 127.0855, 37.4881, 70),
    ("강남역", "station", 127.0276, 37.4979, 180), ("역삼역", "station", 127.0365, 37.5007, 90), ("선릉역", "station", 127.0490, 37.5045, 110),
    ("삼성역", "station", 127.0631, 37.5089, 130), ("신논현역", "station", 127.0250, 37.5046, 90), ("논현역", "station", 127.0215, 37.5111, 60),
    ("신사역", "station", 127.0203, 37.5163, 80), ("압구정역", "station", 127.0285, 37.5262, 70), ("청담역", "station", 127.0517, 37.5191, 60),
    ("교대역", "station", 127.0142, 37.4934, 100), ("양재역", "station", 127.0343, 37.4841, 100), ("도곡역", "station", 127.0553, 37.4909, 70),
    ("강남구청역", "station", 127.0412, 37.5172, 70), ("종합운동장역", "station", 127.0735, 37.5110, 80),
]
# a tourist town: the hubs carry more of the demand here than anywhere else
HUBS_BY_CITY["jeju"] = [
    ("제주국제공항", "station", 126.4930, 33.5070, 360), ("동문시장", "market", 126.5265, 33.5120, 200),
    ("칠성로·중앙로", "market", 126.5245, 33.5135, 140), ("제주시청", "office", 126.5312, 33.4996, 140),
    ("제주시외버스터미널", "station", 126.5150, 33.4995, 220), ("탑동광장", "tour", 126.5266, 33.5181, 90),
    ("제주항 여객터미널", "station", 126.5430, 33.5200, 140), ("용두암", "tour", 126.5120, 33.5160, 90),
    ("삼성혈", "tour", 126.5290, 33.5045, 70), ("제주도청", "office", 126.4985, 33.4890, 140),
    ("연동 누웨마루거리", "market", 126.4905, 33.4885, 160), ("노형오거리", "office", 126.4810, 33.4855, 200),
    ("제주민속오일시장", "market", 126.4720, 33.4975, 130),
]
HUBS = HUBS_BY_CITY.get(CITY, [])
STATION_W = 45      # per subway line serving a station
SEOUL_STATION_W = 260


def _screen(view, terr, box, flat):
    """flat raster px (N,2) -> final image px, exactly as the renderer places things."""
    flat = np.asarray(flat, float)
    return np.column_stack([flat[:, 0] - box[0], flat[:, 1] + terr.top - terr.dz_at(flat) - box[1]])


def projection(view, terr, box, size):
    # lon/lat -> flat px as a quadratic fit (TM is that smooth over 6 km; residual is reported)
    n = 25
    lon, lat = np.meshgrid(np.linspace(LON0 - 0.004, LON1 + 0.004, n), np.linspace(LAT0 - 0.004, LAT1 + 0.004, n))
    lon, lat = lon.ravel(), lat.ravel()
    flat = view.px_of_lonlat(lon, lat)
    lonc, latc = (LON0 + LON1) / 2, (LAT0 + LAT1) / 2
    dl, dp = lon - lonc, lat - latc
    A = np.column_stack([np.ones_like(dl), dl, dp, dl * dl, dl * dp, dp * dp])
    cx, cy = (np.linalg.lstsq(A, flat[:, k], rcond=None)[0] for k in (0, 1))
    resid = float(np.abs(np.column_stack([A @ cx, A @ cy]) - flat).max())
    grid = terr.dz[::HSTEP, ::HSTEP]
    return {
        "about": "lon/lat -> flat px (quadratic) -> screen px: x = fx - crop[0]; "
                 "y = fy + top - height(fx, fy) - crop[1]; height = bilinear lookup in the grid (px)",
        "bbox": {"lat0": LAT0, "lat1": LAT1, "lon0": LON0, "lon1": LON1},
        "scale": SCALE, "ky": KY, "zs": ZS, "view_azimuth": VIEW_AZIMUTH,
        "m_per_flat_px": [1 / SCALE, 1 / (SCALE * KY)],
        "image": list(size), "crop": [int(box[0]), int(box[1])], "top": int(terr.top),
        "ll2flat": {"lon_c": lonc, "lat_c": latc, "cx": cx.tolist(), "cy": cy.tolist(), "max_residual_px": resid},
        "height": {"step": HSTEP, "cols": int(grid.shape[1]), "rows": int(grid.shape[0]),
                   "data": grid.astype(int).ravel().tolist()},
    }


def project_like_game(proj, lon, lat):
    """Python twin of the game's project(): uses nothing but projection.json."""
    L = proj["ll2flat"]
    dl, dp = np.asarray(lon) - L["lon_c"], np.asarray(lat) - L["lat_c"]
    A = np.column_stack([np.ones_like(dl), dl, dp, dl * dl, dl * dp, dp * dp])
    fx, fy = A @ np.array(L["cx"]), A @ np.array(L["cy"])
    h = proj["height"]
    g = np.array(h["data"], float).reshape(h["rows"], h["cols"])
    u = np.clip(fx / h["step"], 0, h["cols"] - 1.001)
    v = np.clip(fy / h["step"], 0, h["rows"] - 1.001)
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    z = g[j, i] * (1 - a) * (1 - b) + g[j, i + 1] * a * (1 - b) + g[j + 1, i] * (1 - a) * b + g[j + 1, i + 1] * a * b
    return np.column_stack([fx - proj["crop"][0], fy + proj["top"] - z - proj["crop"][1]])


def road_graph(highways, view, terr, box):
    clip = view.bbox_poly
    lines = []
    for t, g, _ in highways:
        if t.get("highway") not in DRIVE or t.get("subclass") in ("parking_aisle", "driveway", "alley"):
            continue
        g = g.intersection(clip)
        for ln in getattr(g, "geoms", [g]):
            if ln.geom_type == "LineString" and ln.length > 1:
                c = np.round(np.asarray(ln.coords)[:, :2], 1)
                lines.append((c, t["highway"] in MAJOR, "_tunnel" in t, ROAD_W.get(t["highway"], 6), int(t["highway"] == "motorway")))
    use = {}
    for c, _, _, _, _ in lines:
        for k, p in enumerate(map(tuple, c)):
            use[p] = use.get(p, 0) + (2 if k in (0, len(c) - 1) else 1)
    edges = []
    for c, major, tun, wd, hw in lines:
        start = 0
        for k in range(1, len(c)):
            if use[tuple(c[k])] >= 2 or k == len(c) - 1:
                if k > start:
                    edges.append((c[start:k + 1], major, tun, wd, hw))
                start = k
    # largest connected component
    parent = {}

    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for c, _, _, _, _ in edges:
        parent[find(tuple(c[0]))] = find(tuple(c[-1]))
    size = {}
    for c, _, _, _, _ in edges:
        r = find(tuple(c[0]))
        size[r] = size.get(r, 0) + 1
    root = max(size, key=size.get)
    edges = [e for e in edges if find(tuple(e[0][0])) == root and tuple(e[0][0]) != tuple(e[0][-1])]
    ids, nodes, out = {}, [], []

    def nid(p):
        if p not in ids:
            ids[p] = len(nodes)
            f = view.ground([p])
            s = _screen(view, terr, box, f)[0]
            nodes.append([int(round(f[0, 0])), int(round(f[0, 1])), int(round(s[0])), int(round(s[1]))])
        return ids[p]
    for c, major, tun, wd, hw in edges:
        ln = shapely.LineString(c)
        cs = np.asarray(ln.simplify(1.5).coords)
        f = view.ground(cs)
        s = _screen(view, terr, box, f)
        pts = np.column_stack([f, s])[1:-1]
        out.append([nid(tuple(c[0])), nid(tuple(c[-1])), round(ln.length, 1), int(major), int(tun),
                    [int(round(v)) for v in pts.ravel()], wd, hw])
    return {"about": "nodes: [flat_x, flat_y, screen_x, screen_y]; edges: [a, b, length_m, major, tunnel, "
                     "[flat_x, flat_y, screen_x, screen_y, ... interior polyline points], width_m, motorway]",
            "nodes": nodes, "edges": out}


def demand(blds, view, terr, box):
    cells = {}
    for b in blds:
        if "sprite" in b or b["style"] in ("canopy", "school", "church", "hanok", "stone", "brick"):
            continue
        kind = "r" if b["style"] in ("apt", "house") else "o"
        c = b["poly"].centroid
        floor = b["poly"].area * max(1.0, (b["h"] - b["min_h"]) / 3.3)
        key = (kind, math.floor(c.x / CELL), math.floor(c.y / CELL))
        a = cells.setdefault(key, [0.0, 0.0, 0.0])
        a[0] += floor
        a[1] += floor * c.x
        a[2] += floor * c.y
    pts = []
    for (kind, _, _), (fl, sx, sy) in cells.items():
        w = fl / 1000.0                       # weight = 1000 m2 of floor area
        if w >= 1.0:
            pts.append([kind, round(w, 1), sx / fl, sy / fl, ""])
    # hubs: stations (weight per line) + hand list
    tr = json.loads((DATA / "overture_transit.json").read_text())["features"] if (DATA / "overture_transit.json").exists() else []
    st = {}
    for o in tr:
        if o["class"] in ("subway_station", "railway_station") and o.get("name"):
            name = o["name"].replace("서울역", "서울")
            st.setdefault(name, []).append((o["lon"], o["lat"]))
    for name, ps in st.items():
        lon, lat = np.mean(ps, axis=0)
        x, y = TO_5179.transform(lon, lat)
        w = SEOUL_STATION_W if name == "서울" else STATION_W * len(ps)
        pts.append(["h", w, x, y, ("서울역" if name == "서울" else name + "역")])
    for name, _, lon, lat, w in HUBS:
        x, y = TO_5179.transform(lon, lat)
        pts.append(["h", w, x, y, name])
    xy = np.array([[p[2], p[3]] for p in pts])
    keep = shapely.within(shapely.points(xy), view.bbox_poly)
    flat = view.ground(xy)
    scr = _screen(view, terr, box, flat)
    lon, lat = TO_WGS.transform(xy[:, 0], xy[:, 1])
    out = [{"t": p[0], "w": p[1], "lon": round(float(lo), 6), "lat": round(float(la), 6),
            "fx": int(round(f[0])), "fy": int(round(f[1])), "x": int(round(s[0])), "y": int(round(s[1])),
            **({"name": p[4]} if p[4] else {})}
           for p, lo, la, f, s, k in zip(pts, lon, lat, flat, scr, keep) if k]
    return {"about": "t: r=residential, o=office/commercial, h=hub; w: 1000 m2 floor area (hubs: tuned constant); "
                     "fx,fy flat px (metric), x,y screen px", "cell_m": CELL, "points": out}


def tiles(img):
    """Background pyramid: level 0 = full size, each next level half. 1024 px PNG tiles."""
    out = GAME / "tiles"
    shutil.rmtree(out, ignore_errors=True)
    rgb = img.convert("RGB")
    levels = []
    for lv in range(3):
        im = rgb if lv == 0 else rgb.resize((rgb.width >> lv, rgb.height >> lv), Image.BOX)
        (out / str(lv)).mkdir(parents=True)
        nx, ny = math.ceil(im.width / TILE), math.ceil(im.height / TILE)
        for ty in range(ny):
            for tx in range(nx):
                t = im.crop((tx * TILE, ty * TILE, min((tx + 1) * TILE, im.width), min((ty + 1) * TILE, im.height)))
                t.quantize(64, dither=Image.NONE).save(out / str(lv) / f"{tx}_{ty}.png", optimize=True)
        levels.append({"scale": 1 / (1 << lv), "w": im.width, "h": im.height, "nx": nx, "ny": ny})
    return {"tile": TILE, "levels": levels}


def occlusion(bdepth, box):
    """Half-resolution building depth for the game: a road point / bus pixel is hidden where
    the building drawn at that screen pixel is nearer to the camera (larger flat row).
    Encoded as PNG: value = R * 256 + G = flat row + 1, 0 = no building."""
    d = (bdepth[box[1]:box[3]:2, box[0]:box[2]:2] + 1).astype(np.uint16)
    from . import buildings
    walls = getattr(buildings.draw, "walls", None)
    wall = np.where(walls[box[1]:box[3]:2, box[0]:box[2]:2], 255, 0) if walls is not None else np.zeros_like(d)
    rgb = np.dstack([d >> 8, d & 255, wall]).astype(np.uint8)
    Image.fromarray(rgb, "RGB").save(GAME / "data" / "occlusion.png", optimize=True)
    return {"file": "data/occlusion.png", "scale": 0.5, "w": int(d.shape[1]), "h": int(d.shape[0]),
            "walls": walls is not None,
            "about": "R*256+G = flat row (+1) of the building covering this pixel; hidden if > the object's flat y. B = 255 on walls, 0 on roofs"}


ZONE_KINDS = {"residential": "a", "school": "e", "university": "e", "college": "e", "kindergarten": "e",
              "commercial": "c", "retail": "c", "industrial": "i"}


def buildings(blds, view, terr, box, landuse=()):
    """Every building as the game needs it: a list (screen position, floor area, what it is,
    its own name, the named complex / campus it stands in) plus a half-resolution PNG whose
    pixels say which building is drawn there (R * 256 + G = index + 1, 0 = none).
    Office / commercial buildings of 500 m2 floor area or more are flagged as buyable."""
    from . import buildings as B
    bid = getattr(B.draw, "bid", None)
    if bid is None:
        return None
    zones = []
    for t, g, _ in landuse:
        kind = ZONE_KINDS.get(t.get("landuse")) or ZONE_KINDS.get(t.get("amenity"))
        if kind and t.get("name") and g.geom_type in ("Polygon", "MultiPolygon") and g.is_valid:
            zones.append((g.area, kind, t["name"].strip(), g))
    zones.sort(key=lambda z: z[0])                       # the smallest area that contains a building names it
    ztree = shapely.STRtree([z[3] for z in zones]) if zones else None
    cand = []
    for b in blds:
        if "sprite" in b or "_pid" not in b:
            continue
        floor = b["poly"].area * max(1.0, (b["h"] - b["min_h"]) / 3.3)
        cand.append((floor, b))
    cand.sort(key=lambda t: -t[0])
    cand = cand[:65000]
    lut = np.zeros(int(bid.max()) + 2, np.uint16)
    for n, (_, b) in enumerate(cand):
        lut[b["_pid"]] = n + 1
    half = bid[box[1]:box[3]:2, box[0]:box[2]:2]
    ids = np.where(half >= 0, lut[np.maximum(half, 0)], 0).astype(np.uint16)
    rgb = np.dstack([ids >> 8, ids & 255, np.zeros_like(ids)]).astype(np.uint8)
    Image.fromarray(rgb, "RGB").save(GAME / "data" / "buildings.png", optimize=True)
    cen = shapely.points([[b["poly"].centroid.x, b["poly"].centroid.y] for _, b in cand])
    xy = shapely.get_coordinates(cen)
    flat = view.ground(xy)
    scr = _screen(view, terr, box, flat)
    seen = np.zeros(len(cand) + 1, bool)
    seen[np.unique(ids)] = True
    names, nidx = [], {}

    def nid(s):
        if not s:
            return -1
        if s not in nidx:
            nidx[s] = len(names)
            names.append(s)
        return nidx[s]

    rows, nbuy, nz, nn = [], 0, 0, 0
    for n, ((fl, b), pt, f, s) in enumerate(zip(cand, cen, flat, scr)):
        style, cat = b["style"], b.get("cat", "etc")
        kind = ("a" if style == "apt" else "h" if style == "house" else "e" if cat == "edu" or style == "school" else
                "p" if cat == "pub" else "i" if cat == "ind" else "c" if cat == "com" else "x")
        buy = int(fl >= 500 and kind in ("c", "i", "x") and style not in ("canopy", "church", "hanok", "stone", "brick"))
        zone = -1
        if ztree is not None:
            hit = [int(k) for k in ztree.query(pt, predicate="within")]
            if hit:
                z = zones[min(hit)]
                if z[1] == "a" and kind in ("a", "h", "x", "c") or z[1] == "e" or z[1] == kind:
                    zone = nid(z[2])
                    if z[1] == "e" and kind in ("x", "c"):
                        kind, buy = "e", 0                 # an unnamed block on a school ground is a school building
        name = nid((b.get("name") or "").strip())
        nbuy += buy
        nz += zone >= 0
        nn += name >= 0
        rows.append([int(round(s[0])), int(round(s[1])), int(round(f[0])), int(round(f[1])), round(fl / 1000.0, 2),
                     max(1, int(round((b["h"] - b["min_h"]) / 3.3))), int(seen[n + 1]), buy, kind, name, zone])
    (GAME / "data" / "buildings.json").write_text(json.dumps(
        {"about": "one row per building, index = PNG value - 1: x, y screen px; fx, fy flat px; floor area in 1000 m2; "
                  "floors; 1 if any pixel is visible; 1 if buyable; kind a=apartment h=house c=commercial e=school "
                  "p=public i=industry x=other; own name and complex/campus name as indexes into names (-1 = none)",
         "file": "data/buildings.png", "scale": 0.5, "w": int(ids.shape[1]), "h": int(ids.shape[0]), "names": names, "list": rows},
        ensure_ascii=False, separators=(",", ":")))
    print(f"[export] buildings {len(rows)}: buyable {nbuy}, own name {nn}, in a named complex {nz}, visible {int(seen[1:].sum())}")
    return len(rows)


MINI_W = 720
MINI_COLOURS = {"res": (210, 142, 5), "com": (226, 77, 139), "edu": (51, 140, 237), "pub": (152, 135, 239), "ind": (231, 102, 36), "etc": (142, 142, 154)}


def minimap(img, view, terr, box, blds):
    """Small land-use map in the same projection as the background: the dimmed map with
    every footprint painted in its category colour."""
    import collections
    k = MINI_W / img.width
    base = np.asarray(img.convert("RGB").resize((MINI_W, round(img.height * k)), Image.BOX)).astype(np.float32)
    grey = base @ np.array([0.3, 0.5, 0.2], np.float32)
    dim = (base * 0.35 + grey[..., None] * 0.2).astype(np.uint8)
    dim[base.sum(-1) < 90] = (21, 21, 28)                       # outside the map
    im = Image.fromarray(dim)
    d = ImageDraw.Draw(im)
    for b in sorted((b for b in blds if "poly" in b), key=lambda b: b["key"]):
        ring = _screen(view, terr, box, view.ground(np.asarray(b["poly"].exterior.coords))) * k
        d.polygon([tuple(p) for p in ring], fill=MINI_COLOURS[b.get("cat", "etc")])
    im.quantize(48, dither=Image.NONE).save(GAME / "data" / "minimap.png", optimize=True)
    n = collections.Counter(b.get("cat", "etc") for b in blds if "poly" in b)
    print(f"[export] minimap {im.size}, buildings by category {dict(n)}")
    return {"file": "data/minimap.png", "scale": k, "w": im.width, "h": im.height, "counts": dict(n)}


def rail_lines(railways, view, terr, box):
    """rail lines for the game's trains: merged polylines in screen px, each vertex flagged when it is in a tunnel"""
    from shapely.ops import linemerge, unary_union
    clip = view.bbox_poly
    out = []
    for kind in ("rail", "subway", "monorail"):
        parts = [g.intersection(clip) for t, g, *_ in railways if t.get("railway") == kind and t.get("service") is None]
        tun = [g.intersection(clip) for t, g, *_ in railways if t.get("railway") == kind and "_tunnel" in t]
        lines = [ln for g in parts for ln in getattr(g, "geoms", [g]) if ln.geom_type == "LineString" and ln.length > 1]
        if not lines:
            continue
        merged = linemerge(lines)
        tz = unary_union(tun).buffer(2) if tun else None
        for ln in getattr(merged, "geoms", [merged]):
            if ln.length < 400:
                continue
            ln = ln.simplify(1.5)
            c = np.asarray(ln.coords)[:, :2]
            f = view.ground(c)
            s = np.column_stack([_screen(view, terr, box, f), f[:, 1]])
            t = [int(bool(tz is not None and tz.contains(shapely.Point(p)))) for p in c]
            if not any(v == 0 for v in t):
                continue      # entirely underground: nothing to see
            out.append({"k": kind, "len": round(ln.length), "p": [int(round(v)) for v in s.ravel()], "t": t})
    return {"about": "lines: k=rail|subway|monorail, len=metres, p=[screen_x, screen_y, flat_y, ...], t=1 where the vertex is in a tunnel", "lines": out}


def run(img, view, terr, box, highways, blds, bdepth=None, landuse=None, railways=()):
    d = GAME / "data"
    d.mkdir(parents=True, exist_ok=True)
    proj = projection(view, terr, box, img.size)
    proj["tiles"] = tiles(img)
    if bdepth is not None:
        proj["occlusion"] = occlusion(bdepth, box)
    proj["minimap"] = minimap(img, view, terr, box, blds)
    proj["buildings"] = buildings(blds, view, terr, box, landuse or ())
    # self-check: the json-only projection must reproduce the renderer
    rng = np.random.default_rng(1)
    lon, lat = rng.uniform(LON0, LON1, 4000), rng.uniform(LAT0, LAT1, 4000)
    err = np.abs(project_like_game(proj, lon, lat) - _screen(view, terr, box, view.px_of_lonlat(lon, lat)))
    proj["self_check_px"] = {"max": float(err.max()), "p99": float(np.percentile(err, 99)), "mean": float(err.mean())}
    roads = road_graph(highways, view, terr, box)
    dem = demand(blds, view, terr, box)
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    (d / "projection.json").write_text(dump(proj))
    (d / "roads.json").write_text(dump(roads))
    (d / "demand.json").write_text(dump(dem))
    rl = rail_lines(railways, view, terr, box)
    (d / "rails.json").write_text(dump(rl))
    print(f"[export] rails: {len(rl['lines'])} lines, {sum(l['len'] for l in rl['lines']) / 1000:.0f} km")
    kinds = {k: sum(1 for p in dem["points"] if p["t"] == k) for k in "roh"}
    wsum = {k: round(sum(p["w"] for p in dem["points"] if p["t"] == k)) for k in "roh"}
    print(f"[export] projection self-check px: {proj['self_check_px']}  (fit residual {proj['ll2flat']['max_residual_px']:.3f})")
    print(f"[export] roads: {len(roads['nodes'])} nodes, {len(roads['edges'])} edges, "
          f"{sum(e[2] for e in roads['edges']) / 1000:.0f} km; demand points {kinds}, weight {wsum}")
