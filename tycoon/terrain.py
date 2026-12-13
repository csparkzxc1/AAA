"""DEM sampling, hill shading and the vertical displacement of the ground raster."""
import numpy as np
from scipy import ndimage

from . import fetch
from .config import DEM_OPEN_M, DEM_SMOOTH_M, DEM_ZOOM, LAT0, LAT1, P, ZS

BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], dtype=np.float32) / 16 - 0.47
SKIRT = 16  # px of "soil" below the lowest ground at the map edge


class Terrain:
    def __init__(self, view):
        self.view = view
        H, W = view.Hf, view.W
        dem, to_px = fetch.dem()
        dem = dem.astype(np.float32)
        bad = dem < -30                                   # voids in the tiles
        if bad.any():
            idx = ndimage.distance_transform_edt(bad, return_distances=False, return_indices=True)
            dem = dem[tuple(idx)]
        res = 156543.034 * np.cos(np.radians((LAT0 + LAT1) / 2)) / 2 ** DEM_ZOOM   # m per DEM px
        # SRTM is a surface model: knock off building-sized bumps (grey opening), then smooth
        k = max(3, int(round(DEM_OPEN_M / res)) | 1)
        fp = np.hypot(*np.mgrid[-(k // 2):k // 2 + 1, -(k // 2):k // 2 + 1]) <= k / 2
        dem = ndimage.grey_opening(dem, footprint=fp)
        dem = ndimage.gaussian_filter(dem, DEM_SMOOTH_M / res)
        # hillshade, light from the NE (= screen-left for the default view), 45 deg up
        gy, gx = np.gradient(dem, res)                    # gy: towards south (rows go down)
        az, alt = np.radians(55.0), np.radians(45.0)
        lx, ly, lz = np.sin(az) * np.cos(alt), np.cos(az) * np.cos(alt), np.sin(alt)
        nx, ny, nz = -gx, gy, np.ones_like(dem)           # normal (E, N, up)
        shade = (nx * lx + ny * ly + nz * lz) / np.sqrt(nx * nx + ny * ny + nz * nz) - lz
        # sample both onto the flat ground raster (coarse lon/lat grid, then bilinear)
        step = 8
        jj, ii = np.mgrid[0:H + step:step, 0:W + step:step]
        lon, lat = view.lonlat(np.column_stack([ii.ravel() + 0.5, jj.ravel() + 0.5]))
        cx, cy = to_px(lon, lat)
        cx, cy = cx.reshape(ii.shape), cy.reshape(ii.shape)
        fj, fi = np.mgrid[0:H, 0:W].astype(np.float32) / step
        px = ndimage.map_coordinates(cx, [fj, fi], order=1)
        py = ndimage.map_coordinates(cy, [fj, fi], order=1)
        del fj, fi
        self.z = ndimage.map_coordinates(dem, [py, px], order=1, mode="nearest").astype(np.float32)
        self.shade = ndimage.map_coordinates(shade, [py, px], order=1, mode="nearest").astype(np.float32)
        self.z0 = None
        self.dz = None

    def set_base(self, mask):
        """Heights become px above the lowest point inside the map."""
        self.z0 = float(self.z[mask].min()) - 1.0
        self.dz = np.rint((self.z - self.z0) * ZS).astype(np.int32)
        self.top = int(self.dz[mask].max()) + int(300 * ZS)           # head-room above the flat raster for hills + towers
        self.H = self.view.Hf + self.top + SKIRT + 30

    def dz_at(self, px):
        """Terrain height in screen px at flat-raster positions (N,2)."""
        i = np.clip(np.rint(px[:, 0]).astype(int), 0, self.view.W - 1)
        j = np.clip(np.rint(px[:, 1]).astype(int), 0, self.view.Hf - 1)
        return self.dz[j, i]

    def shade_levels(self):
        """Quantised relief shading: brightness multiplier per flat pixel (5 levels, ordered dither)."""
        H, W = self.shade.shape
        s = self.shade + np.tile(BAYER4, (H // 4 + 1, W // 4 + 1))[:H, :W] * 0.07
        lv = np.digitize(s, [-0.22, -0.07, 0.06, 0.17])
        return np.array([0.60, 0.80, 1.0, 1.13, 1.26], dtype=np.float32)[lv]

    def displace(self, rgb, valid):
        """Push every flat pixel up by its height, far rows first (painter's algorithm).
        Returns the screen image and, per screen pixel, the flat row it came from (depth)."""
        Hf, W = valid.shape
        out = np.empty((self.H, W, 3), np.uint8)
        out[:] = P["void"]
        depth = np.full((self.H, W), -1, np.int32)
        prev = np.full(W, 10 ** 7, np.int64)
        last = np.full(W, -1, np.int64)
        cols = np.arange(W)
        for j in range(Hf):
            v = valid[j]
            if not v.any():
                continue
            x = cols[v]
            t = j + self.top - self.dz[j, v]
            c = rgb[j, v]
            out[t, x] = c
            depth[t, x] = j
            gap = np.clip(t - prev[x] - 1, 0, 40)        # slope facing the camera: stretch downwards
            for k in range(1, int(gap.max()) + 1 if gap.size else 0):
                m = gap >= k
                out[t[m] - k, x[m]] = c[m]
                depth[t[m] - k, x[m]] = j
            prev[x] = t
            last[x] = j
        # soil "skirt" on the two map edges facing the camera
        has = last >= 0
        rows = np.arange(self.H)[:, None]
        base = last + self.top + SKIRT
        m = has[None, :] & (rows > np.where(has, prev, 0)[None, :]) & (rows <= base[None, :])
        apex = cols[has][np.argmax(last[has])]
        soil = np.where((cols < apex)[None, :, None], np.array(P["soil2"], np.uint8), np.array(P["soil1"], np.uint8))
        strata = ((rows - base[None, :]) % 5 == 0)
        soil = np.where(strata[..., None], np.array(P["soil0"], np.uint8), soil)
        out[m] = np.broadcast_to(soil, out.shape)[m]
        depth[m] = 10 ** 6
        return out, depth
