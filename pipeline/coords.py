"""Validació de coordenades geogràfiques dins de l'àmbit de Barcelona."""

from __future__ import annotations

import math

# maxBounds del mapa (src/config/map.ts): lon_min, lat_min, lon_max, lat_max.
BARCELONA_BOUNDS = (2.0323, 41.297, 2.2481, 41.4884)


def valid_lat_lon(lat: float | None, lon: float | None) -> bool:
    if lat is None or lon is None:
        return False
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return False
    lon_min, lat_min, lon_max, lat_max = BARCELONA_BOUNDS
    return lat_min <= lat <= lat_max and lon_min <= lon <= lon_max
