# Monitoreo Meteorológico en Tiempo Real — Región Puno

Aplicación web desarrollada en **Python (Flask)** para el monitoreo meteorológico de la región Puno con:

- **Satélite GOES-19 multibanda (SENAMHI)** con delimitación regional de Perú/Puno, zoom interactivo y exportación a GIF.
- **Mapa interactivo (Leaflet / OpenStreetMap)** con las 62 estaciones meteorológicas de Puno.
- **Indicadores y gráficas (Chart.js)** con fuente oficial **SENAMHI** y vista alternativa **Open-Meteo**.

## Ejecución local

```bash
pip install -r requirements.txt
python app.py
```

## Despliegue en Render

- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 8 --timeout 120 app:app`
