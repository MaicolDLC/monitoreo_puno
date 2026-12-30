// ==========================================================
// VISOR SATELITAL SENAMHI MULTIBANDA + DELIMITACIÓN REGIONAL / PUNO
// ==========================================================
const satViewport = document.getElementById('sat-viewport');
const satStage = document.getElementById('sat-stage');
const satImg = document.getElementById('sat-img');
const satOverlaySvg = document.getElementById('sat-overlay-svg');
const satLoading = document.getElementById('sat-loading');

const satViewport2 = document.getElementById('sat-viewport-2');
const satStage2 = document.getElementById('sat-stage-2');
const satImg2 = document.getElementById('sat-img-2');
const satOverlaySvg2 = document.getElementById('sat-overlay-svg-2');
const satLoading2 = document.getElementById('sat-loading-2');

let satSplitActivo = false;
let satCanalId2 = '';
let satBanda2 = 'C08';
let satFrames2 = [];
let satReadyUrls2 = [];
let satLoadedImages2 = [];
let satReqToken2 = 0;

let esSenamhiNativo = true;
let satProductoActual = 'goes19';
let satProductoLabel = 'GOES 19';
let satAreaActual = 'Per';
let satCanalIdActual = '342';
let satBandaActual = 'C13';
let satBbox = [-89.0, -19.0, -60.0, 3.0]; // [lonMin, latMin, lonMax, latMax]
let satBboxDisponible = true;
let satImgNaturalW = 1581;
let satImgNaturalH = 1296;
let satMapYTop = 49;
let satMapHeight = 1200;
let satAspect = 1581 / 1296;

let peruDepartamentosGeo = null;
let mostrarLimites = true;
let estacionSeleccionadaSat = null;

const SAT_SPEEDS = [
    { label: '0.5x', ms: 900 },
    { label: '1x', ms: 480 },
    { label: '2x', ms: 240 },
];
let satSpeedIdx = 1;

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

function escaparTextoSvg(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function actualizarEstacionEnSatelite(est) {
    if (!est || est.lat === undefined || est.lon === undefined) {
        estacionSeleccionadaSat = null;
    } else {
        estacionSeleccionadaSat = {
            nombre: est.nombre,
            cod: est.cod,
            lat: Number(est.lat),
            lon: Number(est.lon),
        };
    }
    const legSt = document.getElementById('legend-station-item');
    const legName = document.getElementById('legend-station-name');
    if (legSt && legName) {
        if (estacionSeleccionadaSat) {
            legSt.style.display = 'inline-flex';
            legName.textContent = estacionSeleccionadaSat.nombre;
        } else {
            legSt.style.display = 'none';
        }
    }
    renderizarOverlayRegionesSatelite();
}

function renderizarOverlayRegionesSatelite() {
    const tieneAlgo = satBboxDisponible && Boolean(satBbox) && (mostrarLimites || Boolean(estacionSeleccionadaSat));
    satOverlaySvg.style.display = tieneAlgo ? 'block' : 'none';
    if (satOverlaySvg2) satOverlaySvg2.style.display = tieneAlgo ? 'block' : 'none';
    document.getElementById('sat-puno-legend').style.display = tieneAlgo ? 'flex' : 'none';

    const legReg = document.getElementById('legend-regiones-item');
    const legPuno = document.getElementById('legend-puno-item');
    if (legReg) legReg.style.display = mostrarLimites ? 'inline-flex' : 'none';
    if (legPuno) legPuno.style.display = mostrarLimites ? 'inline-flex' : 'none';

    if (!satBboxDisponible || !satBbox) {
        satOverlaySvg.innerHTML = '';
        if (satOverlaySvg2) satOverlaySvg2.innerHTML = '';
        return;
    }

    const w = satImgNaturalW;
    const h = satImgNaturalH;
    satOverlaySvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    satOverlaySvg.setAttribute('preserveAspectRatio', 'none');

    let svgHtml = `
        <defs>
            <clipPath id="sat-map-clip">
                <rect x="0" y="${satMapYTop.toFixed(1)}" width="${w}" height="${satMapHeight.toFixed(1)}" />
            </clipPath>
        </defs>
        <g clip-path="url(#sat-map-clip)">
    `;

    if (mostrarLimites && peruDepartamentosGeo && peruDepartamentosGeo.features) {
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

        svgHtml += `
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
    }

    // Marcador de la estación seleccionada proyectada en coordenadas reales
    if (estacionSeleccionadaSat) {
        const [sx, sy] = proyectarLonLatAPixel(estacionSeleccionadaSat.lon, estacionSeleccionadaSat.lat);
        if (sx >= 0 && sx <= w && sy >= satMapYTop && sy <= satMapYTop + satMapHeight) {
            const rOuter = satAreaActual === 'SPe' ? 14 : 11;
            const rInner = satAreaActual === 'SPe' ? 6.5 : 5;
            const fontSt = satAreaActual === 'SPe' ? 17 : 13.5;
            const labelY = sy - rOuter - 7;
            svgHtml += `
                <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${rOuter}"
                        fill="rgba(239, 68, 68, 0.25)" stroke="#ffffff" stroke-width="1.6" vector-effect="non-scaling-stroke" />
                <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${rInner}"
                        fill="#ef4444" stroke="#ffffff" stroke-width="2" vector-effect="non-scaling-stroke" />
                <text x="${sx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" dominant-baseline="auto"
                      fill="#ffffff" stroke="#000000" stroke-width="4" paint-order="stroke"
                      font-size="${fontSt}" font-weight="800">${escaparTextoSvg(estacionSeleccionadaSat.nombre)}</text>
            `;
        }
    }

    svgHtml += `</g>`;
    satOverlaySvg.innerHTML = svgHtml;
    if (satOverlaySvg2) {
        satOverlaySvg2.setAttribute('viewBox', `0 0 ${w} ${h}`);
        satOverlaySvg2.setAttribute('preserveAspectRatio', 'none');
        satOverlaySvg2.innerHTML = svgHtml.replaceAll('sat-map-clip', 'sat-map-clip-2');
    }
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

    if (satStage2 && satSplitActivo) {
        satStage2.classList.toggle('smooth', suave);
        satStage2.style.width = `${stageW}px`;
        satStage2.style.height = `${stageH}px`;
        satStage2.style.left = `${Math.round(satTx)}px`;
        satStage2.style.top = `${Math.round(satTy)}px`;
    }
}

function actualizarBotonesSectorVista() {
    const btnPuno = document.getElementById('btn-view-puno');
    const btnBorders = document.getElementById('btn-toggle-borders');
    if (btnPuno) {
        btnPuno.disabled = !satBboxDisponible;
        btnPuno.classList.toggle('active', satBboxDisponible && satVista === 'puno');
        btnPuno.title = satBboxDisponible
            ? 'Enfocar directamente la Región Puno'
            : 'Zoom Puno disponible en sectores Per / SPe / CPe / NPe';
    }
    if (btnBorders) {
        btnBorders.disabled = !satBboxDisponible;
        btnBorders.classList.toggle('active', satBboxDisponible && mostrarLimites);
    }
}

function irAVista(vista, conAnimacion = true) {
    satVista = (vista === 'puno' && !satBboxDisponible) ? 'peru' : vista;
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

async function cambiarProductoSatelite(nuevoProducto) {
    if (!nuevoProducto) return;
    satProductoActual = nuevoProducto;
    const selProd = document.getElementById('sat-product-select');
    if (selProd && selProd.selectedOptions.length) {
        satProductoLabel = selProd.selectedOptions[0].textContent;
    }
    satVista = 'peru';
    await cargarCatalogoAreas(satProductoActual, satAreaActual);
    await cargarCatalogoBandas(satProductoActual, satAreaActual, satBandaActual);
    await cargarSatelite(false);
}

async function cambiarAreaSatelite(nuevaArea) {
    if (!nuevaArea) return;
    satAreaActual = nuevaArea;
    satVista = 'peru';
    await cargarCatalogoBandas(satProductoActual, satAreaActual, satBandaActual);
    await cargarSatelite(false);
}

async function cambiarCanalSatelite(nuevoId) {
    if (!nuevoId) return;
    satCanalIdActual = String(nuevoId);
    const sel = document.getElementById('sat-band-select');
    if (sel && sel.selectedOptions.length) {
        satBandaActual = sel.selectedOptions[0].dataset.code || satCanalIdActual;
    }
    await cargarSatelite(false);
}

async function cargarCatalogoProductos(productoPreferido = 'goes19') {
    try {
        const res = await fetch('/api/satelite/productos');
        const data = await res.json();
        const sel = document.getElementById('sat-product-select');
        const prods = data.productos || [];
        if (!prods.length) return;
        sel.innerHTML = '';
        let existe = false;
        for (const p of prods) {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.label;
            if (p.id === productoPreferido) existe = true;
            sel.appendChild(opt);
        }
        satProductoActual = existe ? productoPreferido : prods[0].id;
        sel.value = satProductoActual;
        if (sel.selectedOptions.length) {
            satProductoLabel = sel.selectedOptions[0].textContent;
        }
    } catch (err) {
        console.error('Error cargando satélites:', err);
    }
}

async function cargarCatalogoAreas(product = 'goes19', areaPreferida = 'Per') {
    try {
        const res = await fetch(`/api/satelite/areas?product=${encodeURIComponent(product)}`);
        const data = await res.json();
        const sel = document.getElementById('sat-area-select');
        const areas = data.areas || [];
        if (!areas.length) return;
        sel.innerHTML = '';
        let elegida = null;
        for (const a of areas) {
            const opt = document.createElement('option');
            opt.value = a.id;
            opt.textContent = a.label;
            if (a.id === areaPreferida) elegida = a.id;
            else if (!elegida && a.id.toLowerCase() === areaPreferida.toLowerCase()) elegida = a.id;
            sel.appendChild(opt);
        }
        if (!elegida) {
            const peruOpt = areas.find(a => a.id.toLowerCase() === 'per' || a.id.toLowerCase() === 'peru');
            elegida = peruOpt ? peruOpt.id : areas[0].id;
        }
        satAreaActual = elegida;
        sel.value = satAreaActual;
    } catch (err) {
        console.error('Error cargando áreas de satélite:', err);
    }
}

async function cargarCatalogoBandas(product = 'goes19', area = 'Per', codigoPreferido = 'C13') {
    try {
        const res = await fetch(
            `/api/satelite/bandas?product=${encodeURIComponent(product)}&area=${encodeURIComponent(area)}`
        );
        const data = await res.json();
        const sel = document.getElementById('sat-band-select');
        sel.innerHTML = '';

        let idElegido = null;
        let codigoElegido = null;
        let primerId = null;
        let primerCodigo = null;

        for (const grp of (data.grupos || [])) {
            const optGrp = document.createElement('optgroup');
            optGrp.label = grp.group;
            for (const it of (grp.items || [])) {
                const opt = document.createElement('option');
                opt.value = String(it.id);
                opt.dataset.code = it.code || String(it.id);
                opt.textContent = `${grp.group} · ${it.label}`;
                if (primerId === null) {
                    primerId = String(it.id);
                    primerCodigo = opt.dataset.code;
                }
                if (idElegido === null && codigoPreferido && it.code === codigoPreferido) {
                    idElegido = String(it.id);
                    codigoElegido = opt.dataset.code;
                }
                optGrp.appendChild(opt);
            }
            sel.appendChild(optGrp);
        }

        if (idElegido === null && product === 'goes19') {
            for (const opt of sel.querySelectorAll('option')) {
                if (opt.dataset.code === 'C13') {
                    idElegido = opt.value;
                    codigoElegido = 'C13';
                    break;
                }
            }
        }

        satCanalIdActual = idElegido || primerId || '';
        satBandaActual = codigoElegido || primerCodigo || '';
        if (satCanalIdActual) {
            sel.value = satCanalIdActual;
        }

        // Clonar catálogo completo en el selector de la 2da pantalla
        const sel2 = document.getElementById('sat-band-select-2');
        if (sel2) {
            sel2.innerHTML = sel.innerHTML;
            const preferidos2 = [satBanda2, 'C08', 'TCL', 'C09', 'C02', 'C13CP-FLASH10m'];
            let opt2 = null;
            for (const pref of preferidos2) {
                if (!pref || pref === satBandaActual) continue;
                opt2 = Array.from(sel2.querySelectorAll('option')).find(o => o.dataset.code === pref);
                if (opt2) break;
            }
            if (!opt2) {
                opt2 = Array.from(sel2.querySelectorAll('option')).find(o => o.value !== satCanalIdActual)
                    || sel2.querySelector('option');
            }
            if (opt2) {
                sel2.value = opt2.value;
                satCanalId2 = opt2.value;
                satBanda2 = opt2.dataset.code || opt2.value;
            }
        }
        if (satSplitActivo) {
            cargarSatelite2(false);
        }
    } catch (err) {
        console.error('Error cargando catálogo de canales:', err);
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

if (satViewport2) {
    satViewport2.addEventListener('mousedown', e => {
        if (e.target.closest('.sat-second-bar')) return;
        isDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        startTx = satTx;
        startTy = satTy;
    });
    satViewport2.addEventListener('wheel', e => {
        if (e.target.closest('.sat-second-bar')) return;
        e.preventDefault();
        const rect = satViewport2.getBoundingClientRect();
        ajustarZoom(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });
}

function toggleSatSplitView() {
    satSplitActivo = !satSplitActivo;
    const btn = document.getElementById('btn-sat-split');
    if (btn) btn.classList.toggle('active', satSplitActivo);
    if (satViewport2) satViewport2.style.display = satSplitActivo ? 'block' : 'none';
    requestAnimationFrame(() => {
        irAVista(satVista, false);
        renderizarOverlayRegionesSatelite();
    });
    if (satSplitActivo) {
        cargarSatelite2(false);
    }
}

async function cambiarCanalSatelite2(nuevoId) {
    if (!nuevoId) return;
    satCanalId2 = String(nuevoId);
    const sel2 = document.getElementById('sat-band-select-2');
    if (sel2 && sel2.selectedOptions.length) {
        satBanda2 = sel2.selectedOptions[0].dataset.code || satCanalId2;
    }
    await cargarSatelite2(false);
}

async function cargarSatelite2(forzar = false) {
    if (!satSplitActivo) return;
    const token2 = ++satReqToken2;
    if (satLoading2) satLoading2.style.display = 'flex';
    const timeEl = document.getElementById('sat-second-time');
    if (timeEl) timeEl.textContent = 'Cargando...';

    try {
        const params = new URLSearchParams({
            product: satProductoActual,
            area: satAreaActual,
            banda: satBanda2 || 'C08',
        });
        if (satCanalId2) params.set('id', satCanalId2);
        if (forzar) params.set('refresh', '1');

        const res = await fetch(`/api/satelite?${params.toString()}`);
        const data = await res.json();
        if (token2 !== satReqToken2) return;

        satFrames2 = data.frames || [];
        satReadyUrls2 = new Array(satFrames2.length).fill(null);
        satLoadedImages2 = new Array(satFrames2.length).fill(null);

        if (!satFrames2.length) {
            if (timeEl) timeEl.textContent = 'Sin imágenes';
            if (satLoading2) satLoading2.style.display = 'none';
            return;
        }

        const preload2 = satFrames2.map((fr, i) => new Promise(resolve => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                if (token2 !== satReqToken2) return resolve();
                satReadyUrls2[i] = fr.url;
                satLoadedImages2[i] = img;
                resolve();
            };
            img.onerror = () => resolve();
            img.src = fr.url;
        }));

        await Promise.race([
            Promise.all(preload2),
            new Promise(r => setTimeout(r, 8000))
        ]);
        if (token2 !== satReqToken2) return;

        if (satLoading2) satLoading2.style.display = 'none';
        sincronizarFrameSegundoCanal(satIndex, satFrames.length);
        renderSatLayout(false);
        renderizarOverlayRegionesSatelite();
    } catch (err) {
        console.error('Error cargando canal secundario:', err);
        if (timeEl) timeEl.textContent = 'Error';
        if (satLoading2) satLoading2.style.display = 'none';
    }
}

function sincronizarFrameSegundoCanal(idxMain, totalMain) {
    if (!satSplitActivo || !satFrames2.length || !satImg2) return;
    const ratio = totalMain > 1 ? (idxMain / (totalMain - 1)) : 1;
    const i2 = Math.max(0, Math.min(satFrames2.length - 1, Math.round(ratio * (satFrames2.length - 1))));
    const url2 = satReadyUrls2[i2] || satFrames2[i2]?.url;
    if (url2) {
        satImg2.src = url2;
        satImg2.style.display = 'block';
    }
    const timeEl = document.getElementById('sat-second-time');
    if (timeEl) {
        const fr2 = satFrames2[i2];
        timeEl.textContent = fr2?.hora_peru || fr2?.peru || '--';
    }
}

window.addEventListener('resize', () => irAVista(satVista, false));

function aplicarModoVisualSatelite(nativo, origenTexto, bandaLabel, productLabel) {
    esSenamhiNativo = nativo;
    document.getElementById('senamhi-topbar').style.display = nativo ? 'none' : 'flex';
    document.getElementById('senamhi-colorbar-wrap').style.display = nativo ? 'none' : 'block';
    document.getElementById('sat-cap-legend').style.display = nativo ? 'none' : 'flex';

    const badge = document.getElementById('sat-origin-badge');
    badge.textContent = nativo
        ? `SENAMHI · ${productLabel || satProductoLabel}`
        : 'Respaldo NOAA';
    badge.title = origenTexto || '';

    if (bandaLabel) {
        document.getElementById('sat-panel-heading').textContent =
            `Satélite ${productLabel || satProductoLabel} — ${bandaLabel}`;
    }
}

function mostrarFrame(idx) {
    if (!satFrames.length) return;
    satIndex = idx % satFrames.length;
    const frame = satFrames[satIndex];
    const urlVerificada = satReadyUrls[satIndex];
    sincronizarFrameSegundoCanal(satIndex, satFrames.length);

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
    }, SAT_SPEEDS[satSpeedIdx].ms);
}

function togglePlaySat() {
    satPlaying = !satPlaying;
    document.getElementById('play-pause-btn').textContent = satPlaying ? '❚❚' : '▶';
}

function pasoFrameSat(delta) {
    if (!satFrames.length) return;
    if (satPlaying) {
        satPlaying = false;
        document.getElementById('play-pause-btn').textContent = '▶';
    }
    const total = satFrames.length;
    for (let step = 1; step <= total; step++) {
        const cand = (satIndex + delta * step + total * 10) % total;
        if (satReadyUrls[cand]) {
            mostrarFrame(cand);
            return;
        }
    }
}

function cambiarVelocidadSat() {
    satSpeedIdx = (satSpeedIdx + 1) % SAT_SPEEDS.length;
    const btn = document.getElementById('sat-speed-btn');
    if (btn) btn.textContent = SAT_SPEEDS[satSpeedIdx].label;
    if (satFrames.length > 1) {
        iniciarLoopSat();
    }
}

function toggleFullscreenSat() {
    const frameEl = document.getElementById('senamhi-sat-frame');
    if (!frameEl) return;
    if (!document.fullscreenElement) {
        if (frameEl.requestFullscreen) {
            frameEl.requestFullscreen().catch(() => {});
        }
    } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
    }
}

document.addEventListener('fullscreenchange', () => {
    const btn = document.getElementById('btn-sat-fullscreen');
    if (btn) {
        const isFs = Boolean(document.fullscreenElement);
        btn.textContent = isFs ? '✕' : '⛶';
        btn.title = isFs ? 'Salir de pantalla completa' : 'Pantalla completa';
    }
    setTimeout(() => irAVista(satVista, false), 60);
});

function saltarFrame(e) {
    if (!satFrames.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (satFrames.length - 1));
    if (satReadyUrls[idx]) mostrarFrame(idx);
}

async function cargarSatelite(forzar = false) {
    const myToken = ++satReqToken;
    satLoading.innerHTML = `<div class="sat-spinner"></div><span id="sat-loading-text">Cargando secuencia ${satProductoLabel} (${satAreaActual}) de SENAMHI...</span>`;
    satLoading.style.display = 'flex';

    try {
        const params = new URLSearchParams({
            product: satProductoActual,
            area: satAreaActual,
            id: satCanalIdActual,
            banda: satBandaActual,
        });
        if (forzar) params.set('refresh', '1');

        const res = await fetch(`/api/satelite?${params.toString()}`);
        const data = await res.json();
        if (myToken !== satReqToken) return;

        if (Array.isArray(data.bbox) && data.bbox.length === 4) {
            satBbox = data.bbox;
            satBboxDisponible = true;
        } else {
            satBboxDisponible = false;
            if (satVista === 'puno') satVista = 'peru';
        }
        actualizarBotonesSectorVista();
        aplicarModoVisualSatelite(
            Boolean(data.es_senamhi_nativo),
            data.origen,
            data.banda_label,
            data.product_label
        );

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
