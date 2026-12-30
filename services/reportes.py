from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import re
import time

import requests
import urllib3

from services.config import ESTACIONES_POR_COD, ESTACIONES_PUNO, HEADERS, OBSERVATORIO_HEADERS
from services.stations import obtener_detalle_estacion
from services.utils import ahora_peru

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

_cache_reporte_lluvia = {}
_cache_hidro_phisis = {}
_cache_obs_hidro_daily = {}
REPORTE_TTL = 300  # 5 minutos

OBS_HIDRO_DAILY_URL = "https://servicios.senamhi.gob.pe/api/hydrology/reports/daily"
PHISIS_GRAFICA_URL = "https://www.senamhi.gob.pe/mapas/mapa-monitoreohidro/include/mnt-grafica-new.php"
PHISIS_HEADERS = {
    **HEADERS,
    "Referer": "https://www.senamhi.gob.pe/mapas/mapa-monitoreohidro/mapa-monitoreo.php",
    "Origin": "https://www.senamhi.gob.pe",
}

# Catálogo oficial de umbrales hidrológicos SENAMHI (PHISIS / Observatorio — DZ13 Puno)
# Extraído directamente de mnt-grafica-new.php (Amarillo = Moderado, Naranja = Fuerte, Rojo = Extremo)
UMBRALES_PHISIS_PUNO = {
    "260501":   {"cod_phisis": "260501",   "rio": "Río Limbani",     "variable": "NIVEL",  "opt": "N", "unidad": "m",       "amarillo": 2.05,  "naranja": 2.20,  "rojo": 2.35},
    "270202":   {"cod_phisis": "270202",   "rio": "Río Azángaro",    "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 280.0, "naranja": 350.0, "rojo": 400.0, "nivel": (2.93, 3.30, 3.56)},
    "210102":   {"cod_phisis": "270202",   "rio": "Río Azángaro",    "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 280.0, "naranja": 350.0, "rojo": 400.0, "nivel": (2.93, 3.30, 3.56)},
    "210103":   {"cod_phisis": "210103",   "rio": "Río Ayaviri",     "variable": "NIVEL",  "opt": "N", "unidad": "m",       "amarillo": 1.80,  "naranja": 2.20,  "rojo": 3.00},
    "113251":   {"cod_phisis": "113251",   "rio": "Río Inambari",    "variable": "NIVEL",  "opt": "N", "unidad": "m",       "amarillo": 13.00, "naranja": 15.00, "rojo": 17.00, "caudal": (4261.4, 6839.0, 10343.9)},
    "210502":   {"cod_phisis": "210502",   "rio": "Río Callacame",   "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 8.8,   "naranja": 28.5,  "rojo": 54.7,  "nivel": (1.43, 1.86, 2.15)},
    "270300":   {"cod_phisis": "270300",   "rio": "Río Verde",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 26.2,  "naranja": 30.3,  "rojo": 34.0,  "nivel": (1.31, 1.43, 1.55)},
    "210003":   {"cod_phisis": "210003",   "rio": "Río Huancasaya",  "variable": "NIVEL",  "opt": "N", "unidad": "m",       "amarillo": 1.50,  "naranja": 1.65,  "rojo": 1.80},
    "47256412": {"cod_phisis": "47256412", "rio": "Lago Titicaca",   "variable": "NIVEL",  "opt": "N", "unidad": "m.s.n.m", "amarillo": None,  "naranja": None,  "rojo": 3810.25},
    "270700":   {"cod_phisis": "270700",   "rio": "Río Desaguadero", "variable": "NIVEL",  "opt": "N", "unidad": "m",       "amarillo": None,  "naranja": None,  "rojo": 10.00},
    "270001":   {"cod_phisis": "270700",   "rio": "Río Desaguadero", "variable": "NIVEL",  "opt": "N", "unidad": "m",       "amarillo": None,  "naranja": None,  "rojo": 10.00},
    "47251282": {"cod_phisis": "47251282", "rio": "Río Ramis",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 233.0, "naranja": 320.0, "rojo": 465.0},
    "210101":   {"cod_phisis": "47251282", "rio": "Río Ramis",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 233.0, "naranja": 320.0, "rojo": 465.0},
    "210407":   {"cod_phisis": "210407",   "rio": "Río Coata",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 250.0, "naranja": 295.0, "rojo": 400.0},
    "210201":   {"cod_phisis": "210201",   "rio": "Río Huancané",    "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 90.0,  "naranja": 115.0, "rojo": 145.0},
    "210405":   {"cod_phisis": "210405",   "rio": "Río Lampa",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 120.0, "naranja": 150.0, "rojo": 175.0},
    "472E112A": {"cod_phisis": "472E112A", "rio": "Río Ilave",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 400.0, "naranja": 520.0, "rojo": 620.0},
    "210301":   {"cod_phisis": "472E112A", "rio": "Río Ilave",       "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 400.0, "naranja": 520.0, "rojo": 620.0},
    "210406":   {"cod_phisis": "210406",   "rio": "Río Cabanillas",  "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 230.0, "naranja": 270.0, "rojo": 300.0},
    "211705":   {"cod_phisis": "211705",   "rio": "Río Vilacota",    "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 4.0,   "naranja": 6.0,   "rojo": 8.0},
    "270503":   {"cod_phisis": "270503",   "rio": "Río Zapatilla",   "variable": "CAUDAL", "opt": "C", "unidad": "m³/s",    "amarillo": 10.0,  "naranja": 12.5,  "rojo": 17.0},
}


def _obtener_tabla_observatorio_hidro(fecha_q, hora_hhmm, forzar=False):
    """Consulta el API oficial del Observatorio Hidrológico de SENAMHI para fecha/hora."""
    clave = (fecha_q, hora_hhmm)
    ahora_ts = time.time()
    if not forzar and clave in _cache_obs_hidro_daily and (ahora_ts - _cache_obs_hidro_daily[clave]["ts"] < REPORTE_TTL):
        return _cache_obs_hidro_daily[clave]["data"]

    mapa = {}
    try:
        r = requests.get(
            OBS_HIDRO_DAILY_URL,
            params={"date": fecha_q, "time": hora_hhmm},
            headers=OBSERVATORIO_HEADERS,
            timeout=12,
            verify=False,
        )
        if r.status_code == 200:
            body = r.json()
            rows = body.get("data") if isinstance(body, dict) else body
            if isinstance(rows, list):
                for row in rows:
                    sid = str(row.get("stationId") or "").strip().upper()
                    if sid:
                        mapa[sid] = row
    except Exception:
        pass

    _cache_obs_hidro_daily[clave] = {"ts": ahora_ts, "data": mapa}
    return mapa


def obtener_monitoreo_hidro_phisis(cod, fecha_str=None, hora_str=None, forzar=False):
    """
    Obtiene el dato hidrológico oficial para una estación y fecha/hora directamente desde el
    API del Observatorio Hidrológico de SENAMHI (servicios.senamhi.gob.pe/api/hydrology/reports/daily)
    y los umbrales oficiales de alerta (Amarillo/Moderado, Naranja/Fuerte, Rojo/Extremo) de PHISIS.
    """
    cod_u = str(cod or "").strip().upper()
    ahora_pe = ahora_peru()
    hoy_s = ahora_pe.strftime("%Y-%m-%d")

    fecha_q = fecha_str[:10] if (fecha_str and len(fecha_str) >= 10) else hoy_s
    hora_q = (hora_str or "").strip()
    if hora_q and len(hora_q) >= 2 and hora_q[:2].isdigit():
        hh = min(23, max(0, int(hora_q[:2])))
        hora_hhmm = f"{hh:02d}:00"
        fecha_hora_param = f"{fecha_q} {hh:02d}:00:00"
    elif fecha_q == hoy_s:
        hora_hhmm = ahora_pe.strftime("%H:00")
        fecha_hora_param = ahora_pe.strftime("%Y-%m-%d %H:00:00")
    else:
        hora_hhmm = "10:00"
        fecha_hora_param = f"{fecha_q} 23:00:00"

    clave = (cod_u, fecha_q, hora_hhmm, bool(hora_q))
    ahora_ts = time.time()
    if not forzar and clave in _cache_hidro_phisis and (ahora_ts - _cache_hidro_phisis[clave]["ts"] < REPORTE_TTL):
        return _cache_hidro_phisis[clave]["data"], 200

    est = ESTACIONES_POR_COD.get(cod_u) or {"cod": cod_u, "nombre": cod_u, "cate": "H"}
    cfg = UMBRALES_PHISIS_PUNO.get(cod_u)

    valor = None
    fecha_hora = None
    amarillo = cfg["amarillo"] if cfg else None
    naranja = cfg["naranja"] if cfg else None
    rojo = cfg["rojo"] if cfg else None
    variable = cfg["variable"] if cfg else "NIVEL"
    unidad = cfg["unidad"] if cfg else "m"
    rio = cfg["rio"] if cfg else est["nombre"]
    fuente_dato = "SENAMHI"
    umbrales_oficiales = bool(cfg and (amarillo is not None or naranja is not None or rojo is not None))

    # 1. Fuente primaria: API oficial del Observatorio Hidrológico de SENAMHI (idéntico a la web)
    if cfg:
        cod_obs = cfg["cod_phisis"].upper()
        tabla_obs = _obtener_tabla_observatorio_hidro(fecha_q, hora_hhmm, forzar=forzar)
        row_obs = tabla_obs.get(cod_obs)
        if row_obs and row_obs.get("value") is not None and float(row_obs["value"]) > -900:
            valor = round(float(row_obs["value"]), 2)
            fecha_hora = f"{fecha_q} {hora_hhmm}"
            fuente_dato = "SENAMHI Observatorio"
            u_raw = str(row_obs.get("unit") or "").strip()
            if "m3" in u_raw.lower() or "m³" in u_raw.lower():
                variable = "CAUDAL"
                unidad = "m³/s"
                if cfg.get("caudal"):
                    amarillo, naranja, rojo = cfg["caudal"]
            else:
                variable = "NIVEL"
                unidad = "m.s.n.m" if "s.n.m" in u_raw.lower() else "m"
                if cfg.get("nivel"):
                    amarillo, naranja, rojo = cfg["nivel"]
            if row_obs.get("redThreshold") is not None and float(row_obs["redThreshold"]) > 0:
                rojo = float(row_obs["redThreshold"])
                umbrales_oficiales = True

    # 2. Respaldo: PHISIS mnt-grafica-new.php si no hubo lectura exacta a esa hora en Observatorio
    if valor is None and cfg:
        try:
            r = requests.get(
                PHISIS_GRAFICA_URL,
                params={
                    "id": cfg["cod_phisis"],
                    "fecha_hora": fecha_hora_param,
                    "variable": cfg["variable"],
                    "variable_opcion": cfg["opt"],
                },
                headers=PHISIS_HEADERS,
                timeout=12,
                verify=False,
            )
            if r.status_code == 200 and len(r.text) > 500:
                m_a = re.search(r'"amarillo"\s*:\s*([0-9.]+)', r.text)
                m_n = re.search(r'"naranja"\s*:\s*([0-9.]+)', r.text)
                m_r = re.search(r'"rojo"\s*:\s*([0-9.]+)', r.text)
                if m_a:
                    amarillo = float(m_a.group(1))
                if m_n:
                    naranja = float(m_n.group(1))
                if m_r:
                    rojo = float(m_r.group(1))
                if m_a or m_n or m_r:
                    umbrales_oficiales = True

                datos = re.findall(r'\{"fechaHora":"([^"]+)"[^}]*"dato":([0-9.]+)\}', r.text)
                if datos:
                    fh_raw, val_raw = datos[-1]
                    valor = round(float(val_raw), 2)
                    fh_clean = fh_raw.replace(" GMT", "").strip()[:19]
                    try:
                        dt_pet = datetime.strptime(fh_clean, "%Y-%m-%d %H:%M:%S") + timedelta(hours=5)
                        fecha_hora = dt_pet.strftime("%Y-%m-%d %H:%M")
                    except ValueError:
                        fecha_hora = fh_clean[:16]
                    fuente_dato = "SENAMHI PHISIS"
        except Exception:
            pass

    # 3. Fallback si la estación no está en Observatorio ni en PHISIS (ej. Muelle Lago)
    if valor is None:
        try:
            det, code = obtener_detalle_estacion(est, forzar=forzar, fecha_inicio_str=fecha_q, fecha_fin_str=fecha_q)
            if code == 200 and det:
                vista = det.get("senamhi") or {}
                act = vista.get("actual") or {}
                if act.get("nivel_rio") is not None:
                    valor = round(float(act["nivel_rio"]), 2)
                    fecha_hora = vista.get("ultima_actualizacion") or "--"
                    if variable == "CAUDAL":
                        variable = "NIVEL"
                        unidad = "m"
                        amarillo = naranja = rojo = None
                        umbrales_oficiales = False
                    fuente_dato = "SENAMHI Estaciones"
        except Exception:
            pass

    payload = {
        "cod": est["cod"],
        "nombre": est["nombre"],
        "cate": est.get("cate", "H"),
        "rio": rio,
        "variable": variable,
        "unidad": unidad,
        "valor": valor,
        "fecha_hora": fecha_hora or "--",
        "fuente_dato": fuente_dato,
        "umbrales": {
            "amarillo": amarillo,
            "naranja": naranja,
            "rojo": rojo,
            "oficiales": umbrales_oficiales,
            "solo_rojo": bool(umbrales_oficiales and amarillo is None and naranja is None and rojo is not None),
        },
    }
    _cache_hidro_phisis[clave] = {"ts": ahora_ts, "data": payload}
    return payload, 200


def obtener_datos_reporte_lluvia(dia1_str=None, dia2_str=None, tipo="ambos", forzar=False):
    """
    Obtiene en paralelo la precipitación acumulada (usando la misma lógica oficial de
    services/stations.py, incluyendo día pluviométrico 07:00-07:00 en EMAs) para:
      - EMAs (Automáticas meteorológicas)
      - Convencionales REAL (excluye diferidas)
    Por defecto compara anteayer (dia1) vs ayer (dia2), o las fechas elegidas.
    """
    ahora_pe = ahora_peru()
    hoy = ahora_pe.date()

    try:
        d2 = datetime.strptime(dia2_str[:10], "%Y-%m-%d").date() if dia2_str else (hoy - timedelta(days=1))
    except ValueError:
        d2 = hoy - timedelta(days=1)

    try:
        d1 = datetime.strptime(dia1_str[:10], "%Y-%m-%d").date() if dia1_str else (d2 - timedelta(days=1))
    except ValueError:
        d1 = d2 - timedelta(days=1)

    if d1 > d2:
        d1, d2 = d2, d1

    d1_s = d1.strftime("%Y-%m-%d")
    d2_s = d2.strftime("%Y-%m-%d")
    f_ini_q = (d1 - timedelta(days=1)).strftime("%Y-%m-%d")
    f_fin_q = min(hoy, d2 + timedelta(days=1)).strftime("%Y-%m-%d")

    clave = (d1_s, d2_s, tipo)
    ahora_ts = time.time()
    if not forzar and clave in _cache_reporte_lluvia and (ahora_ts - _cache_reporte_lluvia[clave]["ts"] < REPORTE_TTL):
        return _cache_reporte_lluvia[clave]["data"], 200

    emas_list = [
        e for e in ESTACIONES_PUNO
        if e.get("ico", "M").upper() != "H" and e.get("estado", "").upper() == "AUTOMATICA"
    ]
    reales_list = [
        e for e in ESTACIONES_PUNO
        if e.get("ico", "M").upper() != "H" and e.get("estado", "").upper() == "REAL"
    ]

    def _leer_est(est):
        try:
            payload, code = obtener_detalle_estacion(
                est,
                forzar=False,
                fecha_inicio_str=f_ini_q,
                fecha_fin_str=f_fin_q,
            )
            if code != 200 or not payload:
                return None
            vista = payload.get("senamhi") or {}
            if not vista.get("disponible"):
                return None
            serie = vista.get("serie") or {}
            fechas = serie.get("fechas") or []
            precs = serie.get("precip") or []
            mapa = dict(zip(fechas, precs))
            p1 = mapa.get(d1_s)
            p2 = mapa.get(d2_s)
            if p1 is None and p2 is None:
                return None
            return {
                "cod": est["cod"],
                "nombre": est["nombre"],
                "cate": est["cate"],
                "estado": est["estado"],
                "p1": p1,
                "p2": p2,
                "ult": vista.get("ultima_actualizacion") or "--",
            }
        except Exception:
            return None

    res_emas = []
    res_reales = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        if tipo in ("emas", "ambos"):
            res_emas = [r for r in pool.map(_leer_est, emas_list) if r is not None]
        if tipo in ("reales", "ambos"):
            res_reales = [r for r in pool.map(_leer_est, reales_list) if r is not None]

    payload = {
        "dia1": d1_s,
        "dia2": d2_s,
        "hora_corte": ahora_pe.strftime("%H:%M"),
        "generado": ahora_pe.strftime("%Y-%m-%d %H:%M:%S"),
        "emas": res_emas,
        "reales": res_reales,
    }
    _cache_reporte_lluvia[clave] = {"ts": ahora_ts, "data": payload}
    return payload, 200
