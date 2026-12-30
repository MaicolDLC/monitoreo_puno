from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import time

import requests

from services.config import OBSERVATORIO_HEADERS
from services.utils import ahora_peru

SOUNDING_API = "https://servicios.senamhi.gob.pe/api/sounding"
UV_MET_API = "https://servicios.senamhi.gob.pe/api/meteorology/uv"

cache_sounding_stations = {"timestamp": 0, "data": []}
cache_sounding_launches = {}
cache_sounding_detail = {}
cache_uv_puno = {"timestamp": 0, "data": None}

SOUNDING_TTL = 1800
UV_PUNO_TTL = 300  # 5 minutos (vigilancia UV en tiempo real)


def obtener_estaciones_radiosonda(forzar=False):
    ahora = time.time()
    if not forzar and cache_sounding_stations["data"] and (ahora - cache_sounding_stations["timestamp"] < SOUNDING_TTL):
        return cache_sounding_stations["data"]

    try:
        r = requests.get(f"{SOUNDING_API}/stations", headers=OBSERVATORIO_HEADERS, timeout=10, verify=False)
        r.raise_for_status()
        data = r.json().get("data", [])
        if data:
            # Priorizar RS Puno (id=1) primero en la lista
            data.sort(key=lambda x: (0 if str(x.get("id")) == "1" else 1, str(x.get("name", ""))))
            cache_sounding_stations["timestamp"] = ahora
            cache_sounding_stations["data"] = data
            return data
    except Exception as e:
        print(f"[RADIOSONDA SENAMHI] Error cargando estaciones: {e}")

    return [
        {"id": "1", "code": "PUN", "name": "RS Puno", "latitude": -15.833, "longitude": -70.029, "elevationM": 3849}
    ]


def obtener_lanzamientos_radiosonda(station_id="1", limit=20, forzar=False):
    station_id = str(station_id or "1").strip()
    ahora = time.time()
    cached = cache_sounding_launches.get(station_id)
    if not forzar and cached and (ahora - cached["timestamp"] < SOUNDING_TTL):
        return cached["data"]

    try:
        r = requests.get(
            f"{SOUNDING_API}/soundings",
            params={"station_id": station_id, "limit": limit, "offset": 0},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        r.raise_for_status()
        data = r.json().get("data", {})
        soundings = data.get("soundings", []) if isinstance(data, dict) else []
        cache_sounding_launches[station_id] = {"timestamp": ahora, "data": soundings}
        return soundings
    except Exception as e:
        print(f"[RADIOSONDA SENAMHI] Error cargando lanzamientos ({station_id}): {e}")
        return []


def obtener_detalle_radiosonda(sounding_id, phase="auto", forzar=False):
    sounding_id = str(sounding_id or "").strip()
    if not sounding_id:
        return {"error": "Falta sounding_id"}, 400

    cache_key = (sounding_id, phase)
    ahora = time.time()
    cached = cache_sounding_detail.get(cache_key)
    if not forzar and cached and (ahora - cached["timestamp"] < SOUNDING_TTL):
        return cached["data"], 200

    def _get_profile():
        r = requests.get(
            f"{SOUNDING_API}/profile",
            params={"sounding_id": sounding_id, "phase": phase},
            headers=OBSERVATORIO_HEADERS,
            timeout=12,
            verify=False,
        )
        r.raise_for_status()
        return r.json().get("data", {})

    def _get_indices():
        r = requests.get(
            f"{SOUNDING_API}/indices",
            params={"sounding_id": sounding_id},
            headers=OBSERVATORIO_HEADERS,
            timeout=12,
            verify=False,
        )
        r.raise_for_status()
        return r.json().get("data", {})

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_prof = pool.submit(_get_profile)
            f_ind = pool.submit(_get_indices)
            prof = f_prof.result()
            try:
                ind = f_ind.result()
            except Exception:
                ind = {}

        payload = {
            "soundingId": sounding_id,
            "metadata": prof.get("metadata", {}),
            "profile": prof.get("profile", {}),
            "indices": ind.get("values", {}) if isinstance(ind, dict) else {},
            "parcelProfiles": ind.get("parcelProfiles", {}) if isinstance(ind, dict) else {},
        }
        cache_sounding_detail[cache_key] = {"timestamp": ahora, "data": payload}
        return payload, 200
    except Exception as e:
        print(f"[RADIOSONDA SENAMHI] Error cargando perfil ({sounding_id}): {e}")
        return {"error": f"No se pudo obtener el perfil de radiosonda: {e}"}, 502


def obtener_uv_puno(forzar=False):
    """
    Obtiene datos 100% oficiales de Radiación UV de SENAMHI para la región Puno:
    - Estación en tiempo real PUNO UV (115141): promedio 30 min + lecturas minuto a minuto de hoy.
    - Pronóstico oficial al mediodía solar (Hoy y Mañana) para las 13 provincias de Puno.
    """
    ahora = time.time()
    if not forzar and cache_uv_puno["data"] and (ahora - cache_uv_puno["timestamp"] < UV_PUNO_TTL):
        return cache_uv_puno["data"], 200

    ahora_pe = ahora_peru()
    hoy_str = ahora_pe.strftime("%Y-%m-%d")
    ayer_str = (ahora_pe - timedelta(days=1)).strftime("%Y-%m-%d")

    def _get_current():
        r = requests.get(
            f"{UV_MET_API}/stations/current",
            params={"department": "21"},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        r.raise_for_status()
        return r.json().get("data", {})

    def _get_readings(fecha_s):
        r = requests.get(
            f"{UV_MET_API}/stations/115141/readings",
            params={"from": f"{fecha_s}T00:00:00", "to": f"{fecha_s}T23:59:59"},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        r.raise_for_status()
        return r.json().get("data", {})

    def _get_forecast():
        r = requests.get(
            f"{UV_MET_API}/forecast",
            params={"department": "21"},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        r.raise_for_status()
        return r.json().get("data", {})

    curr_data, read_data, read_ayer_data, fc_data = {}, {}, {}, {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        f1 = pool.submit(_get_current)
        f2 = pool.submit(_get_readings, hoy_str)
        f3 = pool.submit(_get_readings, ayer_str)
        f4 = pool.submit(_get_forecast)
        try:
            curr_data = f1.result()
        except Exception as e:
            print(f"[UV PUNO] Error vigilancia actual: {e}")
        try:
            read_data = f2.result()
        except Exception as e:
            print(f"[UV PUNO] Error lecturas hoy 115141: {e}")
        try:
            read_ayer_data = f3.result()
        except Exception as e:
            print(f"[UV PUNO] Error lecturas ayer 115141: {e}")
        try:
            fc_data = f4.result()
        except Exception as e:
            print(f"[UV PUNO] Error pronóstico Puno: {e}")

    stations = curr_data.get("stations", []) if isinstance(curr_data, dict) else []
    puno_station = next((s for s in stations if str(s.get("code")) == "115141"), stations[0] if stations else None)

    raw_readings = read_data.get("readings", []) if isinstance(read_data, dict) else []
    readings_sorted = sorted(raw_readings, key=lambda x: str(x.get("dateTime") or ""))

    raw_ayer = read_ayer_data.get("readings", []) if isinstance(read_ayer_data, dict) else []
    readings_ayer_sorted = sorted(raw_ayer, key=lambda x: str(x.get("dateTime") or ""))

    ayer_max = None
    if readings_ayer_sorted:
        best = max(readings_ayer_sorted, key=lambda x: float(x.get("value") or 0))
        ayer_max = {
            "value": best.get("value"),
            "rounded": best.get("rounded"),
            "hora": str(best.get("dateTime") or "")[11:16],
            "level": best.get("level") or {},
        }

    zones = fc_data.get("zones", []) if isinstance(fc_data, dict) else []
    puno_zones = [z for z in zones if str(z.get("departmentCode")) == "21"] or zones
    def _sort_zone(z):
        vals = z.get("values", [])
        idx0 = vals[0].get("index", 0) if vals else 0
        return (0 if str(z.get("code")) == "2101" else 1, -(idx0 or 0))
    puno_zones.sort(key=_sort_zone)

    payload = {
        "fecha": hoy_str,
        "fecha_ayer": ayer_str,
        "generatedAt": curr_data.get("generatedAt") if isinstance(curr_data, dict) else None,
        "issuedDate": fc_data.get("issuedDate") if isinstance(fc_data, dict) else None,
        "days": fc_data.get("days", []) if isinstance(fc_data, dict) else [],
        "estacion": puno_station,
        "ayer_max": ayer_max,
        "lecturas": readings_sorted,
        "lecturas_ayer": readings_ayer_sorted,
        "provincias": puno_zones,
    }
    cache_uv_puno["timestamp"] = ahora
    cache_uv_puno["data"] = payload
    return payload, 200


# ==========================================================
# AVISOS METEOROLÓGICOS OFICIALES SENAMHI — REGIÓN PUNO (DEP. 21)
# (Migrado al API oficial del Observatorio: servicios.senamhi.gob.pe/api/risks/*)
# ==========================================================
OBSERVATORIO_WARNINGS_URL = "https://servicios.senamhi.gob.pe/api/risks/weather-warnings"
OBSERVATORIO_RAIN24H_URL = "https://servicios.senamhi.gob.pe/api/risks/rain-advisories/current"
cache_avisos_puno = {"timestamp": 0, "data": None}

_NIVEL_COLOR_MAP = {
    1: "BLANCO",
    2: "AMARILLO",
    3: "NARANJA",
    4: "ROJO",
}


def obtener_avisos_puno(forzar=False):
    ahora = time.time()
    if not forzar and cache_avisos_puno["data"] and (ahora - cache_avisos_puno["timestamp"] < 90):
        return cache_avisos_puno["data"], 200

    def _get_obs(url, params=None):
        try:
            r = requests.get(url, params=params, headers=OBSERVATORIO_HEADERS, timeout=14, verify=False)
            r.raise_for_status()
            return r.json()
        except Exception as e:
            print(f"[Avisos Puno] Error {url}: {e}")
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_met = pool.submit(_get_obs, OBSERVATORIO_WARNINGS_URL, {"departmentId": "21"})
        f_llu = pool.submit(_get_obs, OBSERVATORIO_RAIN24H_URL)
        met_raw = f_met.result() or {}
        llu_raw = f_llu.result() or {}

    avisos_met = []
    met_items = met_raw.get("data") if isinstance(met_raw, dict) else met_raw
    for a in (met_items or []):
        if a.get("cancelled"):
            continue
        estado = (a.get("status") or "").strip().upper()
        lvl = a.get("level") or {}
        nivel_num = int(lvl.get("code") or 0) if str(lvl.get("code") or "").isdigit() else 0
        color_lvl = _NIVEL_COLOR_MAP.get(nivel_num, (lvl.get("name") or "").strip().upper())
        dur_h = a.get("durationHours")
        avisos_met.append({
            "id": a.get("id"),
            "numero": str(a.get("number") or ""),
            "titulo": (a.get("title") or "").strip(),
            "descripcion": (a.get("description") or "").strip(),
            "fechaEmision": a.get("emissionDate") or "",
            "fechaInicio": a.get("startDate") or "",
            "fechaFin": a.get("endDate") or "",
            "duracion": f"{dur_h} horas" if dur_h else "",
            "nivel": nivel_num,
            "colorNivel": color_lvl,
            "estado": estado or "FINALIZADO",
            "vigente": estado in ("VIGENTE", "EMITIDO", "POR INICIAR", "ACTIVO"),
            "url": f"https://observatorio.senamhi.gob.pe/avisos/avisos-meteorologicos/{a.get('id')}" if a.get("id") else "",
        })

    # Aviso de corto plazo ante lluvias intensas 24h (filtrado para departamento Puno = "21")
    aviso_llu_raw = llu_raw.get("data") if isinstance(llu_raw, dict) else None
    lluvia_24h = None
    if isinstance(aviso_llu_raw, dict) and aviso_llu_raw.get("number"):
        niveles_out = []
        niv_dep = 0
        for ld in (aviso_llu_raw.get("levelDepartments") or []):
            lv_code = int(ld.get("levelCode") or 0) if str(ld.get("levelCode") or "").isdigit() else 0
            for dep in (ld.get("departments") or []):
                if str(dep.get("id") or "").strip() == "21" or "PUNO" in str(dep.get("name") or "").upper():
                    if lv_code > niv_dep:
                        niv_dep = lv_code
                    provs_out = []
                    for pv in (dep.get("provinces") or []):
                        provs_out.append({
                            "provincia": pv.get("name") or "",
                            "distritos": [d.get("name") for d in (pv.get("districts") or []) if d.get("name")],
                        })
                    if provs_out:
                        niveles_out.append({"nivel": lv_code, "provincias": provs_out})
        if niv_dep > 0 or niveles_out:
            lluvia_24h = {
                "numero": str(aviso_llu_raw.get("number") or ""),
                "fecha": str(aviso_llu_raw.get("isoDate") or aviso_llu_raw.get("date") or "")[:10],
                "nivelDepartamento": niv_dep,
                "niveles": sorted(niveles_out, key=lambda x: -x["nivel"]),
                "resumen": (aviso_llu_raw.get("sierraText") or "").strip(),
            }

    vigentes = [a for a in avisos_met if a["vigente"]]
    max_nivel = max([a["nivel"] for a in vigentes], default=0)
    if lluvia_24h and lluvia_24h["nivelDepartamento"] > max_nivel:
        max_nivel = lluvia_24h["nivelDepartamento"]

    payload = {
        "departamento": "Puno",
        "codigo_dep": "21",
        "actualizado": ahora_peru().strftime("%Y-%m-%d %H:%M:%S"),
        "vigentes_count": len(vigentes),
        "max_nivel": max_nivel,
        "avisos_meteorologicos": avisos_met,
        "lluvia_24h": lluvia_24h,
        "url_oficial": "https://observatorio.senamhi.gob.pe/avisos/avisos-meteorologicos",
    }
    cache_avisos_puno["timestamp"] = ahora
    cache_avisos_puno["data"] = payload
    return payload, 200
