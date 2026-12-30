from flask import Flask, Response, jsonify, render_template, request
import urllib3

from services.atmosphere import (
    obtener_avisos_puno,
    obtener_detalle_radiosonda,
    obtener_estaciones_radiosonda,
    obtener_lanzamientos_radiosonda,
    obtener_uv_puno,
)
from services.config import ESTACIONES_PUNO, SAT_AREA_BBOX
from services.geojson import obtener_peru_geojson, obtener_puno_geojson
from services.reportes import obtener_datos_reporte_lluvia, obtener_monitoreo_hidro_phisis
from services.satellite import (
    obtener_areas_senamhi,
    obtener_catalogo_bandas_senamhi,
    obtener_imagen_satelite_proxy,
    obtener_productos_senamhi,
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


@app.route("/api/satelite/productos")
def api_satelite_productos():
    forzar = request.args.get("refresh") == "1"
    return jsonify({"productos": obtener_productos_senamhi(forzar=forzar)})


@app.route("/api/satelite/areas")
def api_satelite_areas():
    product = request.args.get("product", "goes19").strip() or "goes19"
    forzar = request.args.get("refresh") == "1"
    return jsonify({
        "product": product,
        "areas": obtener_areas_senamhi(product=product, forzar=forzar),
    })


@app.route("/api/satelite/bandas")
def api_satelite_bandas():
    product = request.args.get("product", "goes19").strip() or "goes19"
    area = request.args.get("area", "Per").strip() or "Per"
    forzar = request.args.get("refresh") == "1"
    cat = obtener_catalogo_bandas_senamhi(product=product, area=area, forzar=forzar)
    return jsonify({
        "product": product,
        "area": area,
        "grupos": cat["grupos"],
    })


@app.route("/api/satelite")
def api_satelite():
    forzar = request.args.get("refresh") == "1"
    product = request.args.get("product", "goes19").strip() or "goes19"
    area = request.args.get("area", "Per").strip() or "Per"
    image_id = request.args.get("id", "").strip() or None
    banda = request.args.get("banda", "C13").strip() or "C13"
    return jsonify(
        obtener_stream_satelite(
            product=product,
            area=area,
            image_id=image_id,
            banda=banda,
            forzar=forzar,
        )
    )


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
    desde = request.args.get("desde", "").strip() or None
    hasta = request.args.get("hasta", "").strip() or None
    payload, status_code = obtener_detalle_estacion(
        est,
        forzar=forzar,
        fecha_inicio_str=desde,
        fecha_fin_str=hasta,
    )
    return jsonify(payload), status_code


@app.route("/api/radiosonda/estaciones")
def api_radiosonda_estaciones():
    forzar = request.args.get("refresh") == "1"
    return jsonify({"estaciones": obtener_estaciones_radiosonda(forzar=forzar)})


@app.route("/api/radiosonda/lanzamientos")
def api_radiosonda_lanzamientos():
    station_id = request.args.get("station_id", "1").strip() or "1"
    forzar = request.args.get("refresh") == "1"
    return jsonify({
        "station_id": station_id,
        "lanzamientos": obtener_lanzamientos_radiosonda(station_id=station_id, forzar=forzar),
    })


@app.route("/api/radiosonda/perfil")
def api_radiosonda_perfil():
    sounding_id = request.args.get("sounding_id", "").strip()
    phase = request.args.get("phase", "auto").strip() or "auto"
    forzar = request.args.get("refresh") == "1"
    payload, status_code = obtener_detalle_radiosonda(sounding_id=sounding_id, phase=phase, forzar=forzar)
    return jsonify(payload), status_code


@app.route("/api/uv/puno")
def api_uv_puno():
    forzar = request.args.get("refresh") == "1"
    payload, status_code = obtener_uv_puno(forzar=forzar)
    return jsonify(payload), status_code


@app.route("/api/avisos/puno")
def api_avisos_puno():
    forzar = request.args.get("refresh") == "1"
    payload, status_code = obtener_avisos_puno(forzar=forzar)
    return jsonify(payload), status_code


@app.route("/api/reportes/lluvia-puno")
def api_reportes_lluvia_puno():
    dia1 = request.args.get("dia1", "").strip() or None
    dia2 = request.args.get("dia2", "").strip() or None
    tipo = request.args.get("tipo", "ambos").strip() or "ambos"
    forzar = request.args.get("refresh") == "1"
    payload, status_code = obtener_datos_reporte_lluvia(
        dia1_str=dia1,
        dia2_str=dia2,
        tipo=tipo,
        forzar=forzar,
    )
    return jsonify(payload), status_code


@app.route("/api/reportes/hidro/<cod>")
def api_reportes_hidro(cod):
    fecha = request.args.get("fecha", "").strip() or None
    hora = request.args.get("hora", "").strip() or None
    forzar = request.args.get("refresh") == "1"
    payload, status_code = obtener_monitoreo_hidro_phisis(
        cod,
        fecha_str=fecha,
        hora_str=hora,
        forzar=forzar,
    )
    return jsonify(payload), status_code


if __name__ == "__main__":
    app.run(debug=True, port=5000)
