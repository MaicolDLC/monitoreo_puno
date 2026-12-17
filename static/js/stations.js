// ==========================================================
// MAPA INTERACTIVO + 62 ESTACIONES METEOROLÓGICAS DE PUNO + GRÁFICAS
// ==========================================================
let ultimaSerie = null;
let ultimoNombreGrafica = null;
let punoGeoLayer = null;

// Capas base del mapa (Esri World Street Map por defecto, Relieve topográfico y Satélite)
const capaEsriStreet = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, METI, TomTom',
        maxZoom: 18
    }
);

const capaRelieve = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    maxZoom: 17
});

const capaSatelite = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
        maxZoom: 18
    }
);

const map = L.map('map', { zoomControl: true, layers: [capaEsriStreet] })
    .fitBounds([[-17.35, -71.15], [-13.20, -68.65]]);

// Aplicar filtro oscuro solo cuando la capa activa es Esri World Street Map
document.getElementById('map').classList.add('osm-dark-filter');

L.control.layers(
    {
        'Esri World Street Map': capaEsriStreet,
        'Relieve (Topográfico)': capaRelieve,
        'Satélite': capaSatelite
    },
    null,
    { position: 'topright', collapsed: true }
).addTo(map);

map.on('baselayerchange', e => {
    const mapEl = document.getElementById('map');
    mapEl.classList.toggle('osm-dark-filter', e.name === 'Esri World Street Map');
});

// Leyenda flotante compacta en esquina inferior izquierda del mapa
const mapLegendControl = L.control({ position: 'bottomleft' });
mapLegendControl.onAdd = () => {
    const div = L.DomUtil.create('div', 'map-legend-box');
    div.innerHTML = `
        <span class="map-legend-item"><i class="map-legend-dot" style="background:#0284c7;"></i> Automática</span>
        <span class="map-legend-item"><i class="map-legend-dot" style="background:#0d6e6e;"></i> Convencional</span>
        <span class="map-legend-item"><i class="map-legend-dot" style="background:#7c3aed;"></i> Hidrológica</span>
        <span class="map-legend-item"><i class="map-legend-dot" style="background:#dc2626;"></i> Seleccionada</span>
    `;
    return div;
};
mapLegendControl.addTo(map);

const markersLayer = L.layerGroup().addTo(map);
const markersByCod = {};
let todasEstaciones = [];
let filtroActual = 'ALL';
let textoBusqueda = '';
let codigoActivo = null;
let datosEstacionActual = null;
let fuenteDatosActiva = 'senamhi'; // 'senamhi' | 'open_meteo'
let modoGrafica = 'diario';        // 'diario' | 'horario'
let tempChartInstance = null;
let precipChartInstance = null;

// Plugin ligero de Chart.js para dibujar línea de umbral de heladas (0 °C)
const frostThresholdPlugin = {
    id: 'frostThreshold',
    beforeDatasetsDraw(chart, _args, pluginOpts) {
        if (!pluginOpts || !pluginOpts.enabled) return;
        const yScale = chart.scales.y;
        const area = chart.chartArea;
        if (!yScale || !area) return;
        if (yScale.min > 0) return;

        const ctx = chart.ctx;
        const yZero = Math.max(area.top, Math.min(area.bottom, yScale.getPixelForValue(0)));
        const dark = document.documentElement.getAttribute('data-theme') === 'dark';

        ctx.save();
        // Línea punteada en 0 °C si cae dentro del rango visible
        if (yScale.min <= 0 && yScale.max >= 0) {
            ctx.beginPath();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = dark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(2, 132, 199, 0.75)';
            ctx.lineWidth = 1.4;
            ctx.moveTo(area.left, yZero);
            ctx.lineTo(area.right, yZero);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = '700 9.5px Inter, sans-serif';
            ctx.fillStyle = dark ? '#7dd3fc' : '#0369a1';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText('❄ 0°C Helada', area.right - 4, Math.max(area.top + 11, yZero - 3));
        }
        ctx.restore();
    }
};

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
    if (est.ico === 'H' || est.tipo === 'Hidrológica') return '#7c3aed';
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
        const cercanas = ocupadas.filter(p => Math.hypot(p.lat - latV, p.lon - lonV) < 0.00025);
        if (cercanas.length > 0) {
            const angulo = (cercanas.length * Math.PI) / 3;
            latV += Math.sin(angulo) * 0.00018;
            lonV += Math.cos(angulo) * 0.00018;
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
        if (filtroActual === 'HID' && est.ico !== 'H' && est.tipo !== 'Hidrológica') return false;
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
    ['ALL', 'AUT', 'REAL', 'DIF', 'HID'].forEach(f => {
        const el = document.getElementById(`flt-${f}`);
        if (el) el.classList.toggle('active', f === tipo);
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

function obtenerDeltaDosUltimos(arr) {
    if (!Array.isArray(arr)) return null;
    const validos = arr.filter(v => v !== null && v !== undefined && !Number.isNaN(v));
    if (validos.length < 2) return null;
    return Number((validos[validos.length - 1] - validos[validos.length - 2]).toFixed(1));
}

function formatearDeltaHtml(delta) {
    if (delta === null) return '--';
    if (delta > 0) return `<span class="delta-up">▲+${delta.toFixed(1)}°</span>`;
    if (delta < 0) return `<span class="delta-down">▼${delta.toFixed(1)}°</span>`;
    return `0.0°`;
}

function actualizarAlertasYDeltaKpi(act, serie) {
    // 1. Alerta de helada en Tmáx/Tmín
    const pillTemp = document.getElementById('kpi-alert-temp');
    const boxTemp = document.getElementById('kpi-box-temp');
    pillTemp.className = 'kpi-alert-pill';
    boxTemp.classList.remove('alert-frost-box');
    if (act.tmin !== null && act.tmin !== undefined && act.tmin <= 0) {
        pillTemp.textContent = act.tmin <= -5 ? '❄ Helada sev.' : '❄ Helada';
        pillTemp.classList.add('alert-frost');
        boxTemp.classList.add('alert-frost-box');
    } else {
        pillTemp.textContent = '';
    }

    // 2. Delta respecto al día anterior
    const deltaEl = document.getElementById('kpi-temp-delta');
    const dTx = obtenerDeltaDosUltimos(serie?.tmax);
    const dTn = obtenerDeltaDosUltimos(serie?.tmin);
    if (dTx !== null || dTn !== null) {
        deltaEl.innerHTML = `${formatearDeltaHtml(dTx)} / ${formatearDeltaHtml(dTn)} <span>vs ant.</span>`;
        deltaEl.title = 'Variación de Tmáx / Tmín respecto al día anterior reportado';
    } else {
        deltaEl.textContent = 'Último reporte (°C)';
        deltaEl.title = '';
    }

    // 3. Alerta de precipitación
    const pillPrec = document.getElementById('kpi-alert-precip');
    const boxPrec = document.getElementById('kpi-box-precip');
    pillPrec.className = 'kpi-alert-pill';
    boxPrec.classList.remove('alert-rain-box');
    if (act.precip !== null && act.precip !== undefined && act.precip >= 5) {
        pillPrec.textContent = act.precip >= 15 ? '🌧 Intensa' : '🌦 Lluvia';
        pillPrec.classList.add('alert-rain');
        boxPrec.classList.add('alert-rain-box');
    } else {
        pillPrec.textContent = '';
    }

    // 4. Alerta de viento fuerte
    const pillWind = document.getElementById('kpi-alert-wind');
    const boxWind = document.getElementById('kpi-box-wind');
    pillWind.className = 'kpi-alert-pill';
    boxWind.classList.remove('alert-wind-box');
    if (act.viento_vel !== null && act.viento_vel !== undefined && act.viento_vel >= 8) {
        pillWind.textContent = '💨 Fuerte';
        pillWind.classList.add('alert-wind');
        boxWind.classList.add('alert-wind-box');
    } else {
        pillWind.textContent = '';
    }
}

const SECTORES_VIENTO = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const SECTORES_NOMBRE = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];

function gradosASectorIdx(deg) {
    const norm = ((Number(deg) % 360) + 360) % 360;
    return Math.floor((norm + 22.5) / 45) % 8;
}

function calcularEstadisticasViento(serieH) {
    if (!serieH || !Array.isArray(serieH.viento_dir)) return null;
    const dirs = serieH.viento_dir || [];
    const vels = serieH.viento_vel || [];

    const conteo = new Array(8).fill(0);
    const sumaVel = new Array(8).fill(0);
    const maxVel = new Array(8).fill(0);
    let totalConDir = 0;
    let totalConVel = 0;
    let calmas = 0;
    let sumaVelGlobal = 0;
    let maxVelGlobal = 0;

    for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        const v = vels[i];
        const hasV = v !== null && v !== undefined && !Number.isNaN(v);
        if (hasV) {
            totalConVel++;
            sumaVelGlobal += v;
            if (v > maxVelGlobal) maxVelGlobal = v;
            if (v < 0.5) calmas++;
        }
        if (d !== null && d !== undefined && !Number.isNaN(d)) {
            const idx = gradosASectorIdx(d);
            conteo[idx]++;
            totalConDir++;
            if (hasV) {
                sumaVel[idx] += v;
                if (v > maxVel[idx]) maxVel[idx] = v;
            }
        }
    }

    if (totalConDir === 0) return null;

    const frecuencias = conteo.map(c => Number(((c / totalConDir) * 100).toFixed(1)));
    const velPromSector = conteo.map((c, idx) => (c > 0 && sumaVel[idx] > 0 ? Number((sumaVel[idx] / c).toFixed(1)) : 0));
    const maxIdx = conteo.reduce((best, val, idx) => (val > conteo[best] ? idx : best), 0);

    return {
        conteo,
        frecuencias,
        velPromSector,
        maxVelSector: maxVel.map(v => Number(v.toFixed(1))),
        totalConDir,
        predominante: SECTORES_VIENTO[maxIdx],
        predominantePct: frecuencias[maxIdx],
        velPromGlobal: totalConVel > 0 ? Number((sumaVelGlobal / totalConVel).toFixed(1)) : null,
        velMaxGlobal: totalConVel > 0 ? Number(maxVelGlobal.toFixed(1)) : null,
        calmaPct: totalConVel > 0 ? Number(((calmas / totalConVel) * 100).toFixed(0)) : null
    };
}

function esRangoUnSoloDia(serie) {
    if (fechaDesdeActual && fechaHastaActual && fechaDesdeActual === fechaHastaActual) return true;
    return Boolean(serie && Array.isArray(serie.fechas) && serie.fechas.length === 1);
}

function actualizarResumenPeriodo(serie, serieHoraria, forzarHorarioUnDia = false) {
    const bar = document.getElementById('charts-summary-bar');
    const c1 = document.getElementById('sum-chip-1');
    const c2 = document.getElementById('sum-chip-2');
    const c3 = document.getElementById('sum-chip-3');
    const c4 = document.getElementById('sum-rain-chip');

    if (modoGrafica === 'viento' && serieHoraria) {
        const stats = calcularEstadisticasViento(serieHoraria);
        if (!stats) {
            bar.style.display = 'none';
            return;
        }
        c1.innerHTML = `Predominante: <b id="sum-tmax">${stats.predominante} (${stats.predominantePct}%)</b>`;
        c2.innerHTML = `Vel. máx: <b id="sum-tmin" class="temp-max">${stats.velMaxGlobal !== null ? stats.velMaxGlobal + ' m/s' : '--'}</b>`;
        c3.innerHTML = `Vel. prom: <b id="sum-precip">${stats.velPromGlobal !== null ? stats.velPromGlobal + ' m/s' : '--'}</b>`;
        c4.innerHTML = `Calma (&lt;0.5): <b id="sum-rain-days">${stats.calmaPct !== null ? stats.calmaPct + '%' : '--'}</b>`;
        bar.style.display = 'flex';
        return;
    }

    if ((modoGrafica === 'horario' || forzarHorarioUnDia) && serieHoraria && serieHoraria.etiquetas?.length) {
        const sH = forzarHorarioUnDia ? serieHoraria : recortarUltimas48h(serieHoraria);
        const temps = (sH.temp || []).filter(v => v !== null && v !== undefined);
        const precs = (sH.precip || []).filter(v => v !== null && v !== undefined);
        const hrs = (sH.hr || []).filter(v => v !== null && v !== undefined);

        const tMax = temps.length ? `${Math.max(...temps).toFixed(1)} °C` : '--';
        const tMin = temps.length ? `${Math.min(...temps).toFixed(1)} °C` : '--';
        const pSum = precs.length ? `${precs.reduce((a, b) => a + b, 0).toFixed(1)} mm` : '--';
        const hrAvg = hrs.length ? `${(hrs.reduce((a, b) => a + b, 0) / hrs.length).toFixed(0)} %` : '--';

        c1.innerHTML = `Temp. máx: <b id="sum-tmax" class="temp-max">${tMax}</b>`;
        c2.innerHTML = `Temp. mín: <b id="sum-tmin" class="temp-min">${tMin}</b>`;
        c3.innerHTML = `${forzarHorarioUnDia ? 'Acum. día' : 'Acum. 48 h'}: <b id="sum-precip">${pSum}</b>`;
        c4.innerHTML = `HR prom: <b id="sum-rain-days">${hrAvg}</b>`;
        bar.style.display = 'flex';
        return;
    }

    if (!serie || !serie.fechas || !serie.fechas.length) {
        bar.style.display = 'none';
        return;
    }

    const tmaxV = (serie.tmax || []).filter(v => v !== null && v !== undefined);
    const tminV = (serie.tmin || []).filter(v => v !== null && v !== undefined);
    const precV = (serie.precip || []).filter(v => v !== null && v !== undefined);

    const picoMax = tmaxV.length ? `${Math.max(...tmaxV).toFixed(1)} °C` : '--';
    const minAbs = tminV.length ? `${Math.min(...tminV).toFixed(1)} °C` : '--';
    const acum = precV.length ? `${precV.reduce((a, b) => a + b, 0).toFixed(1)} mm` : '--';
    const diasLluvia = precV.filter(v => v > 0.1).length;

    c1.innerHTML = `Tmáx pico: <b id="sum-tmax" class="temp-max">${picoMax}</b>`;
    c2.innerHTML = `Tmín mín: <b id="sum-tmin" class="temp-min">${minAbs}</b>`;
    c3.innerHTML = `Acumulado: <b id="sum-precip">${acum}</b>`;
    c4.innerHTML = `Días lluvia: <b id="sum-rain-days">${diasLluvia}</b>`;
    bar.style.display = 'flex';
}

let fechaDesdeActual = '';
let fechaHastaActual = '';

function ajustarLayoutUnaODosGraficas(unaSola) {
    const grid = document.getElementById('charts-grid');
    const split = document.getElementById('resizer-charts-split');
    const box2 = document.getElementById('precipChart')?.parentElement;
    if (grid) {
        grid.style.gridTemplateColumns = unaSola ? '1fr' : '';
    }
    if (split) split.style.display = unaSola ? 'none' : '';
    if (box2) box2.style.display = unaSola ? 'none' : '';
}

function actualizarGraficas(nombreEstacion, serie) {
    ultimoNombreGrafica = nombreEstacion;
    ultimaSerie = serie;
    document.getElementById('chart-station-title').textContent = nombreEstacion;
    ajustarLayoutUnaODosGraficas(true);

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : '#eef2f6';
    const barColor = dark ? 'rgba(45, 212, 191, 0.52)' : 'rgba(13, 110, 110, 0.45)';

    const ctxTemp = document.getElementById('tempChart').getContext('2d');
    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) { precipChartInstance.destroy(); precipChartInstance = null; }

    const nDias = (serie.fechas || []).length;
    const ptRad = nDias > 120 ? 0 : (nDias > 60 ? 1.5 : 3);
    const lwLine = nDias > 180 ? 1.6 : 2.4;

    tempChartInstance = new Chart(ctxTemp, {
        data: {
            labels: serie.fechas,
            datasets: [
                {
                    type: 'line',
                    label: 'Tmáx (°C)',
                    data: serie.tmax,
                    yAxisID: 'y',
                    borderColor: dark ? '#f87171' : '#dc2626',
                    backgroundColor: dark ? '#f87171' : '#dc2626',
                    borderWidth: lwLine,
                    pointRadius: ptRad,
                    pointHoverRadius: 4,
                    tension: 0.22,
                    spanGaps: true,
                    fill: false,
                    order: 1
                },
                {
                    type: 'line',
                    label: 'Tmín (°C)',
                    data: serie.tmin,
                    yAxisID: 'y',
                    borderColor: dark ? '#38bdf8' : '#0284c7',
                    backgroundColor: dark ? '#38bdf8' : '#0284c7',
                    borderWidth: lwLine,
                    pointRadius: ptRad,
                    pointHoverRadius: 4,
                    tension: 0.22,
                    spanGaps: true,
                    fill: false,
                    order: 2
                },
                {
                    type: 'bar',
                    label: 'Precipitación (mm)',
                    data: serie.precip,
                    yAxisID: 'y1',
                    backgroundColor: barColor,
                    hoverBackgroundColor: dark ? 'rgba(45, 212, 191, 0.85)' : 'rgba(13, 110, 110, 0.78)',
                    borderRadius: 4,
                    barPercentage: 0.55,
                    order: 3
                }
            ]
        },
        plugins: [frostThresholdPlugin],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                frostThreshold: { enabled: true },
                legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 11, font: { size: 11 } } }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { size: 9.5 }, autoSkip: true, maxTicksLimit: 12, maxRotation: 40, minRotation: 0 }
                },
                y: {
                    position: 'left',
                    grace: '10%',
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10 }, callback: v => `${v}°C` }
                },
                y1: {
                    position: 'right',
                    beginAtZero: true,
                    grace: '15%',
                    grid: { drawOnChartArea: false },
                    ticks: { color: dark ? '#2dd4bf' : '#0d6e6e', font: { size: 10 }, callback: v => `${v} mm` }
                }
            }
        }
    });
}

function actualizarGraficaHorariaUnificada(nombreEstacion, serieH) {
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;
    ajustarLayoutUnaODosGraficas(true);

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : '#eef2f6';
    const barColor = dark ? 'rgba(45, 212, 191, 0.52)' : 'rgba(13, 110, 110, 0.45)';

    const ctxTemp = document.getElementById('tempChart').getContext('2d');
    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) { precipChartInstance.destroy(); precipChartInstance = null; }

    tempChartInstance = new Chart(ctxTemp, {
        data: {
            labels: serieH.etiquetas || [],
            datasets: [
                {
                    type: 'line',
                    label: 'Temperatura horaria (°C)',
                    data: serieH.temp || [],
                    yAxisID: 'y',
                    borderColor: dark ? '#f87171' : '#dc2626',
                    backgroundColor: dark ? '#f87171' : '#dc2626',
                    borderWidth: 2.4,
                    pointRadius: 3,
                    pointHoverRadius: 5,
                    tension: 0.22,
                    spanGaps: true,
                    fill: false,
                    order: 1
                },
                {
                    type: 'bar',
                    label: 'Precipitación (mm)',
                    data: serieH.precip || [],
                    yAxisID: 'y1',
                    backgroundColor: barColor,
                    hoverBackgroundColor: dark ? 'rgba(45, 212, 191, 0.85)' : 'rgba(13, 110, 110, 0.78)',
                    borderRadius: 4,
                    barPercentage: 0.55,
                    order: 2
                }
            ]
        },
        plugins: [frostThresholdPlugin],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                frostThreshold: { enabled: true },
                legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 11, font: { size: 11 } } }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { size: 9.5 }, autoSkip: true, maxTicksLimit: 12, maxRotation: 40, minRotation: 0 }
                },
                y: {
                    position: 'left',
                    grace: '10%',
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10 }, callback: v => `${v}°C` }
                },
                y1: {
                    position: 'right',
                    beginAtZero: true,
                    grace: '15%',
                    grid: { drawOnChartArea: false },
                    ticks: { color: dark ? '#2dd4bf' : '#0d6e6e', font: { size: 10 }, callback: v => `${v} mm` }
                }
            }
        }
    });
}

function recortarUltimas48h(serieH) {
    if (!serieH || !Array.isArray(serieH.etiquetas)) return serieH;
    const n = serieH.etiquetas.length;
    if (n <= 48) return serieH;
    const start = n - 48;
    const out = {};
    Object.keys(serieH).forEach(k => {
        out[k] = Array.isArray(serieH[k]) ? serieH[k].slice(start) : serieH[k];
    });
    return out;
}

function actualizarGraficasHorarias(nombreEstacion, serieHRaw, recortar48 = true) {
    const serieH = recortar48 ? recortarUltimas48h(serieHRaw) : serieHRaw;
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;
    ajustarLayoutUnaODosGraficas(false);

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : '#eef2f6';
    const barColor = dark ? 'rgba(45, 212, 191, 0.78)' : 'rgba(13, 110, 110, 0.8)';

    const ctxTemp = document.getElementById('tempChart').getContext('2d');
    const ctxPrecip = document.getElementById('precipChart').getContext('2d');
    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    const tieneHr = (serieH.hr || []).some(v => v !== null && v !== undefined);
    const tempDatasets = [{
        label: 'Temp. (°C)', data: serieH.temp, yAxisID: 'y',
        borderColor: dark ? '#fb923c' : '#ea580c', backgroundColor: dark ? '#fb923c' : '#ea580c',
        borderWidth: 2.2, pointRadius: 1.8, tension: 0.25, spanGaps: true, fill: false
    }];
    if (tieneHr) {
        tempDatasets.push({
            label: 'HR (%)', data: serieH.hr, yAxisID: 'y1',
            borderColor: dark ? '#38bdf8' : '#0284c7', backgroundColor: dark ? '#38bdf8' : '#0284c7',
            borderWidth: 1.8, borderDash: [4, 3], pointRadius: 1.5, tension: 0.25, spanGaps: true, fill: false
        });
    }

    const tempScales = {
        x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9, maxRotation: 40, minRotation: 0 } },
        y: { position: 'left', grace: '10%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => `${v}°` } }
    };
    if (tieneHr) {
        tempScales.y1 = { position: 'right', min: 0, max: 108, grid: { drawOnChartArea: false }, ticks: { stepSize: 20, color: dark ? '#7dd3fc' : '#0284c7', font: { size: 10 }, callback: v => (v <= 100 ? `${v} %` : '') } };
    }

    tempChartInstance = new Chart(ctxTemp, {
        type: 'line', plugins: [frostThresholdPlugin],
        data: { labels: serieH.etiquetas, datasets: tempDatasets },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: {
                frostThreshold: { enabled: true },
                legend: {
                    display: true, position: 'top',
                    labels: {
                        color: textColor, boxWidth: 10, font: { size: 11 },
                        generateLabels: chart => Chart.defaults.plugins.legend.labels.generateLabels(chart)
                            .map(item => ({ ...item, lineDash: [] }))
                    }
                }
            },
            scales: tempScales
        }
    });

    const tieneViento = (serieH.viento_vel || []).some(v => v !== null && v !== undefined);
    const precDatasets = [{ type: 'bar', label: 'Precip. (mm)', data: serieH.precip, yAxisID: 'y', backgroundColor: barColor, borderRadius: 3 }];
    if (tieneViento) {
        precDatasets.push({
            type: 'line', label: 'Viento (m/s)', data: serieH.viento_vel, yAxisID: 'y1',
            borderColor: dark ? '#fbbf24' : '#d97706', backgroundColor: dark ? '#fbbf24' : '#d97706',
            borderWidth: 1.9, pointRadius: 1.5, tension: 0.25, spanGaps: true, fill: false
        });
    }

    const precScales = {
        x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9, maxRotation: 40, minRotation: 0 } },
        y: { beginAtZero: true, grace: '10%', position: 'left', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => `${v} mm` } }
    };
    if (tieneViento) {
        precScales.y1 = { beginAtZero: true, grace: '10%', position: 'right', grid: { drawOnChartArea: false }, ticks: { color: dark ? '#fcd34d' : '#b45309', font: { size: 9.5 }, callback: v => `${v} m/s` } };
    }

    precipChartInstance = new Chart(ctxPrecip, {
        data: { labels: serieH.etiquetas, datasets: precDatasets },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } } } },
            scales: precScales
        }
    });
}

// Paleta estilo "jet" normalizada al rango real de velocidades de la estación
function colorSectorViento(vAvg, vMin, vMax) {
    const jetStops = [
        [0, 0, 143],     // 0.0 Azul profundo
        [0, 102, 255],   // 0.2 Azul vivo
        [0, 224, 255],   // 0.4 Cian
        [46, 230, 82],   // 0.55 Verde brillante
        [255, 220, 0],   // 0.72 Amarillo
        [255, 115, 0],   // 0.86 Naranja
        [215, 18, 18],   // 1.0 Rojo intenso
    ];
    const span = Math.max(0.5, vMax - vMin);
    const t = Math.max(0, Math.min(1, ((vAvg || 0) - vMin) / span));
    const pos = t * (jetStops.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(jetStops.length - 1, i0 + 1);
    const f = pos - i0;
    const r = Math.round(jetStops[i0][0] + f * (jetStops[i1][0] - jetStops[i0][0]));
    const g = Math.round(jetStops[i0][1] + f * (jetStops[i1][1] - jetStops[i0][1]));
    const b = Math.round(jetStops[i0][2] + f * (jetStops[i1][2] - jetStops[i0][2]));
    return `rgba(${r}, ${g}, ${b}, 0.86)`;
}

function actualizarGraficasViento(nombreEstacion, serieH) {
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;
    ajustarLayoutUnaODosGraficas(false);
    const stats = calcularEstadisticasViento(serieH);
    if (!stats) return;

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.18)' : '#e2e8f0';
    const ctxRose = document.getElementById('tempChart').getContext('2d');
    const ctxSpeed = document.getElementById('precipChart').getContext('2d');
    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    const activos = stats.velPromSector.filter(v => v > 0);
    const vMin = activos.length ? Math.min(...activos) : 0;
    const vMax = activos.length ? Math.max(...activos) : 5;
    const bgColors = stats.velPromSector.map(v => colorSectorViento(v, vMin, vMax));
    const tituloRosa = (fechaDesdeActual && fechaHastaActual)
        ? (fechaDesdeActual === fechaHastaActual
            ? `Rosa de los Vientos — Frecuencia (%) (${fechaDesdeActual})`
            : `Rosa de los Vientos — Frecuencia (%) (${fechaDesdeActual} al ${fechaHastaActual})`)
        : 'Rosa de los Vientos — Frecuencia (%) 48 h';

    tempChartInstance = new Chart(ctxRose, {
        type: 'polarArea',
        data: { labels: SECTORES_VIENTO, datasets: [{ label: 'Frecuencia (%)', data: stats.frecuencias, backgroundColor: bgColors, borderColor: dark ? '#0f172a' : '#ffffff', borderWidth: 1.5 }] },
        options: {
            responsive: true, maintainAspectRatio: false, startAngle: -22.5,
            plugins: { legend: { display: false }, title: { display: true, text: tituloRosa, color: textColor, font: { size: 11, weight: '700' } } },
            scales: { r: { startAngle: -22.5, beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, backdropColor: 'transparent', font: { size: 9 }, callback: v => `${v}%` } } }
        }
    });

    const esRangoLargo = (serieH.etiquetas || []).length > 72;
    let labelsVel = serieH.etiquetas || [];
    let datasetsVel = [{
        label: 'Velocidad del viento (m/s)',
        data: serieH.viento_vel,
        borderColor: dark ? '#fbbf24' : '#d97706',
        backgroundColor: dark ? '#fbbf24' : '#d97706',
        borderWidth: 2.2, pointRadius: 2, tension: 0.25, spanGaps: true, fill: false
    }];

    if (esRangoLargo) {
        const porDia = new Map();
        (serieH.etiquetas || []).forEach((et, i) => {
            const dia = String(et).split(' ')[0];
            const v = (serieH.viento_vel || [])[i];
            if (v === null || v === undefined || Number.isNaN(v)) return;
            if (!porDia.has(dia)) porDia.set(dia, []);
            porDia.get(dia).push(Number(v));
        });
        labelsVel = Array.from(porDia.keys());
        const velMaxDia = labelsVel.map(d => Number(Math.max(...porDia.get(d)).toFixed(1)));
        const velPromDia = labelsVel.map(d => {
            const arr = porDia.get(d);
            return Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1));
        });
        datasetsVel = [
            {
                label: 'Vel. máx. diaria (m/s)', data: velMaxDia,
                borderColor: dark ? '#f87171' : '#dc2626', backgroundColor: dark ? '#f87171' : '#dc2626',
                borderWidth: 2.1, pointRadius: 2.5, tension: 0.25, spanGaps: true, fill: false
            },
            {
                label: 'Vel. prom. diaria (m/s)', data: velPromDia,
                borderColor: dark ? '#fbbf24' : '#d97706', backgroundColor: dark ? '#fbbf24' : '#d97706',
                borderWidth: 2.1, pointRadius: 2.5, tension: 0.25, spanGaps: true, fill: false
            }
        ];
    }

    precipChartInstance = new Chart(ctxSpeed, {
        type: 'line',
        data: { labels: labelsVel, datasets: datasetsVel },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 11 } } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9, maxRotation: 40, minRotation: 0 } },
                y: { beginAtZero: true, grace: '10%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => `${v} m/s` } }
            }
        }
    });
}

function actualizarKpisEstacion(act, serie, esHidro) {
    const lbl1 = document.getElementById('kpi-lbl-1');
    const sub1 = document.getElementById('kpi-sub-1');
    const lbl2 = document.getElementById('kpi-lbl-2');
    const lbl3 = document.getElementById('kpi-lbl-3');
    const sub3 = document.getElementById('kpi-sub-3');
    const lbl4 = document.getElementById('kpi-lbl-4');
    const lbl5 = document.getElementById('kpi-lbl-5');
    const sub5 = document.getElementById('kpi-sub-5');
    const lbl6 = document.getElementById('kpi-lbl-6');
    const sub6 = document.getElementById('kpi-sub-6');

    if (esHidro) {
        lbl1.textContent = 'Nivel Río';
        sub1.textContent = 'Última lectura';
        lbl2.textContent = 'Prom. / Máx.';
        lbl3.textContent = 'Nivel 06h';
        sub3.textContent = 'Lectura 06:00';
        lbl4.textContent = 'Nivel 10h';
        lbl5.textContent = 'Precipitación';
        sub5.textContent = 'Estación hidro.';
        lbl6.textContent = 'Nivel 14h / 18h';
        sub6.textContent = 'Tarde (m)';

        document.getElementById('kpi-temp').textContent = formatearValor(act.nivel_rio, ' m');
        document.getElementById('kpi-tmax').textContent = formatearValor(act.nivel_prom, ' m');
        document.getElementById('kpi-tmin').textContent = formatearValor(act.nivel_max ?? act.nivel_min, ' m');
        document.getElementById('kpi-temp-delta').textContent = 'Promedio / Extremo (m)';
        document.getElementById('kpi-hr').textContent = formatearValor(act.nivel_06h, ' m');
        document.getElementById('kpi-wind').textContent = formatearValor(act.nivel_10h, ' m');
        document.getElementById('kpi-wind-dir').textContent = 'Lectura 10:00';
        document.getElementById('kpi-wind-arrow').style.transform = 'rotate(0deg)';
        document.getElementById('kpi-precip').textContent = formatearValor(act.precip, ' mm');
        const n14 = formatearValor(act.nivel_14h, 'm');
        const n18 = formatearValor(act.nivel_18h, 'm');
        document.getElementById('kpi-presion').textContent = `${n14} / ${n18}`;
        return;
    }

    lbl1.textContent = 'Temp. Actual';
    sub1.textContent = 'Ambiente';
    lbl2.textContent = 'Tmáx / Tmín';
    lbl3.textContent = 'Humedad (HR)';
    sub3.textContent = 'Relativa';
    lbl4.textContent = 'Viento';
    lbl5.textContent = 'Precipitación';
    sub5.textContent = 'Último reporte';
    lbl6.textContent = 'Presión Atm.';
    sub6.textContent = 'Superficie';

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

    actualizarAlertasYDeltaKpi(act, serie);
}

function actualizarGraficasHidroDiario(nombreEstacion, vista) {
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;
    ajustarLayoutUnaODosGraficas(false);
    const serie = vista.serie || {};
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.18)' : '#e2e8f0';

    const ctx1 = document.getElementById('tempChart').getContext('2d');
    const ctx2 = document.getElementById('precipChart').getContext('2d');
    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    const fechas = serie.fechas || [];
    const labels = fechas.length > 180 ? fechas : fechas.map(f => f.slice(5));
    const ptH = fechas.length > 120 ? 0 : 2.5;
    const ds1 = [{
        label: 'Nivel Promedio (m)', data: serie.nivel_prom || [],
        borderColor: '#7c3aed', backgroundColor: 'rgba(124, 58, 237, 0.14)',
        borderWidth: fechas.length > 180 ? 1.7 : 2.5, pointRadius: ptH, tension: 0.25, spanGaps: true, fill: true
    }];
    if (vista.es_hidro_auto) {
        ds1.push(
            { label: 'Nivel Máx. (m)', data: serie.nivel_max || [], borderColor: '#ef4444', borderWidth: 1.6, borderDash: [4, 3], pointRadius: 2, spanGaps: true, fill: false },
            { label: 'Nivel Mín. (m)', data: serie.nivel_min || [], borderColor: '#0284c7', borderWidth: 1.6, borderDash: [4, 3], pointRadius: 2, spanGaps: true, fill: false }
        );
    } else {
        ds1.push(
            { label: '06h (m)', data: serie.nivel_06h || [], borderColor: '#0284c7', borderWidth: 1.5, pointRadius: 2, spanGaps: true, fill: false },
            { label: '10h (m)', data: serie.nivel_10h || [], borderColor: '#10b981', borderWidth: 1.5, pointRadius: 2, spanGaps: true, fill: false },
            { label: '14h (m)', data: serie.nivel_14h || [], borderColor: '#f59e0b', borderWidth: 1.5, pointRadius: 2, spanGaps: true, fill: false },
            { label: '18h (m)', data: serie.nivel_18h || [], borderColor: '#ec4899', borderWidth: 1.5, pointRadius: 2, spanGaps: true, fill: false }
        );
    }

    tempChartInstance = new Chart(ctx1, {
        type: 'line', data: { labels, datasets: ds1 },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 10 } } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9.5 } } },
                y: { grace: '10%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => `${v} m` } }
            }
        }
    });

    const amplitudDiaria = fechas.map((_, idx) => {
        const vals = [serie.nivel_06h?.[idx], serie.nivel_10h?.[idx], serie.nivel_14h?.[idx], serie.nivel_18h?.[idx]]
            .filter(v => v !== null && v !== undefined && !Number.isNaN(v));
        if (vals.length < 2) return null;
        return Number((Math.max(...vals) - Math.min(...vals)).toFixed(3));
    });

    const ds2 = vista.es_hidro_auto
        ? [{ label: 'Precipitación Diaria (mm)', data: serie.precip || [], backgroundColor: dark ? '#38bdf8' : '#0284c7', borderRadius: 4 }]
        : [{ label: 'Oscilación Diaria Máx-Mín (m)', data: amplitudDiaria, backgroundColor: 'rgba(14, 165, 233, 0.78)', borderRadius: 4 }];

    precipChartInstance = new Chart(ctx2, {
        type: 'bar', data: { labels, datasets: ds2 },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9.5 } } },
                y: { beginAtZero: true, grace: '10%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => vista.es_hidro_auto ? `${v} mm` : `${v} m` } }
            }
        }
    });
}

function actualizarGraficasHidroHoraria(nombreEstacion, serieHRaw, recortar48 = true) {
    const serieH = recortar48 ? recortarUltimas48h(serieHRaw) : serieHRaw;
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;
    ajustarLayoutUnaODosGraficas(false);
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.18)' : '#e2e8f0';

    const ctx1 = document.getElementById('tempChart').getContext('2d');
    const ctx2 = document.getElementById('precipChart').getContext('2d');
    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    tempChartInstance = new Chart(ctx1, {
        type: 'line',
        data: { labels: serieH.etiquetas || [], datasets: [{ label: 'Nivel del Río Horario (m)', data: serieH.nivel_rio || [], borderColor: '#7c3aed', backgroundColor: 'rgba(124, 58, 237, 0.14)', borderWidth: 2.3, pointRadius: 1.5, tension: 0.25, spanGaps: true, fill: true }] },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9 } },
                y: { grace: '10%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => `${v} m` } }
            }
        }
    });

    precipChartInstance = new Chart(ctx2, {
        type: 'bar',
        data: { labels: serieH.etiquetas || [], datasets: [{ label: 'Precipitación (mm/h)', data: serieH.precip || [], backgroundColor: dark ? '#38bdf8' : '#0284c7', borderRadius: 3 }] },
        options: {
            responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            plugins: { legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9 } },
                y: { beginAtZero: true, grace: '10%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 }, callback: v => `${v} mm` } }
            }
        }
    });
}

function cambiarModoGrafica(nuevoModo) {
    if (nuevoModo === 'horario' || nuevoModo === 'viento') {
        modoGrafica = nuevoModo;
    } else {
        modoGrafica = 'diario';
    }
    renderizarVistaFuenteEstacion();
}

function renderizarVistaFuenteEstacion() {
    const btnDia = document.getElementById('btn-mode-diario');
    const btnHor = document.getElementById('btn-mode-horario');
    const btnVie = document.getElementById('btn-mode-viento');

    if (!datosEstacionActual) return;
    const d = datosEstacionActual;
    const vista = d.senamhi;
    if (!vista) return;

    const esHidro = Boolean(vista.es_hidrologica);
    const serie48 = vista.serie_48h || vista.serie_horaria;
    const tieneHoraria = Boolean(vista.serie_horaria && vista.serie_horaria.etiquetas && vista.serie_horaria.etiquetas.length > 0);
    const tiene48h = Boolean(serie48 && serie48.etiquetas && serie48.etiquetas.length > 0);
    const tieneVientoRosa = Boolean(!esHidro && tieneHoraria && calcularEstadisticasViento(vista.serie_horaria));

    if (btnHor && btnDia && btnVie) {
        btnHor.disabled = !tiene48h;
        btnHor.title = tiene48h
            ? 'Ver evolución horaria de las últimas 48 horas'
            : 'Disponible en estaciones Automáticas de SENAMHI';

        btnVie.disabled = !tieneVientoRosa;
        btnVie.title = tieneVientoRosa
            ? 'Ver Rosa de los Vientos y velocidad horaria'
            : 'Disponible en estaciones meteorológicas Automáticas con sensor de viento';

        if (!tiene48h && modoGrafica === 'horario') modoGrafica = 'diario';
        if (!tieneVientoRosa && modoGrafica === 'viento') modoGrafica = 'diario';

        btnDia.classList.toggle('active', modoGrafica === 'diario');
        btnHor.classList.toggle('active', modoGrafica === 'horario');
        btnVie.classList.toggle('active', modoGrafica === 'viento');
    }

    const act = vista.actual || {};
    const serie = vista.serie || { fechas: [], tmax: [], tmin: [], precip: [] };

    document.getElementById('station-source').textContent = vista.fuente || '--';
    document.getElementById('station-updated').textContent = `Últ. dato: ${vista.ultima_actualizacion || '--'}`;

    actualizarKpisEstacion(act, serie, esHidro);

    const esUnDia = esRangoUnSoloDia(serie);
    const mostrarHorarioUnDia = Boolean(modoGrafica === 'diario' && esUnDia && tieneHoraria);

    const rangeBadge = document.getElementById('chart-range-badge');
    if (modoGrafica === 'horario' && tiene48h) {
        const sRef = recortarUltimas48h(serie48);
        const et = sRef.etiquetas || [];
        rangeBadge.textContent = et.length ? `🕒 ${et[0]} al ${et[et.length - 1]}` : (vista.rango_fechas || '--');
        rangeBadge.classList.remove('diferido');
    } else if ((modoGrafica === 'viento' || mostrarHorarioUnDia) && tieneHoraria) {
        const et = vista.serie_horaria.etiquetas || [];
        const icono = modoGrafica === 'viento' ? '🧭' : '🕒';
        rangeBadge.textContent = et.length ? `${icono} ${et[0]} al ${et[et.length - 1]}` : (vista.rango_fechas || '--');
        rangeBadge.classList.remove('diferido');
    } else if (vista.es_historico_diferido) {
        rangeBadge.textContent = `📅 Últ. periodo SENAMHI: ${vista.rango_fechas}`;
        rangeBadge.classList.add('diferido');
    } else {
        rangeBadge.textContent = vista.rango_fechas || '--';
        rangeBadge.classList.remove('diferido');
    }

    const emptyBox = document.getElementById('charts-empty-msg');
    if (!vista.disponible || !serie.fechas || serie.fechas.length === 0) {
        emptyBox.style.display = 'flex';
        document.getElementById('charts-empty-text').textContent =
            vista.mensaje || 'Sin datos disponibles en SENAMHI para la estación seleccionada.';
        document.getElementById('chart-station-title').textContent = `${d.nombre} (${d.cod_old || d.cod})`;
        document.getElementById('charts-summary-bar').style.display = 'none';
        if (tempChartInstance) { tempChartInstance.destroy(); tempChartInstance = null; }
        if (precipChartInstance) { precipChartInstance.destroy(); precipChartInstance = null; }
    } else {
        emptyBox.style.display = 'none';
        const etiquetaCod = d.cod_old || d.cod;
        if (esHidro) {
            document.getElementById('charts-summary-bar').style.display = 'none';
            if (modoGrafica === 'horario' && tiene48h) {
                actualizarGraficasHidroHoraria(`${d.nombre} (${etiquetaCod})`, serie48, true);
            } else if (mostrarHorarioUnDia) {
                actualizarGraficasHidroHoraria(`${d.nombre} (${etiquetaCod})`, vista.serie_horaria, false);
            } else {
                actualizarGraficasHidroDiario(`${d.nombre} (${etiquetaCod})`, vista);
            }
        } else {
            const serieResumenH = (modoGrafica === 'horario' && tiene48h) ? serie48 : vista.serie_horaria;
            actualizarResumenPeriodo(serie, serieResumenH, mostrarHorarioUnDia);
            if (modoGrafica === 'viento' && tieneVientoRosa) {
                actualizarGraficasViento(`${d.nombre} (${etiquetaCod})`, vista.serie_horaria);
            } else if (modoGrafica === 'horario' && tiene48h) {
                actualizarGraficasHorarias(`${d.nombre} (${etiquetaCod})`, serie48, true);
            } else if (mostrarHorarioUnDia) {
                actualizarGraficaHorariaUnificada(`${d.nombre} (${etiquetaCod})`, vista.serie_horaria);
            } else {
                actualizarGraficas(`${d.nombre} (${etiquetaCod})`, serie);
            }
        }
    }
}

function renderChartUltraHd(chartInst, cssW, cssH, dpr = 8) {
    const off = document.createElement('canvas');
    off.width = cssW;
    off.height = cssH;

    const rawCfg = chartInst.config._config || chartInst.config;
    const clonedData = {
        labels: [...(rawCfg.data.labels || [])],
        datasets: (rawCfg.data.datasets || []).map(ds => ({
            ...ds,
            data: Array.isArray(ds.data) ? [...ds.data] : ds.data
        }))
    };

    const clonedOpts = {
        ...(rawCfg.options || {}),
        responsive: false,
        maintainAspectRatio: false,
        animation: false,
        devicePixelRatio: dpr
    };

    const tmpChart = new Chart(off.getContext('2d'), {
        type: rawCfg.type,
        data: clonedData,
        options: clonedOpts,
        plugins: rawCfg.plugins || []
    });
    tmpChart.update('none');

    const snap = document.createElement('canvas');
    snap.width = off.width;
    snap.height = off.height;
    snap.getContext('2d').drawImage(off, 0, 0);
    tmpChart.destroy();
    return snap;
}

function descargarGraficasPng() {
    if (!tempChartInstance || !datosEstacionActual) return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const tieneDos = Boolean(precipChartInstance);

    // Renderizado nativo Ultra-HD (8x DPR ≈ 768–900 DPI de impresión)
    const dpr = 8;
    const w1 = tieneDos ? 640 : 1120;
    const w2 = tieneDos ? 540 : 0;
    const chartH = tieneDos ? 360 : 420;
    const pad = 26;
    const headerH = 64;
    const gap = tieneDos ? 24 : 0;

    const snap1 = renderChartUltraHd(tempChartInstance, w1, chartH, dpr);
    const snap2 = tieneDos ? renderChartUltraHd(precipChartInstance, w2, chartH, dpr) : null;

    const logW = w1 + w2 + pad * 2 + gap;
    const logH = chartH + headerH + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.round(logW * dpr);
    cv.height = Math.round(logH * dpr);
    const ctx = cv.getContext('2d');

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, logW, logH);

    ctx.fillStyle = dark ? '#111827' : '#fafcfd';
    ctx.strokeStyle = dark ? '#263244' : '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.fillRect(pad - 6, pad + headerH - 6, w1 + 12, chartH + 12);
    ctx.strokeRect(pad - 6, pad + headerH - 6, w1 + 12, chartH + 12);
    if (tieneDos) {
        ctx.fillRect(pad + w1 + gap - 6, pad + headerH - 6, w2 + 12, chartH + 12);
        ctx.strokeRect(pad + w1 + gap - 6, pad + headerH - 6, w2 + 12, chartH + 12);
    }

    const d = datosEstacionActual;
    const vista = d.senamhi;
    ctx.fillStyle = dark ? '#2dd4bf' : '#0d6e6e';
    ctx.font = '800 20px Inter, sans-serif';
    ctx.fillText(`Estación: ${d.nombre} (${d.cod_old || d.cod})`, pad, pad + 18);

    ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    ctx.font = '600 12.5px Inter, sans-serif';
    ctx.fillText(`${vista?.fuente || ''} • ${vista?.rango_fechas || ''}`, pad, pad + 38);

    const sumBar = document.getElementById('charts-summary-bar');
    if (sumBar && sumBar.style.display !== 'none') {
        const chipsTxt = Array.from(sumBar.querySelectorAll('.summary-chip'))
            .map(el => el.textContent.trim()).join('   |   ');
        ctx.fillStyle = dark ? '#cbd5e1' : '#334155';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.fillText(chipsTxt, pad, pad + 54);
    }
    ctx.restore();

    ctx.drawImage(snap1, Math.round(pad * dpr), Math.round((pad + headerH) * dpr), Math.round(w1 * dpr), Math.round(chartH * dpr));
    if (tieneDos && snap2) {
        ctx.drawImage(snap2, Math.round((pad + w1 + gap) * dpr), Math.round((pad + headerH) * dpr), Math.round(w2 * dpr), Math.round(chartH * dpr));
    }

    const link = document.createElement('a');
    const slug = `${d.nombre}_${d.cod}_senamhi_${modoGrafica}`.replace(/[^\w-]+/g, '_');
    link.download = `graficas_${slug}_UltraHD.png`;
    link.href = cv.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function inicializarFechasPorDefecto15Dias() {
    const el1 = document.getElementById('date-from');
    const el2 = document.getElementById('date-to');
    if (!el1 || !el2) return;
    const hoy = new Date();
    const ini = new Date(hoy);
    ini.setDate(hoy.getDate() - 14);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!el1.value) el1.value = fmt(ini);
    if (!el2.value) el2.value = fmt(hoy);
}

function alCambiarRangoFechas() {
    const d1 = document.getElementById('date-from')?.value || '';
    const d2 = document.getElementById('date-to')?.value || '';
    if (!d1 || !d2) {
        fechaDesdeActual = '';
        fechaHastaActual = '';
    } else {
        fechaDesdeActual = d1;
        fechaHastaActual = d2;
    }
    const est = todasEstaciones.find(e => e.cod === codigoActivo);
    if (est) seleccionarEstacion(est, Boolean(fechaDesdeActual && fechaHastaActual));
}

inicializarFechasPorDefecto15Dias();

let estacionAbortCtrl = null;
let estacionReqSeq = 0;

async function seleccionarEstacion(est, forzar = false) {
    codigoActivo = est.cod;
    estilizarMarcadores(est.cod);
    if (typeof actualizarEstacionEnSatelite === 'function') {
        actualizarEstacionEnSatelite(est);
    }
    document.getElementById('station-select').value = est.cod;
    document.getElementById('selected-station-name').textContent = `${est.nombre}`;
    document.getElementById('station-code-badge').textContent = `${est.cod} • ${est.cate}`;
    document.getElementById('loading-station').style.display = 'inline';

    if (estacionAbortCtrl) {
        try { estacionAbortCtrl.abort(); } catch (_) {}
    }
    const ctrl = new AbortController();
    estacionAbortCtrl = ctrl;
    const miSeq = ++estacionReqSeq;
    const timeoutId = setTimeout(() => ctrl.abort(), 30000);

    try {
        const params = new URLSearchParams();
        if (forzar) params.set('refresh', '1');
        if (fechaDesdeActual && fechaHastaActual) {
            params.set('desde', fechaDesdeActual);
            params.set('hasta', fechaHastaActual);
        }
        const qs = params.toString();
        const url = `/api/estacion/${encodeURIComponent(est.cod)}${qs ? '?' + qs : ''}`;
        const res = await fetch(url, { signal: ctrl.signal });
        const data = await res.json();
        if (miSeq !== estacionReqSeq || data.error) return;

        datosEstacionActual = data;
        const codTexto = data.cod_old && data.cod_old !== data.cod
            ? `${data.cod} / ${data.cod_old} • ${data.cate}`
            : `${data.cod} • ${data.cate}`;
        document.getElementById('station-code-badge').textContent = codTexto;

        renderizarVistaFuenteEstacion();
    } catch (err) {
        if (err && err.name !== 'AbortError') {
            console.error('Error cargando estación:', err);
        }
    } finally {
        clearTimeout(timeoutId);
        if (miSeq === estacionReqSeq) {
            document.getElementById('loading-station').style.display = 'none';
        }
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
