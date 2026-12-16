// ==========================================================
// MODO OSCURO / CLARO Y RELOJ EN VIVO (HORA PERÚ)
// ==========================================================
function aplicarTema(tema) {
    document.documentElement.setAttribute('data-theme', tema);
    localStorage.setItem('puno_theme', tema);
    document.getElementById('theme-icon').textContent = tema === 'dark' ? '☀️' : '🌙';
    document.getElementById('theme-text').textContent = tema === 'dark' ? 'Claro' : 'Oscuro';

    if (punoGeoLayer) {
        punoGeoLayer.setStyle({
            color: tema === 'dark' ? '#2dd4bf' : '#0d6e6e',
            fillColor: tema === 'dark' ? '#14b8a6' : '#0d6e6e',
            weight: 2.4,
            fillOpacity: tema === 'dark' ? 0.16 : 0.14
        });
    }
    if (datosEstacionActual) {
        renderizarVistaFuenteEstacion();
    } else if (ultimaSerie && ultimoNombreGrafica) {
        actualizarGraficas(ultimoNombreGrafica, ultimaSerie);
    }
    if (typeof rsUltimoDetalle !== 'undefined' && rsUltimoDetalle && vistaPrincipalActual === 'radiosonda') {
        renderizarRadiosondaCompleta(rsUltimoDetalle);
    }
    if (typeof uvPunoUltimo !== 'undefined' && uvPunoUltimo && vistaPrincipalActual === 'uv') {
        renderizarGraficasUvPuno(uvPunoUltimo);
    }
}

function toggleTheme() {
    const actual = document.documentElement.getAttribute('data-theme') || 'light';
    aplicarTema(actual === 'dark' ? 'light' : 'dark');
}

function actualizarReloj() {
    const ahora = new Date();
    const fecha = ahora.toLocaleDateString('es-PE', {
        timeZone: 'America/Lima', day: '2-digit', month: 'short', year: 'numeric'
    });
    const hora = ahora.toLocaleTimeString('es-PE', {
        timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
    document.getElementById('current-datetime').textContent = `${fecha}, ${hora}`;
}
