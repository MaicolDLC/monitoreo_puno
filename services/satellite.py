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

cache_productos_sat = {"timestamp": 0, "data": []}
cache_areas_sat = {}          # product -> {"timestamp": float, "data": list}
cache_satelite = {}           # (product, area, id_or_band) -> {"timestamp": float, "data": dict}
cache_catalogo_bandas = {}    # (product, area) -> {"timestamp": float, "grupos": list, "by_id": dict, "by_code": dict}
cache_img_bytes = OrderedDict()  # url -> (bytes, content_type, timestamp)

sat_lock = threading.Lock()
img_lock = threading.Lock()

FALLBACK_PRODUCTS = [
    {"id": "goes19", "label": "GOES 19", "family": "goes"},
    {"id": "terra", "label": "TERRA", "family": "polar"},
    {"id": "aqua", "label": "AQUA", "family": "polar"},
    {"id": "snpp", "label": "SNPP", "family": "polar"},
    {"id": "noaa20", "label": "NOAA 20", "family": "polar"},
    {"id": "avhrr", "label": "AVHRR", "family": "tsm"},
    {"id": "ostia", "label": "OSTIA", "family": "tsm"},
    {"id": "coral", "label": "CORAL", "family": "tsm"},
]

FALLBACK_AREAS_GOES = [
    {"id": "Per", "label": "PERÚ"},
    {"id": "SPe", "label": "PERÚ - REGIÓN SUR"},
    {"id": "CPe", "label": "PERÚ - REGIÓN CENTRO"},
    {"id": "NPe", "label": "PERÚ - REGIÓN NORTE"},
]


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


def obtener_productos_senamhi(forzar=False):
    """Obtiene la lista oficial de satélites/productos desde servicios.senamhi.gob.pe."""
    ahora = time.time()
    if not forzar and cache_productos_sat["data"] and (ahora - cache_productos_sat["timestamp"] < CATALOGO_SAT_TTL):
        return cache_productos_sat["data"]

    try:
        resp = requests.get(
            f"{SENAMHI_SAT_API}/products",
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        resp.raise_for_status()
        payload = resp.json()
        items = payload.get("data", []) if isinstance(payload, dict) else []
        limpios = [
            {
                "id": str(it.get("id") or "").strip(),
                "label": str(it.get("label") or it.get("id") or "").strip(),
                "family": str(it.get("family") or "").strip(),
            }
            for it in items
            if it.get("id")
        ]
        if limpios:
            cache_productos_sat["timestamp"] = ahora
            cache_productos_sat["data"] = limpios
            return limpios
    except Exception as e:
        print(f"[SATÉLITE SENAMHI] Aviso cargando productos: {e}")

    return FALLBACK_PRODUCTS


def obtener_areas_senamhi(product="goes19", forzar=False):
    """Obtiene las áreas oficiales disponibles para el satélite seleccionado."""
    product = (product or "goes19").strip() or "goes19"
    ahora = time.time()
    cached = cache_areas_sat.get(product)
    if not forzar and cached and (ahora - cached["timestamp"] < CATALOGO_SAT_TTL):
        return cached["data"]

    try:
        resp = requests.get(
            f"{SENAMHI_SAT_API}/areas",
            params={"product": product},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        resp.raise_for_status()
        payload = resp.json()
        items = payload.get("data", []) if isinstance(payload, dict) else []
        limpios = [
            {
                "id": str(it.get("id") or "").strip(),
                "label": str(it.get("label") or it.get("id") or "").strip(),
            }
            for it in items
            if it.get("id")
        ]
        if limpios:
            cache_areas_sat[product] = {"timestamp": ahora, "data": limpios}
            return limpios
    except Exception as e:
        print(f"[SATÉLITE SENAMHI] Aviso cargando áreas ({product}): {e}")

    return FALLBACK_AREAS_GOES


def construir_catalogo_respaldo(area):
    area_ids = FALLBACK_BAND_IDS.get(area, FALLBACK_BAND_IDS["Per"])
    grupos_def = [
        ("IMAGENES - ABI", [
            "C13", "C13CP-FLASH10m", "C02", "C01", "C07", "C08", "C09", "C10",
            "C14", "C05", "C04", "C03", "C06", "C12",
        ]),
        ("COMPOSICIÓN RGB", [
            "TCL", "DLC", "SNW", "AMP", "DTM", "NMP", "AMS", "SVS",
            "CNV", "CLP", "DWV", "SWV", "FRD", "VCA",
        ]),
        ("COMPUESTAS", [
            "SNDWCH", "TRISD", "OVRSH", "LOWCL", "FDN10m", "FOC10m",
        ]),
    ]
    grupos = []
    by_id = {}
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
                by_id[entry["id"]] = entry
                by_code[code] = entry
        if items:
            grupos.append({"group": g_label, "items": items})
    return {"grupos": grupos, "by_id": by_id, "by_code": by_code}


def obtener_catalogo_bandas_senamhi(product="goes19", area="Per", forzar=False):
    product = (product or "goes19").strip() or "goes19"
    area = (area or "Per").strip() or "Per"
    cache_key = (product, area)
    ahora = time.time()
    cached = cache_catalogo_bandas.get(cache_key)
    if not forzar and cached and (ahora - cached["timestamp"] < CATALOGO_SAT_TTL):
        return cached

    try:
        resp = requests.get(
            f"{SENAMHI_SAT_API}/types",
            params={"product": product, "area": area},
            headers=OBSERVATORIO_HEADERS,
            timeout=10,
            verify=False,
        )
        resp.raise_for_status()
        payload = resp.json()
        raw_groups = payload.get("data", []) if isinstance(payload, dict) else []

        grupos = []
        by_id = {}
        by_code = {}
        for grp in raw_groups:
            g_name = str(grp.get("label") or "OTROS").strip()
            g_items = []
            for it in grp.get("items", []):
                iid = it.get("id")
                if iid is None:
                    continue
                iid_int = int(iid)
                code = str(it.get("code") or iid_int).strip()
                raw_lbl = str(it.get("label") or code).strip()
                entry = {
                    "id": iid_int,
                    "code": code,
                    "label": raw_lbl,
                    "group": g_name,
                }
                g_items.append(entry)
                by_id[iid_int] = entry
                by_code[code] = entry
            if g_items:
                grupos.append({"group": g_name, "items": g_items})

        if grupos:
            entry_data = {"timestamp": ahora, "grupos": grupos, "by_id": by_id, "by_code": by_code}
            cache_catalogo_bandas[cache_key] = entry_data
            return entry_data
    except Exception as e:
        print(f"[SATÉLITE SENAMHI] Aviso cargando catálogo ({product}/{area}): {e}")

    if product == "goes19":
        fallback = construir_catalogo_respaldo(area)
    else:
        fallback = {"grupos": [], "by_id": {}, "by_code": {}}
    fallback["timestamp"] = ahora
    cache_catalogo_bandas[cache_key] = fallback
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


def obtener_stream_satelite(product="goes19", area="Per", image_id=None, banda="C13", forzar=False):
    product = (product or "goes19").strip() or "goes19"
    area = (area or "Per").strip() or "Per"
    banda = (banda or "").strip()

    try:
        image_id_int = int(image_id) if image_id not in (None, "") else None
    except (ValueError, TypeError):
        image_id_int = None

    with sat_lock:
        ahora = time.time()
        catalogo = obtener_catalogo_bandas_senamhi(product=product, area=area, forzar=forzar)
        by_id = catalogo.get("by_id", {})
        by_code = catalogo.get("by_code", {})

        meta_banda = None
        if image_id_int is not None and image_id_int in by_id:
            meta_banda = by_id[image_id_int]
        elif banda and banda in by_code:
            meta_banda = by_code[banda]
        elif "C13" in by_code:
            meta_banda = by_code["C13"]
        elif by_id:
            first_id = next(iter(by_id))
            meta_banda = by_id[first_id]

        if meta_banda:
            banda_efectiva = meta_banda["code"]
            effective_id = meta_banda["id"]
            banda_label = f"{meta_banda['group']} · {meta_banda['label']}"
        elif image_id_int is not None:
            banda_efectiva = banda or str(image_id_int)
            effective_id = image_id_int
            banda_label = banda_efectiva
        else:
            banda_efectiva = "C13"
            effective_id = FALLBACK_BAND_IDS.get(area, FALLBACK_BAND_IDS["Per"])["C13"]
            banda_label = BAND_DESCRIPTIONS["C13"]

        cache_key = (product, area, effective_id)
        if not forzar and cache_key in cache_satelite and (ahora - cache_satelite[cache_key]["timestamp"] < SATELITE_TTL):
            return cache_satelite[cache_key]["data"]

        prods = obtener_productos_senamhi()
        prod_label = next((p["label"] for p in prods if p["id"] == product), product.upper())

        frames = []
        meta_remota = {}
        try:
            frames, meta_remota = consultar_secuencia_senamhi(effective_id)
            if frames:
                print(f"[SATÉLITE SENAMHI] OK {prod_label} {area} {banda_efectiva} (id={effective_id}, {len(frames)} frames)")
        except Exception as e:
            print(f"[SATÉLITE SENAMHI] Error consultando {product}/{area}/{banda_efectiva} (id={effective_id}): {e}")

        bbox = SAT_AREA_BBOX.get(area)
        if frames:
            resultado = {
                "es_senamhi_nativo": True,
                "origen": f"SENAMHI — {prod_label} ({area})",
                "product": product,
                "product_label": prod_label,
                "area": area,
                "image_id": effective_id,
                "banda": banda_efectiva,
                "banda_label": banda_label,
                "frecuencia": meta_remota.get("frequency") or "10min",
                "guia_pdf": meta_remota.get("guide"),
                "bbox": bbox,
                "total": len(frames),
                "frames": frames,
            }
        elif product == "goes19" and banda_efectiva == "C13":
            frames_respaldo = obtener_respaldo_noaa_c13()
            resultado = {
                "es_senamhi_nativo": False,
                "origen": "NOAA Respaldo Temporal (GOES-19 Canal 13)",
                "product": product,
                "product_label": prod_label,
                "area": "NSA",
                "image_id": effective_id,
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
                "origen": f"SENAMHI — {prod_label} ({area})",
                "product": product,
                "product_label": prod_label,
                "area": area,
                "image_id": effective_id,
                "banda": banda_efectiva,
                "banda_label": banda_label,
                "frecuencia": "10min",
                "guia_pdf": None,
                "bbox": bbox,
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
