from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from io import StringIO
import json
import math
import re
import time
from urllib.parse import quote

from bs4 import BeautifulSoup
import pandas as pd
import requests

from services.config import (
    ESTACION_TTL,
    ESTACIONES_POR_COD,
    ESTACIONES_PUNO,
    HEADERS,
    MAPA_SENAMHI_TTL,
    SENAMHI_MAPA_HEADERS,
)
from services.utils import (
    a_float,
    ahora_peru,
    grados_a_cardinal,
    normalizar_texto,
    parsear_fecha_hora_senamhi,
    parsear_fecha_senamhi,
)

cache_mapa_senamhi = {"timestamp": 0, "lista": [], "by_cod": {}}
cache_estaciones = {}


# ==========================================================
# ÍNDICE OFICIAL SENAMHI (EXTRACCIÓN LIMPIA DE cod Y cod_old)
# ==========================================================
def obtener_indice_senamhi():
    ahora = time.time()
    if cache_mapa_senamhi["lista"] and (ahora - cache_mapa_senamhi["timestamp"] < MAPA_SENAMHI_TTL):
        return cache_mapa_senamhi

    url = "https://www.senamhi.gob.pe/mapas/mapa-estaciones-2/"
    lista = []
    by_cod = {}

    try:
        resp = requests.get(url, headers=SENAMHI_MAPA_HEADERS, timeout=12, verify=False)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        for script in soup.find_all("script"):
            contenido = script.string or script.text or ""
            if '"cod"' not in contenido and "'cod'" not in contenido:
                continue
            for m in re.finditer(r"\{[^{}]{25,600}\}", contenido):
                bloque = m.group(0)
                if "cod" not in bloque or "nom" not in bloque:
                    continue
                try:
                    obj = json.loads(bloque)
                except Exception:
                    obj = {}
                    for clave in ("nom", "cod", "cod_old", "ico", "estado", "cate", "lat", "lon"):
                        km = re.search(rf'["\']?{clave}["\']?\s*:\s*["\']?([^"\',}}]+)', bloque)
                        if km:
                            obj[clave] = km.group(1).strip()

                cod = str(obj.get("cod") or "").strip().upper()
                if not cod:
                    continue
                cod_old = str(obj.get("cod_old") or "").strip().upper()
                if cod_old in ("NONE", "NULL"):
                    cod_old = ""
                ico = str(obj.get("ico") or "M").strip().upper()
                cate = str(obj.get("cate") or "").strip().upper()
                est_raw = re.sub(r"[^A-Z]", "", str(obj.get("estado") or "").upper())
                if "AUTO" in est_raw:
                    estado = "AUTOMATICA"
                elif "REAL" in est_raw:
                    estado = "REAL"
                elif "DIF" in est_raw:
                    estado = "DIFERIDO"
                else:
                    estado = est_raw or "REAL"

                info = {
                    "cod": cod,
                    "cod_old": cod_old,
                    "ico": ico,
                    "estado": estado,
                    "cate": cate,
                    "nombre": str(obj.get("nom") or "").strip(),
                    "nombre_norm": normalizar_texto(obj.get("nom")),
                    "lat": a_float(obj.get("lat")),
                    "lon": a_float(obj.get("lon")),
                }
                lista.append(info)
                by_cod[cod] = info
                if cod_old:
                    by_cod[cod_old] = info
    except Exception as e:
        print(f"[SENAMHI] Aviso cargando índice de estaciones: {e}")

    if lista:
        cache_mapa_senamhi["timestamp"] = ahora
        cache_mapa_senamhi["lista"] = lista
        cache_mapa_senamhi["by_cod"] = by_cod

    return cache_mapa_senamhi


def buscar_meta_senamhi(est):
    idx = obtener_indice_senamhi()
    cod = est["cod"].upper()
    ico_esp = est.get("ico", "M").upper()

    if cod in idx["by_cod"]:
        return idx["by_cod"][cod]

    mejor = None
    mejor_dist = 999.0
    nom_obj = normalizar_texto(est["nombre"])
    for item in idx["lista"]:
        if item["ico"] != ico_esp:
            continue
        if item["lat"] is not None and item["lon"] is not None:
            dist = math.hypot(item["lat"] - est["lat"], item["lon"] - est["lon"])
            if dist < 0.03 and dist < mejor_dist:
                if item["cate"] == est["cate"].upper() or nom_obj in item["nombre_norm"] or item["nombre_norm"] in nom_obj:
                    mejor = item
                    mejor_dist = dist
    if mejor:
        return mejor

    for item in idx["lista"]:
        if item["ico"] == ico_esp and item["nombre_norm"] == nom_obj and item["cate"] == est["cate"].upper():
            return item
    return None


def construir_urls_candidatas(est, meta, periodo):
    base_url = "https://www.senamhi.gob.pe/mapas/mapa-estaciones-2/export.php"
    cod = (meta["cod"] if meta else est["cod"]).upper()
    cod_local = est["cod"].upper()
    cod_old = (meta["cod_old"] if meta else "").upper()
    t_e = (meta["ico"] if (meta and meta.get("ico")) else est.get("ico", "M"))
    estado = (meta["estado"] if (meta and meta.get("estado")) else est["estado"]).upper()

    estados_probar = []
    if t_e == "H":
        # En estaciones hidrológicas respetar el estado oficial (REAL / DIFERIDO / AUTOMATICA)
        estados_probar = [estado]
    elif estado in ("REAL", "DIFERIDO"):
        estados_probar = ["REAL", "DIFERIDO"]
    else:
        estados_probar = [estado]
        if est["estado"].upper() not in estados_probar:
            estados_probar.append(est["estado"].upper())

    urls = []
    for est_p in estados_probar:
        if cod_old:
            urls.append((f"{base_url}?estaciones={cod}&CBOFiltro={periodo}&t_e={t_e}&estado={est_p}&cod_old={cod_old}", est_p))
            urls.append((f"{base_url}?estaciones={cod_old}&CBOFiltro={periodo}&t_e={t_e}&estado={est_p}&cod_old={cod_old}", est_p))
            urls.append((f"{base_url}?estaciones={cod_old}&CBOFiltro={periodo}&t_e={t_e}&estado={est_p}", est_p))
        urls.append((f"{base_url}?estaciones={cod}&CBOFiltro={periodo}&t_e={t_e}&estado={est_p}", est_p))
        if cod_local != cod:
            urls.append((f"{base_url}?estaciones={cod_local}&CBOFiltro={periodo}&t_e={t_e}&estado={est_p}", est_p))

    vistos = set()
    unicas = []
    for u, e_p in urls:
        if u not in vistos:
            vistos.add(u)
            unicas.append((u, e_p))
    return unicas, cod_old


# ==========================================================
# PARSEO EXACTO Y VERIFICADO DE TABLAS SENAMHI (CON ROWSPAN / COLSPAN)
# ==========================================================
def html_a_dataframe(html_text):
    """
    Convierte la tabla HTML de export.php a DataFrame expandiendo exactamente
    rowspan y colspan (evita desplazamiento de columnas MAX/MIN cuando falta lxml).
    """
    try:
        soup = BeautifulSoup(html_text, "html.parser")
        tables = soup.find_all("table")
        if tables:
            table = tables[-1]
            trs = table.find_all("tr")
            grid = {}
            max_col = 0
            row_idx = 0
            for tr in trs:
                cells = tr.find_all(["th", "td"])
                if not cells:
                    continue
                col_idx = 0
                for cell in cells:
                    while (row_idx, col_idx) in grid:
                        col_idx += 1
                    txt = cell.get_text(" ", strip=True)
                    try:
                        rspan = max(1, int(cell.get("rowspan") or 1))
                    except ValueError:
                        rspan = 1
                    try:
                        cspan = max(1, int(cell.get("colspan") or 1))
                    except ValueError:
                        cspan = 1
                    for dr in range(rspan):
                        for dc in range(cspan):
                            grid[(row_idx + dr, col_idx + dc)] = txt
                    col_idx += cspan
                    if col_idx > max_col:
                        max_col = col_idx
                row_idx += 1

            if row_idx > 0 and max_col > 0:
                filas = [
                    [grid.get((r, c), "") for c in range(max_col)]
                    for r in range(row_idx)
                ]
                return pd.DataFrame(filas)
    except Exception:
        pass

    try:
        tablas = pd.read_html(StringIO(html_text), header=None)
        if tablas:
            return tablas[-1]
    except Exception:
        pass

    return None


def detectar_columnas_convencional(raw):
    n_rows, n_cols = raw.shape
    header_texts = [""] * n_cols
    start_row = None
    idx_fecha = 0

    for r in range(min(10, n_rows)):
        for c in range(min(2, n_cols)):
            if parsear_fecha_senamhi(raw.iloc[r, c]) is not None:
                start_row = r
                idx_fecha = c
                break
        if start_row is not None:
            break

    if start_row is None:
        return None

    # Solo leer las 2 filas de cabecera inmediatamente anteriores a los datos
    # (evita contaminar con filas 0..3 de metadatos: Departamento, Provincia, Distrito, etc.)
    h_start = max(0, start_row - 2)
    for r in range(h_start, start_row):
        for c in range(n_cols):
            val = raw.iloc[r, c]
            if pd.notna(val):
                header_texts[c] += " " + normalizar_texto(val)

    idx_tmax = None
    idx_tmin = None
    idx_hr = None
    idx_precip = None

    for c, h in enumerate(header_texts):
        if c == idx_fecha:
            continue
        tokens = h.split()
        if "PRECIP" in h or "LLUVIA" in h or "MM/DIA" in h or "PP" in tokens:
            idx_precip = c
        elif "HUM" in h or "HR" in tokens:
            idx_hr = c
        elif "MAX" in h or "TMAX" in tokens:
            if idx_tmax is None:
                idx_tmax = c
        elif "MIN" in h or "TMIN" in tokens:
            if idx_tmin is None:
                idx_tmin = c

    # Respaldo posicional seguro si alguna columna no fue identificada por texto
    if n_cols >= 8 and (idx_tmax is None or idx_tmin is None):
        if idx_tmax is None:
            idx_tmax = 4
        if idx_tmin is None:
            idx_tmin = 5
        if idx_hr is None:
            idx_hr = 6
        if idx_precip is None:
            idx_precip = 7
    elif n_cols >= 5 and (idx_tmax is None or idx_tmin is None):
        if idx_tmax is None and idx_tmin != 1:
            idx_tmax = 1
        if idx_tmin is None and idx_tmax != 2:
            idx_tmin = 2
        if idx_hr is None:
            idx_hr = 3
        if idx_precip is None:
            idx_precip = 4
    elif idx_tmax is None and idx_tmin is None and n_cols == 2:
        idx_precip = 1

    return start_row, idx_fecha, idx_tmax, idx_tmin, idx_hr, idx_precip


def detectar_columnas_automatica(raw):
    n_rows, n_cols = raw.shape
    header_texts = [""] * n_cols
    start_row = None

    for r in range(min(6, n_rows)):
        if n_cols >= 2 and parsear_fecha_hora_senamhi(raw.iloc[r, 0], raw.iloc[r, 1]) is not None:
            start_row = r
            break

    if start_row is None:
        return None

    for r in range(start_row):
        for c in range(n_cols):
            val = raw.iloc[r, c]
            if pd.notna(val):
                header_texts[c] += " " + normalizar_texto(val)

    idx_fecha, idx_hora = 0, 1
    idx_temp, idx_precip, idx_hr, idx_dir, idx_vel = None, None, None, None, None

    for c, h in enumerate(header_texts):
        if c in (0, 1):
            continue
        if "PRECIP" in h or "LLUVIA" in h:
            idx_precip = c
        elif "HUM" in h:
            idx_hr = c
        elif "DIR" in h:
            idx_dir = c
        elif "VEL" in h or "VIENTO" in h:
            idx_vel = c
        elif "TEMP" in h:
            idx_temp = c

    if idx_temp is None:
        idx_temp = 2 if n_cols > 2 else None
        idx_precip = 3 if n_cols > 3 else None
        idx_hr = 4 if n_cols > 4 else None
        idx_dir = 5 if n_cols > 5 else None
        idx_vel = 6 if n_cols > 6 else None

    return start_row, idx_fecha, idx_hora, idx_temp, idx_precip, idx_hr, idx_dir, idx_vel


def parsear_registros_tabla(raw, estado_url, fecha_inicio, hoy):
    registros = []
    if estado_url == "AUTOMATICA":
        cols = detectar_columnas_automatica(raw)
        if not cols:
            return []
        start_row, i_fec, i_hor, i_tmp, i_pre, i_hr, i_dir, i_vel = cols
        for r in range(start_row, len(raw)):
            row = raw.iloc[r]
            dt = parsear_fecha_hora_senamhi(row.iloc[i_fec], row.iloc[i_hor])
            if not dt or dt.date() < fecha_inicio or dt.date() > hoy:
                continue
            registros.append({
                "dt": dt,
                "fecha": dt.date(),
                "temp": a_float(row.iloc[i_tmp]) if (i_tmp is not None and len(row) > i_tmp) else None,
                "precip": a_float(row.iloc[i_pre]) if (i_pre is not None and len(row) > i_pre) else None,
                "hr": a_float(row.iloc[i_hr]) if (i_hr is not None and len(row) > i_hr) else None,
                "viento_dir": a_float(row.iloc[i_dir]) if (i_dir is not None and len(row) > i_dir) else None,
                "viento_vel": a_float(row.iloc[i_vel]) if (i_vel is not None and len(row) > i_vel) else None,
            })
    else:
        cols = detectar_columnas_convencional(raw)
        if not cols:
            return []
        start_row, i_fec, i_tmax, i_tmin, i_hr, i_pre = cols
        for r in range(start_row, len(raw)):
            row = raw.iloc[r]
            dt = parsear_fecha_senamhi(row.iloc[i_fec])
            if not dt or dt.date() < fecha_inicio or dt.date() > hoy:
                continue
            tmax = a_float(row.iloc[i_tmax]) if (i_tmax is not None and len(row) > i_tmax) else None
            tmin = a_float(row.iloc[i_tmin]) if (i_tmin is not None and len(row) > i_tmin) else None
            hr = a_float(row.iloc[i_hr]) if (i_hr is not None and len(row) > i_hr) else None
            precip = a_float(row.iloc[i_pre]) if (i_pre is not None and len(row) > i_pre) else None
            if tmax is None and tmin is None and hr is None and precip is None:
                continue
            registros.append({
                "fecha": dt.date(),
                "tmax": tmax,
                "tmin": tmin,
                "hr": hr,
                "precip": precip,
            })
    return registros


def obtener_grafico_oficial_senamhi_ms(est):
    """
    Consulta el visor nacional oficial de estaciones de SENAMHI
    (mapas/mapa-estaciones-ms/map_red_graf.php), que devuelve exactamente la misma
    serie y fechas mostradas en https://www.senamhi.gob.pe/?p=estaciones
    (incluyendo estaciones con último reporte en meses/años anteriores, p. ej. 30/09/2026).
    """
    cod = est["cod"].upper()
    url = f"https://www.senamhi.gob.pe/mapas/mapa-estaciones-ms/map_red_graf.php?cod={quote(cod)}"
    headers = {
        **HEADERS,
        "Referer": "https://www.senamhi.gob.pe/?p=estaciones",
        "Origin": "https://www.senamhi.gob.pe",
    }
    try:
        resp = requests.get(url, headers=headers, timeout=10, verify=False)
        resp.raise_for_status()
        html = resp.text
    except Exception as e:
        print(f"[SENAMHI MS] Aviso consultando map_red_graf.php ({cod}): {e}")
        return None

    m_cat = re.search(r"var\s+categorias\s*=\s*(\[.*?\]);", html, re.S)
    if not m_cat:
        return None

    try:
        categorias = json.loads(m_cat.group(1))
    except Exception:
        return None

    cod_rep = ""
    m_sub = re.search(r'var\s+subtitulo\s*=\s*("[^"]*");', html)
    if m_sub:
        try:
            sub_txt = json.loads(m_sub.group(1))
            m_cod = re.search(r"C[óo]digo:\s*([A-Za-z0-9]+)", sub_txt)
            if m_cod:
                cod_rep = m_cod.group(1).strip().upper()
        except Exception:
            pass

    if not categorias:
        return {"vacio": True, "cod_rep": cod_rep}

    series_raw = {}
    for sm in re.finditer(r"name:\s*'([^']+)'[\s\S]*?data:\s*(\[[^\]]*\])", html):
        sname = normalizar_texto(sm.group(1))
        try:
            svals = [a_float(v) for v in json.loads(sm.group(2))]
            series_raw[sname] = svals
        except Exception:
            continue

    es_diario = bool(re.match(r"^\d{4}-\d{2}-\d{2}$", str(categorias[0]).strip()))
    return {
        "vacio": False,
        "es_diario": es_diario,
        "cod_rep": cod_rep,
        "categorias": [str(c).strip() for c in categorias],
        "series": series_raw,
    }


def consultar_hr_convencional_mes(est, meta, cod_old, periodo_ym):
    """Obtiene únicamente la Humedad Relativa oficial de export.php para el último mes disponible."""
    candidatas, _ = construir_urls_candidatas(est, meta, periodo_ym)
    if cod_old:
        base_url = "https://www.senamhi.gob.pe/mapas/mapa-estaciones-2/export.php"
        for est_p in ("DIFERIDO", "REAL"):
            u_extra = f"{base_url}?estaciones={cod_old}&CBOFiltro={periodo_ym}&t_e=M&estado={est_p}&cod_old={cod_old}"
            if all(u != u_extra for u, _ in candidatas):
                candidatas.append((u_extra, est_p))

    for url, est_url in candidatas[:4]:
        if est_url == "AUTOMATICA":
            continue
        try:
            resp = requests.get(url, headers=SENAMHI_MAPA_HEADERS, timeout=5, verify=False)
            if resp.status_code != 200 or "<table" not in resp.text.lower():
                continue
            df = html_a_dataframe(resp.text)
            if df is None or df.empty:
                continue
            cols = detectar_columnas_convencional(df)
            if not cols:
                continue
            start_row, i_fec, _, _, i_hr, _ = cols
            if i_hr is None:
                continue
            hr_por_fecha = {}
            for r in range(start_row, len(df)):
                row = df.iloc[r]
                dt = parsear_fecha_senamhi(row.iloc[i_fec])
                val_hr = a_float(row.iloc[i_hr]) if len(row) > i_hr else None
                if dt and val_hr is not None:
                    hr_por_fecha[dt.date()] = val_hr
            if hr_por_fecha:
                return hr_por_fecha
        except Exception:
            continue
    return {}


def parsear_hidro_tabla(raw, estado_url):
    """Parsea tablas hidrológicas convencionales (06H/10H/14H/18H/PROMEDIO) o automáticas (HORA/NIVEL/PRECIP)."""
    n_rows, n_cols = raw.shape
    start_row = None
    idx_fecha = 0
    for r in range(min(10, n_rows)):
        for c in range(min(2, n_cols)):
            if parsear_fecha_senamhi(raw.iloc[r, c]) is not None:
                start_row = r
                idx_fecha = c
                break
        if start_row is not None:
            break
    if start_row is None:
        return []

    header_texts = [""] * n_cols
    h_start = max(0, start_row - 2)
    for r in range(h_start, start_row):
        for c in range(n_cols):
            val = normalizar_texto(raw.iloc[r, c])
            if val and val != "NAN":
                header_texts[c] = f"{header_texts[c]} {val}".strip()

    idx_hora = next((c for c, h in enumerate(header_texts) if "HORA" in h), None)
    es_auto = (estado_url == "AUTOMATICA") or (idx_hora is not None)

    regs = []
    if es_auto:
        idx_niv = next((c for c, h in enumerate(header_texts) if "NIVEL" in h), None)
        idx_prec = next((c for c, h in enumerate(header_texts) if "PRECIP" in h or "LLUVIA" in h), None)
        if idx_niv is None and idx_prec is None:
            return []
        for r in range(start_row, n_rows):
            dt_f = parsear_fecha_senamhi(raw.iloc[r, idx_fecha])
            if not dt_f:
                continue
            hora_raw = str(raw.iloc[r, idx_hora]).strip() if idx_hora is not None else "00:00"
            m_h = re.search(r"(\d{1,2}):(\d{2})", hora_raw)
            hh, mm = (int(m_h.group(1)), int(m_h.group(2))) if m_h else (0, 0)
            dt_full = dt_f.replace(hour=min(23, hh), minute=min(59, mm))
            niv = a_float(raw.iloc[r, idx_niv]) if idx_niv is not None else None
            prec = a_float(raw.iloc[r, idx_prec]) if idx_prec is not None else None
            if niv is None and prec is None:
                continue
            regs.append({
                "dt": dt_full,
                "fecha": dt_f.date(),
                "nivel": niv,
                "precip": prec,
            })
        return regs

    idx_06 = next((c for c, h in enumerate(header_texts) if "06H" in h or "06" in h), None)
    idx_10 = next((c for c, h in enumerate(header_texts) if "10H" in h or "10" in h), None)
    idx_14 = next((c for c, h in enumerate(header_texts) if "14H" in h or "14" in h), None)
    idx_18 = next((c for c, h in enumerate(header_texts) if "18H" in h or "18" in h), None)
    idx_prom = next((c for c, h in enumerate(header_texts) if "PROMEDIO" in h or "NIVEL" in h and c not in (idx_06, idx_10, idx_14, idx_18)), None)
    if all(x is None for x in (idx_06, idx_10, idx_14, idx_18, idx_prom)):
        return []

    for r in range(start_row, n_rows):
        dt_f = parsear_fecha_senamhi(raw.iloc[r, idx_fecha])
        if not dt_f:
            continue
        n06 = a_float(raw.iloc[r, idx_06]) if idx_06 is not None else None
        n10 = a_float(raw.iloc[r, idx_10]) if idx_10 is not None else None
        n14 = a_float(raw.iloc[r, idx_14]) if idx_14 is not None else None
        n18 = a_float(raw.iloc[r, idx_18]) if idx_18 is not None else None
        nprom = a_float(raw.iloc[r, idx_prom]) if idx_prom is not None else None
        if nprom is None:
            vals = [v for v in (n06, n10, n14, n18) if v is not None]
            if vals:
                nprom = round(sum(vals) / len(vals), 2)
        if all(v is None for v in (n06, n10, n14, n18, nprom)):
            continue
        regs.append({
            "fecha": dt_f.date(),
            "nivel_06h": n06,
            "nivel_10h": n10,
            "nivel_14h": n14,
            "nivel_18h": n18,
            "nivel_prom": nprom,
        })
    return regs


cache_meses_senamhi = {}


def listar_periodos_rango(f_ini, f_fin, max_meses=24):
    """Devuelve lista de YYYYMM ordenados de más reciente a más antiguo cubriendo [f_ini, f_fin]."""
    periodos = []
    cur = f_fin.replace(day=1)
    lim = f_ini.replace(day=1)
    while cur >= lim and len(periodos) < max_meses:
        periodos.append(cur.strftime("%Y%m"))
        cur = (cur - timedelta(days=1)).replace(day=1)
    return periodos


def obtener_datos_hidro_senamhi(est, meta, cod_old, estado_cat, hoy, f_ini_ovr=None, f_fin_ovr=None):
    """Obtiene datos oficiales de estaciones hidrológicas (convencionales y automáticas)."""
    tiene_rango = bool(f_ini_ovr and f_fin_ovr)
    if tiene_rango:
        periodos = listar_periodos_rango(f_ini_ovr, f_fin_ovr, max_meses=24)
    else:
        periodos = []
        cur = hoy.replace(day=1)
        for _ in range(3):
            p = cur.strftime("%Y%m")
            if p not in periodos:
                periodos.append(p)
            cur = (cur - timedelta(days=1)).replace(day=1)

    mes_actual_str = hoy.strftime("%Y%m")
    ahora_ts = time.time()

    def _descargar_mes_hidro(p):
        clave_m = (est["cod"].upper(), "H", p)
        cached = cache_meses_senamhi.get(clave_m)
        ttl_m = ESTACION_TTL if p == mes_actual_str else 86400
        if cached and (ahora_ts - cached["ts"] < ttl_m):
            return cached["regs"], cached["estado"], cached["cod_old"]
        candidatas, cod_old_c = construir_urls_candidatas(est, meta, p)
        for url, est_url in candidatas:
            try:
                resp = requests.get(url, headers=SENAMHI_MAPA_HEADERS, timeout=7, verify=False)
                resp.raise_for_status()
                if "<table" not in resp.text.lower():
                    continue
                df = html_a_dataframe(resp.text)
                if df is None or df.empty:
                    continue
                regs = parsear_hidro_tabla(df, est_url)
                if regs:
                    cache_meses_senamhi[clave_m] = {"ts": ahora_ts, "regs": regs, "estado": est_url, "cod_old": cod_old_c}
                    return regs, est_url, cod_old_c
            except Exception:
                continue
        if p != mes_actual_str:
            cache_meses_senamhi[clave_m] = {"ts": ahora_ts, "regs": [], "estado": estado_cat, "cod_old": cod_old_c}
        return [], estado_cat, cod_old_c

    registros = []
    estado_efectivo = estado_cat

    if tiene_rango and len(periodos) > 1:
        with ThreadPoolExecutor(max_workers=3) as pool:
            for regs, est_u, cod_old_c in pool.map(_descargar_mes_hidro, reversed(periodos)):
                if cod_old_c and not cod_old:
                    cod_old = cod_old_c
                if regs:
                    registros.extend(regs)
                    estado_efectivo = est_u
    else:
        for p in periodos:
            regs, est_u, cod_old_c = _descargar_mes_hidro(p)
            if cod_old_c and not cod_old:
                cod_old = cod_old_c
            if regs:
                registros.extend(regs)
                estado_efectivo = est_u
            if not tiene_rango and registros and len(registros) >= 10:
                break

    registros_raw_hidro = list(registros)
    if tiene_rango and registros:
        registros = [r for r in registros if f_ini_ovr <= r["fecha"] <= f_fin_ovr]

    if not registros:
        return {
            "disponible": False,
            "es_hidrologica": True,
            "fuente": f"SENAMHI Hidrológica ({est['cate']})",
            "ultima_actualizacion": "Sin registros en SENAMHI",
            "rango_fechas": "Sin datos publicados en SENAMHI",
            "es_historico_diferido": False,
            "mensaje": "Esta estación hidrológica no registra datos publicados recientes en SENAMHI.",
            "actual": {
                "nivel_rio": None, "nivel_prom": None, "nivel_max": None, "nivel_min": None,
                "nivel_06h": None, "nivel_10h": None, "nivel_14h": None, "nivel_18h": None,
                "precip": None,
            },
            "serie": {"fechas": [], "nivel_prom": [], "nivel_06h": [], "nivel_10h": [], "nivel_14h": [], "nivel_18h": [], "precip": []},
        }, cod_old

    if estado_efectivo == "AUTOMATICA":
        df_reg = pd.DataFrame(registros).drop_duplicates(subset=["dt"], keep="last").sort_values("dt")
        df_reg["fecha_pluv"] = df_reg["dt"].apply(lambda d: (d - timedelta(hours=7, seconds=1)).date())
        prec_pluv_por_dia = {
            f_p: round(float(g["precip"].dropna().sum()), 1)
            for f_p, g in df_reg.groupby("fecha_pluv")
            if not g["precip"].dropna().empty
        }
        fechas_l, nprom_l, nmax_l, nmin_l, prec_l = [], [], [], [], []
        for f_dia, grp in df_reg.groupby("fecha"):
            nivs = grp["nivel"].dropna()
            pr_pluv = prec_pluv_por_dia.get(f_dia)
            if nivs.empty and pr_pluv is None:
                continue
            fechas_l.append(f_dia.strftime("%Y-%m-%d"))
            nprom_l.append(round(float(nivs.mean()), 2) if not nivs.empty else None)
            nmax_l.append(round(float(nivs.max()), 2) if not nivs.empty else None)
            nmin_l.append(round(float(nivs.min()), 2) if not nivs.empty else None)
            prec_l.append(pr_pluv)

        ultimo = df_reg.iloc[-1]
        if tiene_rango:
            df_h = df_reg
        else:
            limite_48h = ultimo["dt"] - timedelta(hours=48)
            df_h = df_reg[df_reg["dt"] >= limite_48h]
        h_labels = [r["dt"].strftime("%d/%m %H:%M") for _, r in df_h.iterrows()]
        h_nivel = [None if pd.isna(r["nivel"]) else round(float(r["nivel"]), 2) for _, r in df_h.iterrows()]
        h_prec = [None if pd.isna(r["precip"]) else round(float(r["precip"]), 2) for _, r in df_h.iterrows()]

        # Últimas 48 horas reales (independientes del rango seleccionado)
        if tiene_rango:
            mes_act = hoy.strftime("%Y%m")
            if mes_act not in periodos:
                cands_act, _ = construir_urls_candidatas(est, meta, mes_act)
                for url_a, est_a in cands_act:
                    try:
                        ra = requests.get(url_a, headers=SENAMHI_MAPA_HEADERS, timeout=8, verify=False)
                        ra.raise_for_status()
                        if "<table" not in ra.text.lower():
                            continue
                        dfa = html_a_dataframe(ra.text)
                        if dfa is not None and not dfa.empty:
                            regs_a = parsear_hidro_tabla(dfa, est_a)
                            if regs_a:
                                registros_raw_hidro.extend(regs_a)
                                break
                    except Exception:
                        continue
            df_all_h = pd.DataFrame(registros_raw_hidro).drop_duplicates(subset=["dt"], keep="last").sort_values("dt")
            lim_48_real = df_all_h.iloc[-1]["dt"] - timedelta(hours=48)
            df_48_real = df_all_h[df_all_h["dt"] >= lim_48_real]
            serie_48h_hidro = {
                "etiquetas": [r["dt"].strftime("%d/%m %H:%M") for _, r in df_48_real.iterrows()],
                "nivel_rio": [None if pd.isna(r["nivel"]) else round(float(r["nivel"]), 2) for _, r in df_48_real.iterrows()],
                "precip": [None if pd.isna(r["precip"]) else round(float(r["precip"]), 2) for _, r in df_48_real.iterrows()],
            }
        else:
            serie_48h_hidro = {"etiquetas": h_labels, "nivel_rio": h_nivel, "precip": h_prec}

        ult_niv = float(ultimo["nivel"]) if pd.notna(ultimo["nivel"]) else None
        ult_f = ultimo["fecha"]
        prec_hoy_val = prec_pluv_por_dia.get(ult_f)

        return {
            "disponible": True,
            "es_hidrologica": True,
            "es_hidro_auto": True,
            "fuente": f"SENAMHI Hidrológica ({est['cate']} Automática)",
            "ultima_actualizacion": ultimo["dt"].strftime("%d/%m/%Y %H:%M"),
            "rango_fechas": (fechas_l[0] if len(fechas_l) == 1 else f"{fechas_l[0]} al {fechas_l[-1]}") if fechas_l else "--",
            "es_historico_diferido": bool((hoy - ult_f).days > 3),
            "actual": {
                "nivel_rio": ult_niv,
                "nivel_prom": nprom_l[-1] if nprom_l else ult_niv,
                "nivel_max": nmax_l[-1] if nmax_l else ult_niv,
                "nivel_min": nmin_l[-1] if nmin_l else ult_niv,
                "precip": prec_hoy_val,
            },
            "serie": {
                "fechas": fechas_l if tiene_rango else fechas_l[-20:],
                "nivel_prom": nprom_l if tiene_rango else nprom_l[-20:],
                "nivel_max": nmax_l if tiene_rango else nmax_l[-20:],
                "nivel_min": nmin_l if tiene_rango else nmin_l[-20:],
                "precip": prec_l if tiene_rango else prec_l[-20:],
            },
            "serie_horaria": {
                "etiquetas": h_labels,
                "nivel_rio": h_nivel,
                "precip": h_prec,
            },
            "serie_48h": serie_48h_hidro,
        }, cod_old

    df_reg = pd.DataFrame(registros).drop_duplicates(subset=["fecha"], keep="last").sort_values("fecha")
    fechas_l = [r["fecha"].strftime("%Y-%m-%d") for _, r in df_reg.iterrows()]
    n06_l = [None if pd.isna(r["nivel_06h"]) else round(float(r["nivel_06h"]), 2) for _, r in df_reg.iterrows()]
    n10_l = [None if pd.isna(r["nivel_10h"]) else round(float(r["nivel_10h"]), 2) for _, r in df_reg.iterrows()]
    n14_l = [None if pd.isna(r["nivel_14h"]) else round(float(r["nivel_14h"]), 2) for _, r in df_reg.iterrows()]
    n18_l = [None if pd.isna(r["nivel_18h"]) else round(float(r["nivel_18h"]), 2) for _, r in df_reg.iterrows()]
    nprom_l = [None if pd.isna(r["nivel_prom"]) else round(float(r["nivel_prom"]), 2) for _, r in df_reg.iterrows()]
    ultimo = df_reg.iloc[-1]

    return {
        "disponible": bool(fechas_l),
        "es_hidrologica": True,
        "es_hidro_auto": False,
        "fuente": f"SENAMHI Hidrológica ({est['cate']} {estado_efectivo.title()})",
        "ultima_actualizacion": ultimo["fecha"].strftime("%d/%m/%Y"),
        "rango_fechas": f"{fechas_l[0]} al {fechas_l[-1]}" if fechas_l else "--",
        "es_historico_diferido": bool((hoy - ultimo["fecha"]).days > 3),
        "actual": {
            "nivel_rio": n18_l[-1] or n14_l[-1] or n10_l[-1] or n06_l[-1] or nprom_l[-1],
            "nivel_prom": nprom_l[-1],
            "nivel_06h": n06_l[-1],
            "nivel_10h": n10_l[-1],
            "nivel_14h": n14_l[-1],
            "nivel_18h": n18_l[-1],
            "precip": None,
        },
        "serie": {
            "fechas": fechas_l if tiene_rango else fechas_l[-20:],
            "nivel_prom": nprom_l if tiene_rango else nprom_l[-20:],
            "nivel_06h": n06_l if tiene_rango else n06_l[-20:],
            "nivel_10h": n10_l if tiene_rango else n10_l[-20:],
            "nivel_14h": n14_l if tiene_rango else n14_l[-20:],
            "nivel_18h": n18_l if tiene_rango else n18_l[-20:],
        },
    }, cod_old


def obtener_datos_senamhi_puro(est, f_ini_ovr=None, f_fin_ovr=None):
    """
    Obtiene los datos 100 % puros de SENAMHI tal cual figuran en el portal oficial,
    exactamente hasta el último día en que la estación registra información (sin rellenar con Open-Meteo).
    """
    ahora = ahora_peru()
    hoy = ahora.date()
    meta = buscar_meta_senamhi(est)
    cod_old = (meta["cod_old"] if meta else "").upper()
    estado_cat = (meta["estado"] if meta else est["estado"]).upper()

    if est.get("ico", "M").upper() == "H" or est.get("tipo") == "Hidrológica":
        return obtener_datos_hidro_senamhi(est, meta, cod_old, estado_cat, hoy, f_ini_ovr=f_ini_ovr, f_fin_ovr=f_fin_ovr)

    tiene_rango = bool(f_ini_ovr and f_fin_ovr)
    ms = obtener_grafico_oficial_senamhi_ms(est)
    if ms and ms.get("cod_rep") and not cod_old:
        if ms["cod_rep"] != est["cod"].upper():
            cod_old = ms["cod_rep"]

    # CASO A: Estación Convencional con serie diaria oficial en map_red_graf.php (solo sin rango personalizado)
    if not tiene_rango and ms and not ms.get("vacio") and ms.get("es_diario"):
        cats = ms["categorias"]
        n = len(cats)
        s_map = ms["series"]

        tmax_raw = next((v for k, v in s_map.items() if "MAX" in k), [None] * n)
        tmin_raw = next((v for k, v in s_map.items() if "MIN" in k), [None] * n)
        prec_raw = next((v for k, v in s_map.items() if "PRECIP" in k), [None] * n)

        fechas_l, tmax_l, tmin_l, prec_l = [], [], [], []
        fechas_date = []
        for idx, f_str in enumerate(cats):
            tx = round(tmax_raw[idx], 1) if (idx < len(tmax_raw) and tmax_raw[idx] is not None) else None
            tn = round(tmin_raw[idx], 1) if (idx < len(tmin_raw) and tmin_raw[idx] is not None) else None
            pr = round(prec_raw[idx], 1) if (idx < len(prec_raw) and prec_raw[idx] is not None) else None
            if tx is None and tn is None and pr is None:
                continue
            fechas_l.append(f_str)
            tmax_l.append(tx)
            tmin_l.append(tn)
            prec_l.append(pr)
            dt_p = parsear_fecha_senamhi(f_str)
            fechas_date.append(dt_p.date() if dt_p else None)

        if fechas_l:
            ult_fecha_str = fechas_l[-1]
            ult_date = fechas_date[-1]
            ult_hr = None
            if ult_date:
                hr_mes = consultar_hr_convencional_mes(est, meta, cod_old, ult_date.strftime("%Y%m"))
                if hr_mes:
                    ult_hr = hr_mes.get(ult_date) or hr_mes[sorted(hr_mes.keys())[-1]]

            ult_tx = next((v for v in reversed(tmax_l) if v is not None), None)
            ult_tn = next((v for v in reversed(tmin_l) if v is not None), None)
            ult_pr = prec_l[-1] if prec_l[-1] is not None else next((v for v in reversed(prec_l) if v is not None), None)

            es_diferido_antiguo = bool(ult_date and (hoy - ult_date).days > 3)
            fecha_fmt = ult_date.strftime("%d/%m/%Y") if ult_date else ult_fecha_str
            print(f"[SENAMHI Oficial] {est['nombre']} ({est['cod']} / {cod_old}): {fechas_l[0]} .. {ult_fecha_str} ({len(fechas_l)} días)")

            return {
                "disponible": True,
                "fuente": f"SENAMHI ({est['cate']} Convencional)",
                "ultima_actualizacion": fecha_fmt,
                "rango_fechas": f"{fechas_l[0]} al {ult_fecha_str}",
                "es_historico_diferido": es_diferido_antiguo,
                "actual": {
                    "temp": None,
                    "tmax": tmax_l[-1] if tmax_l[-1] is not None else ult_tx,
                    "tmin": tmin_l[-1] if tmin_l[-1] is not None else ult_tn,
                    "hr": ult_hr,
                    "precip": ult_pr,
                    "viento_vel": None,
                    "viento_dir": None,
                    "viento_cardinal": "--",
                    "presion": None,
                },
                "serie": {
                    "fechas": fechas_l,
                    "tmax": tmax_l,
                    "tmin": tmin_l,
                    "precip": prec_l,
                },
            }, cod_old

    # CASO B: Estación Automática (o respaldo export.php convencional)
    fecha_inicio = f_ini_ovr if tiene_rango else (hoy - timedelta(days=14))
    fecha_limite = f_fin_ovr if tiene_rango else hoy
    periodos = listar_periodos_rango(fecha_inicio, fecha_limite, max_meses=24)
    periodos.reverse()

    registros_totales = []
    registros_recientes = []
    estado_efectivo = estado_cat
    mes_actual_str = hoy.strftime("%Y%m")
    mes_rec_ini = (hoy - timedelta(days=3)).strftime("%Y%m")
    ahora_ts = time.time()

    def _descargar_mes_meteo(p):
        clave_m = (est["cod"].upper(), "M", p)
        cached = cache_meses_senamhi.get(clave_m)
        ttl_m = ESTACION_TTL if p == mes_actual_str else 86400
        if cached and (ahora_ts - cached["ts"] < ttl_m):
            return p, cached["regs"], cached["estado"], cached["cod_old"]

        candidatas, cod_old_c = construir_urls_candidatas(est, meta, p)
        mejor_regs = None
        mejor_est_url = None
        mejor_puntaje = -1
        # Parsear todo el mes completo (para poder cachear y filtrar luego por [fecha_inicio, fecha_limite])
        try:
            y_m, m_m = int(p[:4]), int(p[4:6])
            f_mes_ini = datetime(y_m, m_m, 1).date()
            f_mes_fin = (datetime(y_m + (1 if m_m == 12 else 0), 1 if m_m == 12 else m_m + 1, 1) - timedelta(days=1)).date()
        except ValueError:
            f_mes_ini, f_mes_fin = fecha_inicio, fecha_limite

        for url, est_url in candidatas:
            try:
                resp = requests.get(url, headers=SENAMHI_MAPA_HEADERS, timeout=7, verify=False)
                resp.raise_for_status()
                if "<table" not in resp.text.lower():
                    continue
                df = html_a_dataframe(resp.text)
                if df is None or df.empty:
                    continue
                regs_mes = parsear_registros_tabla(df, est_url, f_mes_ini, f_mes_fin)
                if not regs_mes:
                    continue

                if est_url == "AUTOMATICA":
                    mejor_regs = regs_mes
                    mejor_est_url = est_url
                    break

                n_tx = sum(1 for r in regs_mes if r.get("tmax") is not None)
                n_tn = sum(1 for r in regs_mes if r.get("tmin") is not None)
                puntaje = n_tx * 10 + n_tn * 10 + len(regs_mes)
                if puntaje > mejor_puntaje:
                    mejor_puntaje = puntaje
                    mejor_regs = regs_mes
                    mejor_est_url = est_url
                if n_tx > 0 and n_tn > 0:
                    break
            except Exception:
                continue

        if mejor_regs:
            cache_meses_senamhi[clave_m] = {"ts": ahora_ts, "regs": mejor_regs, "estado": mejor_est_url, "cod_old": cod_old_c}
        elif p != mes_actual_str:
            cache_meses_senamhi[clave_m] = {"ts": ahora_ts, "regs": [], "estado": estado_cat, "cod_old": cod_old_c}
        return p, (mejor_regs or []), (mejor_est_url or estado_cat), cod_old_c

    if len(periodos) > 1:
        with ThreadPoolExecutor(max_workers=3) as pool:
            resultados_meses = list(pool.map(_descargar_mes_meteo, periodos))
    else:
        resultados_meses = [_descargar_mes_meteo(p) for p in periodos]

    for p, regs_mes, est_url_m, cod_old_c in resultados_meses:
        if cod_old_c and not cod_old:
            cod_old = cod_old_c
        if not regs_mes:
            continue
        if est_url_m == "AUTOMATICA" and tiene_rango and p in (mes_actual_str, mes_rec_ini):
            rec_ini = hoy - timedelta(days=4)
            registros_recientes.extend([r for r in regs_mes if rec_ini <= r["fecha"] <= hoy])
        filtrados = [r for r in regs_mes if fecha_inicio <= r["fecha"] <= fecha_limite]
        if filtrados:
            registros_totales.extend(filtrados)
            estado_efectivo = est_url_m

    # Incorporar también lecturas de 10 min / horarias de map_red_graf.php para automáticas
    if ms and not ms.get("vacio") and not ms.get("es_diario"):
        cats = ms["categorias"]
        n = len(cats)
        s_map = ms["series"]
        temp_ms = next((v for k, v in s_map.items() if "TEMP" in k), [None] * n)
        prec_ms = next((v for k, v in s_map.items() if "PRECIP" in k), [None] * n)

        for idx, c_txt in enumerate(cats):
            m_hm = re.match(r"^(\d{2})/(\d{2})\s+(\d{2}:\d{2})$", c_txt)
            if not m_hm:
                continue
            dd, mm, hm_s = int(m_hm.group(1)), int(m_hm.group(2)), m_hm.group(3)
            yr = hoy.year if mm <= hoy.month else hoy.year - 1
            try:
                dt_pt = datetime.strptime(f"{yr:04d}-{mm:02d}-{dd:02d} {hm_s}", "%Y-%m-%d %H:%M")
            except ValueError:
                continue
            t_val = temp_ms[idx] if idx < len(temp_ms) else None
            p_val = prec_ms[idx] if idx < len(prec_ms) else None
            if t_val is None and p_val is None:
                continue
            pt_ms = {
                "dt": dt_pt,
                "fecha": dt_pt.date(),
                "temp": t_val,
                "precip": p_val,
                "hr": None,
                "viento_dir": None,
                "viento_vel": None,
            }
            if tiene_rango and (hoy - timedelta(days=4)) <= dt_pt.date() <= hoy:
                registros_recientes.append(pt_ms)
            if dt_pt.date() < fecha_inicio or dt_pt.date() > fecha_limite:
                continue
            registros_totales.append(pt_ms)
            estado_efectivo = "AUTOMATICA"

    if not registros_totales:
        print(f"[SENAMHI Oficial] {est['nombre']} ({est['cod']}): sin datos disponibles en SENAMHI")
        return {
            "disponible": False,
            "fuente": f"SENAMHI ({est['cate']})",
            "ultima_actualizacion": "Sin registros en SENAMHI",
            "rango_fechas": "Sin datos publicados en SENAMHI",
            "es_historico_diferido": False,
            "mensaje": "Esta estación no registra datos publicados en el portal oficial de SENAMHI.",
            "actual": {
                "temp": None, "tmax": None, "tmin": None, "hr": None,
                "precip": None, "viento_vel": None, "viento_dir": None,
                "viento_cardinal": "--", "presion": None,
            },
            "serie": {"fechas": [], "tmax": [], "tmin": [], "precip": []},
        }, cod_old

    if estado_efectivo == "AUTOMATICA":
        df_raw = pd.DataFrame(registros_totales).sort_values("dt")
        df_reg = df_raw.groupby("dt", as_index=False).agg({
            "fecha": "last",
            "temp": "last",
            "precip": "last",
            "hr": "last",
            "viento_dir": "last",
            "viento_vel": "last",
        }).sort_values("dt")

        df_reg["fecha_pluv"] = df_reg["dt"].apply(lambda d: (d - timedelta(hours=7, seconds=1)).date())
        prec_pluv_por_dia = {
            f_p: round(float(g["precip"].dropna().sum()), 1)
            for f_p, g in df_reg.groupby("fecha_pluv")
            if not g["precip"].dropna().empty
        }

        fechas_l, tmax_l, tmin_l, prec_l = [], [], [], []
        fechas_validas = []
        for fecha_dia, grp in df_reg.groupby("fecha"):
            temps_v = grp["temp"].dropna()
            tx = round(float(temps_v.max()), 1) if not temps_v.empty else None
            tn = round(float(temps_v.min()), 1) if not temps_v.empty else None
            pr = prec_pluv_por_dia.get(fecha_dia)
            if tx is None and tn is None and pr is None:
                continue
            fechas_validas.append(fecha_dia)
            fechas_l.append(fecha_dia.strftime("%Y-%m-%d"))
            tmax_l.append(tx)
            tmin_l.append(tn)
            prec_l.append(pr)

        ultimo = df_reg.iloc[-1]
        ult_fecha = fechas_validas[-1] if fechas_validas else ultimo["fecha"]
        hoy_grp = df_reg[df_reg["fecha"] == ult_fecha]
        temps_u = hoy_grp["temp"].dropna()
        prec_act = prec_pluv_por_dia.get(ult_fecha)
        hrs_u = df_reg["hr"].dropna()
        vels_u = df_reg["viento_vel"].dropna()
        dirs_u = df_reg["viento_dir"].dropna()

        temp_act = float(temps_u.iloc[-1]) if not temps_u.empty else None
        hr_act = float(hrs_u.iloc[-1]) if not hrs_u.empty else None
        vel_act = float(vels_u.iloc[-1]) if not vels_u.empty else None
        dir_act = float(dirs_u.iloc[-1]) if not dirs_u.empty else None

        def _df_a_serie_horaria(df_sub):
            hl, ht, hh, hp, hv, hd = [], [], [], [], [], []
            for _, rh in df_sub.iterrows():
                tv = None if pd.isna(rh["temp"]) else round(float(rh["temp"]), 1)
                hvv = None if pd.isna(rh["hr"]) else round(float(rh["hr"]), 1)
                pv = None if pd.isna(rh["precip"]) else round(float(rh["precip"]), 2)
                vv = None if pd.isna(rh["viento_vel"]) else round(float(rh["viento_vel"]), 1)
                vd = None if pd.isna(rh["viento_dir"]) else round(float(rh["viento_dir"]), 1)
                if tv is None and hvv is None and pv is None and vv is None and vd is None:
                    continue
                hl.append(rh["dt"].strftime("%d/%m %H:%M"))
                ht.append(tv)
                hh.append(hvv)
                hp.append(pv)
                hv.append(vv)
                hd.append(vd)
            return {
                "etiquetas": hl,
                "temp": ht,
                "hr": hh,
                "precip": hp,
                "viento_vel": hv,
                "viento_dir": hd,
            } if hl else None

        # Serie horaria del rango seleccionado (o últimas 48h por defecto)
        if tiene_rango:
            df_h = df_reg
        else:
            limite_48h = ultimo["dt"] - timedelta(hours=48)
            df_h = df_reg[df_reg["dt"] >= limite_48h]
        serie_horaria = _df_a_serie_horaria(df_h)

        # Serie de las últimas 48 horas reales (siempre actualizada, independiente del rango de fechas)
        if tiene_rango:
            if not registros_recientes:
                for p_rec in dict.fromkeys([mes_actual_str, mes_rec_ini]):
                    cands_r, _ = construir_urls_candidatas(est, meta, p_rec)
                    for url_r, est_r in cands_r:
                        if est_r != "AUTOMATICA":
                            continue
                        try:
                            rr = requests.get(url_r, headers=SENAMHI_MAPA_HEADERS, timeout=8, verify=False)
                            rr.raise_for_status()
                            if "<table" not in rr.text.lower():
                                continue
                            dfr = html_a_dataframe(rr.text)
                            if dfr is not None and not dfr.empty:
                                r_rec = parsear_registros_tabla(dfr, "AUTOMATICA", hoy - timedelta(days=4), hoy)
                                if r_rec:
                                    registros_recientes.extend(r_rec)
                                    break
                        except Exception:
                            continue
            if registros_recientes:
                df_rec = pd.DataFrame(registros_recientes).sort_values("dt").groupby("dt", as_index=False).agg({
                    "fecha": "last", "temp": "last", "precip": "last",
                    "hr": "last", "viento_dir": "last", "viento_vel": "last",
                }).sort_values("dt")
                lim_48_real = df_rec.iloc[-1]["dt"] - timedelta(hours=48)
                serie_48h = _df_a_serie_horaria(df_rec[df_rec["dt"] >= lim_48_real])
            else:
                serie_48h = serie_horaria
        else:
            serie_48h = serie_horaria

        print(f"[SENAMHI Oficial] {est['nombre']} ({est['cod']}): OK Automática ({len(fechas_l)} días hasta {ult_fecha})")
        return {
            "disponible": bool(fechas_l),
            "fuente": f"SENAMHI ({est['cate']} Automática)",
            "ultima_actualizacion": ultimo["dt"].strftime("%d/%m/%Y %H:%M"),
            "rango_fechas": (fechas_l[0] if len(fechas_l) == 1 else f"{fechas_l[0]} al {fechas_l[-1]}") if fechas_l else "--",
            "es_historico_diferido": bool((hoy - ult_fecha).days > 3),
            "actual": {
                "temp": temp_act,
                "tmax": round(float(temps_u.max()), 1) if not temps_u.empty else None,
                "tmin": round(float(temps_u.min()), 1) if not temps_u.empty else None,
                "hr": hr_act,
                "precip": prec_act,
                "viento_vel": vel_act,
                "viento_dir": dir_act,
                "viento_cardinal": grados_a_cardinal(dir_act),
                "presion": None,
            },
            "serie": {
                "fechas": fechas_l,
                "tmax": tmax_l,
                "tmin": tmin_l,
                "precip": prec_l,
            },
            "serie_horaria": serie_horaria,
            "serie_48h": serie_48h,
        }, cod_old

    # Respaldo convencional puro desde export.php
    df_reg = (
        pd.DataFrame(registros_totales)
        .drop_duplicates(subset=["fecha"], keep="last")
        .sort_values("fecha")
    )
    fechas_l, tmax_l, tmin_l, prec_l = [], [], [], []
    for _, r in df_reg.iterrows():
        tx = None if pd.isna(r["tmax"]) else float(r["tmax"])
        tn = None if pd.isna(r["tmin"]) else float(r["tmin"])
        pr = None if pd.isna(r["precip"]) else float(r["precip"])
        if tx is None and tn is None and pr is None:
            continue
        fechas_l.append(r["fecha"].strftime("%Y-%m-%d"))
        tmax_l.append(tx)
        tmin_l.append(tn)
        prec_l.append(pr)

    ultimo = df_reg.iloc[-1]
    ult_tmax = df_reg["tmax"].dropna().iloc[-1] if not df_reg["tmax"].dropna().empty else None
    ult_tmin = df_reg["tmin"].dropna().iloc[-1] if not df_reg["tmin"].dropna().empty else None
    ult_hr = df_reg["hr"].dropna().iloc[-1] if not df_reg["hr"].dropna().empty else None
    ult_precip = df_reg["precip"].dropna().iloc[-1] if not df_reg["precip"].dropna().empty else None

    return {
        "disponible": bool(fechas_l),
        "fuente": f"SENAMHI ({est['cate']} {estado_efectivo.title()})",
        "ultima_actualizacion": ultimo["fecha"].strftime("%d/%m/%Y"),
        "rango_fechas": f"{fechas_l[0]} al {fechas_l[-1]}" if fechas_l else "--",
        "es_historico_diferido": bool((hoy - ultimo["fecha"]).days > 3),
        "actual": {
            "temp": None,
            "tmax": float(ultimo["tmax"]) if pd.notna(ultimo["tmax"]) else (float(ult_tmax) if ult_tmax is not None else None),
            "tmin": float(ultimo["tmin"]) if pd.notna(ultimo["tmin"]) else (float(ult_tmin) if ult_tmin is not None else None),
            "hr": float(ultimo["hr"]) if pd.notna(ultimo["hr"]) else (float(ult_hr) if ult_hr is not None else None),
            "precip": float(ultimo["precip"]) if pd.notna(ultimo["precip"]) else (float(ult_precip) if ult_precip is not None else None),
            "viento_vel": None,
            "viento_dir": None,
            "viento_cardinal": "--",
            "presion": None,
        },
        "serie": {
            "fechas": fechas_l,
            "tmax": tmax_l,
            "tmin": tmin_l,
            "precip": prec_l,
        },
    }, cod_old


# ==========================================================
# OPCIÓN SECUNDARIA INDEPENDIENTE: OPEN-METEO
# ==========================================================
def obtener_open_meteo_completo(lat, lon, f_ini_ovr=None, f_fin_ovr=None):
    hoy_pe = ahora_peru().date()
    usar_archivo = bool(f_ini_ovr and f_fin_ovr and f_ini_ovr < (hoy_pe - timedelta(days=14)))
    if f_ini_ovr and f_fin_ovr:
        url = "https://archive-api.open-meteo.com/v1/archive" if usar_archivo else "https://api.open-meteo.com/v1/forecast"
        params = {
            "latitude": lat,
            "longitude": lon,
            "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "start_date": f_ini_ovr.strftime("%Y-%m-%d"),
            "end_date": min(f_fin_ovr, hoy_pe).strftime("%Y-%m-%d"),
            "timezone": "America/Lima",
            "wind_speed_unit": "ms",
        }
        if not usar_archivo:
            params["current"] = "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,surface_pressure"
    else:
        url = "https://api.open-meteo.com/v1/forecast"
        params = {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,surface_pressure",
            "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "past_days": 14,
            "forecast_days": 1,
            "timezone": "America/Lima",
            "wind_speed_unit": "ms",
        }
    try:
        resp = requests.get(url, params=params, timeout=7)
        resp.raise_for_status()
        data = resp.json()
        curr = data.get("current", {})
        daily = data.get("daily", {})
        hourly = data.get("hourly", {})

        fechas_raw = daily.get("time", [])
        tmax_raw = daily.get("temperature_2m_max", [])
        tmin_raw = daily.get("temperature_2m_min", [])
        prec_raw = daily.get("precipitation_sum", [])

        fechas_l, tmax_l, tmin_l, prec_l = [], [], [], []
        for f_str, tx, tn, pr in zip(fechas_raw, tmax_raw, tmin_raw, prec_raw):
            fechas_l.append(str(f_str))
            tmax_l.append(a_float(tx))
            tmin_l.append(a_float(tn))
            prec_l.append(a_float(pr) if a_float(pr) is not None else 0.0)

        # Últimas 48 horas hasta la hora actual de Perú
        ahora_pe = ahora_peru()
        h_time = hourly.get("time", [])
        h_temp_r = hourly.get("temperature_2m", [])
        h_hr_r = hourly.get("relative_humidity_2m", [])
        h_prec_r = hourly.get("precipitation", [])
        h_vel_r = hourly.get("wind_speed_10m", [])
        h_dir_r = hourly.get("wind_direction_10m", [])

        h_rows = []
        for t_s, tv, hv, pv, vv, vd in zip(h_time, h_temp_r, h_hr_r, h_prec_r, h_vel_r, h_dir_r):
            try:
                dt_h = datetime.strptime(str(t_s)[:16], "%Y-%m-%dT%H:%M")
            except ValueError:
                continue
            if dt_h > ahora_pe:
                continue
            h_rows.append((
                dt_h.strftime("%d/%m %H:%M"),
                a_float(tv),
                a_float(hv),
                a_float(pv) if a_float(pv) is not None else 0.0,
                a_float(vv),
                a_float(vd),
            ))
        if not (f_ini_ovr and f_fin_ovr):
            h_rows = h_rows[-48:]
        serie_horaria = {
            "etiquetas": [r[0] for r in h_rows],
            "temp": [r[1] for r in h_rows],
            "hr": [r[2] for r in h_rows],
            "precip": [r[3] for r in h_rows],
            "viento_vel": [r[4] for r in h_rows],
            "viento_dir": [r[5] for r in h_rows],
        } if h_rows else None

        # Últimas 48 horas reales de Open-Meteo (independientes del rango seleccionado)
        serie_48h = serie_horaria
        if f_ini_ovr and f_fin_ovr and (f_fin_ovr < hoy_pe or len(h_rows) < 48):
            try:
                r48 = requests.get(
                    "https://api.open-meteo.com/v1/forecast",
                    params={
                        "latitude": lat,
                        "longitude": lon,
                        "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m",
                        "past_days": 2,
                        "forecast_days": 1,
                        "timezone": "America/Lima",
                        "wind_speed_unit": "ms",
                    },
                    timeout=6,
                )
                r48.raise_for_status()
                h48 = r48.json().get("hourly", {})
                rows48 = []
                for t_s, tv, hv, pv, vv, vd in zip(
                    h48.get("time", []), h48.get("temperature_2m", []),
                    h48.get("relative_humidity_2m", []), h48.get("precipitation", []),
                    h48.get("wind_speed_10m", []), h48.get("wind_direction_10m", []),
                ):
                    try:
                        dt_h = datetime.strptime(str(t_s)[:16], "%Y-%m-%dT%H:%M")
                    except ValueError:
                        continue
                    if dt_h > ahora_pe:
                        continue
                    rows48.append((
                        dt_h.strftime("%d/%m %H:%M"),
                        a_float(tv), a_float(hv),
                        a_float(pv) if a_float(pv) is not None else 0.0,
                        a_float(vv), a_float(vd),
                    ))
                rows48 = rows48[-48:]
                if rows48:
                    serie_48h = {
                        "etiquetas": [r[0] for r in rows48],
                        "temp": [r[1] for r in rows48],
                        "hr": [r[2] for r in rows48],
                        "precip": [r[3] for r in rows48],
                        "viento_vel": [r[4] for r in rows48],
                        "viento_dir": [r[5] for r in rows48],
                    }
            except Exception:
                pass

        v_dir = a_float(curr.get("wind_direction_10m"))
        return {
            "disponible": bool(fechas_l),
            "fuente": "Open-Meteo (Modelo Meteorológico en Coordenadas)",
            "ultima_actualizacion": ahora_pe.strftime("%d/%m/%Y %H:%M"),
            "rango_fechas": (fechas_l[0] if len(fechas_l) == 1 else f"{fechas_l[0]} al {fechas_l[-1]}") if fechas_l else "--",
            "es_historico_diferido": False,
            "actual": {
                "temp": a_float(curr.get("temperature_2m")),
                "tmax": tmax_l[-1] if tmax_l else None,
                "tmin": tmin_l[-1] if tmin_l else None,
                "hr": a_float(curr.get("relative_humidity_2m")),
                "precip": a_float(curr.get("precipitation")),
                "viento_vel": a_float(curr.get("wind_speed_10m")),
                "viento_dir": v_dir,
                "viento_cardinal": grados_a_cardinal(v_dir),
                "presion": a_float(curr.get("surface_pressure")),
            },
            "serie": {
                "fechas": fechas_l,
                "tmax": tmax_l,
                "tmin": tmin_l,
                "precip": prec_l,
            },
            "serie_horaria": serie_horaria,
            "serie_48h": serie_48h,
        }
    except Exception as e:
        print(f"[Open-Meteo] Error ({lat}, {lon}): {e}")
        return {
            "disponible": False,
            "fuente": "Open-Meteo",
            "ultima_actualizacion": "--",
            "rango_fechas": "No disponible",
            "es_historico_diferido": False,
            "mensaje": "No se pudo conectar con el servicio Open-Meteo en este momento.",
            "actual": {
                "temp": None, "tmax": None, "tmin": None, "hr": None,
                "precip": None, "viento_vel": None, "viento_dir": None,
                "viento_cardinal": "--", "presion": None,
            },
            "serie": {"fechas": [], "tmax": [], "tmin": [], "precip": []},
        }


def buscar_estacion_por_identificador(identificador):
    ident_up = identificador.strip().upper()
    est = ESTACIONES_POR_COD.get(ident_up)
    if not est:
        est = next(
            (e for e in ESTACIONES_PUNO if normalizar_texto(e["nombre"]) == normalizar_texto(identificador)),
            None,
        )
    return est


def obtener_detalle_estacion(est, forzar=False, fecha_inicio_str=None, fecha_fin_str=None):
    f_ini_ovr = None
    f_fin_ovr = None
    if fecha_inicio_str and fecha_fin_str:
        try:
            f_ini_ovr = datetime.strptime(fecha_inicio_str.strip()[:10], "%Y-%m-%d").date()
            f_fin_ovr = datetime.strptime(fecha_fin_str.strip()[:10], "%Y-%m-%d").date()
            if f_ini_ovr > f_fin_ovr:
                f_ini_ovr, f_fin_ovr = f_fin_ovr, f_ini_ovr
        except ValueError:
            f_ini_ovr, f_fin_ovr = None, None

    clave = (est["cod"], str(f_ini_ovr or ""), str(f_fin_ovr or ""))
    ahora = time.time()
    if not forzar and clave in cache_estaciones and (ahora - cache_estaciones[clave]["timestamp"] < ESTACION_TTL):
        return cache_estaciones[clave]["data"], 200

    vista_senamhi, cod_old = obtener_datos_senamhi_puro(est, f_ini_ovr, f_fin_ovr)

    payload = {
        "cod": est["cod"],
        "cod_old": cod_old,
        "nombre": est["nombre"],
        "tipo": est["tipo"],
        "ico": est.get("ico", "M"),
        "cate": est["cate"],
        "estado": est["estado"],
        "lat": est["lat"],
        "lon": est["lon"],
        "fuente": vista_senamhi["fuente"],
        "ultima_actualizacion": vista_senamhi["ultima_actualizacion"],
        "actual": vista_senamhi["actual"],
        "serie": vista_senamhi["serie"],
        "senamhi": vista_senamhi,
    }
    cache_estaciones[clave] = {"timestamp": ahora, "data": payload}
    return payload, 200
