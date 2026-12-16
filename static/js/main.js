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
async function inicializarSatelite() {
    await cargarCatalogoProductos('goes19');
    await cargarCatalogoAreas(satProductoActual, 'Per');
    await cargarCatalogoBandas(satProductoActual, satAreaActual, 'C13');
    await cargarSatelite(false);
}

inicializarSatelite();
cargarEstaciones();
if (typeof cargarAvisosPuno === 'function') {
    cargarAvisosPuno(false, false);
    setInterval(() => cargarAvisosPuno(true, true), 120000);
}

setInterval(() => cargarSatelite(false), 600000);
setInterval(() => {
    if (codigoActivo) {
        const est = todasEstaciones.find(e => e.cod === codigoActivo);
        if (est) seleccionarEstacion(est, false);
    }
}, 600000);
