"""Projection: EPSG:5179 metres -> flat 'ground raster' pixels -> screen pixels."""
import math

import numpy as np
from shapely.geometry import Polygon

from .config import KY, LAT0, LAT1, LON0, LON1, MARGIN, SCALE, VIEW_AZIMUTH
from .osm import TO_5179, TO_WGS


class View:
    """flat=True  : plain north-up map (stage 1).
    flat=False : oblique parallel projection. The ground plane is rotated so the
                 camera looks along VIEW_AZIMUTH and squashed by KY; height then only
                 moves pixels straight up (done in terrain.py / buildings.py)."""

    def __init__(self, flat=False):
        n = 40  # densified bbox outline (lat/lon box is not exactly a rectangle in TM)
        lon = np.r_[np.linspace(LON0, LON1, n), np.full(n, LON1), np.linspace(LON1, LON0, n), np.full(n, LON0)]
        lat = np.r_[np.full(n, LAT0), np.linspace(LAT0, LAT1, n), np.full(n, LAT1), np.linspace(LAT1, LAT0, n)]
        x, y = TO_5179.transform(lon, lat)
        self.bbox_poly = Polygon(np.column_stack([x, y]))
        self.c = np.array([x.mean(), y.mean()])
        self.flat = flat
        if flat:
            self.A = np.array([[SCALE, 0.0], [0.0, -SCALE]])
            self.look = np.array([0.0, 1.0])
            self.right = np.array([1.0, 0.0])
        else:
            az = math.radians(VIEW_AZIMUTH)
            self.look = np.array([math.sin(az), math.cos(az)])      # direction the camera looks (E, N)
            self.right = np.array([math.cos(az), -math.sin(az)])    # screen-right on the ground
            self.A = np.array([self.right * SCALE, -self.look * SCALE * KY])
        p = (np.column_stack([x, y]) - self.c) @ self.A.T
        self.off = MARGIN - p.min(axis=0)
        self.W = int(math.ceil(p[:, 0].max() + self.off[0])) + MARGIN
        self.Hf = int(math.ceil(p[:, 1].max() + self.off[1])) + 2
        self.Ainv = np.linalg.inv(self.A)

    def ground(self, xy):
        """metres (N,2) -> flat raster px (N,2)"""
        return (np.asarray(xy, dtype=float) - self.c) @ self.A.T + self.off

    def ground_inv(self, px):
        return (np.asarray(px, dtype=float) - self.off) @ self.Ainv.T + self.c

    def lonlat(self, px):
        xy = self.ground_inv(px)
        return TO_WGS.transform(xy[:, 0], xy[:, 1])

    def px_of_lonlat(self, lon, lat):
        x, y = TO_5179.transform(lon, lat)
        return self.ground(np.column_stack([np.atleast_1d(x), np.atleast_1d(y)]))
