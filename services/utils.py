from datetime import datetime
import re
import unicodedata

import pandas as pd

from services.config import PERU_TZ


def ahora_peru():
    return datetime.now(PERU_TZ).replace(tzinfo=None)


def normalizar_texto(texto):
    if not texto:
        return ""
    texto = unicodedata.normalize("NFKD", str(texto))
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", texto).strip().upper()


def a_float(valor):
    if valor is None or pd.isna(valor):
        return None
    s = str(valor).strip().upper().replace(",", ".")
    if s in ("", "S/D", "-", "--", "NAN", "NONE", "NULL"):
        return None
    if s == "T":
        return 0.0
    try:
        num = float(s)
        return None if pd.isna(num) else round(num, 2)
    except ValueError:
        return None


def grados_a_cardinal(grados):
    if grados is None:
        return "--"
    direcciones = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"]
    idx = int((grados + 22.5) // 45) % 8
    return direcciones[idx]


def parsear_fecha_senamhi(texto):
    s = str(texto).strip()
    if not s or len(s) < 8:
        return None
    if "/" not in s and "-" not in s:
        return None
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s[:10], fmt)
        except ValueError:
            continue
    return None


def parsear_fecha_hora_senamhi(fecha_txt, hora_txt):
    f = str(fecha_txt).strip()
    h = str(hora_txt).strip()
    if not f or ("/" not in f and "-" not in f):
        return None
    s = f"{f} {h}"
    for fmt in (
        "%Y/%m/%d %H:%M",
        "%Y-%m-%d %H:%M",
        "%d/%m/%Y %H:%M",
        "%Y/%m/%d %H:%M:%S",
        "%Y-%m-%d %H:%M:%S",
    ):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None
