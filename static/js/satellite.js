// ==========================================================
// VISOR SATELITAL SENAMHI MULTIBANDA + DELIMITACIÓN REGIONAL / PUNO
// ==========================================================
const satViewport = document.getElementById('sat-viewport');
const satStage = document.getElementById('sat-stage');
const satImg = document.getElementById('sat-img');
const satOverlaySvg = document.getElementById('sat-overlay-svg');
const satLoading = document.getElementById('sat-loading');

let esSenamhiNativo = true;
let satAreaActual = 'Per';
let satBandaActual = 'C13';
let satBbox = [-89.0, -19.0, -60.0, 3.0]; // [lonMin, latMin, lonMax, latMax]
let satImgNaturalW = 1581;
let satImgNaturalH = 1296;
let satMapYTop = 49;
let satMapHeight = 1200;
let satAspect = 1581 / 1296;

let peruDepartamentosGeo = null;
let mostrarLimites = true;

let satVista = 'peru';
let satFrames = [];
let satReadyUrls = [];
let satLoadedImages = [];
let satIndex = 0;
let satPlaying = true;
let satTimer = null;
let satReqToken = 0;

let baseHeight = 500;
let satZoom = 1.0;
let satTx = 0;
let satTy = 0;
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let startTx = 0;
let startTy = 0;

// Detecta con precisión subpíxel dónde termina la franja negra superior de SENAMHI
function calibrarGeometriaImagen(imgEl) {
    const w = imgEl.naturalWidth || 1581;
    const h = imgEl.naturalHeight || 1296;
    satImgNaturalW = w;
    satImgNaturalH = h;
    satAspect = w / h;

    if (!esSenamhiNativo) {
        satMapYTop = 0;
        satMapHeight = h;
        return;
    }

    const [lonMin, latMin, lonMax, latMax] = satBbox;
    const dLon = lonMax - lonMin;
    const dLat = latMax - latMin;
    satMapHeight = w * (dLat / dLon);

    // Valores calibrados exactos para las plantillas oficiales de SENAMHI
    let yTopFallback = 49;
    if (w === 1400 && h >= 1180) yTopFallback = 64;
    else if (w === 1400 && h <= 1060) yTopFallback = 56;
    else if (h === 1296) yTopFallback = 49;

    try {
        const probeW = Math.min(480, w);
        const probeH = Math.min(120, h);
        const cv = document.createElement('canvas');
        cv.width = probeW;
        cv.height = probeH;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(imgEl, 0, 0, probeW, probeH, 0, 0, probeW, probeH);
        const imgData = ctx.getImageData(0, 0, probeW, probeH).data;

        // Escanear columnas centrales/izquierdas libres del logo y textos superiores
        const sampleXs = [Math.floor(probeW * 0.42), Math.floor(probeW * 0.55), Math.floor(probeW * 0.68)];
        let detectedY = null;
        for (let y = 38; y < probeH; y++) {
            let nonBlack = 0;
            for (const sx of sampleXs) {
                const idx = (y * probeW + sx) * 4;
                if (imgData[idx] + imgData[idx + 1] + imgData[idx + 2] > 36) {
                    nonBlack++;
                }
            }
            if (nonBlack >= 2) {
                detectedY = y;
                break;
            }
        }
        satMapYTop = (detectedY !== null && Math.abs(detectedY - yTopFallback) <= 18) ? detectedY : yTopFallback;
    } catch (_) {
        satMapYTop = yTopFallback;
    }
}

function proyectarLonLatAPixel(lon, lat) {
    const [lonMin, latMin, lonMax, latMax] = satBbox;
    const x = ((lon - lonMin) / (lonMax - lonMin)) * satImgNaturalW;
    const y = satMapYTop + ((latMax - lat) / (latMax - latMin)) * satMapHeight;
    return [x, y];
}

function obtenerAnillosPoligono(geometry) {
    if (!geometry) return [];
    if (geometry.type === 'Polygon') return geometry.coordinates;
    if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
    return [];
}

function construirPathSvgFeature(feat) {
    const rings = obtenerAnillosPoligono(feat.geometry);
    const comandos = [];
    for (const ring of rings) {
        if (!ring || ring.length < 3) continue;
        for (let i = 0; i < ring.length; i++) {
            const [x, y] = proyectarLonLatAPixel(ring[i][0], ring[i][1]);
            comandos.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        comandos.push('Z');
    }
    return comandos.join(' ');
}

function calcularCentroideAnilloPrincipal(feat) {
    const rings = obtenerAnillosPoligono(feat.geometry);
    if (!rings.length) return null;
    let mayor = rings[0];
    for (const r of rings) {
        if (r.length > mayor.length) mayor = r;
    }
    let sumLon = 0, sumLat = 0;
    for (const pt of mayor) {
        sumLon += pt[0];
        sumLat += pt[1];
    }
    return [sumLon / mayor.length, sumLat / mayor.length];
}

function renderizarOverlayRegionesSatelite() {
    satOverlaySvg.style.display = mostrarLimites ? 'block' : 'none';
    document.getElementById('sat-puno-legend').style.display = mostrarLimites ? 'flex' : 'none';
    if (!peruDepartamentosGeo || !peruDepartamentosGeo.features) return;

    const w = satImgNaturalW;
    const h = satImgNaturalH;
    satOverlaySvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    satOverlaySvg.setAttribute('preserveAspectRatio', 'none');

    const pathsOtros = [];
    const labelsVecinos = [];
    let pathPuno = '';
    let centroPunoPx = null;
    const vecinosSur = new Set(['CUSCO', 'AREQUIPA', 'MOQUEGUA', 'TACNA', 'MADRE DE DIOS', 'APURIMAC']);

    for (const feat of peruDepartamentosGeo.features) {
        const props = feat.properties || {};
        const nom = String(props.NOMBDEP || props.NAME_1 || '').toUpperCase().trim();
        const d = construirPathSvgFeature(feat);
        if (!d) continue;

        if (nom.includes('PUNO')) {
            pathPuno = d;
            const c = calcularCentroideAnilloPrincipal(feat);
            if (c) centroPunoPx = proyectarLonLatAPixel(c[0], c[1]);
        } else {
            pathsOtros.push(d);
            if (vecinosSur.has(nom)) {
                const c = calcularCentroideAnilloPrincipal(feat);
                if (c) {
                    const [cx, cy] = proyectarLonLatAPixel(c[0], c[1]);
                    if (cx > 25 && cx < w - 25 && cy > satMapYTop + 18 && cy < satMapYTop + satMapHeight - 18) {
                        labelsVecinos.push({ nom, cx, cy });
                    }
                }
            }
        }
    }

    const otrosJoined = pathsOtros.join(' ');
    const fontNeighbor = satAreaActual === 'SPe' ? 16 : 12.5;
    const fontPuno = satAreaActual === 'SPe' ? 23 : 16.5;

    let svgHtml = `
        <defs>
            <clipPath id="sat-map-clip">
                <rect x="0" y="${satMapYTop.toFixed(1)}" width="${w}" height="${satMapHeight.toFixed(1)}" />
            </clipPath>
        </defs>
        <g clip-path="url(#sat-map-clip)">
            <path d="${otrosJoined}" fill="none" stroke="rgba(0,0,0,0.68)" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
            <path d="${otrosJoined}" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="1.2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
    `;

    if (pathPuno) {
        svgHtml += `
            <path d="${pathPuno}" fill="rgba(253, 224, 71, 0.08)" stroke="rgba(0,0,0,0.94)" stroke-width="4.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
            <path d="${pathPuno}" fill="none" stroke="#fde047" stroke-width="2.35" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        `;
    }

    for (const lb of labelsVecinos) {
        svgHtml += `
            <text x="${lb.cx.toFixed(1)}" y="${lb.cy.toFixed(1)}" text-anchor="middle" dominant-baseline="middle"
                  fill="rgba(241,245,249,0.88)" stroke="rgba(0,0,0,0.88)" stroke-width="3.2" paint-order="stroke"
                  font-size="${fontNeighbor}" font-weight="700" letter-spacing="0.4">${lb.nom}</text>
        `;
    }

    if (centroPunoPx) {
        svgHtml += `
            <text x="${centroPunoPx[0].toFixed(1)}" y="${centroPunoPx[1].toFixed(1)}" text-anchor="middle" dominant-baseline="middle"
                  fill="#fde047" stroke="#000000" stroke-width="4.2" paint-order="stroke"
                  font-size="${fontPuno}" font-weight="800" letter-spacing="1">PUNO</text>
        `;
    }

    svgHtml += `</g>`;
    satOverlaySvg.innerHTML = svgHtml;
}

function toggleLimitesRegionales() {
    mostrarLimites = !mostrarLimites;
    document.getElementById('btn-toggle-borders').classList.toggle('active', mostrarLimites);
    renderizarOverlayRegionesSatelite();
}

async function cargarPeruGeojsonSatelite() {
    try {
        const res = await fetch('/api/peru-geojson');
        peruDepartamentosGeo = await res.json();
        renderizarOverlayRegionesSatelite();
    } catch (err) {
        console.error('Error cargando regiones de Perú:', err);
    }
}

// Encuadres calculados geográficamente para centrar Puno al milímetro en cualquier sector/banda
function obtenerPresetVista(vista) {
    if (vista === 'puno') {
        const [px, py] = proyectarLonLatAPixel(-69.95, -15.25);
        const u = Math.max(0.05, Math.min(0.95, px / satImgNaturalW));
        const v = Math.max(0.05, Math.min(0.95, py / satImgNaturalH));
        const zoom = !esSenamhiNativo ? 3.8 : (satAreaActual === 'SPe' ? 1.85 : 2.85);
        return { u, v, zoom };
    }
    if (esSenamhiNativo) {
        return { u: 0.500, v: 0.500, zoom: 1.00 };
    }
    return { u: 0.242, v: 0.678, zoom: 2.02 };
}

function actualizarBaseSize() {
    const vw = satViewport.clientWidth || 500;
    const vh = satViewport.clientHeight || 480;
    baseHeight = esSenamhiNativo
        ? Math.min(vh, vw / satAspect)
        : Math.max(vh, vw / satAspect);
}

function renderSatLayout(suave = false) {
    satStage.classList.toggle('smooth', suave);
    const vw = satViewport.clientWidth;
    const vh = satViewport.clientHeight;
    const stageH = Math.round(baseHeight * satZoom);
    const stageW = Math.round(stageH * satAspect);

    satTx = stageW >= vw ? Math.min(0, Math.max(vw - stageW, satTx)) : (vw - stageW) / 2;
    satTy = stageH >= vh ? Math.min(0, Math.max(vh - stageH, satTy)) : (vh - stageH) / 2;

    satStage.style.width = `${stageW}px`;
    satStage.style.height = `${stageH}px`;
    satStage.style.left = `${Math.round(satTx)}px`;
    satStage.style.top = `${Math.round(satTy)}px`;
}

function actualizarBotonesSectorVista() {
    document.getElementById('btn-area-Per').classList.toggle('active', satAreaActual === 'Per' && satVista === 'peru');
    document.getElementById('btn-area-SPe').classList.toggle('active', satAreaActual === 'SPe' && satVista === 'peru');
    document.getElementById('btn-view-puno').classList.toggle('active', satVista === 'puno');
}

function irAVista(vista, conAnimacion = true) {
    satVista = vista;
    actualizarBotonesSectorVista();

    actualizarBaseSize();
    const p = obtenerPresetVista(vista);
    const vw = satViewport.clientWidth;
    const vh = satViewport.clientHeight;
    satZoom = p.zoom;
    const stageH = baseHeight * satZoom;
    const stageW = stageH * satAspect;
    satTx = vw / 2 - p.u * stageW;
    satTy = vh / 2 - p.v * stageH;
    renderSatLayout(conAnimacion);
}

async function cambiarSectorYVista(nuevaArea, vistaDestino = 'peru') {
    if (nuevaArea !== satAreaActual) {
        satAreaActual = nuevaArea;
        satVista = vistaDestino;
        actualizarBotonesSectorVista();
        await cargarCatalogoBandas(satAreaActual, satBandaActual);
        await cargarSatelite(false);
    } else {
        irAVista(vistaDestino, true);
    }
}

async function cambiarBandaSatelite(nuevaBanda) {
    if (!nuevaBanda) return;
    satBandaActual = nuevaBanda;
    await cargarSatelite(false);
}

async function cargarCatalogoBandas(area = 'Per', bandaPreferida = 'C13') {
    try {
        const res = await fetch(`/api/satelite/bandas?area=${encodeURIComponent(area)}`);
        const data = await res.json();
        const sel = document.getElementById('sat-band-select');
        sel.innerHTML = '';

        let existePreferida = false;
        for (const grp of (data.grupos || [])) {
            const optGrp = document.createElement('optgroup');
            optGrp.label = grp.group;
            for (const it of (grp.items || [])) {
                const opt = document.createElement('option');
                opt.value = it.code;
                opt.textContent = it.label;
                if (it.code === bandaPreferida) existePreferida = true;
                optGrp.appendChild(opt);
            }
            sel.appendChild(optGrp);
        }

        satBandaActual = existePreferida ? bandaPreferida : 'C13';
        sel.value = satBandaActual;
    } catch (err) {
        console.error('Error cargando catálogo de bandas:', err);
    }
}

function ajustarZoom(factor, cx = null, cy = null) {
    const vw = satViewport.clientWidth;
    const vh = satViewport.clientHeight;
    const fx = cx !== null ? cx : vw / 2;
    const fy = cy !== null ? cy : vh / 2;

    const oldH = baseHeight * satZoom;
    const oldW = oldH * satAspect;
    const uAct = (fx - satTx) / oldW;
    const vAct = (fy - satTy) / oldH;

    satZoom = Math.max(1.0, Math.min(6.0, satZoom * factor));
    const newH = baseHeight * satZoom;
    const newW = newH * satAspect;
    satTx = fx - uAct * newW;
    satTy = fy - vAct * newH;
    renderSatLayout(false);
}

satViewport.addEventListener('mousedown', e => {
    if (e.target.closest('.sat-zoom-tools')) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    startTx = satTx;
    startTy = satTy;
});

window.addEventListener('mousemove', e => {
    if (!isDragging) return;
    satTx = startTx + (e.clientX - dragStartX);
    satTy = startTy + (e.clientY - dragStartY);
    renderSatLayout(false);
});

window.addEventListener('mouseup', () => {
    isDragging = false;
});

satViewport.addEventListener('wheel', e => {
    e.preventDefault();
    const rect = satViewport.getBoundingClientRect();
    ajustarZoom(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });

window.addEventListener('resize', () => irAVista(satVista, false));

function aplicarModoVisualSatelite(nativo, origenTexto, bandaLabel) {
    esSenamhiNativo = nativo;
    document.getElementById('senamhi-topbar').style.display = nativo ? 'none' : 'flex';
    document.getElementById('senamhi-colorbar-wrap').style.display = nativo ? 'none' : 'block';
    document.getElementById('sat-cap-legend').style.display = nativo ? 'none' : 'flex';

    const badge = document.getElementById('sat-origin-badge');
    badge.textContent = nativo
        ? (satAreaActual === 'SPe' ? 'SENAMHI Sur HD' : 'SENAMHI Oficial')
        : 'Respaldo NOAA';
    badge.title = origenTexto || '';

    if (bandaLabel) {
        document.getElementById('sat-panel-heading').textContent = `Satélite GOES-19 — ${bandaLabel}`;
    }
}

function mostrarFrame(idx) {
    if (!satFrames.length) return;
    satIndex = idx % satFrames.length;
    const frame = satFrames[satIndex];
    const urlVerificada = satReadyUrls[satIndex];

    if (urlVerificada) {
        satImg.src = urlVerificada;
        satImg.style.display = 'block';
        satLoading.style.display = 'none';
    }

    document.getElementById('sat-hora-peru').textContent = `${frame.hora_peru} [Hora Perú]`;
    document.getElementById('sat-hora-gmt').textContent = `${frame.hora_gmt} [Hora GMT]`;
    document.getElementById('sat-player-time').textContent = `${frame.hora_peru} PET`;
    document.getElementById('sat-counter').textContent = `${satIndex + 1} / ${satFrames.length}`;
    const pct = satFrames.length > 1 ? (satIndex / (satFrames.length - 1)) * 100 : 100;
    document.getElementById('sat-progress-fill').style.width = `${pct}%`;
}

function iniciarLoopSat() {
    if (satTimer) clearInterval(satTimer);
    satTimer = setInterval(() => {
        if (!satPlaying || satFrames.length <= 1) return;
        const siguiente = (satIndex + 1) % satFrames.length;
        if (satReadyUrls[siguiente]) {
            mostrarFrame(siguiente);
        }
    }, 480);
}

function togglePlaySat() {
    satPlaying = !satPlaying;
    document.getElementById('play-pause-btn').textContent = satPlaying ? '❚❚' : '▶';
}

function saltarFrame(e) {
    if (!satFrames.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (satFrames.length - 1));
    if (satReadyUrls[idx]) mostrarFrame(idx);
}

async function cargarSatelite(forzar = false) {
    const myToken = ++satReqToken;
    satLoading.innerHTML = `<div class="sat-spinner"></div><span id="sat-loading-text">Cargando secuencia GOES-19 (${satBandaActual}) de SENAMHI...</span>`;
    satLoading.style.display = 'flex';

    try {
        const params = new URLSearchParams({
            banda: satBandaActual,
            area: satAreaActual,
        });
        if (forzar) params.set('refresh', '1');

        const res = await fetch(`/api/satelite?${params.toString()}`);
        const data = await res.json();
        if (myToken !== satReqToken) return;

        if (Array.isArray(data.bbox) && data.bbox.length === 4) {
            satBbox = data.bbox;
        }
        aplicarModoVisualSatelite(Boolean(data.es_senamhi_nativo), data.origen, data.banda_label);

        satFrames = data.frames || [];
        if (!satFrames.length) {
            satLoading.innerHTML = `<span>${data.mensaje || 'No hay fotogramas disponibles en este horario para esta banda.'}</span>`;
            return;
        }

        satReadyUrls = new Array(satFrames.length).fill(null);
        satLoadedImages = new Array(satFrames.length).fill(null);
        let listos = 0;
        let geometriaCalibrada = false;

        satFrames.forEach((f, i) => {
            const pre = new Image();
            pre.crossOrigin = 'anonymous';
            pre.onload = () => {
                if (myToken !== satReqToken) return;
                if (pre.naturalWidth > 0 && pre.naturalHeight > 0) {
                    satReadyUrls[i] = f.url;
                    satLoadedImages[i] = pre;
                    listos++;

                    if (!geometriaCalibrada) {
                        geometriaCalibrada = true;
                        calibrarGeometriaImagen(pre);
                        renderizarOverlayRegionesSatelite();
                        irAVista(satVista, false);
                    }

                    if (listos === 1 || i === satFrames.length - 1) {
                        mostrarFrame(i);
                    }
                    if (listos === 2) {
                        iniciarLoopSat();
                    }
                }
            };
            pre.src = f.url;
        });
    } catch (err) {
        console.error('Error cargando satélite:', err);
        if (myToken === satReqToken) {
            satLoading.innerHTML = '<span>Error de conexión con el servicio satelital de SENAMHI.</span>';
        }
    }
}
