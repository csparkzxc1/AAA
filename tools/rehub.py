"""Rewrite the hand-placed hubs of a city's demand.json from tycoon/export.py without re-rendering the map:
     TYCOON_CITY=busan python3 tools/rehub.py"""
import json, sys, numpy as np
sys.path.insert(0, ".")
from tycoon import export as ex
d = ex.GAME / "data"
proj, dem = json.loads((d / "projection.json").read_text()), json.loads((d / "demand.json").read_text())
old = [p for p in dem["points"] if p["t"] == "h"]
L = proj["ll2flat"]
def place(lon, lat):
    dl, dp = lon - L["lon_c"], lat - L["lat_c"]
    A = np.array([1, dl, dp, dl * dl, dl * dp, dp * dp])
    fx, fy = float(A @ np.array(L["cx"])), float(A @ np.array(L["cy"]))
    x, y = ex.project_like_game(proj, [lon], [lat])[0]
    return fx, fy, float(x), float(y)
# the stored fx,fy may be offset from the fitted ones by the crop: measure it on a hub that is already there
o = old[0]; f = place(o["lon"], o["lat"]); off = (o["fx"] - f[0], o["fy"] - f[1])
print("check on", o["name"], "screen err", round(o["x"] - f[2], 1), round(o["y"] - f[3], 1), "flat offset", [round(v, 1) for v in off])
pts = [p for p in dem["points"] if p["t"] != "h"]
W, H = proj["tiles"]["levels"][0]["w"], proj["tiles"]["levels"][0]["h"]
for name, _, lon, lat, w in ex.HUBS:
    if not (ex.LON0 < lon < ex.LON1 and ex.LAT0 < lat < ex.LAT1): print("outside bbox:", name); continue
    fx, fy, x, y = place(lon, lat)
    pts.append({"t": "h", "w": w, "lon": lon, "lat": lat, "fx": int(round(fx + off[0])), "fy": int(round(fy + off[1])), "x": int(round(x)), "y": int(round(y)), "name": name})
dem["points"] = pts
(d / "demand.json").write_text(json.dumps(dem, ensure_ascii=False, separators=(",", ":")))
print(ex.CITY, "hubs", len(old), "->", sum(1 for p in pts if p["t"] == "h"))
