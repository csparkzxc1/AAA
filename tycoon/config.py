"""Global settings: area, projection, palette."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = ROOT / "out"

# Which city to build:  TYCOON_CITY=gyeongju python -m tycoon.render ...   (default: junggu)
# bbox = (south, north, west, east); a rectangle, not an administrative boundary
CITIES = {
    "junggu":   (37.540, 37.575, 126.960, 127.030),   # Jung-gu, Seoul plus margin
    "gyeongju": (35.822, 35.872, 129.185, 129.240),   # Gyeongju city centre: old town, tumuli, Hwangseong-dong
    "sejong":   (36.462, 36.532, 127.228, 127.332),   # Sejong new town: the whole ring around the central park
    "dongtan":  (37.155, 37.230, 127.040, 127.140),   # Dongtan 1 + 2, Samsung Hwaseong campus, lake park
    "geomdan":  (37.560, 37.630, 126.640, 126.745),   # Geomdan new town + old Geomdan, out to Gyeyang station
    "songdo":   (37.350, 37.420, 126.600, 126.700),   # Songdo international city on reclaimed land
    "jeonju":   (35.800, 35.858, 127.105, 127.170),   # Jeonju: hanok village, old centre, city hall, the university, the station
    "busan":    (35.090, 35.185, 129.015, 129.085),   # Busan: Nampo-dong and the port, Busan station, Seomyeon, up to city hall
    "gangnam":  (37.478, 37.530, 127.010, 127.090),   # Gangnam: Sinsa to Yangjae, Gangnam station, Teheran-ro, COEX
    "jeju":     (33.470, 33.525, 126.455, 126.560),   # Jeju city: airport, old port, city hall, Nohyeong
}
CITY_SCALE = {"sejong": 0.8, "dongtan": 0.8, "geomdan": 0.8, "songdo": 0.8, "jeonju": 1.0, "busan": 0.8, "gangnam": 0.9, "jeju": 0.8}    # px per metre; larger areas are drawn smaller to keep the image manageable
import os
CITY = os.environ.get("TYCOON_CITY", "junggu")
LAT0, LAT1, LON0, LON1 = CITIES[CITY]
if CITY != "junggu":            # the first city keeps its original cache / output folders
    DATA, OUT = DATA / CITY, OUT / CITY

# --- projection ------------------------------------------------------------
SCALE = 1.15       # screen px per metre along the screen-x axis
KY = 0.5           # vertical squash of the ground plane (2:1 "tycoon" dimetric)
ZS = SCALE         # screen px per metre of height (terrain and buildings alike)
# Compass bearing the camera looks towards. 135 = camera in the NW looking SE.
VIEW_AZIMUTH = 135.0
MARGIN = 40        # px of empty border around the map

DEM_ZOOM = 14      # Terrarium tile zoom (~7.5 m / px at this latitude)
DEM_OPEN_M = 90    # diameter of the opening that removes building bumps from the DEM
DEM_SMOOTH_M = 18  # gaussian sigma; SRTM is a surface model and is lumpy in cities

SEED = 5179

# --- palette (final image is quantised to exactly these colours) --------------
PALETTE = {
    "void":      (21, 21, 28),
    "outline":   (43, 43, 51),
    "grey1":     (74, 74, 85),
    "grey2":     (108, 108, 120),
    "grey3":     (142, 142, 154),
    "grey4":     (180, 180, 188),
    "grey5":     (214, 214, 220),
    "white":     (244, 244, 240),
    "green0":    (24, 62, 38),
    "green1":    (38, 92, 48),
    "green2":    (58, 124, 58),
    "green3":    (90, 160, 66),
    "green4":    (126, 196, 84),
    "green5":    (168, 220, 110),
    "water0":    (32, 78, 150),
    "water1":    (52, 116, 200),
    "water2":    (104, 170, 232),
    "glass0":    (24, 52, 104),
    "glass1":    (40, 88, 160),
    "glass2":    (150, 204, 240),
    "soil0":     (70, 46, 30),
    "soil1":     (112, 78, 48),
    "soil2":     (156, 114, 68),
    "ochre":     (204, 164, 92),
    "sand":      (228, 206, 150),
    "ground":    (206, 198, 176),
    "ground2":   (188, 178, 156),
    "red0":      (128, 38, 32),
    "red1":      (192, 58, 44),
    "red2":      (226, 100, 62),
    "orange1":   (232, 138, 44),
    "orange2":   (244, 180, 80),
    "yellow":    (244, 216, 64),
    "teal":      (60, 150, 140),
    # apartment paint and roof-top colours
    "apricot1":  (238, 202, 170),
    "apricot0":  (206, 164, 132),
    "mint1":     (198, 222, 190),
    "mint0":     (156, 186, 152),
    "cream1":    (242, 232, 202),
    "navy":      (46, 60, 100),
    "brown":     (122, 84, 66),
    "wine":      (138, 52, 68),
    "rgreen1":   (92, 160, 120),
    "rgreen0":   (62, 122, 92),
    "shade":     (150, 143, 130),      # paving in a building's shadow
}
P = PALETTE

if CITY in CITY_SCALE:
    SCALE = ZS = CITY_SCALE[CITY]
# developer overrides for quick experiments on a small area (not used by the game export)
if os.environ.get("TYCOON_BBOX"):
    LAT0, LAT1, LON0, LON1 = map(float, os.environ["TYCOON_BBOX"].split(","))
if os.environ.get("TYCOON_SCALE"):
    SCALE = ZS = float(os.environ["TYCOON_SCALE"])
