// ==========================================================
// PESTAÑA SUPERIOR: RADIOSONDEO OFICIAL SENAMHI (SKEW-T + PARCELA + HODÓGRAFO)
// ==========================================================
let vistaPrincipalActual = 'monitoreo';
let rsStationId = '1';
let rsSoundingId = '';
let rsPhase = 'auto';
let rsUltimoDetalle = null;
let rsNivelHoverIdx = 0;
let rsSkewGeom = null;
let rsCapeCinChartInst = null;
let uvPunoUltimo = null;
let uvLiveChartInst = null;
let uvProvChartInst = null;

if (typeof Chart !== 'undefined') {
    if (Chart.defaults?.transitions?.resize?.animation) {
        Chart.defaults.transitions.resize.animation.duration = 0;
    }
    if (Chart.defaults?.animation && typeof Chart.defaults.animation === 'object') {
        Chart.defaults.animation.duration = 260;
    }
}

function cambiarVistaPrincipal(vista) {
    const nuevaVista = ['radiosonda', 'uv'].includes(vista) ? vista : 'monitoreo';
    if (nuevaVista === vistaPrincipalActual) return;
    vistaPrincipalActual = nuevaVista;
    const dash = document.querySelector('.dashboard');
    const viewRs = document.getElementById('view-radiosonda');
    const viewUv = document.getElementById('view-uv');

    if (dash) dash.style.display = vistaPrincipalActual === 'monitoreo' ? 'grid' : 'none';
    if (viewRs) viewRs.style.display = vistaPrincipalActual === 'radiosonda' ? 'flex' : 'none';
    if (viewUv) viewUv.style.display = vistaPrincipalActual === 'uv' ? 'flex' : 'none';

    ['monitoreo', 'radiosonda', 'uv'].forEach(t => {
        const btn = document.getElementById(`tab-${t}`);
        if (btn) btn.classList.toggle('active', t === vistaPrincipalActual);
    });

    if (vistaPrincipalActual === 'monitoreo') {
        requestAnimationFrame(() => {
            if (typeof window.notificarRedimension === 'function') window.notificarRedimension();
        });
    } else if (vistaPrincipalActual === 'radiosonda') {
        if (rsUltimoDetalle) {
            requestAnimationFrame(() => renderizarRadiosondaCompleta(rsUltimoDetalle));
        } else {
            cargarRadiosondaVista();
        }
    } else if (vistaPrincipalActual === 'uv') {
        if (uvPunoUltimo) {
            requestAnimationFrame(() => {
                if (uvLiveChartInst) { uvLiveChartInst.resize(); uvLiveChartInst.update('none'); }
                if (uvProvChartInst) { uvProvChartInst.resize(); uvProvChartInst.update('none'); }
            });
        } else {
            cargarUvPunoVista(false);
        }
    }
}

async function cargarRadiosondaVista(stationId = null, soundingId = null) {
    const badge = document.getElementById('rs-meta-badge');
    if (badge) badge.textContent = 'Cargando sondeo SENAMHI...';

    try {
        const selSt = document.getElementById('rs-station-select');
        if (!selSt.options.length || stationId === null) {
            const rSt = await fetch('/api/radiosonda/estaciones');
            const dSt = await rSt.json();
            const ests = dSt.estaciones || [];
            selSt.innerHTML = '';
            ests.forEach(s => {
                const opt = document.createElement('option');
                opt.value = String(s.id);
                opt.textContent = `${s.name} (${s.code})`;
                selSt.appendChild(opt);
            });
            rsStationId = stationId || (ests[0] ? String(ests[0].id) : '1');
            selSt.value = rsStationId;
        } else {
            rsStationId = String(stationId);
        }

        const selLn = document.getElementById('rs-launch-select');
        if (!soundingId) {
            const rLn = await fetch(`/api/radiosonda/lanzamientos?station_id=${encodeURIComponent(rsStationId)}`);
            const dLn = await rLn.json();
            const launches = dLn.lanzamientos || [];
            selLn.innerHTML = '';
            launches.forEach(l => {
                const opt = document.createElement('option');
                opt.value = String(l.id);
                const tStr = String(l.launchTimeUtc || '').replace('T', ' ').slice(0, 16);
                opt.textContent = `${tStr} (${l.completionStatus || 'sondeo'})`;
                selLn.appendChild(opt);
            });
            rsSoundingId = launches[0] ? String(launches[0].id) : '';
            if (rsSoundingId) selLn.value = rsSoundingId;
        } else {
            rsSoundingId = String(soundingId);
        }

        if (!rsSoundingId) {
            if (badge) badge.textContent = 'Sin lanzamientos registrados';
            return;
        }

        const rProf = await fetch(
            `/api/radiosonda/perfil?sounding_id=${encodeURIComponent(rsSoundingId)}&phase=${encodeURIComponent(rsPhase)}`
        );
        const data = await rProf.json();
        rsUltimoDetalle = data;
        rsNivelHoverIdx = 0;
        renderizarRadiosondaCompleta(data);
    } catch (err) {
        console.error('Error cargando radiosondeo:', err);
        if (badge) badge.textContent = 'Error consultando SENAMHI';
    }
}

function cambiarEstacionRadiosonda(id) { cargarRadiosondaVista(id, null); }
function cambiarLanzamientoRadiosonda(id) { cargarRadiosondaVista(rsStationId, id); }
function cambiarFaseRadiosonda(phase) { rsPhase = phase || 'auto'; cargarRadiosondaVista(rsStationId, rsSoundingId); }

function actualizarPanelNivelSeleccionado(prof, idx, phaseLabel = 'ASCENSO') {
    const pArr = prof.pressureHpa || [];
    if (!pArr.length) return;
    const i = Math.max(0, Math.min(pArr.length - 1, idx));
    const p = pArr[i];
    const h = (prof.heightM || [])[i];
    const t = (prof.temperatureC || [])[i];
    const td = (prof.dewpointC || [])[i];
    const rh = (prof.rhPct || [])[i];
    const ws = (prof.windSpeedMs || [])[i];
    const wd = (prof.windDirectionDeg || [])[i];
    const vz = (prof.verticalSpeedMs || [])[i];
    const lat = (prof.latitude || [])[i];
    const lon = (prof.longitude || [])[i];
    const utcRaw = (prof.timeUtc || prof.observationTimeUtc || [])[i] || '';
    const utcStr = String(utcRaw).includes('T') ? String(utcRaw).split('T')[1].slice(0, 8) : String(utcRaw).slice(0, 8) || '--';

    document.getElementById('rs-level-phase').textContent = phaseLabel;
    document.getElementById('rs-lvl-pres').textContent = p != null ? `${Number(p).toFixed(1)} hPa` : '-- hPa';
    document.getElementById('rs-lvl-alt').textContent = h != null ? `${Math.round(h).toLocaleString('es-PE')} m` : '-- m';
    document.getElementById('rs-lvl-time').textContent = utcStr;
    document.getElementById('rs-lvl-temp').textContent = t != null ? `${Number(t).toFixed(1)} °C` : '-- °C';
    document.getElementById('rs-lvl-td').textContent = td != null ? `${Number(td).toFixed(1)} °C` : '-- °C';
    document.getElementById('rs-lvl-rh').textContent = rh != null ? `${Math.round(rh)} %` : '-- %';
    if (ws != null && wd != null) {
        const kt = Math.round(ws * 1.94384);
        document.getElementById('rs-lvl-wind').textContent = `${Math.round(wd)}° · ${Number(ws).toFixed(1)} m/s · ${kt} kt`;
    } else {
        document.getElementById('rs-lvl-wind').textContent = '--';
    }
    document.getElementById('rs-lvl-vz').textContent = vz != null ? `${Number(vz).toFixed(1)} m/s` : '-- m/s';
    document.getElementById('rs-lvl-pos').textContent = (lat != null && lon != null)
        ? `${Number(lat).toFixed(3)}, ${Number(lon).toFixed(3)}`
        : '--';
}

function obtenerPerfilParcela(data) {
    const pp = data?.parcelProfiles || {};
    const sb = pp.sb || pp.surface || pp.ml;
    if (sb && Array.isArray(sb.pressureHpa) && Array.isArray(sb.temperatureC) && sb.pressureHpa.length > 2) {
        return sb.pressureHpa.map((p, idx) => ({ p, t: sb.temperatureC[idx] }))
            .filter(pt => pt.p != null && pt.t != null);
    }

    const prof = data?.profile || {};
    const ind = data?.indices || {};
    const pArr = prof.pressureHpa || [];
    const tArr = prof.temperatureC || [];
    const tdArr = prof.dewpointC || [];
    let i0 = 0;
    while (i0 < pArr.length && (pArr[i0] == null || tArr[i0] == null)) i0++;
    if (i0 >= pArr.length) return [];

    const p0 = pArr[i0];
    const t0C = tArr[i0];
    const td0C = tdArr[i0] != null ? tdArr[i0] : t0C - 5;
    const t0K = t0C + 273.15;
    const td0K = td0C + 273.15;

    const tLclK = 56 + 1 / (1 / (td0K - 56) + Math.log(t0K / td0K) / 800);
    const pLcl = ind?.lcl_pressure_hpa?.value || (p0 * Math.pow(tLclK / t0K, 1 / 0.2854));

    const pts = [];
    const dp = 5;
    let tCurK = t0K;
    const L = 2.501e6, Rd = 287.05, Rv = 461.5, Cp = 1004.0, eps = Rd / Rv;

    for (let p = p0; p >= 100; p -= dp) {
        if (p >= pLcl) {
            tCurK = t0K * Math.pow(p / p0, 0.2854);
        } else {
            const tC = tCurK - 273.15;
            const es = 6.112 * Math.exp((17.67 * tC) / (tC + 243.5));
            const rs = eps * es / Math.max(1, p - es);
            const num = (Rd * tCurK + L * rs) / (p * 100);
            const den = Cp + (L * L * rs * eps) / (Rd * tCurK * tCurK);
            tCurK -= ((num / den) * 100) * dp;
        }
        pts.push({ p, t: tCurK - 273.15 });
    }
    return pts;
}

function renderizarGraficaCapeCin(ind) {
    const canvas = document.getElementById('rs-capecin-chart');
    if (!canvas || typeof Chart === 'undefined') return;
    if (rsCapeCinChartInst) rsCapeCinChartInst.destroy();

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? 'rgba(148,163,184,0.18)' : '#e2e8f0';

    const sbCape = Number(ind?.sbcape_jkg?.value || 0);
    const mlCape = Number(ind?.mlcape_jkg?.value || 0);
    const muCape = Number(ind?.mucape_jkg?.value || 0);
    const sbCin = -Math.abs(Number(ind?.sbcin_jkg?.value || 0));
    const mlCin = -Math.abs(Number(ind?.mlcin_jkg?.value || 0));
    const muCin = -Math.abs(Number(ind?.mucin_jkg?.value || 0));
    const maxAbs = Math.max(20, sbCape, mlCape, muCape, Math.abs(sbCin), Math.abs(mlCin), Math.abs(muCin));

    rsCapeCinChartInst = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels: ['SB', 'ML', 'MU'],
            datasets: [
                { label: 'CIN', data: [sbCin, mlCin, muCin], backgroundColor: '#60a5fa', borderRadius: 3 },
                { label: 'CAPE', data: [sbCape, mlCape, muCape], backgroundColor: '#f59e0b', borderRadius: 3 },
            ]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: true, position: 'bottom', labels: { color: textColor, boxWidth: 8, font: { size: 9 } } },
            },
            scales: {
                x: {
                    min: -maxAbs,
                    max: maxAbs,
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { size: 8.5 }, maxTicksLimit: 5 }
                },
                y: { grid: { display: false }, ticks: { color: textColor, font: { size: 9.5, weight: '700' }, autoSkip: false } }
            }
        }
    });
}

function renderizarRadiosondaCompleta(data) {
    if (!data) return;
    const meta = data.metadata || {};
    const prof = data.profile || {};
    const ind = data.indices || {};

    const pArr = (prof.pressureHpa || []).filter(v => v != null);
    const pTop = pArr.length ? Math.round(Math.min(...pArr)) : '--';
    const pBot = pArr.length ? Math.round(Math.max(...pArr)) : '--';

    const badge = document.getElementById('rs-meta-badge');
    if (badge) {
        const tStr = String(meta.launchTimeUtc || '').replace('T', ' ').slice(0, 16);
        const phaseTxt = rsPhase === 'descent' ? 'Descenso' : 'Ascenso';
        badge.textContent = `${meta.stationName || 'Estación'} · ${phaseTxt} · ${tStr} UTC · ${pBot}–${pTop} hPa · ${(prof.pointCount || pArr.length).toLocaleString('es-PE')} niveles`;
    }

    const setIdx = (valId, stId, obj, dec = 0, suf = '') => {
        const v = obj?.value;
        const ok = v !== null && v !== undefined && !Number.isNaN(Number(v));
        const elV = document.getElementById(valId);
        const elS = stId ? document.getElementById(stId) : null;
        if (elV) elV.textContent = ok ? `${Number(v).toFixed(dec)}${suf}` : 'N/D';
        if (elS) elS.textContent = ok ? 'VÁLIDO' : 'NO COMPUTABLE';
    };

    setIdx('rs-sbcape', 'rs-sbcape-st', ind.sbcape_jkg, 0, ' J/kg');
    setIdx('rs-sbcin', 'rs-sbcin-st', ind.sbcin_jkg, 0, ' J/kg');
    setIdx('rs-pwat', 'rs-pwat-st', ind.precipitable_water_mm, 1, ' mm');
    setIdx('rs-lcl', 'rs-lcl-st', ind.lcl_pressure_hpa, 0, ' hPa');
    setIdx('rs-lfc', 'rs-lfc-st', ind.lfc_pressure_hpa, 0, ' hPa');
    setIdx('rs-el', 'rs-el-st', ind.el_pressure_hpa, 0, ' hPa');

    const ml = ind.mlcape_jkg?.value;
    const mu = ind.mucape_jkg?.value;
    document.getElementById('rs-mlmu').textContent = `${ml != null ? Math.round(ml) : 'N/D'} / ${mu != null ? Math.round(mu) : 'N/D'}`;

    const ki = ind.k_index_c?.value;
    const tt = ind.total_totals_c?.value;
    document.getElementById('rs-kidx').textContent = `${ki != null ? Number(ki).toFixed(1) : 'N/D'} / ${tt != null ? Number(tt).toFixed(1) : 'N/D'}`;

    const frz = ind.freezing_level_m?.value;
    document.getElementById('rs-frz').textContent = frz != null ? `${Math.round(frz).toLocaleString('es-PE')} m` : 'N/D';

    const s1 = ind.shear_0_1km_ms?.value;
    const s3 = ind.shear_0_3km_ms?.value;
    const s6 = ind.shear_0_6km_ms?.value;
    const fS = v => (v != null ? Number(v).toFixed(1) : '--');
    document.getElementById('rs-shear').textContent = `${fS(s1)} / ${fS(s3)} / ${fS(s6)} m/s`;

    const phaseLbl = rsPhase === 'descent' ? 'DESCENSO' : 'ASCENSO';
    actualizarPanelNivelSeleccionado(prof, rsNivelHoverIdx, phaseLbl);
    renderizarGraficaCapeCin(ind);
    dibujarHodografo(prof);
    dibujarSkewT(data, rsNivelHoverIdx);
}

function dibujarHodografo(prof, targetCanvas = null, overrideW = null, overrideH = null, overrideDpr = null) {
    const canvas = targetCanvas || document.getElementById('rs-hodograph-canvas');
    if (!canvas) return;
    const parent = canvas.parentElement;
    const dpr = overrideDpr || Math.min(2, window.devicePixelRatio || 1);
    const w = overrideW || Math.max(200, parent?.clientWidth || 250);
    const h = overrideH || Math.max(180, parent?.clientHeight || 220);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.min(w, h) * 0.40;
    const maxKt = 70;
    const gridCol = dark ? 'rgba(148,163,184,0.22)' : '#e2e8f0';
    const txtCol = dark ? '#cbd5e1' : '#475569';

    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    ctx.font = '600 8.5px Inter, sans-serif';
    ctx.fillStyle = txtCol;
    [20, 40, 60, 70].forEach(kt => {
        const r = (kt / maxKt) * maxR;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillText(String(kt), cx + 3, cy + r - 2);
    });

    ctx.beginPath();
    ctx.moveTo(cx - maxR - 6, cy); ctx.lineTo(cx + maxR + 6, cy);
    ctx.moveTo(cx, cy - maxR - 6); ctx.lineTo(cx, cy + maxR + 6);
    ctx.stroke();

    ctx.font = '700 9.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - maxR - 4);
    ctx.fillText('S', cx, cy + maxR + 11);
    ctx.fillText('E', cx + maxR + 9, cy + 3);
    ctx.fillText('W', cx - maxR - 9, cy + 3);

    const hArr = prof.heightM || [];
    const uArr = prof.uWindMs || [];
    const vArr = prof.vWindMs || [];
    const wsArr = prof.windSpeedMs || [];
    const wdArr = prof.windDirectionDeg || [];
    const h0 = hArr[0] || 0;

    const colorPorAlt = (altKm) => {
        if (altKm < 1) return '#0d9488';
        if (altKm < 3) return '#0284c7';
        if (altKm < 6) return '#7c3aed';
        if (altKm < 9) return '#db2777';
        return '#dc2626';
    };

    const milestones = [0, 1, 3, 6, 9];
    const milestonePts = {};
    const step = Math.max(1, Math.floor(hArr.length / 220));
    let prev = null;
    for (let i = 0; i < hArr.length; i += step) {
        let uKt, vKt;
        if (uArr[i] != null && vArr[i] != null) {
            uKt = uArr[i] * 1.94384;
            vKt = vArr[i] * 1.94384;
        } else if (wsArr[i] != null && wdArr[i] != null) {
            const rad = (wdArr[i] * Math.PI) / 180;
            const kt = wsArr[i] * 1.94384;
            uKt = -kt * Math.sin(rad);
            vKt = -kt * Math.cos(rad);
        } else {
            continue;
        }

        const px = cx + (uKt / maxKt) * maxR;
        const py = cy - (vKt / maxKt) * maxR;
        const altKm = ((hArr[i] ?? h0) - h0) / 1000;
        if (prev) {
            ctx.beginPath();
            ctx.strokeStyle = colorPorAlt(altKm);
            ctx.lineWidth = 1.6;
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(px, py);
            ctx.stroke();
        }
        milestones.forEach(km => {
            if (!milestonePts[km] && altKm >= km) {
                milestonePts[km] = { x: px, y: py, color: colorPorAlt(km) };
            }
        });
        prev = { x: px, y: py };
    }

    // Marcadores de altitud 0, 1, 3, 6, 9 km igual que SENAMHI
    ctx.font = '700 8.5px Inter, sans-serif';
    Object.entries(milestonePts).forEach(([km, pt]) => {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = txtCol;
        ctx.fillText(String(km), pt.x + 6, pt.y - 3);
    });
}

// Barba de viento meteorológica estándar — Convención Hemisferio Sur (barbas a la izquierda)
function dibujarBarbaViento(ctx, x, y, kt, dirDeg, hemisferioSur = true) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((dirDeg * Math.PI) / 180);
    const side = hemisferioSur ? -1 : 1;
    const len = 18;

    if (kt < 2.5) {
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
    }

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len);
    ctx.stroke();

    let rem = Math.round(kt / 5) * 5;
    let pos = -len;
    while (rem >= 50) {
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(side * 7.5, pos + 2);
        ctx.lineTo(0, pos + 4);
        ctx.closePath();
        ctx.fill();
        pos += 5;
        rem -= 50;
    }
    while (rem >= 10) {
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(side * 7.5, pos - 2);
        ctx.stroke();
        pos += 3.2;
        rem -= 10;
    }
    if (rem >= 5) {
        if (pos === -len) pos += 3.2; // Media barba solitaria va ligeramente hacia adentro
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(side * 4.2, pos - 1.2);
        ctx.stroke();
    }
    ctx.restore();
}

function dibujarSkewT(data, hoverIdx = 0, targetCanvas = null, overrideW = null, overrideH = null, overrideDpr = null) {
    const canvas = targetCanvas || document.getElementById('rs-skewt-canvas');
    if (!canvas) return;
    const prof = data.profile || {};
    const ind = data.indices || {};
    const meta = data.metadata || {};

    const parent = canvas.parentElement;
    const dpr = overrideDpr || Math.min(2, window.devicePixelRatio || 1);
    const w = overrideW || Math.max(360, parent?.clientWidth || 560);
    const h = overrideH || Math.max(320, parent?.clientHeight || 480);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const esMovil = w < 480;
    const pad = esMovil
        ? { top: 16, right: 36, bottom: 28, left: 40 }
        : { top: 20, right: 48, bottom: 34, left: 54 };
    const availW = Math.max(160, w - pad.left - pad.right);
    const ph = Math.max(180, h - pad.top - pad.bottom);
    // Proporción cuadrada tipo SENAMHI para mantener isotermas a ~45° y 0°C cruzando en ~160 hPa
    const pw = Math.min(availW, Math.max(esMovil ? 180 : 300, Math.round(ph * 1.06)));
    const xOffset = Math.max(0, Math.floor((availW - pw) / 2));
    pad.left += xOffset;

    // Eje Y oficial de SENAMHI (Vista original: 1050 a 100 hPa)
    const pArr = prof.pressureHpa || [];
    const sfcP = Number(meta?.surfacePressureHpa) || (pArr[0] || 1000);
    const pMax = 1050;
    const pMin = 100;
    const tMin = -46;
    const tMax = 54;
    const skewSlope = 0.68;

    const pToY = (p) => {
        const clamped = Math.max(pMin, Math.min(pMax, p));
        return pad.top + ((Math.log(clamped) - Math.log(pMin)) / (Math.log(pMax) - Math.log(pMin))) * ph;
    };
    const tpToX = (t, p) => {
        const yNorm = (pToY(p) - pad.top) / ph;
        const tNorm = (t - tMin) / (tMax - tMin);
        return pad.left + (tNorm + (1 - yNorm) * skewSlope) * pw;
    };

    if (!targetCanvas) {
        rsSkewGeom = { pad, pw, ph, pMin, pMax, pToY };
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, pw, ph);
    ctx.clip();

    // Zona gris bajo presión superficial ("SIN DATOS" igual que SENAMHI)
    if (sfcP && sfcP < pMax) {
        const ySfc = pToY(sfcP);
        ctx.fillStyle = dark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
        ctx.fillRect(pad.left, ySfc, pw, pad.top + ph - ySfc);
        ctx.fillStyle = dark ? 'rgba(203,213,225,0.65)' : 'rgba(71,85,105,0.75)';
        ctx.font = '700 8.5px Inter, sans-serif';
        ctx.fillText('SIN DATOS', pad.left + 8, ySfc + 14);
    }

    // Isobaras oficiales exactas de SENAMHI
    const pTicks = [1050, 950, 850, 750, 650, 550, 500, 450, 400, 350, 300, 250, 200, 150, 100];

    ctx.lineWidth = 1;
    pTicks.forEach(p => {
        const y = pToY(p);
        ctx.strokeStyle = dark ? 'rgba(148,163,184,0.20)' : '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + pw, y);
        ctx.stroke();
    });

    // Isotermas inclinadas (cada 10 °C, 0 °C en rojo vino igual que SENAMHI)
    for (let t = -100; t <= 60; t += 10) {
        ctx.strokeStyle = t === 0
            ? (dark ? 'rgba(248,113,113,0.72)' : 'rgba(185,28,28,0.68)')
            : (dark ? 'rgba(217,119,6,0.18)' : 'rgba(217,119,6,0.18)');
        ctx.lineWidth = t === 0 ? 1.25 : 0.85;
        ctx.beginPath();
        ctx.moveTo(tpToX(t, pMax), pToY(pMax));
        ctx.lineTo(tpToX(t, pMin), pToY(pMin));
        ctx.stroke();
    }

    // Adiabáticas secas
    ctx.strokeStyle = dark ? 'rgba(245,158,11,0.16)' : 'rgba(180,83,9,0.14)';
    ctx.lineWidth = 0.8;
    for (let theta = -20; theta <= 120; theta += 20) {
        ctx.beginPath();
        for (let p = pMax; p >= pMin; p -= 20) {
            const tC = (theta + 273.15) * Math.pow(p / 1000, 0.2854) - 273.15;
            const x = tpToX(tC, p);
            const y = pToY(p);
            if (p === pMax) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }

    // Adiabáticas húmedas (punteadas azules igual que SENAMHI)
    ctx.strokeStyle = dark ? 'rgba(96,165,250,0.22)' : 'rgba(59,130,246,0.24)';
    ctx.lineWidth = 0.85;
    ctx.setLineDash([4, 3]);
    const L_m = 2.501e6, Rd_m = 287.05, Rv_m = 461.5, Cp_m = 1004.0, eps_m = Rd_m / Rv_m;
    for (let tStart = -16; tStart <= 36; tStart += 8) {
        let tK = tStart + 273.15;
        const dpM = 15;
        ctx.beginPath();
        let firstM = true;
        for (let p = 1000; p >= pMin; p -= dpM) {
            if (p <= pMax) {
                const x = tpToX(tK - 273.15, p);
                const y = pToY(p);
                if (firstM) { ctx.moveTo(x, y); firstM = false; } else ctx.lineTo(x, y);
            }
            const tC = tK - 273.15;
            const es = 6.112 * Math.exp((17.67 * tC) / (tC + 243.5));
            const rs = eps_m * es / Math.max(1, p - es);
            const num = (Rd_m * tK + L_m * rs) / (p * 100);
            const den = Cp_m + (L_m * L_m * rs * eps_m) / (Rd_m * tK * tK);
            tK -= ((num / den) * 100) * dpM;
        }
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // Líneas de razón de mezcla de saturación (g/kg)
    const mixingRatios = [0.4, 0.7, 1, 2, 3, 5, 8, 12, 16, 20];
    ctx.strokeStyle = dark ? 'rgba(34,197,94,0.28)' : 'rgba(21,128,61,0.25)';
    ctx.fillStyle = dark ? 'rgba(74,222,128,0.85)' : 'rgba(21,128,61,0.80)';
    ctx.font = '600 8px Inter, sans-serif';
    ctx.setLineDash([3, 3]);
    mixingRatios.forEach(wGkg => {
        const wKg = wGkg / 1000;
        ctx.beginPath();
        let first = true;
        for (let p = pMax; p >= 200; p -= 30) {
            const e = (wKg * p) / (0.622 + wKg);
            const lnE = Math.log(Math.max(0.001, e / 6.112));
            const tC = (243.5 * lnE) / (17.67 - lnE);
            const x = tpToX(tC, p);
            const y = pToY(p);
            if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        const pLbl = Math.min(sfcP, pMax - 12);
        const eL = (wKg * pLbl) / (0.622 + wKg);
        const lnEL = Math.log(Math.max(0.001, eL / 6.112));
        const tLbl = (243.5 * lnEL) / (17.67 - lnEL);
        const xLbl = tpToX(tLbl, pLbl);
        if (xLbl > pad.left + 8 && xLbl < pad.left + pw - 26) {
            ctx.fillText(String(wGkg), xLbl, pToY(pLbl) - 4);
        }
    });
    ctx.setLineDash([]);
    ctx.fillText('g kg⁻¹', pad.left + pw - 34, pToY(Math.min(sfcP, pMax - 12)) - 4);

    // Línea de Parcela + sombreado de CAPE (rojo) y CIN (azul) igual que SENAMHI (solo en Ascenso/Auto, nunca en Descenso)
    const esDescenso = (rsPhase === 'descent');
    const legParcel = document.getElementById('rs-leg-parcel');
    if (legParcel) legParcel.style.display = esDescenso ? 'none' : '';
    const parcelPts = esDescenso ? [] : obtenerPerfilParcela(data);
    const tArr = prof.temperatureC || [];
    const tdArr = prof.dewpointC || [];

    if (parcelPts.length > 1 && pArr.length > 1) {
        // Interpolador rápido de temperatura ambiental T(p) para sombrear CAPE y CIN
        const interpEnvT = (pTarget) => {
            for (let i = 0; i < pArr.length - 1; i++) {
                const p1 = pArr[i], p2 = pArr[i + 1];
                const t1 = tArr[i], t2 = tArr[i + 1];
                if (p1 == null || p2 == null || t1 == null || t2 == null) continue;
                if ((p1 >= pTarget && p2 <= pTarget) || (p1 <= pTarget && p2 >= pTarget)) {
                    const frac = p1 === p2 ? 0 : (pTarget - p1) / (p2 - p1);
                    return t1 + frac * (t2 - t1);
                }
            }
            return null;
        };

        const lfcP = ind?.lfc_pressure_hpa?.value;
        const elP = ind?.el_pressure_hpa?.value;

        // Solo sombrear CAPE/CIN cuando existe LFC computable (igual que SENAMHI)
        if (lfcP) {
            for (let i = 0; i < parcelPts.length - 1; i++) {
                const a = parcelPts[i];
                const b = parcelPts[i + 1];
                const tEnvA = interpEnvT(a.p);
                const tEnvB = interpEnvT(b.p);
                if (tEnvA == null || tEnvB == null) continue;

                const diffMid = ((a.t - tEnvA) + (b.t - tEnvB)) / 2;
                const enZonaCape = diffMid > 0 && a.p <= lfcP + 10 && (!elP || b.p >= elP - 10);
                const enZonaCin = diffMid < 0 && a.p >= lfcP - 5 && a.p <= sfcP;

                if (enZonaCape || enZonaCin) {
                    ctx.fillStyle = enZonaCape ? 'rgba(239, 68, 68, 0.22)' : 'rgba(59, 130, 246, 0.20)';
                    ctx.beginPath();
                    ctx.moveTo(tpToX(tEnvA, a.p), pToY(a.p));
                    ctx.lineTo(tpToX(a.t, a.p), pToY(a.p));
                    ctx.lineTo(tpToX(b.t, b.p), pToY(b.p));
                    ctx.lineTo(tpToX(tEnvB, b.p), pToY(b.p));
                    ctx.closePath();
                    ctx.fill();
                }
            }
        }

        ctx.beginPath();
        ctx.strokeStyle = '#7c3aed';
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 4]);
        parcelPts.forEach((pt, idx) => {
            const x = tpToX(pt.t, pt.p);
            const y = pToY(pt.p);
            if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // Curva Punto de Rocío (verde)
    ctx.beginPath();
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 2.1;
    let started = false;
    for (let i = 0; i < pArr.length; i++) {
        if (pArr[i] == null || tdArr[i] == null) continue;
        const x = tpToX(tdArr[i], pArr[i]);
        const y = pToY(pArr[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Curva Temperatura (roja)
    ctx.beginPath();
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.2;
    started = false;
    for (let i = 0; i < pArr.length; i++) {
        if (pArr[i] == null || tArr[i] == null) continue;
        const x = tpToX(tArr[i], pArr[i]);
        const y = pToY(pArr[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Líneas horizontales LFC y EL (igual que SENAMHI)
    const lfcP = ind?.lfc_pressure_hpa?.value;
    if (lfcP) {
        const yLfc = pToY(lfcP);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = dark ? 'rgba(148,163,184,0.65)' : 'rgba(100,116,139,0.75)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(pad.left, yLfc);
        ctx.lineTo(pad.left + pw, yLfc);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = dark ? '#cbd5e1' : '#334155';
        ctx.font = '700 8.5px Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`LFC ${Math.round(lfcP)} hPa`, pad.left + pw - 6, yLfc - 4);
        ctx.restore();
    }

    const elP = ind?.el_pressure_hpa?.value;
    if (elP) {
        const yEl = pToY(elP);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = dark ? 'rgba(45,212,191,0.7)' : 'rgba(13,110,110,0.75)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(pad.left, yEl);
        ctx.lineTo(pad.left + pw, yEl);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = dark ? '#5eead4' : '#0d6e6e';
        ctx.font = '700 8.5px Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`EL ${Math.round(elP)} hPa`, pad.left + pw - 6, yEl - 4);
        ctx.restore();
    }

    // Punto naranja LCL exacto (cálculo adiabático seco directo a la presión exacta lclP)
    const lclP = ind?.lcl_pressure_hpa?.value;
    if (lclP && pArr.length) {
        let i0 = 0;
        while (i0 < pArr.length && (pArr[i0] == null || tArr[i0] == null)) i0++;
        const p0 = pArr[i0] || sfcP;
        const t0C = tArr[i0];
        const tLclExact = ind?.lcl_temperature_c?.value != null
            ? Number(ind.lcl_temperature_c.value)
            : ((t0C + 273.15) * Math.pow(lclP / p0, 287.058 / 1004.64) - 273.15);
        const xl = tpToX(tLclExact, lclP);
        const yl = pToY(lclP);
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(xl, yl, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = dark ? '#fde68a' : '#78350f';
        ctx.font = '700 9px Inter, sans-serif';
        ctx.fillText(`LCL · ${Math.round(lclP)} hPa · ${tLclExact.toFixed(1)} °C`, xl + 7, yl + 3);
    }

    // Línea horizontal + puntos destacados de nivel seleccionado
    if (hoverIdx >= 0 && pArr[hoverIdx] != null) {
        const yH = pToY(pArr[hoverIdx]);
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.45)' : 'rgba(15,23,42,0.40)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pad.left, yH);
        ctx.lineTo(pad.left + pw, yH);
        ctx.stroke();
        ctx.setLineDash([]);

        if (tArr[hoverIdx] != null) {
            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.arc(tpToX(tArr[hoverIdx], pArr[hoverIdx]), yH, 3.8, 0, Math.PI * 2);
            ctx.fill();
        }
        if (tdArr[hoverIdx] != null) {
            ctx.fillStyle = '#15803d';
            ctx.beginPath();
            ctx.arc(tpToX(tdArr[hoverIdx], pArr[hoverIdx]), yH, 3.8, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    ctx.restore();

    ctx.strokeStyle = dark ? '#334155' : '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(pad.left, pad.top, pw, ph);

    const txtCol = dark ? '#cbd5e1' : '#334155';
    ctx.fillStyle = txtCol;
    ctx.font = '600 9px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    pTicks.forEach(p => ctx.fillText(p.toLocaleString('en-US'), pad.left - 6, pToY(p)));

    // Etiqueta vertical eje Y ("PRESIÓN · hPa") anclada junto a las etiquetas de presión
    ctx.save();
    ctx.translate(Math.max(10, pad.left - 38), pad.top + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.font = '700 8.5px Inter, sans-serif';
    ctx.fillText('PRESIÓN · hPa', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = -40; t <= 40; t += 20) {
        const x = tpToX(t, pMax);
        if (x >= pad.left && x <= pad.left + pw) ctx.fillText(`${t}`, x, pad.top + ph + 6);
    }
    ctx.font = '700 8.5px Inter, sans-serif';
    ctx.fillText('TEMPERATURA · °C', pad.left + pw / 2, pad.top + ph + 20);

    // Barbas de viento (kt) — Hemisferio Sur en niveles espaciados uniformemente en log(P)
    const wsArr = prof.windSpeedMs || [];
    const wdArr = prof.windDirectionDeg || [];
    const hemSur = (meta?.hemisphere || 'south') !== 'north';
    const bx = pad.left + pw + 16;
    ctx.strokeStyle = txtCol;
    ctx.fillStyle = txtCol;
    ctx.lineWidth = 1.1;
    ctx.font = '700 8px Inter, sans-serif';
    ctx.fillText('VIENTO · kt', bx, 6);

    const nBarbs = 20;
    const logPBot = Math.log(Math.min(sfcP, pMax));
    const logPTop = Math.log(pMin);
    for (let k = 0; k <= nBarbs; k++) {
        const targetP = Math.exp(logPBot + (k / nBarbs) * (logPTop - logPBot));
        let bestIdx = -1;
        let bestDiff = targetP * 0.08;
        for (let i = 0; i < pArr.length; i++) {
            const diff = Math.abs((pArr[i] || 0) - targetP);
            if (diff < bestDiff && wsArr[i] != null && wdArr[i] != null) {
                bestDiff = diff;
                bestIdx = i;
            }
        }
        if (bestIdx >= 0) {
            dibujarBarbaViento(ctx, bx, pToY(pArr[bestIdx]), wsArr[bestIdx] * 1.94384, wdArr[bestIdx], hemSur);
        }
    }
}

function descargarRadiosondaPng() {
    if (!rsUltimoDetalle) return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const dpr = 6; // Ultra-HD (~600–900 DPI nítido al hacer zoom)
    const hodoW = 300, hodoH = 300;
    const skewW = 740, skewH = 600;
    const pad = 26, headerH = 56, gap = 24;
    const logW = hodoW + skewW + pad * 2 + gap;
    const logH = skewH + headerH + pad * 2;

    const offHodo = document.createElement('canvas');
    dibujarHodografo(rsUltimoDetalle.profile || {}, offHodo, hodoW, hodoH, dpr);

    const offSkew = document.createElement('canvas');
    dibujarSkewT(rsUltimoDetalle, -1, offSkew, skewW, skewH, dpr);

    const cv = document.createElement('canvas');
    cv.width = Math.round(logW * dpr);
    cv.height = Math.round(logH * dpr);
    const ctx = cv.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, logW, logH);

    const meta = rsUltimoDetalle.metadata || {};
    const ind = rsUltimoDetalle.indices || {};
    ctx.fillStyle = dark ? '#2dd4bf' : '#0d6e6e';
    ctx.font = '800 20px Inter, sans-serif';
    ctx.fillText(`Radiosondeo SENAMHI — ${meta.stationName || 'Estación'} (${meta.elevationM || '--'} m)`, pad, pad + 18);

    ctx.fillStyle = dark ? '#94a3b8' : '#475569';
    ctx.font = '600 12px Inter, sans-serif';
    const badgeTxt = document.getElementById('rs-meta-badge')?.textContent || '';
    ctx.fillText(badgeTxt, pad, pad + 38);

    // Resumen de índices debajo del Hodógrafo
    const fmt = (obj, dec = 0, suf = '') => obj?.value != null ? `${Number(obj.value).toFixed(dec)}${suf}` : 'N/D';
    const lines = [
        `CAPE (SB): ${fmt(ind.sbcape_jkg, 0, ' J/kg')}   |   CIN: ${fmt(ind.sbcin_jkg, 0, ' J/kg')}`,
        `PWAT: ${fmt(ind.precipitable_water_mm, 1, ' mm')}   |   LCL: ${fmt(ind.lcl_pressure_hpa, 0, ' hPa')}`,
        `LFC: ${fmt(ind.lfc_pressure_hpa, 0, ' hPa')}   |   EL: ${fmt(ind.el_pressure_hpa, 0, ' hPa')}`,
        `Isoterma 0°C: ${fmt(ind.freezing_level_m, 0, ' m')}`,
        `Cizalladura 0-6 km: ${fmt(ind.shear_0_6km_ms, 1, ' m/s')}`,
    ];
    ctx.fillStyle = dark ? '#cbd5e1' : '#334155';
    ctx.font = '700 12px Inter, sans-serif';
    ctx.fillText('Diagnóstico Convectivo (METPY)', pad, pad + headerH + hodoH + 26);
    ctx.font = '600 11px Inter, sans-serif';
    lines.forEach((ln, idx) => {
        ctx.fillText(ln, pad, pad + headerH + hodoH + 48 + idx * 20);
    });
    ctx.restore();

    ctx.drawImage(offHodo, Math.round(pad * dpr), Math.round((pad + headerH) * dpr));
    ctx.drawImage(offSkew, Math.round((pad + hodoW + gap) * dpr), Math.round((pad + headerH) * dpr));

    const link = document.createElement('a');
    const slug = `${meta.stationCode || 'RS'}_${String(meta.launchTimeUtc || '').slice(0, 16)}`.replace(/[^\w-]+/g, '_');
    link.download = `radiosondeo_${slug}_UltraHD.png`;
    link.href = cv.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
}

let rsNivelBloqueado = false;
document.addEventListener('DOMContentLoaded', () => {
    const skewCanvas = document.getElementById('rs-skewt-canvas');
    if (!skewCanvas) return;
    const seleccionarNivelDesdeY = (e) => {
        if (!rsUltimoDetalle || !rsSkewGeom) return;
        const prof = rsUltimoDetalle.profile || {};
        const pArr = prof.pressureHpa || [];
        if (!pArr.length) return;
        const rect = skewCanvas.getBoundingClientRect();
        const my = e.clientY - rect.top;
        let bestIdx = 0;
        let bestD = Infinity;
        for (let i = 0; i < pArr.length; i++) {
            if (pArr[i] == null) continue;
            const d = Math.abs(rsSkewGeom.pToY(pArr[i]) - my);
            if (d < bestD) { bestD = d; bestIdx = i; }
        }
        if (bestIdx !== rsNivelHoverIdx) {
            rsNivelHoverIdx = bestIdx;
            const phaseLbl = rsPhase === 'descent' ? 'DESCENSO' : 'ASCENSO';
            actualizarPanelNivelSeleccionado(prof, bestIdx, phaseLbl);
            dibujarSkewT(rsUltimoDetalle, bestIdx);
        }
    };
    skewCanvas.addEventListener('mousemove', (e) => {
        if (!rsNivelBloqueado) seleccionarNivelDesdeY(e);
    });
    skewCanvas.addEventListener('click', (e) => {
        rsNivelBloqueado = !rsNivelBloqueado;
        seleccionarNivelDesdeY(e);
    });
});

// ==========================================================
// RADIACIÓN UV OFICIAL SENAMHI — REGIÓN PUNO (VIGILANCIA + 13 PROVINCIAS)
// ==========================================================
function cambiarTablaUv(cual) {
    const esProv = cual === 'provincias';
    const esLect = cual === 'lecturas';
    const esAyer = cual === 'ayer';
    document.getElementById('btn-uv-tab-prov')?.classList.toggle('active', esProv);
    document.getElementById('btn-uv-tab-lect')?.classList.toggle('active', esLect);
    document.getElementById('btn-uv-tab-ayer')?.classList.toggle('active', esAyer);
    const wProv = document.getElementById('uv-table-prov-wrap');
    const wLect = document.getElementById('uv-table-lect-wrap');
    const wAyer = document.getElementById('uv-table-ayer-wrap');
    if (wProv) wProv.style.display = esProv ? 'block' : 'none';
    if (wLect) wLect.style.display = esLect ? 'block' : 'none';
    if (wAyer) wAyer.style.display = esAyer ? 'block' : 'none';
}

async function cargarUvPunoVista(forzar = false) {
    const badge = document.getElementById('uv-puno-badge');
    if (badge) badge.textContent = 'Actualizando datos oficiales SENAMHI...';

    try {
        const res = await fetch(`/api/uv/puno${forzar ? '?refresh=1' : ''}`);
        const data = await res.json();
        uvPunoUltimo = data;
        renderizarUvPunoCompleto(data);
    } catch (err) {
        console.error('Error cargando Radiación UV Puno:', err);
        if (badge) badge.textContent = 'Error consultando SENAMHI';
    }
}

function renderizarUvPunoCompleto(data) {
    if (!data) return;
    const est = data.estacion || {};
    const provs = data.provincias || [];
    const lecturas = data.lecturas || [];
    const lecturasAyer = data.lecturas_ayer || [];
    const ayerMax = data.ayer_max || null;
    const badge = document.getElementById('uv-puno-badge');

    const genStr = String(data.generatedAt || '').replace('T', ' ').slice(0, 16);
    if (badge) {
        badge.textContent = `Estación PUNO UV (115141) · ${lecturas.length} lecturas hoy · ${lecturasAyer.length} ayer · ${genStr || data.fecha}`;
    }

    // 1. Vigilancia en vivo PUNO UV
    const liveNum = document.getElementById('uv-live-num');
    const lvl = est.level || {};
    if (liveNum) {
        liveNum.textContent = est.rounded != null ? String(est.rounded) : '--';
        liveNum.style.background = lvl.color || '#fcab3f';
        liveNum.style.color = lvl.textColor || '#1f2937';
    }
    document.getElementById('uv-live-cat').textContent = lvl.label || 'Sin reporte';
    const fFrom = String(est.averageFrom || '').slice(11, 16);
    const fTo = String(est.averageTo || '').slice(11, 16);
    document.getElementById('uv-live-period').textContent = (fFrom && fTo) ? `Promedio 30 min: ${fFrom} – ${fTo}` : 'Promedio 30 min: --';
    document.getElementById('uv-live-exact').textContent =
        `Valor medio: ${est.value != null ? Number(est.value).toFixed(2) : '--'} · Altitud: ${est.altitude || 3840} m`;

    // 1b. Máximo medido AYER (Estación PUNO UV 115141)
    const ayerNum = document.getElementById('uv-ayer-num');
    const ayerTitle = document.getElementById('uv-ayer-title');
    const ayerMeta = document.getElementById('uv-ayer-meta');
    if (ayerMax) {
        const alvl = ayerMax.level || {};
        if (ayerNum) {
            ayerNum.textContent = ayerMax.rounded != null ? String(ayerMax.rounded) : '--';
            ayerNum.style.background = alvl.color || '#7e73c9';
            ayerNum.style.color = alvl.textColor || '#ffffff';
        }
        if (ayerTitle) ayerTitle.textContent = `Máximo medido AYER (${data.fecha_ayer || '--'}) · ${alvl.label || '--'}`;
        if (ayerMeta) ayerMeta.textContent = `IUV pico: ${Number(ayerMax.value).toFixed(2)} · Hora pico: ${ayerMax.hora || '--'} h`;
    } else {
        if (ayerNum) ayerNum.textContent = '--';
        if (ayerTitle) ayerTitle.textContent = `Máximo medido AYER (${data.fecha_ayer || '--'})`;
        if (ayerMeta) ayerMeta.textContent = 'Sin lecturas registradas ayer';
    }

    // 2. Pronóstico Puno Capital (Hoy y Mañana)
    const punoCap = provs.find(z => String(z.code) === '2101') || provs[0];
    const v1 = punoCap?.values?.[0] || {};
    const v2 = punoCap?.values?.[1] || {};

    document.getElementById('uv-fc-d1-title').textContent = `HOY (${v1.date || data.fecha})`;
    document.getElementById('uv-fc-d1-num').textContent = v1.rounded != null ? String(v1.rounded) : '--';
    document.getElementById('uv-fc-d1-num').style.color = v1.level?.color || '#7e73c9';
    document.getElementById('uv-fc-d1-cat').textContent = v1.level?.label || '--';
    document.getElementById('uv-fc-d1-peak').textContent = `IUV ${v1.index ?? '--'} · Mediodía ${v1.peakHour || '--'} h`;

    document.getElementById('uv-fc-d2-title').textContent = `MAÑANA (${v2.date || '--'})`;
    document.getElementById('uv-fc-d2-num').textContent = v2.rounded != null ? String(v2.rounded) : '--';
    document.getElementById('uv-fc-d2-num').style.color = v2.level?.color || '#7e73c9';
    document.getElementById('uv-fc-d2-cat').textContent = v2.level?.label || '--';
    document.getElementById('uv-fc-d2-peak').textContent = `IUV ${v2.index ?? '--'} · Mediodía ${v2.peakHour || '--'} h`;

    // 3. Recomendaciones según nivel máximo pronosticado
    const picoHoy = Number(v1.rounded || est.rounded || 0);
    const recs = picoHoy >= 11
        ? ['Prenda de manga larga', 'Lentes con filtro UV', 'Sombrero de ala ancha', 'Protector solar FPS 50+', 'Sombrilla', 'Evitar sol directo 10:00–15:00']
        : (picoHoy >= 6
            ? ['Protector solar FPS 30+', 'Lentes con filtro UV', 'Sombrero de ala ancha', 'Buscar sombra al mediodía']
            : ['Lentes con filtro UV', 'Sombrero', 'Protector solar si hay exposición prolongada']);
    document.getElementById('uv-puno-recs').innerHTML = recs.map(r => `<span class="summary-chip">🛡️ ${r}</span>`).join('');

    // 4. Tabla 13 Provincias
    const tbodyProv = document.getElementById('uv-table-prov-body');
    if (tbodyProv) {
        tbodyProv.innerHTML = provs.map(z => {
            const d1 = z.values?.[0] || {};
            const d2 = z.values?.[1] || {};
            const c1 = d1.level?.color || '#7e73c9';
            const tc1 = d1.level?.textColor || '#fff';
            const c2 = d2.level?.color || '#7e73c9';
            const tc2 = d2.level?.textColor || '#fff';
            return `<tr>
                <td><b>${z.name}</b></td>
                <td><span class="uv-pill" style="background:${c1};color:${tc1};">${d1.index != null ? Number(d1.index).toFixed(1) : '--'}</span></td>
                <td><span class="uv-pill" style="background:${c2};color:${tc2};">${d2.index != null ? Number(d2.index).toFixed(1) : '--'}</span></td>
                <td>${d1.peakHour || '--'}</td>
            </tr>`;
        }).join('');
    }

    // 5. Tabla Lecturas Hoy (más recientes arriba)
    const tbodyLect = document.getElementById('uv-table-lect-body');
    if (tbodyLect) {
        const rev = [...lecturas].reverse();
        tbodyLect.innerHTML = rev.length
            ? rev.slice(0, 180).map(r => {
                const hhmm = String(r.dateTime || '').slice(11, 16);
                const c = r.level?.color || '#67b344';
                const tc = r.level?.textColor || '#111';
                return `<tr>
                    <td><b>${hhmm}</b></td>
                    <td>${r.value != null ? Number(r.value).toFixed(2) : '--'}</td>
                    <td><span class="uv-pill" style="background:${c};color:${tc};">${r.level?.label || '--'}</span></td>
                </tr>`;
            }).join('')
            : '<tr><td colspan="3">Sin lecturas registradas hoy.</td></tr>';
    }

    // 6. Tabla Lecturas Ayer (intervalos de 5 min en horario solar 05:00–19:00, o todas si son pocas)
    const tbodyAyer = document.getElementById('uv-table-ayer-body');
    if (tbodyAyer) {
        const filtradasAyer = lecturasAyer.filter(r => {
            const hhmm = String(r.dateTime || '').slice(11, 16);
            if (hhmm < '05:00' || hhmm > '19:00') return false;
            const mm = parseInt(hhmm.slice(3, 5), 10);
            return mm % 5 === 0 || (ayerMax && hhmm === ayerMax.hora);
        }).reverse();
        const filasAyer = filtradasAyer.length ? filtradasAyer : [...lecturasAyer].reverse().slice(0, 180);
        tbodyAyer.innerHTML = filasAyer.length
            ? filasAyer.map(r => {
                const hhmm = String(r.dateTime || '').slice(11, 16);
                const c = r.level?.color || '#67b344';
                const tc = r.level?.textColor || '#111';
                return `<tr>
                    <td><b>${hhmm}</b></td>
                    <td>${r.value != null ? Number(r.value).toFixed(2) : '--'}</td>
                    <td><span class="uv-pill" style="background:${c};color:${tc};">${r.level?.label || '--'}</span></td>
                </tr>`;
            }).join('')
            : '<tr><td colspan="3">Sin lecturas registradas ayer.</td></tr>';
    }

    renderizarGraficasUvPuno(data);
}

function renderizarGraficasUvPuno(data) {
    if (typeof Chart === 'undefined') return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = dark ? '#cbd5e1' : '#334155';
    const gridColor = dark ? 'rgba(148,163,184,0.18)' : '#e2e8f0';

    const lecturas = data.lecturas || [];
    const lecturasAyer = data.lecturas_ayer || [];
    const provs = data.provincias || [];

    const ctx1 = document.getElementById('uvLiveChart')?.getContext('2d');
    const ctx2 = document.getElementById('uvProvinciasChart')?.getContext('2d');
    if (!ctx1 || !ctx2) return;
    if (uvLiveChartInst) uvLiveChartInst.destroy();
    if (uvProvChartInst) uvProvChartInst.destroy();

    // Gráfica 1: Curva diurna de la estación PUNO UV (115141) — HOY vs AYER alineados por hora (05:00–19:00 cada 5 min)
    const mapByTime = (arr) => {
        const m = new Map();
        for (const r of arr) {
            const hhmm = String(r.dateTime || '').slice(11, 16);
            if (hhmm && r.value != null) m.set(hhmm, r);
        }
        return m;
    };
    const mapHoy = mapByTime(lecturas);
    const mapAyer = mapByTime(lecturasAyer);

    const lblSlots = [];
    for (let mins = 5 * 60; mins <= 19 * 60; mins += 5) {
        const hh = String(Math.floor(mins / 60)).padStart(2, '0');
        const mm = String(mins % 60).padStart(2, '0');
        lblSlots.push(`${hh}:${mm}`);
    }

    const buscarEnVentana = (m, hhmm) => {
        if (m.has(hhmm)) return m.get(hhmm);
        const h = parseInt(hhmm.slice(0, 2), 10);
        const mn = parseInt(hhmm.slice(3, 5), 10);
        const base = h * 60 + mn;
        for (const d of [-1, 1, -2, 2]) {
            const t = base + d;
            if (t < 0 || t >= 1440) continue;
            const k = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
            if (m.has(k)) return m.get(k);
        }
        return null;
    };

    const valHoy = lblSlots.map(t => {
        const r = buscarEnVentana(mapHoy, t);
        return r ? Number(r.value) : null;
    });
    const ptColorsHoy = lblSlots.map(t => {
        const r = buscarEnVentana(mapHoy, t);
        return r?.level?.color || '#f59e0b';
    });
    const valAyer = lblSlots.map(t => {
        const r = buscarEnVentana(mapAyer, t);
        return r ? Number(r.value) : null;
    });

    const datasetsLive = [
        {
            label: `Hoy (${data.fecha || '--'})`,
            data: valHoy,
            borderColor: '#f59e0b',
            backgroundColor: 'rgba(245, 158, 11, 0.18)',
            pointBackgroundColor: ptColorsHoy,
            pointRadius: 2,
            borderWidth: 2.5,
            tension: 0.25,
            fill: true,
            spanGaps: true,
        }
    ];
    if (lecturasAyer.length) {
        datasetsLive.push({
            label: `Ayer (${data.fecha_ayer || '--'})`,
            data: valAyer,
            borderColor: dark ? '#a78bfa' : '#7c3aed',
            backgroundColor: 'transparent',
            borderDash: [5, 4],
            pointRadius: 0,
            pointHoverRadius: 3.5,
            borderWidth: 2,
            tension: 0.25,
            fill: false,
            spanGaps: true,
        });
    }

    uvLiveChartInst = new Chart(ctx1, {
        type: 'line',
        data: {
            labels: lblSlots,
            datasets: datasetsLive
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                title: { display: true, text: `Vigilancia PUNO UV (115141) — Hoy (${data.fecha}) vs Ayer (${data.fecha_ayer || '--'})`, color: textColor, font: { size: 11.5, weight: '700' } },
                legend: {
                    display: true, position: 'top',
                    labels: {
                        color: textColor, boxWidth: 10, boxHeight: 10, font: { size: 10.5 },
                        generateLabels: (chart) => {
                            const items = Chart.defaults.plugins.legend.labels.generateLabels(chart);
                            items.forEach(it => {
                                const ds = chart.data.datasets[it.datasetIndex];
                                it.fillStyle = ds.borderColor;
                                it.strokeStyle = ds.borderColor;
                                it.lineDash = [];
                            });
                            return items;
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9.5 }, autoSkip: true, maxTicksLimit: 15 } },
                y: { beginAtZero: true, grace: '12%', grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 } } }
            }
        }
    });

    // Gráfica 2: Pronóstico IUV al mediodía solar — 13 Provincias de Puno (Hoy vs Mañana)
    const lblProv = provs.map(z => z.name);
    const hoyVals = provs.map(z => z.values?.[0]?.index ?? null);
    const manVals = provs.map(z => z.values?.[1]?.index ?? null);
    const hoyCols = provs.map(z => z.values?.[0]?.level?.color || '#7e73c9');

    uvProvChartInst = new Chart(ctx2, {
        type: 'bar',
        data: {
            labels: lblProv,
            datasets: [
                { label: 'Hoy (SENAMHI)', data: hoyVals, backgroundColor: hoyCols, borderRadius: 4 },
                { label: 'Mañana (SENAMHI)', data: manVals, backgroundColor: dark ? 'rgba(56, 189, 248, 0.72)' : 'rgba(14, 165, 233, 0.68)', borderRadius: 4 },
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                title: { display: true, text: 'Pronóstico IUV al Mediodía Solar — 13 Provincias de Puno', color: textColor, font: { size: 11.5, weight: '700' } },
                legend: { display: true, position: 'top', labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } } }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor, font: { size: 9 }, maxRotation: 35, minRotation: 0 } },
                y: { beginAtZero: true, suggestedMax: 20, grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10 } } }
            }
        }
    });
}

function descargarUvPunoPng() {
    if (!uvLiveChartInst || !uvProvChartInst || !uvPunoUltimo || typeof renderChartUltraHd !== 'function') return;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const dpr = 6;
    const w = 1040, h1 = 330, h2 = 330, pad = 26, headerH = 52, gap = 22;
    const s1 = renderChartUltraHd(uvLiveChartInst, w, h1, dpr);
    const s2 = renderChartUltraHd(uvProvChartInst, w, h2, dpr);

    const logW = w + pad * 2;
    const logH = headerH + h1 + gap + h2 + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = Math.round(logW * dpr);
    cv.height = Math.round(logH * dpr);
    const ctx = cv.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = dark ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, logW, logH);
    ctx.fillStyle = dark ? '#2dd4bf' : '#0d6e6e';
    ctx.font = '800 20px Inter, sans-serif';
    ctx.fillText(`Radiación Ultravioleta (IUV) — Región Puno (${uvPunoUltimo.fecha})`, pad, pad + 20);
    ctx.fillStyle = dark ? '#94a3b8' : '#64748b';
    ctx.font = '600 12px Inter, sans-serif';
    ctx.fillText('Fuente oficial: SENAMHI (Estación PUNO UV 115141 + Pronóstico 13 Provincias)', pad, pad + 40);
    ctx.restore();

    ctx.drawImage(s1, Math.round(pad * dpr), Math.round((pad + headerH) * dpr));
    ctx.drawImage(s2, Math.round(pad * dpr), Math.round((pad + headerH + h1 + gap) * dpr));

    const link = document.createElement('a');
    link.download = `radiacion_uv_puno_${uvPunoUltimo.fecha}_UltraHD.png`;
    link.href = cv.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
}

// ==========================================================
// AVISOS METEOROLÓGICOS OFICIALES SENAMHI — PUNO + ALERTA CON SONIDO
// ==========================================================
let avisosPunoCache = null;
let avisosAudioCtx = null;
let avisosSonidoActivo = localStorage.getItem('puno_avisos_sound') !== '0';

function _desbloquearAudioAvisos() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!avisosAudioCtx) avisosAudioCtx = new AudioCtx();
        if (avisosAudioCtx.state === 'suspended') avisosAudioCtx.resume();
    } catch (_) { }
}
document.addEventListener('click', _desbloquearAudioAvisos, { once: true });
document.addEventListener('keydown', _desbloquearAudioAvisos, { once: true });

function reproducirSonidoAlertaAviso() {
    if (!avisosSonidoActivo) return;
    try {
        _desbloquearAudioAvisos();
        const ctx = avisosAudioCtx;
        if (!ctx) return;
        const ahora = ctx.currentTime;
        const notas = [880, 1174.66, 1567.98, 880, 1174.66, 1567.98];
        notas.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t0 = ahora + idx * 0.16;
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, t0);
            gain.gain.setValueAtTime(0.001, t0);
            gain.gain.exponentialRampToValueAtTime(0.24, t0 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.16);
        });
    } catch (e) {
        console.warn('No se pudo reproducir sonido de alerta:', e);
    }
}

function probarSonidoAlertaAviso() {
    const prev = avisosSonidoActivo;
    avisosSonidoActivo = true;
    reproducirSonidoAlertaAviso();
    avisosSonidoActivo = prev;
    mostrarToastAviso('🔔 Prueba de Alerta — Puno', 'Sonido de alerta meteorológica activo. Te avisaremos en tiempo real cuando SENAMHI publique un nuevo aviso para Puno.');
}

function actualizarBotonSonidoAvisos() {
    const btn = document.getElementById('btn-avisos-sound');
    if (!btn) return;
    btn.classList.toggle('active', avisosSonidoActivo);
    btn.textContent = avisosSonidoActivo ? '🔔 Sonido: ON' : '🔕 Sonido: OFF';
}

function toggleSonidoAvisos() {
    avisosSonidoActivo = !avisosSonidoActivo;
    localStorage.setItem('puno_avisos_sound', avisosSonidoActivo ? '1' : '0');
    actualizarBotonSonidoAvisos();
    if (avisosSonidoActivo) {
        _desbloquearAudioAvisos();
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            Notification.requestPermission().catch(() => { });
        }
    }
}

function mostrarToastAviso(titulo, mensaje) {
    const toast = document.getElementById('avisos-toast');
    if (!toast) return;
    document.getElementById('avisos-toast-title').textContent = titulo;
    document.getElementById('avisos-toast-msg').textContent = mensaje;
    toast.style.display = 'flex';
}

function cerrarToastAviso() {
    const toast = document.getElementById('avisos-toast');
    if (toast) toast.style.display = 'none';
}

function abrirModalAvisosPuno() {
    _desbloquearAudioAvisos();
    actualizarBotonSonidoAvisos();
    const modal = document.getElementById('avisos-modal');
    if (modal) modal.style.display = 'flex';
    cargarAvisosPuno(false, false);
}

function cerrarModalAvisosPuno() {
    const modal = document.getElementById('avisos-modal');
    if (modal) modal.style.display = 'none';
}

function _etiquetaNivelAviso(nivel, colorTexto = '') {
    if (colorTexto) return colorTexto;
    if (nivel >= 4) return 'ROJO';
    if (nivel === 3) return 'NARANJA';
    if (nivel === 2) return 'AMARILLO';
    return 'SIN PELIGRO';
}

function renderizarModalAvisosPuno(data) {
    const body = document.getElementById('avisos-modal-body');
    const upd = document.getElementById('avisos-modal-updated');
    if (upd) upd.textContent = `Actualizado: ${data.actualizado || '--'} · Fuente: SENAMHI Monitoreo Regional (Puno)`;
    if (!body) return;

    const met = data.avisos_meteorologicos || [];
    const llu = data.lluvia_24h;
    let html = '';

    html += `<div class="aviso-section-title">Avisos Meteorológicos para Puno (${data.vigentes_count || 0} vigentes)</div>`;
    if (!met.length) {
        html += `<div class="aviso-item"><div class="aviso-desc">No se registran avisos meteorológicos recientes para la región Puno.</div></div>`;
    } else {
        const ordenados = [...met].sort((a, b) => (b.vigente ? 1 : 0) - (a.vigente ? 1 : 0));
        html += ordenados.map(a => {
            const lvlCls = a.nivel >= 2 ? `lvl-${Math.min(4, a.nivel)}` : '';
            const stCls = a.vigente ? 'vigente' : 'finalizado';
            const nivTxt = _etiquetaNivelAviso(a.nivel, a.colorNivel);
            return `<div class="aviso-item ${lvlCls}">
                <div class="aviso-item-top">
                    <div class="aviso-item-title">Aviso N.° ${a.numero || '--'} — ${a.titulo || 'Sin título'}</div>
                    <div class="aviso-badges">
                        <span class="aviso-pill ${lvlCls}">Nivel ${a.nivel || '-'} · ${nivTxt}</span>
                        <span class="aviso-pill ${stCls}">${a.estado}</span>
                    </div>
                </div>
                <div class="aviso-meta">
                    <span>📅 Emisión: <b>${a.fechaEmision || '--'}</b></span>
                    <span>⏱️ Vigencia: <b>${a.fechaInicio || '--'}</b> al <b>${a.fechaFin || '--'}</b></span>
                    ${a.duracion ? `<span>⌛ ${a.duracion} h</span>` : ''}
                </div>
                <div class="aviso-desc">${a.descripcion || ''}</div>
            </div>`;
        }).join('');
    }

    html += `<div class="aviso-section-title">Aviso de Corto Plazo ante Lluvias Intensas (24 h) — Puno</div>`;
    if (llu && llu.niveles && llu.niveles.length) {
        const lvlCls = llu.nivelDepartamento >= 2 ? `lvl-${Math.min(4, llu.nivelDepartamento)}` : '';
        const provHtml = llu.niveles.map(nv => {
            const pList = (nv.provincias || []).map(p =>
                `<b>${p.provincia}</b> (${(p.distritos || []).slice(0, 8).join(', ')}${(p.distritos || []).length > 8 ? '…' : ''})`
            ).join(' · ');
            return `<div class="aviso-desc"><b>Nivel ${nv.nivel} (${_etiquetaNivelAviso(nv.nivel)}):</b> ${pList}</div>`;
        }).join('');
        html += `<div class="aviso-item ${lvlCls}">
            <div class="aviso-item-top">
                <div class="aviso-item-title">Aviso Corto Plazo N.° ${llu.numero} (${llu.fecha})</div>
                <div class="aviso-badges">
                    <span class="aviso-pill ${lvlCls}">Puno: Nivel ${llu.nivelDepartamento} · ${_etiquetaNivelAviso(llu.nivelDepartamento)}</span>
                </div>
            </div>
            ${provHtml}
        </div>`;
    } else {
        html += `<div class="aviso-item"><div class="aviso-desc">Sin alerta activa de lluvias intensas 24 h para Puno.</div></div>`;
    }

    body.innerHTML = html;
}

async function cargarAvisosPuno(forzar = false, esChequeoAuto = false) {
    try {
        const res = await fetch(`/api/avisos/puno${forzar ? '?refresh=1' : ''}`);
        const data = await res.json();
        avisosPunoCache = data;

        // Actualizar botón superior y badge
        const btn = document.getElementById('btn-avisos-puno');
        const badge = document.getElementById('avisos-count-badge');
        if (badge) badge.textContent = String(data.vigentes_count || 0);
        if (btn) {
            btn.classList.remove('lvl-2', 'lvl-3', 'lvl-4');
            if ((data.vigentes_count || 0) > 0 && data.max_nivel >= 2) {
                btn.classList.add(`lvl-${Math.min(4, data.max_nivel)}`);
            }
        }

        // Detección en tiempo real de NUEVOS avisos en Puno
        const llavesActuales = [];
        (data.avisos_meteorologicos || []).forEach(a => {
            if (a.vigente && a.id != null) llavesActuales.push(`met:${a.id}:${a.estado}`);
        });
        if (data.lluvia_24h && data.lluvia_24h.numero) {
            llavesActuales.push(`llu:${data.lluvia_24h.numero}:${data.lluvia_24h.fecha}`);
        }

        const rawVistos = localStorage.getItem('puno_avisos_vistos');
        if (rawVistos !== null) {
            const vistos = new Set(JSON.parse(rawVistos));
            const nuevos = llavesActuales.filter(k => !vistos.has(k));
            if (nuevos.length > 0 && (esChequeoAuto || forzar)) {
                const primerNuevoMet = (data.avisos_meteorologicos || []).find(a => nuevos.includes(`met:${a.id}:${a.estado}`));
                const titulo = primerNuevoMet
                    ? `🚨 Nuevo Aviso N.° ${primerNuevoMet.numero} (${primerNuevoMet.colorNivel || 'PUNO'})`
                    : `🚨 Nuevo Aviso de Lluvias 24h — Puno`;
                const msg = primerNuevoMet
                    ? primerNuevoMet.titulo
                    : `Aviso N.° ${data.lluvia_24h?.numero || ''} (${data.lluvia_24h?.fecha || ''}) publicado por SENAMHI para Puno.`;
                reproducirSonidoAlertaAviso();
                mostrarToastAviso(titulo, msg);
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                    new Notification(titulo, { body: msg });
                }
            }
        }
        localStorage.setItem('puno_avisos_vistos', JSON.stringify(llavesActuales));

        const modal = document.getElementById('avisos-modal');
        if (modal && modal.style.display !== 'none') {
            renderizarModalAvisosPuno(data);
        }
    } catch (err) {
        console.error('Error consultando avisos Puno:', err);
    }
}
