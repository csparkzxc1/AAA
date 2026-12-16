"""CLI:  python -m tycoon.render --stage N   (1..5, default 5)"""
import argparse
import time

import numpy as np
from PIL import Image

from . import ground, osm
from .config import CITY, OUT, P, PALETTE
from .terrain import Terrain
from .view import View

NAMES = {1: "stage1_flat", 2: "stage2_terrain", 3: "stage3_buildings", 4: "stage4_textured", 5: "stage5_final"}


def quantise(rgb):
    """Snap every pixel to the nearest palette colour -> paletted PIL image."""
    pal = np.array(list(PALETTE.values()), np.int32)
    packed = (rgb[..., 0].astype(np.uint32) << 16) | (rgb[..., 1].astype(np.uint32) << 8) | rgb[..., 2]
    uniq, inv = np.unique(packed, return_inverse=True)
    u = np.column_stack([(uniq >> 16) & 255, (uniq >> 8) & 255, uniq & 255]).astype(np.int32)
    w = np.array([3, 4, 2])                          # cheap perceptual weighting
    d = (((u[:, None, :] - pal[None, :, :]) ** 2) * w).sum(-1)
    idx = d.argmin(1).astype(np.uint8)[inv].reshape(rgb.shape[:2])
    im = Image.fromarray(idx, "P")
    im.putpalette(pal.astype(np.uint8).ravel().tolist())
    return im


SHADE = {"ground": "shade", "ground2": "shade", "sand": "shade", "grey5": "grey3", "grey4": "grey3", "white": "grey4",
         "grey3": "grey2", "grey2": "grey1", "grey1": "outline", "green5": "green3", "green4": "green3", "green3": "green2",
         "green2": "green1", "green1": "green0", "yellow": "ochre", "ochre": "soil2", "soil2": "soil1", "soil1": "soil0"}


def shade(rgb, mask):
    """Ground colours inside a building's shadow, one palette step darker."""
    out = rgb.copy()
    px = rgb[mask]
    res = (px * 0.7).astype(np.uint8)
    for a, b in SHADE.items():
        res[(px == np.array(P[a], np.uint8)).all(1)] = P[b]
    out[mask] = res
    return out


def crop_box(mask, pad=40):
    ys, xs = np.where(mask.any(1))[0], np.where(mask.any(0))[0]
    return (max(xs[0] - pad, 0), max(ys[0] - pad, 0), min(xs[-1] + pad, mask.shape[1]), min(ys[-1] + pad, mask.shape[0]))


def render(stage=5, tag=None, export=False):
    t0 = time.time()
    log = lambda s: print(f"[{time.time() - t0:5.1f}s] {s}", flush=True)
    OUT.mkdir(parents=True, exist_ok=True)
    landuse, water = osm.load("landuse"), osm.load("water")
    highways, railways = osm.load("highways", area=False), osm.load("railways", area=False)
    log(f"features: landuse {len(landuse)}, water {len(water)}, highways {len(highways)}, railways {len(railways)}"
        f"  (source: {sorted(set(osm.SOURCES.values()))})")
    view = View(flat=(stage == 1))
    textured = stage >= 4
    polys, trees, lanes, rails = ground.classify(landuse, water, highways, railways)
    landmarks = None
    if stage >= 5 and CITY == 'junggu':      # hand-made landmark fixes exist for Jung-gu only
        from . import landmarks as landmarks
        landmarks.patch_ground(polys, view)
    blds = None
    if stage >= 3:
        from shapely.ops import unary_union
        from . import buildings
        blds = buildings.prepare(osm.load("buildings"), view, landuse)
        n0 = len(blds)
        blds, dropped, minor = buildings.declutter(blds, unary_union(polys["road_major"] + polys["bridge_road"]),
                                                   unary_union(polys["road_minor"]))
        polys["road_minor"] = [minor]
        if textured:
            polys["lot"], polys["apt_ground"] = buildings.grounds(blds)
        log(f"buildings: {n0} prepared, {dropped} dropped (on main roads)")
    cls = ground.rasterise(view, polys, lanes if textured else [], rails)
    log(f"ground raster {cls.shape[1]}x{cls.shape[0]}")
    rgb = ground.colourise(cls, textured, view, trees if textured else ())
    if textured and blds:
        rgb = shade(rgb, buildings.shadow_mask(blds, view) & (cls != ground.C["water"]) & (cls > 0))
        log("shadows cast")
    if stage == 1:
        img = quantise(rgb)
    else:
        terr = Terrain(view)
        terr.set_base(cls > 0)
        log(f"terrain: {terr.z[cls > 0].min():.0f}..{terr.z[cls > 0].max():.0f} m")
        # relief shading on vegetation only (paved colours have no ramp in the palette,
        # and what is left of the DEM's building bumps would show up as blotches)
        green = np.isin(cls, [ground.C[n] for n in ("park", "grass", "forest", "pitch_g")])
        k = np.where(green, terr.shade_levels(), 1.0).astype(np.float32)
        rgb = np.clip(rgb * k[..., None], 0, 255).astype(np.uint8)
        scene, depth = terr.displace(rgb, cls > 0)
        log("terrain displaced")
        if stage >= 3:
            extra = ()
            if landmarks:
                blds = landmarks.patch_buildings(blds, view)
                extra = landmarks.sprites(view, terr)
            elif stage >= 5:
                from . import landmarks as lm
                blds, extra = lm.generic(blds, view, landuse)
            scene = buildings.draw(scene, depth, blds, view, terr, textured, extra=extra)
            log("buildings drawn")
        box = crop_box(depth >= 0) if stage < 3 else crop_box((scene != np.array(P["void"], np.uint8)).any(-1))
        img = quantise(scene).crop(box)
        if landmarks:   # where the landmarks ended up in the saved image (handy for checking)
            import json
            pos = {}
            for k, (lon, lat) in landmarks.LM.items():
                g = view.px_of_lonlat(lon, lat)
                pos[k] = [int(g[0, 0] - box[0]), int(g[0, 1] + terr.top - terr.dz_at(g)[0] - box[1])]
            (OUT / "landmarks.json").write_text(json.dumps(pos, indent=1))
        if export:
            from . import export as ex
            ex.run(img, view, terr, box, highways, blds, buildings.draw.building_depth, landuse, railways)
    path = OUT / f"{tag or NAMES[stage]}.png"
    img.save(path, optimize=False)
    log(f"saved {path}  {img.size[0]}x{img.size[1]}  colours={len(img.getcolors())}")
    return path


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--stage", type=int, default=5, choices=[1, 2, 3, 4, 5])
    ap.add_argument("--all", action="store_true", help="render stages 1..5 in turn")
    ap.add_argument("--export", action="store_true", help="also write game/data + game/tiles (stage 5)")
    ap.add_argument("--tag", help="output file name (without .png)")
    a = ap.parse_args()
    for st in ([1, 2, 3, 4, 5] if a.all else [a.stage]):
        render(st, a.tag if not a.all else None, export=a.export and st == 5)
