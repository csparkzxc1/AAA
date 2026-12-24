"""Compare the hand-placed hubs of a city with named features from OpenStreetMap:
     TYCOON_CITY=busan python3 tools/checkhubs.py       (writes data/<city>/osm_names.json once)"""
import json, math, re, sys, requests
sys.path.insert(0, ".")
from tycoon import export as ex
from tycoon.fetch import OVERPASS, UA, BBOX
p = ex.DATA / "osm_names.json"
if not p.exists():
    q = (f'[out:json][timeout:120];(node["railway"="station"]({BBOX});node["station"]({BBOX});node["public_transport"="station"]({BBOX});'
         f'nwr["amenity"~"^(marketplace|townhall|university|bus_station|hospital|ferry_terminal)$"]["name"]({BBOX});nwr["tourism"]["name"]({BBOX});'
         f'nwr["aeroway"~"^(terminal|aerodrome)$"]({BBOX});nwr["leisure"~"^(park|stadium)$"]["name"]({BBOX});nwr["shop"="mall"]["name"]({BBOX});'
         f'nwr["historic"]["name"]({BBOX});nwr["office"="government"]["name"]({BBOX});nwr["building"]["name"]({BBOX}););out center tags;')
    for k in range(6):
        try:
            r = requests.post(OVERPASS[k % 3], data={"data": q}, headers=UA, timeout=180)
            if r.status_code == 200 and r.text.lstrip().startswith("{"): p.write_text(r.text); break
            print("  http", r.status_code, OVERPASS[k % 3].split("/")[2])
        except requests.RequestException as e: print("  ", str(e)[:80])
    else: sys.exit("no Overpass server answered")
N = []
for e in json.loads(p.read_text())["elements"]:
    t = e.get("tags", {}); n = t.get("name"); c = e.get("center") or e
    if n and "lat" in c: N.append((n, c["lon"], c["lat"], "st" if t.get("railway") == "station" or "station" in t else ""))
norm = lambda s: re.sub(r"[\s·\-()]", "", s)
def dist(a, b, c, d): return math.hypot((a - c) * 111320 * math.cos(math.radians(b)), (b - d) * 110540)
for name, kind, lon, lat, w in ex.HUBS:
    keys = [norm(k) for k in re.split(r"[·]", name)]
    best = None
    for n, x, y, st in N:
        nn = norm(n)
        for k in keys:
            k2 = k[:-1] if kind == "station" and k.endswith("역") else k
            if len(k2) >= 2 and (nn == k or nn == k2 or (len(k2) >= 3 and k2 in nn)):
                sc = (0 if nn in (k, k2) else 1, 0 if (st or kind != "station") else 1, dist(lon, lat, x, y))
                if best is None or sc < best[0]: best = (sc, n, x, y)
    if best: print(f"{name:20s} {dist(lon, lat, best[2], best[3]):6.0f} m  -> {best[1]}  ({best[2]:.4f}, {best[3]:.4f})")
    else: print(f"{name:20s}   no match")
