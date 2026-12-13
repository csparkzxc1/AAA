"""Download + cache raw data (OSM via Overpass, DEM via AWS Terrarium tiles)."""
import io
import json
import math
import time

import numpy as np
import requests
from PIL import Image

from .config import DATA, LAT0, LAT1, LON0, LON1, DEM_ZOOM

# Tried in order; the first one that answers wins.
OVERPASS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
UA = {"User-Agent": "junggu-tycoon-map/0.1 (python-requests)"}
BBOX = f"{LAT0},{LON0},{LAT1},{LON1}"

QUERIES = {
    "buildings": 'way["building"]({b});relation["building"]({b});'
                 'way["building:part"]({b});relation["building:part"]({b});',
    "highways": 'way["highway"]({b});',
    "railways": 'way["railway"]({b});',
    "water": 'way["waterway"]({b});way["natural"="water"]({b});relation["natural"="water"]({b});',
    "landuse": 'way["landuse"]({b});relation["landuse"]({b});'
               'way["leisure"~"^(park|pitch|garden|playground|sports_centre|stadium|track)$"]({b});'
               'relation["leisure"~"^(park|pitch|garden|stadium)$"]({b});'
               'way["natural"~"^(wood|scrub|grassland|bare_rock|sand)$"]({b});'
               'relation["natural"~"^(wood|scrub|grassland)$"]({b});'
               'way["amenity"~"^(school|university|college|parking)$"]({b});'
               'way["highway"="pedestrian"]["area"="yes"]({b});'
               'way["historic"]({b});relation["historic"]({b});',
}


def overpass(name, force=False):
    """Return the Overpass JSON for one theme, downloading it only once."""
    path = DATA / f"osm_{name}.json"
    if path.exists() and not force:
        return json.loads(path.read_text())
    q = f"[out:json][timeout:240];({QUERIES[name].format(b=BBOX)});out body geom;"
    for attempt in range(6):
        url = OVERPASS[attempt % len(OVERPASS)]
        print(f"[fetch] overpass {name} <- {url.split('/')[2]} ...", flush=True)
        try:
            r = requests.post(url, data={"data": q}, headers=UA, timeout=300)
            if r.status_code == 200 and r.text.lstrip().startswith("{"):
                js = r.json()
                if "remark" in js and "error" in js["remark"]:
                    raise RuntimeError(js["remark"])
                DATA.mkdir(parents=True, exist_ok=True)
                path.write_text(r.text)
                print(f"[fetch]   {len(js['elements'])} elements, {len(r.text) / 1e6:.1f} MB")
                return js
            print(f"[fetch]   HTTP {r.status_code}: {r.text[:200]!r}")
        except (requests.RequestException, RuntimeError) as e:
            print(f"[fetch]   {e}")
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"Overpass download failed for {name}")


def _tile(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def dem(pad=0.004):
    """Elevation mosaic (metres) + a function mapping lon/lat arrays to pixel coords."""
    z = DEM_ZOOM
    x0, y1 = _tile(LAT0 - pad, LON0 - pad, z)
    x1, y0 = _tile(LAT1 + pad, LON1 + pad, z)
    tx0, tx1, ty0, ty1 = int(x0), int(x1), int(y0), int(y1)
    npy = DATA / f"dem_z{z}_{tx0}_{ty0}_{tx1}_{ty1}.npy"
    if npy.exists():
        mosaic = np.load(npy)
    else:
        rows = []
        for ty in range(ty0, ty1 + 1):
            row = []
            for tx in range(tx0, tx1 + 1):
                p = DATA / "terrarium" / f"{z}_{tx}_{ty}.png"
                if not p.exists():
                    p.parent.mkdir(parents=True, exist_ok=True)
                    r = requests.get(TERRARIUM.format(z=z, x=tx, y=ty), headers=UA, timeout=60)
                    r.raise_for_status()
                    p.write_bytes(r.content)
                a = np.asarray(Image.open(io.BytesIO(p.read_bytes())).convert("RGB"), dtype=np.float32)
                row.append(a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)
            rows.append(np.hstack(row))
        mosaic = np.vstack(rows)
        np.save(npy, mosaic)
        print(f"[fetch] DEM mosaic {mosaic.shape}, {mosaic.min():.0f}..{mosaic.max():.0f} m")

    def lonlat_to_px(lon, lat):
        n = 2 ** z
        px = ((np.asarray(lon) + 180) / 360 * n - tx0) * 256
        py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n - ty0) * 256
        return px - 0.5, py - 0.5

    return mosaic, lonlat_to_px


def fetch_all():
    """Warm every cache (OSM themes with the Overture fallback, and the DEM)."""
    from . import osm
    for k in QUERIES:
        print(f"[fetch] {k}: {len(osm.load(k, area=k not in ('highways', 'railways')))} features ({osm.SOURCES[k]})")
    dem()


if __name__ == "__main__":
    fetch_all()
