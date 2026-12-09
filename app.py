from flask import Flask, Response, jsonify, render_template, request
import urllib3

from services.config import ESTACIONES_PUNO, SAT_AREA_BBOX
from services.geojson import obtener_peru_geojson, obtener_puno_geojson
from services.satellite import (
    obtener_catalogo_bandas_senamhi,
    obtener_imagen_satelite_proxy,
    obtener_stream_satelite,
)
from services.stations import (
    buscar_estacion_por_identificador,
    obtener_detalle_estacion,
)

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

app = Flask(__name__)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/peru-geojson")
def api_peru_geojson():
    return jsonify(obtener_peru_geojson())


@app.route("/api/puno-geojson")
def api_puno_geojson():
    return jsonify(obtener_puno_geojson())


@app.route("/api/satelite/bandas")
def api_satelite_bandas():
    area = request.args.get("area", "Per").strip()
    forzar = request.args.get("refresh") == "1"
    cat = obtener_catalogo_bandas_senamhi(area=area, forzar=forzar)
    return jsonify({
        "area": area if area in SAT_AREA_BBOX else "Per",
        "areas_disponibles": [
            {"id": "Per", "label": "Perú Completo"},
            {"id": "SPe", "label": "Sur del Perú (Puno HD)"},
        ],
        "grupos": cat["grupos"],
    })


@app.route("/api/satelite")
def api_satelite():
    forzar = request.args.get("refresh") == "1"
    banda = request.args.get("banda", "C13").strip() or "C13"
    area = request.args.get("area", "Per").strip() or "Per"
    return jsonify(obtener_stream_satelite(banda=banda, area=area, forzar=forzar))


@app.route("/api/satelite/proxy")
def api_satelite_proxy():
    """Proxy con caché en RAM para servir las imágenes oficiales de SENAMHI sin CORS."""
    target_url = request.args.get("url", "").strip()
    if not target_url.startswith(("http://", "https://")):
        return "URL inválida", 400

    try:
        contenido, ctype = obtener_imagen_satelite_proxy(target_url)
        return Response(
            contenido,
            content_type=ctype,
            headers={"Cache-Control": "public, max-age=600"},
        )
    except Exception as e:
        return f"Error descargando imagen satelital: {e}", 502


@app.route("/api/estaciones")
def api_estaciones():
    return jsonify(ESTACIONES_PUNO)


@app.route("/api/estacion/<path:identificador>")
def api_detalle_estacion(identificador):
    est = buscar_estacion_por_identificador(identificador)
    if not est:
        return jsonify({"error": "Estación no encontrada"}), 404

    forzar = request.args.get("refresh") == "1"
    payload, status_code = obtener_detalle_estacion(est, forzar=forzar)
    return jsonify(payload), status_code


if __name__ == "__main__":
    app.run(debug=True, port=5000)
