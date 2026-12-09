// ==========================================================
// MAPA OPENSTREETMAP + 62 ESTACIONES METEOROLÓGICAS DE PUNO + GRÁFICAS
// ==========================================================
let ultimaSerie = null;
let ultimoNombreGrafica = null;
let punoGeoLayer = null;

const map = L.map('map', { zoomControl: true }).fitBounds([[-17.35, -71.15], [-13.20, -68.65]]);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18
}).addTo(map);

const markersLayer = L.layerGroup().addTo(map);
const markersByCod = {};
let todasEstaciones = [];
let filtroActual = 'ALL';
let textoBusqueda = '';
let codigoActivo = null;
let datosEstacionActual = null;
let fuenteDatosActiva = 'senamhi'; // 'senamhi' (por defecto 100% oficial) | 'open_meteo'
let tempChartInstance = null;
let precipChartInstance = null;

async function cargarContornoPuno() {
    try {
        const res = await fetch('/api/puno-geojson');
        const geojson = await res.json();
        const dark = document.documentElement.getAttribute('data-theme') === 'dark';

        punoGeoLayer = L.geoJSON(geojson, {
            style: {
                color: dark ? '#2dd4bf' : '#0d6e6e',
                weight: 2.4,
                fillColor: dark ? '#14b8a6' : '#0d6e6e',
                fillOpacity: dark ? 0.16 : 0.14
            }
        }).addTo(map);

        punoGeoLayer.bringToBack();
        map.fitBounds(punoGeoLayer.getBounds(), { padding: [12, 12] });
    } catch (err) {
        console.error('Error cargando contorno de Puno:', err);
    }
}

function colorBaseEstacion(est) {
    return est.estado === 'AUTOMATICA' ? '#0284c7' : '#0d6e6e';
}

function estilizarMarcadores(codActivo) {
    Object.entries(markersByCod).forEach(([cod, item]) => {
        const activo = cod === codActivo;
        item.marker.setStyle({
            radius: activo ? 9 : 6,
            fillColor: activo ? '#dc2626' : colorBaseEstacion(item.est),
            color: '#ffffff',
            weight: activo ? 2.5 : 1.5,
            fillOpacity: activo ? 1 : 0.9
        });
        if (activo) item.marker.bringToFront();
    });
}

function calcularCoordsVisibles(lista) {
    const ocupadas = [];
    return lista.map(est => {
        let latV = est.lat;
        let lonV = est.lon;
        const cercanas = ocupadas.filter(p => Math.hypot(p.lat - latV, p.lon - lonV) < 0.0025);
        if (cercanas.length > 0) {
            const angulo = (cercanas.length * Math.PI) / 3;
            latV += Math.sin(angulo) * 0.0042;
            lonV += Math.cos(angulo) * 0.0042;
        }
        ocupadas.push({ lat: latV, lon: lonV });
        return { ...est, latV, lonV };
    });
}

function renderizarEstacionesFiltradas() {
    const q = textoBusqueda.trim().toLowerCase();
    const filtradas = todasEstaciones.filter(est => {
        if (filtroActual === 'AUT' && est.estado !== 'AUTOMATICA') return false;
        if (filtroActual === 'REAL' && est.estado !== 'REAL') return false;
        if (filtroActual === 'DIF' && est.estado !== 'DIFERIDO') return false;
        if (q && !est.nombre.toLowerCase().includes(q) && !est.cod.toLowerCase().includes(q)) {
            return false;
        }
        return true;
    });

    document.getElementById('station-count').textContent = filtradas.length;

    const select = document.getElementById('station-select');
    select.innerHTML = '';
    markersLayer.clearLayers();
    Object.keys(markersByCod).forEach(k => delete markersByCod[k]);

    const conCoords = calcularCoordsVisibles(filtradas);

    conCoords.forEach(est => {
        const opt = document.createElement('option');
        opt.value = est.cod;
        opt.textContent = `${est.nombre} [${est.cate} - ${est.estado}]`;
        select.appendChild(opt);

        const marker = L.circleMarker([est.latV, est.lonV], {
            radius: 6,
            fillColor: colorBaseEstacion(est),
            color: '#ffffff',
            weight: 1.5,
            fillOpacity: 0.9
        }).addTo(markersLayer);

        marker.bindTooltip(
            `<b>${est.nombre}</b> (${est.cod})<br>${est.cate} • ${est.estado}`,
            { direction: 'top', offset: [0, -6] }
        );

        marker.on('click', () => seleccionarEstacion(est));
        markersByCod[est.cod] = { marker, est };
    });

    if (codigoActivo && markersByCod[codigoActivo]) {
        select.value = codigoActivo;
        estilizarMarcadores(codigoActivo);
    } else if (conCoords.length > 0) {
        const punoDefault = conCoords.find(e => e.cod === '472DD33A') || conCoords[0];
        seleccionarEstacion(punoDefault);
        if (q) {
            map.flyTo([punoDefault.lat, punoDefault.lon], 10, { duration: 0.5 });
        }
    }
}

function filtrarEstaciones(tipo) {
    filtroActual = tipo;
    ['ALL', 'AUT', 'REAL', 'DIF'].forEach(f => {
        document.getElementById(`flt-${f}`).classList.toggle('active', f === tipo);
    });
    renderizarEstacionesFiltradas();
}

function buscarEstacionTexto(texto) {
    textoBusqueda = texto;
    renderizarEstacionesFiltradas();
}

function formatearValor(val, sufijo = '') {
    if (val === null || val === undefined || Number.isNaN(val)) return '--';
    return `${val}${sufijo}`;
}

function actualizarGraficas(nombreEstacion, serie) {
    ultimoNombreGrafica = nombreEstacion;
    ultimaSerie = serie;
    document.getElementById('chart-station-title').textContent = nombreEstacion;

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : '#eef2f6';
    const barColor = dark ? 'rgba(45, 212, 191, 0.78)' : 'rgba(13, 110, 110, 0.8)';

    const ctxTemp = document.getElementById('tempChart').getContext('2d');
    const ctxPrecip = document.getElementById('precipChart').getContext('2d');

    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    tempChartInstance = new Chart(ctxTemp, {
        type: 'line',
        data: {
            labels: serie.fechas,
            datasets: [
                {
                    label: 'Tmáx (°C)',
                    data: serie.tmax,
                    borderColor: dark ? '#f87171' : '#dc2626',
                    backgroundColor: dark ? '#f87171' : '#dc2626',
                    borderWidth: 2.3,
                    pointRadius: 3,
                    pointHoverRadius: 5,
                    tension: 0.22,
                    spanGaps: true,
                    fill: false
                },
                {
                    label: 'Tmín (°C)',
                    data: serie.tmin,
                    borderColor: dark ? '#38bdf8' : '#0284c7',
                    backgroundColor: dark ? '#38bdf8' : '#0284c7',
                    borderWidth: 2.3,
                    pointRadius: 3,
                    pointHoverRadius: 5,
                    tension: 0.22,
                    spanGaps: true,
                    fill: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: { color: textColor, boxWidth: 10, font: { size: 11 } }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { size: 9.5 }, autoSkip: true, maxTicksLimit: 10, maxRotation: 45, minRotation: 0 }
                },
                y: {
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10 }, callback: v => `${v}°` }
                }
            }
        }
    });

    precipChartInstance = new Chart(ctxPrecip, {
        type: 'bar',
        data: {
            labels: serie.fechas,
            datasets: [{
                label: 'Precipitación (mm)',
                data: serie.precip,
                backgroundColor: barColor,
                hoverBackgroundColor: dark ? '#2dd4bf' : '#0d6e6e',
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: { color: textColor, boxWidth: 10, font: { size: 11 } }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { size: 9.5 }, autoSkip: true, maxTicksLimit: 10, maxRotation: 45, minRotation: 0 }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10 }, callback: v => `${v} mm` }
                }
            }
        }
    });
}

function renderizarVistaFuenteEstacion() {
    if (!datosEstacionActual) return;
    const d = datosEstacionActual;
    const vista = fuenteDatosActiva === 'open_meteo' ? d.open_meteo : d.senamhi;
    if (!vista) return;

    document.getElementById('btn-src-senamhi').classList.toggle('active', fuenteDatosActiva === 'senamhi');
    document.getElementById('btn-src-openmeteo').classList.toggle('active', fuenteDatosActiva === 'open_meteo');

    const act = vista.actual || {};
    document.getElementById('station-source').textContent = vista.fuente || '--';
    document.getElementById('station-updated').textContent = `Últ. dato: ${vista.ultima_actualizacion || '--'}`;

    document.getElementById('kpi-temp').textContent = formatearValor(act.temp, ' °C');
    document.getElementById('kpi-tmax').textContent = formatearValor(act.tmax, '°');
    document.getElementById('kpi-tmin').textContent = formatearValor(act.tmin, '°');
    document.getElementById('kpi-hr').textContent = formatearValor(act.hr, ' %');
    document.getElementById('kpi-wind').textContent = formatearValor(act.viento_vel, ' m/s');
    document.getElementById('kpi-precip').textContent = formatearValor(act.precip, ' mm');
    document.getElementById('kpi-presion').textContent = formatearValor(act.presion, ' hPa');

    const dirTxt = act.viento_dir !== null && act.viento_dir !== undefined
        ? `${act.viento_cardinal || '--'} (${Math.round(act.viento_dir)}°)`
        : '--';
    document.getElementById('kpi-wind-dir').textContent = dirTxt;

    const arrow = document.getElementById('kpi-wind-arrow');
    if (act.viento_dir !== null && act.viento_dir !== undefined) {
        arrow.style.transform = `rotate(${act.viento_dir - 90}deg)`;
    } else {
        arrow.style.transform = 'rotate(0deg)';
    }

    const rangeBadge = document.getElementById('chart-range-badge');
    if (fuenteDatosActiva === 'senamhi' && vista.es_historico_diferido) {
        rangeBadge.textContent = `📅 Últ. periodo SENAMHI: ${vista.rango_fechas}`;
        rangeBadge.classList.add('diferido');
    } else {
        rangeBadge.textContent = vista.rango_fechas || '--';
        rangeBadge.classList.remove('diferido');
    }

    const emptyBox = document.getElementById('charts-empty-msg');
    const serie = vista.serie || { fechas: [], tmax: [], tmin: [], precip: [] };
    if (!vista.disponible || !serie.fechas || serie.fechas.length === 0) {
        emptyBox.style.display = 'flex';
        document.getElementById('charts-empty-text').textContent =
            vista.mensaje || 'Sin datos disponibles en esta fuente para la estación seleccionada.';
        emptyBox.querySelector('button').style.display = fuenteDatosActiva === 'senamhi' ? 'inline-block' : 'none';
        document.getElementById('chart-station-title').textContent = `${d.nombre} (${d.cod_old || d.cod})`;
        if (tempChartInstance) { tempChartInstance.destroy(); tempChartInstance = null; }
        if (precipChartInstance) { precipChartInstance.destroy(); precipChartInstance = null; }
    } else {
        emptyBox.style.display = 'none';
        const etiquetaCod = fuenteDatosActiva === 'senamhi' ? (d.cod_old || d.cod) : d.cod;
        actualizarGraficas(`${d.nombre} (${etiquetaCod})`, serie);
    }
}

function cambiarFuenteDatosEstacion(nuevaFuente) {
    fuenteDatosActiva = nuevaFuente === 'open_meteo' ? 'open_meteo' : 'senamhi';
    renderizarVistaFuenteEstacion();
}

async function seleccionarEstacion(est, forzar = false) {
    codigoActivo = est.cod;
    estilizarMarcadores(est.cod);
    document.getElementById('station-select').value = est.cod;
    document.getElementById('selected-station-name').textContent = `${est.nombre}`;
    document.getElementById('station-code-badge').textContent = `${est.cod} • ${est.cate}`;
    document.getElementById('loading-station').style.display = 'inline';

    try {
        const url = `/api/estacion/${encodeURIComponent(est.cod)}${forzar ? '?refresh=1' : ''}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data.error) return;

        datosEstacionActual = data;
        const codTexto = data.cod_old && data.cod_old !== data.cod
            ? `${data.cod} / ${data.cod_old} • ${data.cate}`
            : `${data.cod} • ${data.cate}`;
        document.getElementById('station-code-badge').textContent = codTexto;

        renderizarVistaFuenteEstacion();
    } catch (err) {
        console.error('Error cargando estación:', err);
    } finally {
        document.getElementById('loading-station').style.display = 'none';
    }
}

function seleccionarPorCodigo(cod) {
    const est = todasEstaciones.find(e => e.cod === cod);
    if (est) {
        map.flyTo([est.lat, est.lon], 10, { duration: 0.6 });
        seleccionarEstacion(est);
    }
}

async function cargarEstaciones() {
    try {
        const res = await fetch('/api/estaciones');
        todasEstaciones = await res.json();
        renderizarEstacionesFiltradas();
    } catch (err) {
        console.error('Error cargando estaciones:', err);
    }
}
