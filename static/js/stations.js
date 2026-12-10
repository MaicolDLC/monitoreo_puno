// ==========================================================
// MAPA INTERACTIVO + 62 ESTACIONES METEOROLÓGICAS DE PUNO + GRÁFICAS
// ==========================================================
let ultimaSerie = null;
let ultimoNombreGrafica = null;
let punoGeoLayer = null;

// Capas base del mapa (OSM, Relieve topográfico y Satélite)
const capaOsm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18
});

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

const map = L.map('map', { zoomControl: true, layers: [capaOsm] })
    .fitBounds([[-17.35, -71.15], [-13.20, -68.65]]);

// Aplicar filtro oscuro solo cuando la capa activa es OpenStreetMap
document.getElementById('map').classList.add('osm-dark-filter');

L.control.layers(
    {
        'OpenStreetMap': capaOsm,
        'Relieve (Topográfico)': capaRelieve,
        'Satélite': capaSatelite
    },
    null,
    { position: 'topright', collapsed: true }
).addTo(map);

map.on('baselayerchange', e => {
    const mapEl = document.getElementById('map');
    mapEl.classList.toggle('osm-dark-filter', e.name === 'OpenStreetMap');
});

// Leyenda flotante compacta en esquina inferior izquierda del mapa
const mapLegendControl = L.control({ position: 'bottomleft' });
mapLegendControl.onAdd = () => {
    const div = L.DomUtil.create('div', 'map-legend-box');
    div.innerHTML = `
        <span class="map-legend-item"><i class="map-legend-dot" style="background:#0284c7;"></i> Automática</span>
        <span class="map-legend-item"><i class="map-legend-dot" style="background:#0d6e6e;"></i> Convencional</span>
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

function actualizarResumenPeriodo(serie, serieHoraria) {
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

    if (modoGrafica === 'horario' && serieHoraria && serieHoraria.etiquetas?.length) {
        const temps = (serieHoraria.temp || []).filter(v => v !== null && v !== undefined);
        const precs = (serieHoraria.precip || []).filter(v => v !== null && v !== undefined);
        const hrs = (serieHoraria.hr || []).filter(v => v !== null && v !== undefined);

        const tMax = temps.length ? `${Math.max(...temps).toFixed(1)} °C` : '--';
        const tMin = temps.length ? `${Math.min(...temps).toFixed(1)} °C` : '--';
        const pSum = precs.length ? `${precs.reduce((a, b) => a + b, 0).toFixed(1)} mm` : '--';
        const hrAvg = hrs.length ? `${(hrs.reduce((a, b) => a + b, 0) / hrs.length).toFixed(0)} %` : '--';

        c1.innerHTML = `Temp. máx: <b id="sum-tmax" class="temp-max">${tMax}</b>`;
        c2.innerHTML = `Temp. mín: <b id="sum-tmin" class="temp-min">${tMin}</b>`;
        c3.innerHTML = `Acum. 48 h: <b id="sum-precip">${pSum}</b>`;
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
        plugins: [frostThresholdPlugin],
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
                frostThreshold: { enabled: true },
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
                    grace: '8%',
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10, weight: '400' }, callback: v => `${v}°` }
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
                    grace: '10%',
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10, weight: '400' }, callback: v => `${v} mm` }
                }
            }
        }
    });
}

function actualizarGraficasHorarias(nombreEstacion, serieH) {
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : '#eef2f6';
    const barColor = dark ? 'rgba(45, 212, 191, 0.78)' : 'rgba(13, 110, 110, 0.8)';

    const ctxTemp = document.getElementById('tempChart').getContext('2d');
    const ctxPrecip = document.getElementById('precipChart').getContext('2d');

    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    const tieneHr = (serieH.hr || []).some(v => v !== null && v !== undefined);
    const tempDatasets = [
        {
            label: 'Temp. (°C)',
            data: serieH.temp,
            yAxisID: 'y',
            borderColor: dark ? '#fb923c' : '#ea580c',
            backgroundColor: dark ? '#fb923c' : '#ea580c',
            borderWidth: 2.2,
            pointRadius: 1.8,
            pointHoverRadius: 4,
            tension: 0.25,
            spanGaps: true,
            fill: false
        }
    ];
    if (tieneHr) {
        tempDatasets.push({
            label: 'HR (%)',
            data: serieH.hr,
            yAxisID: 'y1',
            borderColor: dark ? '#38bdf8' : '#0284c7',
            backgroundColor: dark ? '#38bdf8' : '#0284c7',
            borderWidth: 1.8,
            borderDash: [4, 3],
            pointRadius: 1.5,
            tension: 0.25,
            spanGaps: true,
            fill: false
        });
    }

    const tempScales = {
        x: {
            grid: { display: false },
            ticks: { color: textColor, font: { size: 9, weight: '400' }, autoSkip: true, maxTicksLimit: 9, maxRotation: 40, minRotation: 0 }
        },
        y: {
            position: 'left',
            grace: '10%',
            grid: { color: gridColor },
            ticks: { color: textColor, font: { size: 10, weight: '400' }, callback: v => `${v}°` }
        }
    };
    if (tieneHr) {
        tempScales.y1 = {
            position: 'right',
            min: 0,
            max: 108,
            grid: { drawOnChartArea: false },
            ticks: {
                stepSize: 20,
                color: dark ? '#7dd3fc' : '#0284c7',
                font: { size: 10, weight: '400' },
                callback: v => (v <= 100 ? `${v} %` : '')
            }
        };
    }

    tempChartInstance = new Chart(ctxTemp, {
        type: 'line',
        plugins: [frostThresholdPlugin],
        data: { labels: serieH.etiquetas, datasets: tempDatasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                frostThreshold: { enabled: true },
                legend: {
                    display: true,
                    position: 'top',
                    // labels: { color: textColor, boxWidth: 10, font: { size: 11, weight: '400' } }
                    labels: {
                        color: textColor,
                        boxWidth: 10,
                        font: { size: 11, weight: '400' },
                        generateLabels: chart => Chart.defaults.plugins.legend.labels.generateLabels(chart)
                            .map(item => ({ ...item, lineDash: [] }))
                    }
                }
            },
            scales: tempScales
        }
    });

    const tieneViento = (serieH.viento_vel || []).some(v => v !== null && v !== undefined);
    const precDatasets = [
        {
            type: 'bar',
            label: 'Precip. (mm)',
            data: serieH.precip,
            yAxisID: 'y',
            backgroundColor: barColor,
            borderRadius: 3
        }
    ];
    if (tieneViento) {
        precDatasets.push({
            type: 'line',
            label: 'Viento (m/s)',
            data: serieH.viento_vel,
            yAxisID: 'y1',
            borderColor: dark ? '#fbbf24' : '#d97706',
            backgroundColor: dark ? '#fbbf24' : '#d97706',
            borderWidth: 1.9,
            pointRadius: 1.5,
            tension: 0.25,
            spanGaps: true,
            fill: false
        });
    }

    const precScales = {
        x: {
            grid: { display: false },
            ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9, maxRotation: 40, minRotation: 0 }
        },
        y: {
            beginAtZero: true,
            grace: '10%',
            position: 'left',
            grid: { color: gridColor },
            ticks: { color: textColor, font: { size: 10, weight: '400' }, callback: v => `${v} mm` }
        }
    };
    if (tieneViento) {
        precScales.y1 = {
            beginAtZero: true,
            grace: '10%',
            position: 'right',
            grid: { drawOnChartArea: false },
            ticks: { color: dark ? '#fcd34d' : '#b45309', font: { size: 9.5, weight: '400' }, callback: v => `${v} m/s` }
        };
    }

    precipChartInstance = new Chart(ctxPrecip, {
        data: { labels: serieH.etiquetas, datasets: precDatasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } }
                }
            },
            scales: precScales
        }
    });
}

function colorSectorViento(vAvg, dark) {
    if (vAvg >= 7) return dark ? 'rgba(248, 113, 113, 0.78)' : 'rgba(220, 38, 38, 0.75)';
    if (vAvg >= 4) return dark ? 'rgba(251, 191, 36, 0.78)' : 'rgba(217, 119, 6, 0.75)';
    if (vAvg >= 2) return dark ? 'rgba(56, 189, 248, 0.78)' : 'rgba(2, 132, 199, 0.75)';
    return dark ? 'rgba(45, 212, 191, 0.76)' : 'rgba(13, 110, 110, 0.72)';
}

function actualizarGraficasViento(nombreEstacion, serieH) {
    ultimoNombreGrafica = nombreEstacion;
    document.getElementById('chart-station-title').textContent = nombreEstacion;

    const stats = calcularEstadisticasViento(serieH);
    if (!stats) return;

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.18)' : '#e2e8f0';

    const ctxRose = document.getElementById('tempChart').getContext('2d');
    const ctxSpeed = document.getElementById('precipChart').getContext('2d');

    if (tempChartInstance) tempChartInstance.destroy();
    if (precipChartInstance) precipChartInstance.destroy();

    const bgColors = stats.velPromSector.map(v => colorSectorViento(v, dark));
    const borderColors = dark ? '#0f172a' : '#ffffff';

    tempChartInstance = new Chart(ctxRose, {
        type: 'polarArea',
        data: {
            labels: SECTORES_VIENTO,
            datasets: [{
                label: 'Frecuencia (%)',
                data: stats.frecuencias,
                backgroundColor: bgColors,
                borderColor: borderColors,
                borderWidth: 1.5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            startAngle: -22.5,
            plugins: {
                legend: { display: false },
                title: {
                    display: true,
                    text: 'Rosa de los Vientos — Frecuencia (%) 48 h',
                    color: textColor,
                    font: { size: 11, weight: '700' },
                    padding: { top: 0, bottom: 4 }
                },
                tooltip: {
                    callbacks: {
                        title: items => {
                            const idx = items[0].dataIndex;
                            return `${SECTORES_VIENTO[idx]} (${SECTORES_NOMBRE[idx]})`;
                        },
                        label: item => {
                            const idx = item.dataIndex;
                            const lines = [`Frecuencia: ${stats.frecuencias[idx]}% (${stats.conteo[idx]} reg.)`];
                            if (stats.velPromSector[idx] > 0) {
                                lines.push(`Vel. prom.: ${stats.velPromSector[idx]} m/s`);
                                lines.push(`Vel. máx.: ${stats.maxVelSector[idx]} m/s`);
                            }
                            return lines;
                        }
                    }
                }
            },
            scales: {
                r: {
                    startAngle: -22.5,
                    beginAtZero: true,
                    grid: { color: gridColor },
                    angleLines: { display: true, color: gridColor },
                    ticks: {
                        color: textColor,
                        backdropColor: 'transparent',
                        font: { size: 9 },
                        callback: v => `${v}%`
                    },
                    pointLabels: {
                        display: true,
                        centerPointLabels: true,
                        color: dark ? '#f1f5f9' : '#0f172a',
                        font: { size: 11, weight: '700' }
                    }
                }
            }
        }
    });

    const dirs = serieH.viento_dir || [];
    precipChartInstance = new Chart(ctxSpeed, {
        type: 'line',
        data: {
            labels: serieH.etiquetas,
            datasets: [{
                label: 'Velocidad del viento (m/s)',
                data: serieH.viento_vel,
                borderColor: dark ? '#fbbf24' : '#d97706',
                backgroundColor: dark ? '#fbbf24' : '#d97706',
                borderWidth: 2.2,
                pointRadius: 2,
                pointHoverRadius: 5,
                tension: 0.25,
                spanGaps: true,
                fill: false
            }]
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
                },
                tooltip: {
                    callbacks: {
                        label: item => {
                            const v = item.parsed.y;
                            const d = dirs[item.dataIndex];
                            const dirTxt = d !== null && d !== undefined
                                ? ` • ${SECTORES_VIENTO[gradosASectorIdx(d)]} (${Math.round(d)}°)`
                                : '';
                            return `Viento: ${v !== null ? v + ' m/s' : '--'}${dirTxt}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { size: 9 }, autoSkip: true, maxTicksLimit: 9, maxRotation: 40, minRotation: 0 }
                },
                y: {
                    beginAtZero: true,
                    grace: '10%',
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 10, weight: '400' }, callback: v => `${v} m/s` }
                }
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
    if (!datosEstacionActual) return;
    const d = datosEstacionActual;
    const vista = fuenteDatosActiva === 'open_meteo' ? d.open_meteo : d.senamhi;
    if (!vista) return;

    document.getElementById('btn-src-senamhi').classList.toggle('active', fuenteDatosActiva === 'senamhi');
    document.getElementById('btn-src-openmeteo').classList.toggle('active', fuenteDatosActiva === 'open_meteo');

    const tieneHoraria = Boolean(vista.serie_horaria && vista.serie_horaria.etiquetas && vista.serie_horaria.etiquetas.length > 0);
    const tieneVientoRosa = Boolean(tieneHoraria && calcularEstadisticasViento(vista.serie_horaria));

    const btnDia = document.getElementById('btn-mode-diario');
    const btnHor = document.getElementById('btn-mode-horario');
    const btnVie = document.getElementById('btn-mode-viento');
    if (btnHor && btnDia && btnVie) {
        btnHor.disabled = !tieneHoraria;
        btnHor.title = tieneHoraria
            ? 'Ver evolución horaria de las últimas 48 horas'
            : 'Disponible en estaciones Automáticas (EMA) o en Open-Meteo';

        btnVie.disabled = !tieneVientoRosa;
        btnVie.title = tieneVientoRosa
            ? 'Ver Rosa de los Vientos y velocidad horaria (48 h)'
            : 'Disponible en estaciones Automáticas con sensor de viento o en Open-Meteo';

        if (!tieneHoraria && modoGrafica === 'horario') modoGrafica = 'diario';
        if (!tieneVientoRosa && modoGrafica === 'viento') modoGrafica = 'diario';

        btnDia.classList.toggle('active', modoGrafica === 'diario');
        btnHor.classList.toggle('active', modoGrafica === 'horario');
        btnVie.classList.toggle('active', modoGrafica === 'viento');
    }

    const act = vista.actual || {};
    const serie = vista.serie || { fechas: [], tmax: [], tmin: [], precip: [] };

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

    actualizarAlertasYDeltaKpi(act, serie);

    const rangeBadge = document.getElementById('chart-range-badge');
    if ((modoGrafica === 'horario' || modoGrafica === 'viento') && tieneHoraria) {
        const et = vista.serie_horaria.etiquetas;
        const icono = modoGrafica === 'viento' ? '🧭' : '🕒';
        rangeBadge.textContent = `${icono} ${et[0]} al ${et[et.length - 1]}`;
        rangeBadge.classList.remove('diferido');
    } else if (fuenteDatosActiva === 'senamhi' && vista.es_historico_diferido) {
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
            vista.mensaje || 'Sin datos disponibles en esta fuente para la estación seleccionada.';
        emptyBox.querySelector('button').style.display = fuenteDatosActiva === 'senamhi' ? 'inline-block' : 'none';
        document.getElementById('chart-station-title').textContent = `${d.nombre} (${d.cod_old || d.cod})`;
        document.getElementById('charts-summary-bar').style.display = 'none';
        if (tempChartInstance) { tempChartInstance.destroy(); tempChartInstance = null; }
        if (precipChartInstance) { precipChartInstance.destroy(); precipChartInstance = null; }
    } else {
        emptyBox.style.display = 'none';
        const etiquetaCod = fuenteDatosActiva === 'senamhi' ? (d.cod_old || d.cod) : d.cod;
        actualizarResumenPeriodo(serie, vista.serie_horaria);
        if (modoGrafica === 'viento' && tieneVientoRosa) {
            actualizarGraficasViento(`${d.nombre} (${etiquetaCod})`, vista.serie_horaria);
        } else if (modoGrafica === 'horario' && tieneHoraria) {
            actualizarGraficasHorarias(`${d.nombre} (${etiquetaCod})`, vista.serie_horaria);
        } else {
            actualizarGraficas(`${d.nombre} (${etiquetaCod})`, serie);
        }
    }
}

function renderChartUltraHd(chartInst, cssW, cssH, dpr = 5) {
    // En Chart.js con responsive: false, off.width/height deben ser las dimensiones lógicas CSS;
    // Chart.js multiplica internamente por devicePixelRatio para generar el bitmap Ultra-HD exacto.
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
    if (!tempChartInstance || !precipChartInstance || !datosEstacionActual) return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';

    // Renderizado nativo en Ultra-HD (5x DPR ≈ calidad impresión / nitidez al hacer zoom)
    const dpr = 5;
    const w1 = 620;
    const w2 = 540;
    const chartH = 360;
    const pad = 24;
    const headerH = 62;
    const gap = 22;

    const snap1 = renderChartUltraHd(tempChartInstance, w1, chartH, dpr);
    const snap2 = renderChartUltraHd(precipChartInstance, w2, chartH, dpr);

    const logW = w1 + w2 + pad * 2 + gap;
    const logH = chartH + headerH + pad * 2;

    const cv = document.createElement('canvas');
    cv.width = Math.round(logW * dpr);
    cv.height = Math.round(logH * dpr);
    const ctx = cv.getContext('2d');

    ctx.save();
    ctx.scale(dpr, dpr);

    // Fondo general
    ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, logW, logH);

    // Marcos suaves alrededor de cada gráfica
    ctx.fillStyle = dark ? '#111827' : '#fafcfd';
    ctx.strokeStyle = dark ? '#263244' : '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.fillRect(pad - 6, pad + headerH - 6, w1 + 12, chartH + 12);
    ctx.strokeRect(pad - 6, pad + headerH - 6, w1 + 12, chartH + 12);
    ctx.fillRect(pad + w1 + gap - 6, pad + headerH - 6, w2 + 12, chartH + 12);
    ctx.strokeRect(pad + w1 + gap - 6, pad + headerH - 6, w2 + 12, chartH + 12);

    const d = datosEstacionActual;
    const vista = fuenteDatosActiva === 'open_meteo' ? d.open_meteo : d.senamhi;

    // Encabezado nítido
    ctx.fillStyle = dark ? '#2dd4bf' : '#0d6e6e';
    ctx.font = '800 20px Inter, sans-serif';
    ctx.fillText(`Estación: ${d.nombre} (${d.cod_old || d.cod})`, pad, pad + 18);

    ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    ctx.font = '600 12.5px Inter, sans-serif';
    const modoTxt = modoGrafica === 'viento'
        ? 'Rosa de los Vientos y velocidad (48 h)'
        : (modoGrafica === 'horario' ? 'Serie horaria 48 h' : `Serie diaria (${vista?.rango_fechas || ''})`);
    ctx.fillText(`${vista?.fuente || ''} • ${modoTxt}`, pad, pad + 38);

    // Línea de resumen estadístico
    const sumBar = document.getElementById('charts-summary-bar');
    if (sumBar && sumBar.style.display !== 'none') {
        const chipsTxt = Array.from(sumBar.querySelectorAll('.summary-chip'))
            .map(el => el.textContent.trim())
            .join('   |   ');
        ctx.fillStyle = dark ? '#cbd5e1' : '#334155';
        ctx.font = '600 11px Inter, sans-serif';
        ctx.fillText(chipsTxt, pad, pad + 54);
    }

    ctx.restore();

    // Pegar bitmaps Ultra-HD ajustados exactamente dentro de cada recuadro
    ctx.drawImage(
        snap1,
        Math.round(pad * dpr),
        Math.round((pad + headerH) * dpr),
        Math.round(w1 * dpr),
        Math.round(chartH * dpr)
    );
    ctx.drawImage(
        snap2,
        Math.round((pad + w1 + gap) * dpr),
        Math.round((pad + headerH) * dpr),
        Math.round(w2 * dpr),
        Math.round(chartH * dpr)
    );

    const link = document.createElement('a');
    const slug = `${d.nombre}_${d.cod}_${fuenteDatosActiva}_${modoGrafica}`.replace(/[^\w-]+/g, '_');
    link.download = `graficas_${slug}_HD.png`;
    link.href = cv.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function cambiarFuenteDatosEstacion(nuevaFuente) {
    fuenteDatosActiva = nuevaFuente === 'open_meteo' ? 'open_meteo' : 'senamhi';
    renderizarVistaFuenteEstacion();
}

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
