import json
import os
import time

import requests

from services.config import (
    GEOJSON_TTL,
    HEADERS,
    PERU_GEOJSON_LOCAL,
    PUNO_FALLBACK_GEOJSON,
)

cache_peru_geo = {"timestamp": 0, "data": None}
cache_puno_geo = {"timestamp": 0, "data": None}


def obtener_peru_geojson():
    ahora = time.time()
    if cache_peru_geo["data"] and (ahora - cache_peru_geo["timestamp"] < GEOJSON_TTL):
        return cache_peru_geo["data"]

    if os.path.exists(PERU_GEOJSON_LOCAL):
        try:
            with open(PERU_GEOJSON_LOCAL, "r", encoding="utf-8") as f:
                geo = json.load(f)
            if geo.get("features"):
                cache_peru_geo["timestamp"] = ahora
                cache_peru_geo["data"] = geo
                return geo
        except Exception as e:
            print(f"[GeoJSON Local] Aviso leyendo {PERU_GEOJSON_LOCAL}: {e}")

    url = "https://raw.githubusercontent.com/juaneladio/peru-geojson/master/peru_departamental_simple.geojson"
    try:
        resp = requests.get(url, headers=HEADERS, timeout=8)
        resp.raise_for_status()
        geo = resp.json()
        if geo.get("features"):
            cache_peru_geo["timestamp"] = ahora
            cache_peru_geo["data"] = geo
            return geo
    except Exception as e:
        print(f"[GeoJSON Remoto] Usando polígono de respaldo: {e}")

    fallback_fc = {"type": "FeatureCollection", "features": [PUNO_FALLBACK_GEOJSON]}
    cache_peru_geo["timestamp"] = ahora
    cache_peru_geo["data"] = fallback_fc
    return fallback_fc


def obtener_puno_geojson():
    ahora = time.time()
    if cache_puno_geo["data"] and (ahora - cache_puno_geo["timestamp"] < GEOJSON_TTL):
        return cache_puno_geo["data"]

    geo = obtener_peru_geojson()
    for feat in geo.get("features", []):
        props = feat.get("properties", {})
        nombre = str(props.get("NOMBDEP") or props.get("NAME_1") or "").upper()
        if "PUNO" in nombre:
            cache_puno_geo["timestamp"] = ahora
            cache_puno_geo["data"] = feat
            return feat

    cache_puno_geo["timestamp"] = ahora
    cache_puno_geo["data"] = PUNO_FALLBACK_GEOJSON
    return PUNO_FALLBACK_GEOJSON
