from collections import OrderedDict
from datetime import datetime, timedelta
import re
import threading
import time
from urllib.parse import quote

import requests

from services.config import (
    BAND_DESCRIPTIONS,
    CATALOGO_SAT_TTL,
    CODIGOS_SAT_EXCLUIDOS,
    FALLBACK_BAND_IDS,
    HEADERS,
    IMG_CACHE_MAX,
    IMG_CACHE_TTL,
    OBSERVATORIO_HEADERS,
    SAT_AREA_BBOX,
    SATELITE_TTL,
    SENAMHI_SAT_API,
)
from services.utils import ahora_peru

cache_satelite = {}           # (area, banda) -> {"timestamp": float, "data": dict}
cache_catalogo_bandas = {}    # area -> {"timestamp": float, "grupos": list, "by_code": dict}
cache_img_bytes = OrderedDict()  # url -> (bytes, content_type, timestamp)

sat_lock = threading.Lock()
img_lock = threading.Lock()


def formatear_fechas_frame_senamhi(item):
    """Convierte date (Hora Perú) y validAt (UTC/GMT) de la API oficial de SENAMHI."""
    h_pe = None
    h_gmt = None

    valid_at = str(item.get("validAt") or "").strip()
    if valid_at:
        try:
            dt_gmt = datetime.strptime(valid_at[:16], "%Y-%m-%dT%H:%M")
            dt_pe = dt_gmt - timedelta(hours=5)
            h_gmt = dt_gmt.strftime("%Y/%m/%d %H:%M")
            h_pe = dt_pe.strftime("%Y/%m/%d %H:%M")
        except ValueError:
            pass

    if not h_pe:
        date_str = str(item.get("date") or "").strip()
        for fmt in ("%Y-%m-%d %H:%M", "%Y/%m/%d %H:%M", "%d/%m/%Y %H:%M"):
            try:
                dt_pe = datetime.strptime(date_str[:16], fmt)
                dt_gmt = dt_pe + timedelta(hours=5)
                h_pe = dt_pe.strftime("%Y/%m/%d %H:%M")
                h_gmt = dt_gmt.strftime("%Y/%m/%d %H:%M")
                break
            except ValueError:
                continue

    if not h_pe:
        dt_pe = ahora_peru()
        h_pe = dt_pe.strftime("%Y/%m/%d %H:%M")
        h_gmt = (dt_pe + timedelta(hours=5)).strftime("%Y/%m/%d %H:%M")

    return h_pe, h_gmt


def construir_catalogo_respaldo(area):
    area_ids = FALLBACK_BAND_IDS.get(area, FALLBACK_BAND_IDS["Per"])
    grupos_def = [
        ("IMÁGENES ABI (BANDAS PRINCIPALES)", [
            "C13", "C13CP-FLASH10m", "C02", "C01", "C07", "C08", "C09", "C10",
            "C14", "C05", "C04", "C03", "C06", "C12",
        ]),
        ("COMPOSICIONES RGB", [
            "TCL", "DLC", "SNW", "AMP", "DTM", "NMP", "AMS", "SVS",
            "CNV", "CLP", "DWV", "SWV", "FRD", "VCA",
        ]),
        ("PRODUCTOS COMPUESTOS Y RAYOS GLM", [
            "SNDWCH", "TRISD", "OVRSH", "LOWCL", "FDN10m", "FOC10m",
        ]),
    ]
    grupos = []
    by_code = {}
    for g_label, codes in grupos_def:
        items = []
        for code in codes:
            if code in area_ids:
                entry = {
                    "id": area_ids[code],
                    "code": code,
                    "label": BAND_DESCRIPTIONS.get(code, code),
                    "group": g_label,
                }
                items.append(entry)
                by_code[code] = entry
        if items:
            grupos.append({"group": g_label, "items": items})
    return {"grupos": grupos, "by_code": by_code}


def obtener_catalogo_bandas_senamhi(area="Per", forzar=False):
    area = area if area in SAT_AREA_BBOX else "Per"
    ahora = time.time()
    cached = cache_catalogo_bandas.get(area)
    if not forzar and cached and (ahora - cached["timestamp"] < CATALOGO_SAT_TTL):
        return cached

    try:
        resp = requests.get(
            f"{SENAMHI_SAT_API}/types",
            params={"product": "goes19", "area": area},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        resp.raise_for_status()
        payload = resp.json()
        raw_groups = payload.get("data", []) if isinstance(payload, dict) else []

        # Deduplicar por código conservando el ID más reciente (en Per hay IDs antiguos 17/18 duplicados con 348/349)
        code_to_best = {}
        group_order = []
        for grp in raw_groups:
            g_name = str(grp.get("label") or "OTROS").strip()
            if g_name not in group_order:
                group_order.append(g_name)
            for it in grp.get("items", []):
                code = str(it.get("code") or "").strip()
                iid = it.get("id")
                if not code or iid is None or code in CODIGOS_SAT_EXCLUIDOS:
                    continue
                prev = code_to_best.get(code)
                if prev is None or int(iid) >= int(prev["id"]):
                    raw_lbl = str(it.get("label") or code).strip()
                    friendly = BAND_DESCRIPTIONS.get(code, f"{raw_lbl} [{code}]")
                    code_to_best[code] = {
                        "id": int(iid),
                        "code": code,
                        "label": friendly,
                        "raw_label": raw_lbl,
                        "group": g_name,
                    }

        if code_to_best:
            # Poner IMAGENES - ABI primero y C13 al inicio del listado para que sea la banda principal
            def sort_group_key(g):
                gu = g.upper()
                if "ABI" in gu:
                    return (0, gu)
                if "RGB" in gu:
                    return (1, gu)
                return (2, gu)

            grupos = []
            for g_name in sorted(group_order, key=sort_group_key):
                g_items = [v for v in code_to_best.values() if v["group"] == g_name]
                g_items.sort(
                    key=lambda x: (
                        0 if x["code"] == "C13" else (1 if x["code"] == "C13CP-FLASH10m" else 2),
                        x["code"],
                    )
                )
                if g_items:
                    grupos.append({"group": g_name, "items": g_items})

            entry_data = {"timestamp": ahora, "grupos": grupos, "by_code": code_to_best}
            cache_catalogo_bandas[area] = entry_data
            return entry_data
    except Exception as e:
        print(f"[SATÉLITE SENAMHI] Aviso cargando catálogo de bandas ({area}): {e}")

    fallback = construir_catalogo_respaldo(area)
    fallback["timestamp"] = ahora
    cache_catalogo_bandas[area] = fallback
    return fallback


def consultar_secuencia_senamhi(image_id):
    """Obtiene los 20 fotogramas oficiales desde servicios.senamhi.gob.pe."""
    resp = requests.get(
        f"{SENAMHI_SAT_API}/images",
        params={"imageId": image_id},
        headers=OBSERVATORIO_HEADERS,
        timeout=12,
        verify=False,
    )
    resp.raise_for_status()
    payload = resp.json()
    data = payload.get("data", {}) if isinstance(payload, dict) else {}
    images = data.get("images", []) if isinstance(data, dict) else []

    frames = []
    for item in images:
        raw_url = str(item.get("url") or "").strip()
        if not raw_url:
            continue
        h_pe, h_gmt = formatear_fechas_frame_senamhi(item)
        frames.append({
            "url": f"/api/satelite/proxy?url={quote(raw_url, safe='')}",
            "raw_url": raw_url,
            "hora_peru": h_pe,
            "hora_gmt": h_gmt,
        })
    return frames, data


def obtener_respaldo_noaa_c13():
    """Respaldo automático SOLO si servicios.senamhi.gob.pe estuviera caído."""
    base_url = "https://cdn.star.nesdis.noaa.gov/GOES19/ABI/SECTOR/nsa/13/"
    frames = []
    try:
        resp = requests.get(base_url, headers=HEADERS, timeout=7)
        resp.raise_for_status()
        archivos = sorted(
            set(re.findall(r'href="(\d{11}_GOES19-ABI-nsa-[^"]+?-3600x2160\.jpg)"', resp.text))
        )[-16:]
        for archivo in archivos:
            ts_str = archivo[:11]
            try:
                dt_gmt = datetime.strptime(ts_str, "%Y%j%H%M")
                dt_pe = dt_gmt - timedelta(hours=5)
                h_pe = dt_pe.strftime("%Y/%m/%d %H:%M")
                h_gmt = dt_gmt.strftime("%Y/%m/%d %H:%M")
            except ValueError:
                dt_pe = ahora_peru()
                h_pe = dt_pe.strftime("%Y/%m/%d %H:%M")
                h_gmt = (dt_pe + timedelta(hours=5)).strftime("%Y/%m/%d %H:%M")
            raw_u = base_url + archivo
            frames.append({
                "url": f"/api/satelite/proxy?url={quote(raw_u, safe='')}",
                "raw_url": raw_u,
                "hora_peru": h_pe,
                "hora_gmt": h_gmt,
            })
    except Exception as e:
        print(f"[NOAA Respaldo] Error: {e}")
    return frames


def obtener_stream_satelite(banda="C13", area="Per", forzar=False):
    area = area if area in SAT_AREA_BBOX else "Per"
    banda = (banda or "C13").strip()

    with sat_lock:
        ahora = time.time()
        cache_key = (area, banda)
        if not forzar and cache_key in cache_satelite and (ahora - cache_satelite[cache_key]["timestamp"] < SATELITE_TTL):
            return cache_satelite[cache_key]["data"]

        catalogo = obtener_catalogo_bandas_senamhi(area=area, forzar=forzar)
        by_code = catalogo["by_code"]
        meta_banda = by_code.get(banda) or by_code.get("C13")
        if meta_banda:
            banda_efectiva = meta_banda["code"]
            image_id = meta_banda["id"]
            banda_label = meta_banda["label"]
        else:
            banda_efectiva = "C13"
            image_id = FALLBACK_BAND_IDS.get(area, FALLBACK_BAND_IDS["Per"])["C13"]
            banda_label = BAND_DESCRIPTIONS["C13"]

        frames = []
        meta_remota = {}
        try:
            frames, meta_remota = consultar_secuencia_senamhi(image_id)
            if frames:
                print(f"[SATÉLITE SENAMHI] OK GOES-19 {area} {banda_efectiva} (id={image_id}, {len(frames)} frames)")
        except Exception as e:
            print(f"[SATÉLITE SENAMHI] Error consultando {area}/{banda_efectiva} (id={image_id}): {e}")

        if frames:
            resultado = {
                "es_senamhi_nativo": True,
                "origen": f"SENAMHI Oficial — GOES-19 ({area})",
                "area": area,
                "banda": banda_efectiva,
                "banda_label": banda_label,
                "frecuencia": meta_remota.get("frequency") or "10min",
                "guia_pdf": meta_remota.get("guide"),
                "bbox": SAT_AREA_BBOX[area],
                "total": len(frames),
                "frames": frames,
            }
        elif banda_efectiva == "C13":
            frames_respaldo = obtener_respaldo_noaa_c13()
            resultado = {
                "es_senamhi_nativo": False,
                "origen": "NOAA Respaldo Temporal (GOES-19 Canal 13)",
                "area": "NSA",
                "banda": "C13",
                "banda_label": BAND_DESCRIPTIONS["C13"],
                "frecuencia": "10min",
                "guia_pdf": None,
                "bbox": [-90.0, -24.0, -30.0, 12.0],
                "total": len(frames_respaldo),
                "frames": frames_respaldo,
            }
        else:
            resultado = {
                "es_senamhi_nativo": True,
                "origen": f"SENAMHI Oficial — GOES-19 ({area})",
                "area": area,
                "banda": banda_efectiva,
                "banda_label": banda_label,
                "frecuencia": "10min",
                "guia_pdf": None,
                "bbox": SAT_AREA_BBOX[area],
                "total": 0,
                "frames": [],
                "mensaje": "Esta banda no reporta fotogramas activos en este horario en SENAMHI.",
            }

        cache_satelite[cache_key] = {"timestamp": ahora, "data": resultado}
        return resultado


def obtener_imagen_satelite_proxy(target_url):
    """Descarga y cachea en RAM imágenes satelitales para servirlas sin CORS."""
    ahora = time.time()
    with img_lock:
        if target_url in cache_img_bytes:
            contenido, ctype, ts = cache_img_bytes[target_url]
            if ahora - ts < IMG_CACHE_TTL:
                cache_img_bytes.move_to_end(target_url)
                return contenido, ctype

    r = requests.get(target_url, headers=OBSERVATORIO_HEADERS, timeout=12, verify=False)
    r.raise_for_status()
    ctype = r.headers.get("Content-Type", "image/png")
    contenido = r.content
    with img_lock:
        cache_img_bytes[target_url] = (contenido, ctype, ahora)
        while len(cache_img_bytes) > IMG_CACHE_MAX:
            cache_img_bytes.popitem(last=False)
    return contenido, ctype
