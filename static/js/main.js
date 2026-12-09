// ==========================================================
// INICIALIZACIÓN Y AUTO-REFRESCO DE LA APLICACIÓN
// ==========================================================
function forzarActualizacion() {
    cargarSatelite(true);
    if (codigoActivo) {
        const est = todasEstaciones.find(e => e.cod === codigoActivo);
        if (est) seleccionarEstacion(est, true);
    }
}

aplicarTema(localStorage.getItem('puno_theme') || 'light');
actualizarReloj();
setInterval(actualizarReloj, 1000);

cargarContornoPuno();
cargarPeruGeojsonSatelite();
cargarCatalogoBandas('Per', 'C13').then(() => cargarSatelite(false));
cargarEstaciones();

setInterval(() => cargarSatelite(false), 600000);
setInterval(() => {
    if (codigoActivo) {
        const est = todasEstaciones.find(e => e.cod === codigoActivo);
        if (est) seleccionarEstacion(est, false);
    }
}, 600000);
