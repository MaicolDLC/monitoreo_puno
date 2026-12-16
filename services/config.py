import os
from datetime import timedelta, timezone

PERU_TZ = timezone(timedelta(hours=-5))
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERU_GEOJSON_LOCAL = os.path.join(BASE_DIR, "static", "data", "peru_departamentos.geojson")

SENAMHI_SAT_API = "https://servicios.senamhi.gob.pe/api/meteorology/satellites"
OBSERVATORIO_SAT_URL = "https://observatorio.senamhi.gob.pe/investigadores/tiempo/satelite"

# Extensión geográfica exacta [lon_min, lat_min, lon_max, lat_max] de los sectores GOES-19 de SENAMHI
SAT_AREA_BBOX = {
    "Per": [-89.0, -19.0, -60.0, 3.0],
    "SPe": [-77.0, -18.5, -68.0, -12.5],
    "CPe": [-79.5, -14.5, -70.5, -8.5],
    "NPe": [-83.0, -9.5, -69.5, 0.5],
}

# IDs oficiales de respaldo para acceso directo inmediato en SENAMHI (product=goes19)
FALLBACK_BAND_IDS = {
    "Per": {
        "C13": 342,
        "C13CP-FLASH10m": 445,
        "C02": 332,
        "C01": 331,
        "C07": 337,
        "C08": 338,
        "C09": 339,
        "C10": 340,
        "C14": 343,
        "C05": 335,
        "C04": 334,
        "C03": 333,
        "C06": 336,
        "C12": 341,
        "TCL": 347,
        "DLC": 348,
        "SNW": 349,
        "AMP": 352,
        "DTM": 353,
        "NMP": 354,
        "AMS": 359,
        "SVS": 366,
        "CNV": 365,
        "CLP": 362,
        "DWV": 360,
        "SWV": 361,
        "FRD": 355,
        "VCA": 357,
        "SNDWCH": 346,
        "TRISD": 538,
        "OVRSH": 539,
        "LOWCL": 540,
        "FDN10m": 499,
        "FOC10m": 500,
    },
    "SPe": {
        "C13": 102,
        "C13CP-FLASH10m": 469,
        "C02": 92,
        "C01": 91,
        "C07": 97,
        "C08": 98,
        "C09": 99,
        "C10": 100,
        "C14": 103,
        "C05": 95,
        "C04": 94,
        "C03": 93,
        "C06": 96,
        "C12": 101,
        "TCL": 107,
        "DLC": 108,
        "SNW": 109,
        "AMP": 112,
        "DTM": 113,
        "NMP": 114,
        "AMS": 119,
        "SVS": 126,
        "CNV": 125,
        "CLP": 122,
        "DWV": 120,
        "SWV": 121,
        "FRD": 115,
        "VCA": 117,
        "SNDWCH": 106,
        "TRISD": 550,
        "OVRSH": 551,
        "LOWCL": 552,
        "FDN10m": 519,
        "FOC10m": 520,
    },
}

# Etiquetas descriptivas amigables para el selector de bandas GOES-19
BAND_DESCRIPTIONS = {
    "C13": "Canal 13 [10.33 µm] — Infrarrojo Banda Limpia (Temp. de brillo)",
    "C13CP-FLASH10m": "Canal 13 IR + Descargas Eléctricas GLM (10 min)",
    "C02": "Canal 02 [0.64 µm] — Visible (Rojo)",
    "C01": "Canal 01 [0.47 µm] — Visible (Azul)",
    "C03": "Canal 03 [0.86 µm] — NIR (Vegetación)",
    "C04": "Canal 04 [1.37 µm] — NIR (Cirrus)",
    "C05": "Canal 05 [1.61 µm] — NIR (Nieve / Hielo)",
    "C06": "Canal 06 [2.24 µm] — NIR (Tamaño de Partículas)",
    "C07": "Canal 07 [3.90 µm] — Infrarrojo de Onda Corta",
    "C08": "Canal 08 [6.19 µm] — Vapor de Agua (Nivel Alto)",
    "C09": "Canal 09 [6.93 µm] — Vapor de Agua (Nivel Medio)",
    "C10": "Canal 10 [7.34 µm] — Vapor de Agua (Nivel Bajo)",
    "C12": "Canal 12 [9.61 µm] — Ozono",
    "C14": "Canal 14 [11.2 µm] — Infrarrojo Onda Larga",
    "TCL": "RGB Color Verdadero (True Color)",
    "DLC": "RGB Día Tierra Nube",
    "SNW": "RGB Identificación de Nieve (SENAMHI)",
    "SN2": "RGB Identificación de Nieve (CIRA)",
    "AMP": "RGB Microfísica Avanzada",
    "DTM": "RGB Microfísica (Día)",
    "NMP": "RGB Microfísica (Noche)",
    "AMS": "RGB Masas de Aire",
    "SVS": "RGB Tormentas Severas",
    "CNV": "RGB Convección de Día",
    "DCC": "RGB Convección de Nube Diurna",
    "CLP": "RGB Fase de Nube",
    "CPD": "RGB Distinción Fase de Nube Diurna",
    "DWV": "RGB Vapor de Agua Diferencial",
    "SWV": "RGB Vapor de Agua Simple",
    "FRD": "RGB Temperatura de Fuego",
    "VCA": "RGB Ceniza Volcánica",
    "DST": "RGB Identificación de Polvo",
    "SO2": "RGB Dióxido de Azufre (SO₂)",
    "SNDWCH": "Compuesta Sándwich [0.64 + 10.3 µm]",
    "TRISD": "Compuesta Diferencia Tri-espectral",
    "OVRSH": "Compuesta Topes Penetrantes (Overshooting)",
    "LOWCL": "Compuesta Nubes Bajas / Niebla",
    "FDN10m": "Rayos GLM — Densidad de Flash (10 min)",
    "FOC10m": "Rayos GLM — Ocurrencia de Flash (10 min)",
    "FDN05m": "Rayos GLM — Densidad de Flash (5 min)",
    "FDN24h": "Rayos GLM — Densidad de Flash (24 h)",
}

# Códigos con productos horarios/diarios que suelen venir vacíos en tiempo real
CODIGOS_SAT_EXCLUIDOS = {"RRQPE", "NDVCP", "TPWCP", "TMICP", "HELCP", "AODCP"}

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/125.0.0.0 Safari/537.36"
    )
}

SENAMHI_MAPA_HEADERS = {
    **HEADERS,
    "Referer": "https://www.senamhi.gob.pe/mapas/mapa-estaciones-2/",
    "Origin": "https://www.senamhi.gob.pe",
}

OBSERVATORIO_HEADERS = {
    **HEADERS,
    "Referer": "https://observatorio.senamhi.gob.pe/",
    "Origin": "https://observatorio.senamhi.gob.pe",
    "Accept": "application/json, text/plain, */*",
}

# ==========================================================
# CATÁLOGO OFICIAL DE 62 ESTACIONES METEOROLÓGICAS DE PUNO
# (Excluyendo estaciones hidrológicas)
# ==========================================================
ESTACIONES_PUNO = [
    {"cod": "114050", "nombre": "Ananea", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.6763, "lon": -69.5339},
    {"cod": "115166", "nombre": "Arapa", "tipo": "Meteorológica", "cate": "EMA", "estado": "DIFERIDO", "lat": -15.17857, "lon": -70.10904},
    {"cod": "115035", "nombre": "Arapa", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.17857, "lon": -70.10904},
    {"cod": "114038", "nombre": "Ayaviri", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.8688, "lon": -70.5916},
    {"cod": "4721AAE4", "nombre": "Aymaña", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -13.87279, "lon": -70.66759},
    {"cod": "114041", "nombre": "Azangaro", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.9172, "lon": -70.19046},
    {"cod": "115033", "nombre": "Cabanillas", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.63911, "lon": -70.34661},
    {"cod": "115156", "nombre": "Cabanillas", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.63909, "lon": -70.34661},
    {"cod": "116075", "nombre": "Callacame", "tipo": "Meteorológica", "cate": "PLU", "estado": "DIFERIDO", "lat": -16.57225, "lon": -69.31697},
    {"cod": "115152", "nombre": "Camacani", "tipo": "Meteorológica", "cate": "EAMA", "estado": "AUTOMATICA", "lat": -15.94981, "lon": -69.85875},
    {"cod": "100021", "nombre": "Capachica", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.61344, "lon": -69.84222},
    {"cod": "117041", "nombre": "Capazo", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -17.1827, "lon": -69.7391},
    {"cod": "114035", "nombre": "Chuquibambilla", "tipo": "Meteorológica", "cate": "CP", "estado": "DIFERIDO", "lat": -14.7879, "lon": -70.7285},
    {"cod": "115053", "nombre": "Cojata", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -15.0118, "lon": -69.3612},
    {"cod": "114058", "nombre": "Crucero", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.36419, "lon": -70.02592},
    {"cod": "47E3903C", "nombre": "Crucero Alto", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.76448, "lon": -70.911},
    {"cod": "115044", "nombre": "Crucero Alto", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.7643, "lon": -70.9113},
    {"cod": "114096", "nombre": "Cuyo Cuyo", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -14.4888, "lon": -69.55},
    {"cod": "116060", "nombre": "Desaguadero", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -16.56327, "lon": -69.03682},
    {"cod": "115037", "nombre": "Huancane", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.20687, "lon": -69.7583},
    {"cod": "115038", "nombre": "Huaraya Moho", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.3881, "lon": -69.4842},
    {"cod": "472E112A", "nombre": "Ilave", "tipo": "Meteorológica", "cate": "EHMA", "estado": "AUTOMATICA", "lat": -16.08825, "lon": -69.62592},
    {"cod": "116027", "nombre": "Ilave", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -16.05994, "lon": -69.64039},
    {"cod": "115153", "nombre": "Illpa", "tipo": "Meteorológica", "cate": "EAMA", "estado": "AUTOMATICA", "lat": -15.6821, "lon": -70.07606},
    {"cod": "472E4156", "nombre": "Illpa", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.68726, "lon": -70.07988},
    {"cod": "100065", "nombre": "Isla Soto", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -15.56221, "lon": -69.48898},
    {"cod": "116009", "nombre": "Isla Suana", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -16.3299, "lon": -68.85034},
    {"cod": "115049", "nombre": "Isla Taquile", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.77019, "lon": -69.69107},
    {"cod": "116061", "nombre": "Juli", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -16.20378, "lon": -69.45992},
    {"cod": "115138", "nombre": "Juliaca", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -15.4441, "lon": -70.2078},
    {"cod": "472CF72C", "nombre": "Juliaca", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.47106, "lon": -70.17122},
    {"cod": "100081", "nombre": "Lampa", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.36109, "lon": -70.37415},
    {"cod": "115157", "nombre": "Lampa", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.36296, "lon": -70.37343},
    {"cod": "116033", "nombre": "Laraqueri", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -16.13599, "lon": -70.04587},
    {"cod": "472CB426", "nombre": "Laraqueri", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -16.13592, "lon": -70.04589},
    {"cod": "114049", "nombre": "Limbani", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -14.1397, "lon": -69.687},
    {"cod": "114034", "nombre": "Llally", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.95286, "lon": -70.88052},
    {"cod": "100088", "nombre": "Los Uros", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.82039, "lon": -69.97413},
    {"cod": "114138", "nombre": "Macusani", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -14.06675, "lon": -70.42206},
    {"cod": "114039", "nombre": "Macusani", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.06674, "lon": -70.42205},
    {"cod": "116026", "nombre": "Mazo Cruz", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -16.73888, "lon": -69.71544},
    {"cod": "115051", "nombre": "Mañazo", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.79944, "lon": -70.33949},
    {"cod": "114042", "nombre": "Muñani", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.76694, "lon": -69.95181},
    {"cod": "472E37C6", "nombre": "Palca", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.2359, "lon": -70.59313},
    {"cod": "472DE6A0", "nombre": "Pampahuta", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.48369, "lon": -70.67599},
    {"cod": "115027", "nombre": "Pampahuta", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.4837, "lon": -70.676},
    {"cod": "116029", "nombre": "Pizacoma", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -16.9043, "lon": -69.3695},
    {"cod": "114040", "nombre": "Progreso", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -14.6717, "lon": -70.3678},
    {"cod": "115046", "nombre": "Pucara", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.04567, "lon": -70.36663},
    {"cod": "472DD33A", "nombre": "Puno", "tipo": "Meteorológica", "cate": "EMA", "estado": "AUTOMATICA", "lat": -15.82625, "lon": -70.01208},
    {"cod": "100110", "nombre": "Puno", "tipo": "Meteorológica", "cate": "CP", "estado": "REAL", "lat": -15.82625, "lon": -70.01208},
    {"cod": "114093", "nombre": "Putina", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -14.921, "lon": -69.8757},
    {"cod": "270200", "nombre": "Ramis", "tipo": "Meteorológica", "cate": "PLU", "estado": "DIFERIDO", "lat": -15.2558, "lon": -69.8739},
    {"cod": "115052", "nombre": "Rincon De La Cruz", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -15.99017, "lon": -69.80961},
    {"cod": "115154", "nombre": "Rincon De La Cruz", "tipo": "Meteorológica", "cate": "EAMA", "estado": "AUTOMATICA", "lat": -15.99019, "lon": -69.80958},
    {"cod": "113119", "nombre": "San Gaban", "tipo": "Meteorológica", "cate": "CO", "estado": "REAL", "lat": -13.4609, "lon": -70.41},
    {"cod": "115140", "nombre": "Santa Lucia", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -15.6941, "lon": -70.5993},
    {"cod": "114047", "nombre": "Santa Rosa", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -14.6178, "lon": -70.79278},
    {"cod": "116030", "nombre": "Tahuaco - Yunguyo", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -16.30783, "lon": -69.07472},
    {"cod": "114043", "nombre": "Tambopata", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -14.22529, "lon": -69.16178},
    {"cod": "115047", "nombre": "Taraco", "tipo": "Meteorológica", "cate": "CO", "estado": "DIFERIDO", "lat": -15.31167, "lon": -69.97247},
    {"cod": "4721B992", "nombre": "Upina", "tipo": "Meteorológica", "cate": "EAMA", "estado": "AUTOMATICA", "lat": -13.88492, "lon": -70.08281},
    # Estaciones Hidrológicas oficiales de Puno (19)
    {"cod": "270001", "nombre": "Desaguadero", "tipo": "Hidrológica", "ico": "H", "cate": "EHA", "estado": "AUTOMATICA", "lat": -16.56364, "lon": -69.03667},
    {"cod": "47256412", "nombre": "Enafer", "tipo": "Hidrológica", "ico": "H", "cate": "EHA", "estado": "AUTOMATICA", "lat": -15.83647, "lon": -70.016},
    {"cod": "210405", "nombre": "Lampa", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "REAL", "lat": -15.4437, "lon": -70.2092},
    {"cod": "260501", "nombre": "Limbani", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "DIFERIDO", "lat": -14.1481, "lon": -69.6902},
    {"cod": "270500", "nombre": "Muelle Lago", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "DIFERIDO", "lat": -15.83361, "lon": -70.01694},
    {"cod": "210102", "nombre": "Puente Azangaro", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -14.91975, "lon": -70.18936},
    {"cod": "270202", "nombre": "Puente Azangaro", "tipo": "Hidrológica", "ico": "H", "cate": "EHMA", "estado": "AUTOMATICA", "lat": -14.92139, "lon": -70.18861},
    {"cod": "210103", "nombre": "Puente Ayaviri", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "DIFERIDO", "lat": -14.89249, "lon": -70.58544},
    {"cod": "210201", "nombre": "Puente Carretera Huancane", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -15.21588, "lon": -69.79262},
    {"cod": "210101", "nombre": "Puente Carretera Ramis", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -15.2553, "lon": -69.8738},
    {"cod": "47251282", "nombre": "Puente Carretera Ramis", "tipo": "Hidrológica", "ico": "H", "cate": "EHMA", "estado": "AUTOMATICA", "lat": -15.25544, "lon": -69.87381},
    {"cod": "210301", "nombre": "Puente Ilave", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -16.0882, "lon": -69.6317},
    {"cod": "113251", "nombre": "Puente Inambari", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "DIFERIDO", "lat": -13.18638, "lon": -70.38401},
    {"cod": "270700", "nombre": "Puente Internacional Desaguadero", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -16.5638, "lon": -69.0363},
    {"cod": "210406", "nombre": "Puente Isla Cabanillas", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "DIFERIDO", "lat": -15.4718, "lon": -70.224},
    {"cod": "210407", "nombre": "Puente Unocolla Coata", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -15.45085, "lon": -70.19133},
    {"cod": "210502", "nombre": "Puente Yorohoco Callacame", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -16.57065, "lon": -69.32278},
    {"cod": "270300", "nombre": "Rio Verde", "tipo": "Hidrológica", "ico": "H", "cate": "HLG", "estado": "REAL", "lat": -15.68427, "lon": -70.60002},
    {"cod": "211705", "nombre": "Vilacota", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "DIFERIDO", "lat": -17.0786, "lon": -70.0424},
    {"cod": "270503", "nombre": "Zapatilla", "tipo": "Hidrológica", "ico": "H", "cate": "HLM", "estado": "REAL", "lat": -16.1386, "lon": -69.5787},
]

ESTACIONES_POR_COD = {e["cod"].upper(): e for e in ESTACIONES_PUNO}

PUNO_FALLBACK_GEOJSON = {
    "type": "Feature",
    "properties": {"NOMBDEP": "PUNO"},
    "geometry": {
        "type": "Polygon",
        "coordinates": [[
            [-70.38, -13.08], [-69.65, -13.15], [-68.88, -13.38], [-68.93, -14.08],
            [-69.04, -14.55], [-69.18, -15.05], [-69.15, -15.52], [-69.05, -15.88],
            [-68.85, -16.22], [-69.02, -16.58], [-69.42, -17.28], [-69.75, -17.25],
            [-70.18, -16.88], [-70.45, -16.45], [-70.68, -16.05], [-71.10, -15.75],
            [-70.98, -15.22], [-71.05, -14.72], [-70.78, -14.35], [-70.62, -13.85],
            [-70.38, -13.08],
        ]],
    },
}

# Tiempos de vida (TTL) de caché en memoria
MAPA_SENAMHI_TTL = 21600  # 6 horas
ESTACION_TTL = 300        # 5 minutos
SATELITE_TTL = 240        # 4 minutos (GOES-19 actualiza cada 10 min)
CATALOGO_SAT_TTL = 3600   # 1 hora
IMG_CACHE_TTL = 1200      # 20 minutos
IMG_CACHE_MAX = 160       # Máximo 160 imágenes en RAM
GEOJSON_TTL = 86400       # 24 horas
