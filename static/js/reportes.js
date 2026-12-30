// ==========================================================
// GENERADOR AUTOMÁTICO DE REPORTES INFOGRÁFICOS ESTILO SENAMHI (1080×1080 HD)
// ==========================================================
let repTipoActual = 'ranking'; // 'ranking' | 'estacion' | 'rio' | 'comp_emas' | 'comp_conv'
let repDatosCache = null;
let repLogoImg = null;
let repLogoCargado = false;
let repUltimaEstacionRio = null;

const MESES_ES = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
];
const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS_SEMANA_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function _fmtFechaConDiaSemana(iso) {
    if (!iso || iso.length < 10) return ['--', ''];
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const diaSem = DIAS_SEMANA_ES[dt.getDay()] || '';
    return [`${diaSem} ${d} de`, `${MESES_ES[(m || 1) - 1] || ''} de ${y}`];
}

function _asegurarLogoSenamhi() {
    if (repLogoCargado && repLogoImg) return Promise.resolve(repLogoImg);
    return new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => { repLogoImg = img; repLogoCargado = true; resolve(img); };
        img.onerror = () => resolve(null);
        img.src = '/static/logo/senamhi.png';
    });
}

function _fmtFechaLarga(iso) {
    if (!iso || iso.length < 10) return '--';
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return `${d} de ${MESES_ES[(m || 1) - 1] || ''}`;
}

function _fmtFechaCorta(iso) {
    if (!iso || iso.length < 10) return '--';
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return `${String(d).padStart(2, '0')} ${MESES_CORTO[(m || 1) - 1] || ''} ${y}`;
}

function _desplazarDiasIso(iso, deltaDias) {
    if (!iso || iso.length < 10) return iso;
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + deltaDias);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function _diaAnteriorIso(iso) {
    return _desplazarDiasIso(iso, -1);
}

function _hoyPeruIso(offsetDias = 0) {
    const dt = new Date();
    dt.setDate(dt.getDate() + offsetDias);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function _rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function _dibujarFondoAzulSenamhi(ctx) {
    const bg = ctx.createRadialGradient(860, 160, 60, 540, 540, 920);
    bg.addColorStop(0, '#1050c9');
    bg.addColorStop(0.5, '#093496');
    bg.addColorStop(1, '#041c5e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1080);

    // Sutil brillo atmosférico superior derecho
    const glow = ctx.createRadialGradient(940, 90, 20, 940, 90, 380);
    glow.addColorStop(0, 'rgba(96, 165, 250, 0.22)');
    glow.addColorStop(1, 'rgba(96, 165, 250, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1080);
}

function _dibujarFooterSoloSenamhi(ctx, nota1, nota2) {
    ctx.textAlign = 'center';
    if (nota1) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
        ctx.font = '700 18px Inter, Arial, sans-serif';
        ctx.fillText(nota1, 540, 922);
    }
    if (nota2) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
        ctx.font = '500 16px Inter, Arial, sans-serif';
        ctx.fillText(nota2, 540, 948);
    }

    // Barra blanca redondeada inferior con SOLO el logo de SENAMHI centrado
    _rr(ctx, 52, 968, 976, 78, 39);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    if (repLogoImg && repLogoImg.naturalWidth > 0) {
        const lh = 56;
        const lw = (repLogoImg.naturalWidth / repLogoImg.naturalHeight) * lh;
        ctx.drawImage(repLogoImg, 540 - lw / 2, 968 + (78 - lh) / 2, lw, lh);
    } else {
        ctx.fillStyle = '#093496';
        ctx.font = '800 30px Inter, Arial, sans-serif';
        ctx.fillText('SENAMHI', 540, 1018);
    }
}

function _dibujarGota(ctx, cx, cy, size) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.62);
    ctx.bezierCurveTo(cx + size * 0.56, cy + size * 0.05, cx + size * 0.52, cy + size * 0.65, cx, cy + size * 0.65);
    ctx.bezierCurveTo(cx - size * 0.52, cy + size * 0.65, cx - size * 0.56, cy + size * 0.05, cx, cy - size * 0.62);
    ctx.closePath();
    const g = ctx.createLinearGradient(cx, cy - size * 0.6, cx, cy + size * 0.65);
    g.addColorStop(0, '#7dd3fc');
    g.addColorStop(1, '#3b82f6');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
}

function _dibujarHeaderPunoYPeriodo(ctx, linea1, linea2) {
    // Pill PUNO (arriba izquierda)
    _rr(ctx, 60, 56, 480, 96, 48);
    ctx.fillStyle = '#c8d9f8';
    ctx.fill();
    ctx.fillStyle = '#092466';
    ctx.font = '800 36px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PUNO', 60 + 240, 56 + 49);

    // Caja Periodo (arriba derecha)
    _rr(ctx, 630, 58, 390, 134, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 22px Inter, Arial, sans-serif';
    ctx.fillText('Periodo:', 662, 100);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '500 19px Inter, Arial, sans-serif';
    ctx.fillText(linea1, 662, 132);
    ctx.fillText(linea2, 662, 160);
}

// ==========================================================
// PLANTILLA 1: RANKING DE ESTACIONES (LLUVIA ACUMULADA)
// ==========================================================
function dibujarReporteRanking(ctx, payload, red) {
    _dibujarFondoAzulSenamhi(ctx);
    const dia = payload.dia2;
    const diaPrev = _diaAnteriorIso(dia);
    _dibujarHeaderPunoYPeriodo(
        ctx,
        `de las 07:00 h (${_fmtFechaLarga(diaPrev)})`,
        `a las 07:00 h (${_fmtFechaLarga(dia)})`
    );

    // Títulos tipo píldora (blanco + amarillo)
    _rr(ctx, 60, 212, 565, 62, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#092466';
    ctx.font = '800 40px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Precipitación acumulada', 78, 244);

    _rr(ctx, 60, 286, 730, 78, 14);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#092466';
    ctx.font = '800 56px Inter, Arial, sans-serif';
    ctx.fillText('Ranking de estaciones', 78, 326);

    const listaRaw = (red === 'reales' ? payload.reales : payload.emas) || [];
    const ordenadas = listaRaw
        .map(r => ({ ...r, val: r.p2 != null ? Number(r.p2) : 0 }))
        .filter(r => r.p2 != null)
        .sort((a, b) => b.val - a.val)
        .slice(0, 8);

    const top = ordenadas[0] || { nombre: 'Sin datos', val: 0 };

    // Tarjeta Hero (Lluvia acumulada máxima)
    _rr(ctx, 60, 384, 960, 132, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    _dibujarGota(ctx, 124, 450, 70);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 17px Inter, Arial, sans-serif';
    ctx.fillText('LLUVIA ACUMULADA MÁXIMA', 188, 418);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 72px Inter, Arial, sans-serif';
    const valStr = top.val.toFixed(1);
    ctx.fillText(valStr, 188, 492);
    const wNum = ctx.measureText(valStr).width;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 26px Inter, Arial, sans-serif';
    ctx.fillText('mm', 188 + wNum + 10, 490);

    // Separador vertical
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(528, 408);
    ctx.lineTo(528, 494);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px Inter, Arial, sans-serif';
    ctx.fillText(top.nombre, 558, 455);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText('ESTACIÓN CON MAYOR LLUVIA REGISTRADA', 558, 486);

    // Caja de barras horizontales (Top 8)
    _rr(ctx, 60, 534, 960, 358, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px Inter, Arial, sans-serif';
    ctx.fillText('Estaciones con mayor acumulado (mm)', 92, 576);

    const maxVal = Math.max(1, ...ordenadas.map(r => r.val));
    const barX = 382;
    const maxBarW = 470;
    const startY = 608;
    const rowH = 34;

    ordenadas.forEach((item, idx) => {
        const y = startY + idx * rowH;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '600 20px Inter, Arial, sans-serif';
        const nomLbl = `${item.nombre} (${item.cate})`;
        ctx.fillText(nomLbl.length > 23 ? nomLbl.slice(0, 22) + '…' : nomLbl, 92, y + 11);

        const bw = Math.max(16, (item.val / maxVal) * maxBarW);
        _rr(ctx, barX, y, bw, 22, 11);
        const grad = ctx.createLinearGradient(barX, y, barX + bw, y);
        if (idx === 0) {
            grad.addColorStop(0, '#f59e0b');
            grad.addColorStop(1, '#fde047');
        } else {
            grad.addColorStop(0, '#3b82f6');
            grad.addColorStop(1, '#7dd3fc');
        }
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.fillStyle = idx === 0 ? '#fbbf24' : '#ffffff';
        ctx.font = '800 20px Inter, Arial, sans-serif';
        ctx.fillText(`${item.val.toFixed(1)} mm`, barX + bw + 14, y + 11);
    });

    const tipoTxt = red === 'reales'
        ? 'Estaciones meteorológicas convencionales (REAL) de la red del SENAMHI.'
        : 'Estaciones meteorológicas automáticas de la red del SENAMHI.';
    _dibujarFooterSoloSenamhi(ctx, tipoTxt, 'Nota: Datos sujetos a revisión y validación.');
}

// ==========================================================
// PLANTILLA 2: ESTACIÓN INDIVIDUAL — PRECIPITACIÓN HORARIA
// ==========================================================
function dibujarReporteEstacionHoraria(ctx, estData, diaIso) {
    _dibujarFondoAzulSenamhi(ctx);
    const diaPrev = _diaAnteriorIso(diaIso);
    _dibujarHeaderPunoYPeriodo(
        ctx,
        `de las 07:00 h (${_fmtFechaLarga(diaPrev)})`,
        `a las 07:00 h (${_fmtFechaLarga(diaIso)})`
    );

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 48px Inter, Arial, sans-serif';
    ctx.fillText('Precipitación acumulada', 60, 226);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 62px Inter, Arial, sans-serif';
    ctx.fillText(`Estación ${estData.nombre}`, 60, 294);

    // Extraer ventana horaria 08:00 (día anterior) a 07:00 (día elegido)
    const vista = estData.senamhi || {};
    const sH = vista.serie_horaria || vista.serie_48h || { etiquetas: [], precip: [] };
    const et = sH.etiquetas || [];
    const pr = sH.precip || [];

    const ddPrev = diaPrev.slice(8, 10) + '/' + diaPrev.slice(5, 7);
    const ddAct = diaIso.slice(8, 10) + '/' + diaIso.slice(5, 7);

    const horasOrden = [];
    for (let h = 8; h <= 23; h++) horasOrden.push({ key: `${ddPrev} ${String(h).padStart(2, '0')}:00`, lbl: `${String(h).padStart(2, '0')}:00` });
    for (let h = 0; h <= 7; h++) horasOrden.push({ key: `${ddAct} ${String(h).padStart(2, '0')}:00`, lbl: `${String(h).padStart(2, '0')}:00` });

    const mapaH = new Map();
    et.forEach((e, i) => {
        if (pr[i] != null) mapaH.set(String(e).trim(), Number(pr[i]));
    });

    const vals = horasOrden.map(h => mapaH.has(h.key) ? mapaH.get(h.key) : 0.0);
    const totalMm = vals.reduce((a, b) => a + b, 0);

    // Top 3 horas pico
    const idxOrden = vals
        .map((v, i) => ({ v, i, lbl: horasOrden[i].lbl }))
        .filter(x => x.v > 0)
        .sort((a, b) => b.v - a.v);
    const top3 = idxOrden.slice(0, 3);
    const top3Set = new Set(top3.map(x => x.i));
    const maxH = top3[0] || { v: 0, lbl: '--' };
    const sumTop3 = top3.reduce((a, b) => a + b.v, 0);
    const pctTop3 = totalMm > 0 ? Math.round((sumTop3 / totalMm) * 100) : 0;
    const horasTopTxt = top3.map(x => x.lbl).join(', ') || '--';

    // Tarjeta Hero
    _rr(ctx, 60, 318, 960, 152, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    _dibujarGota(ctx, 134, 394, 84);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px Inter, Arial, sans-serif';
    ctx.fillText(`LLUVIA ACUMULADA DEL ${_fmtFechaLarga(diaIso).toUpperCase()}`, 214, 356);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 84px Inter, Arial, sans-serif';
    const totStr = totalMm.toFixed(1);
    ctx.fillText(totStr, 214, 442);
    const wTot = ctx.measureText(totStr).width;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px Inter, Arial, sans-serif';
    ctx.fillText('mm', 214 + wTot + 14, 440);

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(705, 342);
    ctx.lineTo(705, 448);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px Inter, Arial, sans-serif';
    ctx.fillText(`${maxH.v.toFixed(1)}`, 734, 376);
    const wm1 = ctx.measureText(`${maxH.v.toFixed(1)}`).width;
    ctx.font = '600 20px Inter, Arial, sans-serif';
    ctx.fillText('mm/h', 734 + wm1 + 6, 375);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 16px Inter, Arial, sans-serif';
    ctx.fillText(`Máxima intensidad (${maxH.lbl} h)`, 734, 398);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px Inter, Arial, sans-serif';
    ctx.fillText(`${sumTop3.toFixed(1)}`, 734, 434);
    const wm2 = ctx.measureText(`${sumTop3.toFixed(1)}`).width;
    ctx.font = '600 20px Inter, Arial, sans-serif';
    ctx.fillText('mm', 734 + wm2 + 6, 433);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 14.5px Inter, Arial, sans-serif';
    ctx.fillText(`${pctTop3} % del total en ${horasTopTxt}`, 734, 454);

    // Panel gráfica horaria
    _rr(ctx, 60, 492, 960, 404, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px Inter, Arial, sans-serif';
    ctx.fillText('Precipitación horaria (mm)', 92, 534);

    // Leyenda arriba derecha
    _rr(ctx, 620, 516, 20, 20, 5);
    ctx.fillStyle = '#60a5fa';
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 17px Inter, Arial, sans-serif';
    ctx.fillText('Lluvia horaria', 648, 532);

    _rr(ctx, 782, 516, 20, 20, 5);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('Horas de mayor intensidad', 810, 532);

    const chartL = 112, chartR = 988, chartT = 568, chartB = 824;
    const chartW = chartR - chartL;
    const chartH = chartB - chartT;
    const maxY = Math.max(5, Math.ceil((Math.max(...vals, 1) * 1.18) / 5) * 5);

    // Grid horizontal
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 15px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const steps = 5;
    for (let s = 0; s <= steps; s++) {
        const v = (maxY / steps) * s;
        const y = chartB - (s / steps) * chartH;
        ctx.beginPath();
        ctx.moveTo(chartL, y);
        ctx.lineTo(chartR, y);
        ctx.stroke();
        ctx.fillText(v.toFixed(1), chartL - 10, y);
    }

    // Barras horarias
    const slotW = chartW / horasOrden.length;
    const barW = Math.max(14, slotW * 0.62);

    horasOrden.forEach((hObj, i) => {
        const v = vals[i];
        const cx = chartL + slotW * (i + 0.5);
        const esPico = top3Set.has(i) && v > 0;

        if (esPico) {
            _rr(ctx, cx - slotW * 0.44, chartT - 10, slotW * 0.88, chartH + 10, 10);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.fill();
        }

        const bh = Math.max(0, (v / maxY) * chartH);
        if (bh > 1) {
            _rr(ctx, cx - barW / 2, chartB - bh, barW, bh, 5);
            const g = ctx.createLinearGradient(0, chartB - bh, 0, chartB);
            if (esPico) {
                g.addColorStop(0, '#fde047');
                g.addColorStop(1, '#f59e0b');
            } else {
                g.addColorStop(0, '#60a5fa');
                g.addColorStop(1, '#3b82f6');
            }
            ctx.fillStyle = g;
            ctx.fill();
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = esPico ? '#fde047' : '#e2e8f0';
        ctx.font = esPico ? '800 13px Inter, Arial, sans-serif' : '600 12px Inter, Arial, sans-serif';
        ctx.fillText(v.toFixed(1), cx, chartB - bh - 4);

        ctx.save();
        ctx.translate(cx, chartB + 12);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 13px Inter, Arial, sans-serif';
        ctx.fillText(hObj.lbl, 0, 0);
        ctx.restore();
    });

    _dibujarFooterSoloSenamhi(ctx, '', 'Nota: Información en tiempo casi real, sujeta a revisión y validación.');
}

// ==========================================================
// PLANTILLA 2B: ESTACIÓN CONVENCIONAL — PRECIPITACIÓN DIARIA (15 DÍAS)
// ==========================================================
function dibujarReporteEstacion15Dias(ctx, estData, diaFinIso) {
    _dibujarFondoAzulSenamhi(ctx);
    const diaIniIso = _desplazarDiasIso(diaFinIso, -14);
    _dibujarHeaderPunoYPeriodo(
        ctx,
        `del ${_fmtFechaLarga(diaIniIso)}`,
        `al ${_fmtFechaLarga(diaFinIso)} (15 días)`
    );

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 46px Inter, Arial, sans-serif';
    ctx.fillText('Precipitación diaria (15 días)', 60, 226);

    const nomEst = estData.nombre || 'Estación';
    ctx.fillStyle = '#fbbf24';
    ctx.font = nomEst.length > 18 ? '800 50px Inter, Arial, sans-serif' : '800 60px Inter, Arial, sans-serif';
    ctx.fillText(`Estación ${nomEst}`, 60, 292);

    const vista = estData.senamhi || {};
    const serie = vista.serie || { fechas: [], precip: [] };
    const mapaD = new Map();
    (serie.fechas || []).forEach((f, i) => {
        const val = (serie.precip || [])[i];
        if (val != null) mapaD.set(String(f).slice(0, 10), Number(val));
    });

    const dias = [];
    for (let k = -14; k <= 0; k++) {
        const iso = _desplazarDiasIso(diaFinIso, k);
        const lbl = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
        const val = mapaD.has(iso) ? mapaD.get(iso) : 0.0;
        dias.push({ iso, lbl, val, tieneDato: mapaD.has(iso) });
    }

    const totalMm = dias.reduce((a, d) => a + d.val, 0);
    const diasLluvia = dias.filter(d => d.val >= 0.1).length;
    const idxOrden = dias
        .map((d, i) => ({ v: d.val, i, lbl: d.lbl, iso: d.iso }))
        .filter(x => x.v > 0)
        .sort((a, b) => b.v - a.v);
    const top3 = idxOrden.slice(0, 3);
    const top3Set = new Set(top3.map(x => x.i));
    const maxD = top3[0] || { v: 0, lbl: '--', iso: '' };

    // Tarjeta Hero
    _rr(ctx, 60, 318, 960, 152, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    _dibujarGota(ctx, 134, 394, 84);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px Inter, Arial, sans-serif';
    ctx.fillText('LLUVIA ACUMULADA EN LOS ÚLTIMOS 15 DÍAS', 214, 356);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 84px Inter, Arial, sans-serif';
    const totStr = totalMm.toFixed(1);
    ctx.fillText(totStr, 214, 442);
    const wTot = ctx.measureText(totStr).width;
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px Inter, Arial, sans-serif';
    ctx.fillText('mm', 214 + wTot + 14, 440);

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(680, 342);
    ctx.lineTo(680, 448);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px Inter, Arial, sans-serif';
    ctx.fillText(`${maxD.v.toFixed(1)}`, 710, 376);
    const wm1 = ctx.measureText(`${maxD.v.toFixed(1)}`).width;
    ctx.font = '600 20px Inter, Arial, sans-serif';
    ctx.fillText('mm/día', 710 + wm1 + 6, 375);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 16px Inter, Arial, sans-serif';
    ctx.fillText(`Máximo diario (${maxD.iso ? _fmtFechaLarga(maxD.iso) : '--'})`, 710, 398);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px Inter, Arial, sans-serif';
    ctx.fillText(`${diasLluvia} días`, 710, 434);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 15px Inter, Arial, sans-serif';
    ctx.fillText('Con precipitación registrada (≥ 0.1 mm)', 710, 455);

    // Panel gráfica diaria (15 días)
    _rr(ctx, 60, 492, 960, 404, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 22px Inter, Arial, sans-serif';
    ctx.fillText('Precipitación diaria (mm)', 92, 534);

    _rr(ctx, 632, 516, 20, 20, 5);
    ctx.fillStyle = '#60a5fa';
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 17px Inter, Arial, sans-serif';
    ctx.fillText('Lluvia diaria', 660, 532);

    _rr(ctx, 782, 516, 20, 20, 5);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('Días de mayor intensidad', 810, 532);

    const chartL = 112, chartR = 988, chartT = 568, chartB = 824;
    const chartW = chartR - chartL;
    const chartH = chartB - chartT;
    const maxY = Math.max(5, Math.ceil((Math.max(...dias.map(d => d.val), 1) * 1.18) / 5) * 5);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 15px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let s = 0; s <= 5; s++) {
        const v = (maxY / 5) * s;
        const y = chartB - (s / 5) * chartH;
        ctx.beginPath();
        ctx.moveTo(chartL, y);
        ctx.lineTo(chartR, y);
        ctx.stroke();
        ctx.fillText(v.toFixed(1), chartL - 10, y);
    }

    const slotW = chartW / dias.length;
    const barW = Math.max(22, slotW * 0.58);

    dias.forEach((dObj, i) => {
        const v = dObj.val;
        const cx = chartL + slotW * (i + 0.5);
        const esPico = top3Set.has(i) && v > 0;

        if (esPico) {
            _rr(ctx, cx - slotW * 0.42, chartT - 10, slotW * 0.84, chartH + 10, 10);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.fill();
        }

        const bh = Math.max(0, (v / maxY) * chartH);
        if (bh > 1) {
            _rr(ctx, cx - barW / 2, chartB - bh, barW, bh, 6);
            const g = ctx.createLinearGradient(0, chartB - bh, 0, chartB);
            if (esPico) {
                g.addColorStop(0, '#fde047');
                g.addColorStop(1, '#f59e0b');
            } else {
                g.addColorStop(0, '#60a5fa');
                g.addColorStop(1, '#3b82f6');
            }
            ctx.fillStyle = g;
            ctx.fill();
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = esPico ? '#fde047' : '#e2e8f0';
        ctx.font = esPico ? '800 14px Inter, Arial, sans-serif' : '600 13px Inter, Arial, sans-serif';
        ctx.fillText(dObj.tieneDato ? v.toFixed(1) : '--', cx, chartB - bh - 5);

        ctx.save();
        ctx.translate(cx, chartB + 12);
        ctx.rotate(-Math.PI / 3.2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 13.5px Inter, Arial, sans-serif';
        ctx.fillText(dObj.lbl, 0, 0);
        ctx.restore();
    });

    const nota1 = `Estación meteorológica convencional (${estData.cate || 'CO'} · ${estData.estado || 'REAL'}) — SENAMHI Puno.`;
    _dibujarFooterSoloSenamhi(ctx, nota1, 'Nota: Datos sujetos a revisión y validación.');
}

// ==========================================================
// PLANTILLAS DE TEMPERATURA (ESTILO CLARO SENAMHI — 1080×1080)
// ==========================================================
function _dibujarFondoTempSenamhi(ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, 1080);
    bg.addColorStop(0, '#f3f6fc');
    bg.addColorStop(1, '#e7edf9');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1080);

    // Línea divisoria azul marino bajo el encabezado
    ctx.fillStyle = '#17256b';
    ctx.fillRect(0, 316, 1080, 3);
}

function _dibujarHeaderTempSenamhi(ctx, tituloPrincipal, estData, regLinea1, regLinea2, pillLbl, pillVal) {
    // Pill superior izquierda "TEMPERATURA DEL AIRE"
    _rr(ctx, 56, 44, 386, 42, 21);
    ctx.fillStyle = '#17256b';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 18px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('T E M P E R A T U R A   D E L   A I R E', 56 + 193, 66);

    // Título principal
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#17256b';
    ctx.font = tituloPrincipal.length > 22 ? '800 44px Inter, Arial, sans-serif' : '800 54px Inter, Arial, sans-serif';
    ctx.fillText(tituloPrincipal, 56, 152);

    // Pill amarilla con nombre de estación
    const nomEst = `Estación ${estData.nombre || 'Puno'}`;
    _rr(ctx, 56, 198, 536, 62, 14);
    ctx.fillStyle = '#fcd34d';
    ctx.fill();
    ctx.fillStyle = '#17256b';
    ctx.font = nomEst.length > 22 ? '800 32px Inter, Arial, sans-serif' : '800 38px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nomEst, 56 + 268, 230);

    // Subtítulo Puno · Cód.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#17256b';
    ctx.font = '700 24px Inter, Arial, sans-serif';
    ctx.fillText(`Puno · Cód. ${estData.cod || '--'}`, 60, 294);

    // Caja azul marino derecha "REGISTRO DE:"
    _rr(ctx, 646, 44, 378, 122, 24);
    ctx.fillStyle = '#17256b';
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 15px Inter, Arial, sans-serif';
    ctx.fillText('R E G I S T R O   D E :', 674, 78);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 28px Inter, Arial, sans-serif';
    ctx.fillText(regLinea1, 674, 114);
    ctx.fillText(regLinea2, 674, 146);

    // Pill blanca inferior derecha (HORARIO / PERIODO)
    _rr(ctx, 696, 198, 328, 58, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(23, 37, 107, 0.10)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#334155';
    ctx.font = '700 15px Inter, Arial, sans-serif';
    ctx.fillText(pillLbl, 718, 228);
    ctx.fillStyle = '#17256b';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(pillVal, 1004, 228);
    ctx.textBaseline = 'alphabetic';
}

function _dibujarFooterTempSoloSenamhi(ctx, fuenteTxt) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px Inter, Arial, sans-serif';
    ctx.fillText(fuenteTxt, 540, 964);

    // Franja blanca inferior limpia con SOLO el logo de SENAMHI centrado
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 982, 1080, 98);
    if (repLogoImg && repLogoImg.naturalWidth > 0) {
        const lh = 58;
        const lw = (repLogoImg.naturalWidth / repLogoImg.naturalHeight) * lh;
        ctx.drawImage(repLogoImg, 540 - lw / 2, 982 + (98 - lh) / 2, lw, lh);
    } else {
        ctx.fillStyle = '#17256b';
        ctx.font = '800 30px Inter, Arial, sans-serif';
        ctx.fillText('SENAMHI', 540, 1040);
    }
}

function dibujarReporteTempHoraria(ctx, estData, diaIso, horaIni, horaFin) {
    _dibujarFondoTempSenamhi(ctx);
    const hIni = Math.max(0, Math.min(23, Number(horaIni) || 0));
    const hFin = Math.max(hIni, Math.min(23, Number(horaFin ?? 23)));
    const [reg1, reg2] = _fmtFechaConDiaSemana(diaIso);
    const rangoTxt = `${String(hIni).padStart(2, '0')}:00–${String(hFin).padStart(2, '0')}:00 h`;

    _dibujarHeaderTempSenamhi(ctx, 'Temperatura horaria', estData, reg1, reg2, 'HORARIO', rangoTxt);

    // Extraer temperaturas horarias del día elegido
    const vista = estData.senamhi || {};
    const sH = vista.serie_horaria || vista.serie_48h || { etiquetas: [], temp: [] };
    const et = sH.etiquetas || [];
    const tm = sH.temp || [];
    const ddAct = `${diaIso.slice(8, 10)}/${diaIso.slice(5, 7)}`;

    const mapaT = new Map();
    et.forEach((e, i) => {
        if (tm[i] != null) mapaT.set(String(e).trim(), Number(tm[i]));
    });

    const puntos = [];
    for (let h = hIni; h <= hFin; h++) {
        const hh = `${String(h).padStart(2, '0')}:00`;
        const key = `${ddAct} ${hh}`;
        puntos.push({ h, lbl: hh, val: mapaT.has(key) ? mapaT.get(key) : null });
    }

    const validos = puntos.filter(p => p.val != null);
    const maxP = validos.length ? validos.reduce((a, b) => (b.val > a.val ? b : a)) : { val: 0, lbl: '--' };
    const minP = validos.length ? validos.reduce((a, b) => (b.val < a.val ? b : a)) : { val: 0, lbl: '--' };
    const umbralAlto = validos.length ? Math.floor(maxP.val - 1) : 15;
    const altos = validos.filter(p => p.val >= umbralAlto);

    // Tarjeta blanca principal de gráfica
    _rr(ctx, 40, 342, 1000, 470, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    const yMinRaw = validos.length ? Math.floor(minP.val - 2) : 0;
    const yMaxRaw = validos.length ? Math.ceil(maxP.val + 2) : 20;
    const yMin = yMinRaw;
    const yMax = Math.max(yMin + 4, yMaxRaw);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#17256b';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.fillText('TEMPERATURA DEL AIRE (°C)', 68, 384);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 17px Inter, Arial, sans-serif';
    ctx.fillText(`Eje vertical desde ${yMin} °C`, 1012, 384);

    const chartL = 94, chartR = 1004, chartT = 432, chartB = 740;
    const chartW = chartR - chartL;
    const chartH = chartB - chartT;
    const yOf = v => chartB - ((v - yMin) / (yMax - yMin)) * chartH;

    // Eje Y (4-5 marcas limpias)
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#334155';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    const ticks = 4;
    for (let s = 0; s <= ticks; s++) {
        const v = yMin + ((yMax - yMin) / ticks) * s;
        const y = yOf(v);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(chartL, y);
        ctx.lineTo(chartR, y);
        ctx.stroke();
        ctx.fillText(Math.round(v).toString(), chartL - 12, y);
    }

    // Línea punteada roja de umbral alto (como en el referente)
    if (validos.length && umbralAlto > yMin && umbralAlto < yMax) {
        const yU = yOf(umbralAlto);
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(200, 30, 43, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(chartL, yU);
        ctx.lineTo(chartR, yU);
        ctx.stroke();
        ctx.restore();
    }

    // Barras horarias
    const n = Math.max(1, puntos.length);
    const slotW = chartW / n;
    const barW = Math.max(14, Math.min(46, slotW * 0.72));
    const rotarX = n > 14;

    puntos.forEach((p, i) => {
        const cx = chartL + slotW * (i + 0.5);
        if (p.val != null) {
            const topY = yOf(p.val);
            const bh = Math.max(4, chartB - topY);
            const esAlto = p.val >= umbralAlto;
            const esHelada = p.val <= 0;

            _rr(ctx, cx - barW / 2, topY, barW, bh, Math.min(7, barW / 3));
            ctx.fillStyle = esHelada ? '#2563eb' : (esAlto ? '#c81e2b' : '#f59e0b');
            ctx.fill();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = esHelada ? '#1d4ed8' : (esAlto ? '#b91c1c' : '#17256b');
            ctx.font = n > 18 ? '800 13px Inter, Arial, sans-serif' : '800 17px Inter, Arial, sans-serif';
            ctx.fillText(p.val.toFixed(1), cx, topY - 6);
        }

        if (rotarX) {
            ctx.save();
            ctx.translate(cx, chartB + 10);
            ctx.rotate(-Math.PI / 3.2);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#334155';
            ctx.font = '600 13px Inter, Arial, sans-serif';
            ctx.fillText(p.lbl, 0, 0);
            ctx.restore();
        } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#334155';
            ctx.font = '600 15px Inter, Arial, sans-serif';
            ctx.fillText(p.lbl, cx, chartB + 12);
        }
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px Inter, Arial, sans-serif';
    ctx.fillText('Hora local', 540, 798);

    // Fila inferior: 2 tarjetas resumen (Máxima azul marino + Umbral/Mínima blanca)
    _rr(ctx, 40, 828, 492, 114, 20);
    ctx.fillStyle = '#17256b';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 18px Inter, Arial, sans-serif';
    ctx.fillText('MÁXIMA DEL PERIODO', 40 + 246, 860);
    ctx.fillStyle = '#ef4444';
    ctx.font = '800 44px Inter, Arial, sans-serif';
    ctx.fillText(validos.length ? `${maxP.val.toFixed(1)} °C` : '-- °C', 40 + 246, 908);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText(validos.length ? `${maxP.lbl} h` : 'Sin datos en el rango', 40 + 246, 932);

    _rr(ctx, 548, 828, 492, 114, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    _rr(ctx, 588, 860, 46, 46, 10);
    ctx.fillStyle = '#c81e2b';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#17256b';
    ctx.font = '800 24px Inter, Arial, sans-serif';
    ctx.fillText(`Mayor o igual a ${umbralAlto} °C`, 654, 876);
    const hrsTxt = altos.length
        ? `De ${altos[0].lbl} a ${altos[altos.length - 1].lbl} h · ${altos.length} ${altos.length === 1 ? 'hora' : 'horas'}`
        : 'Sin registros sobre umbral';
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText(hrsTxt, 654, 902);
    ctx.fillStyle = '#0284c7';
    ctx.font = '700 16px Inter, Arial, sans-serif';
    ctx.fillText(validos.length ? `Mínima: ${minP.val.toFixed(1)} °C (${minP.lbl} h)` : '', 654, 926);

    _dibujarFooterTempSoloSenamhi(
        ctx,
        `Fuente: SENAMHI · Estación automática ${estData.nombre || '--'} · Datos preliminares, sujetos a revisión`
    );
}

function dibujarReporteTemp15Dias(ctx, estData, diaIniIso, diaFinIso) {
    _dibujarFondoTempSenamhi(ctx);
    const vista = estData.senamhi || {};
    const serie = vista.serie || { fechas: [], tmax: [], tmin: [] };

    const mapaTx = new Map();
    const mapaTn = new Map();
    (serie.fechas || []).forEach((f, i) => {
        const iso = String(f).slice(0, 10);
        if ((serie.tmax || [])[i] != null) mapaTx.set(iso, Number(serie.tmax[i]));
        if ((serie.tmin || [])[i] != null) mapaTn.set(iso, Number(serie.tmin[i]));
    });

    const dias = [];
    let cur = diaIniIso;
    let guard = 0;
    while (cur <= diaFinIso && guard < 31) {
        dias.push({
            iso: cur,
            lbl: `${cur.slice(8, 10)}/${cur.slice(5, 7)}`,
            tmax: mapaTx.has(cur) ? mapaTx.get(cur) : null,
            tmin: mapaTn.has(cur) ? mapaTn.get(cur) : null,
        });
        cur = _desplazarDiasIso(cur, 1);
        guard++;
    }

    const reg1 = `Del ${_fmtFechaCorta(diaIniIso).slice(0, 6)}`;
    const reg2 = `al ${_fmtFechaCorta(diaFinIso)}`;
    _dibujarHeaderTempSenamhi(ctx, 'Temperatura diaria', estData, reg1, reg2, 'PERIODO', `${dias.length} días`);

    const txVals = dias.filter(d => d.tmax != null);
    const tnVals = dias.filter(d => d.tmin != null);
    const maxD = txVals.length ? txVals.reduce((a, b) => (b.tmax > a.tmax ? b : a)) : { tmax: 0, iso: '' };
    const minD = tnVals.length ? tnVals.reduce((a, b) => (b.tmin < a.tmin ? b : a)) : { tmin: 0, iso: '' };
    const umbralAlto = txVals.length ? Math.floor(maxD.tmax - 1) : 18;
    const diasHelada = tnVals.filter(d => d.tmin <= 0).length;

    const todosNums = [...txVals.map(d => d.tmax), ...tnVals.map(d => d.tmin)];
    const yMin = todosNums.length ? Math.floor(Math.min(...todosNums) - 2) : -5;
    const yMax = todosNums.length ? Math.max(yMin + 6, Math.ceil(Math.max(...todosNums) + 2)) : 25;

    // Tarjeta blanca principal
    _rr(ctx, 40, 342, 1000, 470, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#17256b';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.fillText('TEMPERATURA MÁXIMA Y MÍNIMA (°C)', 68, 384);

    // Leyenda compacta derecha
    _rr(ctx, 646, 368, 16, 16, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = '600 15px Inter, Arial, sans-serif';
    ctx.fillText('Tmáx', 668, 382);

    _rr(ctx, 728, 368, 16, 16, 4);
    ctx.fillStyle = '#c81e2b';
    ctx.fill();
    ctx.fillText(`≥ ${umbralAlto} °C`, 750, 382);

    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(848, 376, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.fillText('Tmín (°C)', 862, 382);

    const chartL = 94, chartR = 1004, chartT = 432, chartB = 738;
    const chartW = chartR - chartL;
    const chartH = chartB - chartT;
    const yOf = v => chartB - ((v - yMin) / (yMax - yMin)) * chartH;

    // Grid horizontal
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#334155';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    for (let s = 0; s <= 5; s++) {
        const v = yMin + ((yMax - yMin) / 5) * s;
        const y = yOf(v);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(chartL, y);
        ctx.lineTo(chartR, y);
        ctx.stroke();
        ctx.fillText(Math.round(v).toString(), chartL - 12, y);
    }

    // Línea de 0 °C (helada) si aplica
    if (yMin < 0 && yMax > 0) {
        const y0 = yOf(0);
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(2, 132, 199, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(chartL, y0);
        ctx.lineTo(chartR, y0);
        ctx.stroke();
        ctx.restore();
    }

    const n = Math.max(1, dias.length);
    const slotW = chartW / n;
    const barW = Math.max(14, Math.min(36, slotW * 0.62));

    // Barras de Tmáx
    dias.forEach((d, i) => {
        const cx = chartL + slotW * (i + 0.5);
        if (d.tmax != null) {
            const topY = yOf(d.tmax);
            const bh = Math.max(4, chartB - topY);
            const esAlto = d.tmax >= umbralAlto;
            _rr(ctx, cx - barW / 2, topY, barW, bh, 6);
            ctx.fillStyle = esAlto ? '#c81e2b' : '#f59e0b';
            ctx.fill();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = esAlto ? '#b91c1c' : '#17256b';
            ctx.font = n > 18 ? '800 12px Inter, Arial, sans-serif' : '800 14px Inter, Arial, sans-serif';
            ctx.fillText(d.tmax.toFixed(1), cx, topY - 5);
        }

        ctx.save();
        ctx.translate(cx, chartB + 10);
        ctx.rotate(-Math.PI / 3.2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#334155';
        ctx.font = '600 13px Inter, Arial, sans-serif';
        ctx.fillText(d.lbl, 0, 0);
        ctx.restore();
    });

    // Línea de Tmín superpuesta
    ctx.save();
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    let started = false;
    dias.forEach((d, i) => {
        if (d.tmin == null) { started = false; return; }
        const cx = chartL + slotW * (i + 0.5);
        const y = yOf(d.tmin);
        if (!started) { ctx.moveTo(cx, y); started = true; } else ctx.lineTo(cx, y);
    });
    ctx.stroke();

    dias.forEach((d, i) => {
        if (d.tmin == null) return;
        const cx = chartL + slotW * (i + 0.5);
        const y = yOf(d.tmin);
        ctx.beginPath();
        ctx.arc(cx, y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = d.tmin <= 0 ? '#1d4ed8' : '#0284c7';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = d.tmin <= 0 ? '#1e3a8a' : '#0369a1';
        ctx.font = n > 18 ? '700 11.5px Inter, Arial, sans-serif' : '800 13px Inter, Arial, sans-serif';
        ctx.fillText(d.tmin.toFixed(1), cx, y + 9);
    });
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px Inter, Arial, sans-serif';
    ctx.fillText('Fecha de observación (Tmáx en barras · Tmín en línea azul)', 540, 798);

    // Fila inferior: 2 tarjetas resumen
    _rr(ctx, 40, 828, 492, 114, 20);
    ctx.fillStyle = '#17256b';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 18px Inter, Arial, sans-serif';
    ctx.fillText('MÁXIMA DEL PERIODO', 40 + 246, 860);
    ctx.fillStyle = '#ef4444';
    ctx.font = '800 44px Inter, Arial, sans-serif';
    ctx.fillText(txVals.length ? `${maxD.tmax.toFixed(1)} °C` : '-- °C', 40 + 246, 908);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText(maxD.iso ? _fmtFechaLarga(maxD.iso) : '--', 40 + 246, 932);

    _rr(ctx, 548, 828, 492, 114, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    _rr(ctx, 588, 860, 46, 46, 10);
    ctx.fillStyle = '#0284c7';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#17256b';
    ctx.font = '800 24px Inter, Arial, sans-serif';
    ctx.fillText(tnVals.length ? `Mínima: ${minD.tmin.toFixed(1)} °C` : 'Mínima: -- °C', 654, 878);
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px Inter, Arial, sans-serif';
    ctx.fillText(minD.iso ? `Registrada el ${_fmtFechaLarga(minD.iso)}` : 'Sin datos de Tmín', 654, 904);
    ctx.fillStyle = diasHelada > 0 ? '#1d4ed8' : '#64748b';
    ctx.font = '700 15.5px Inter, Arial, sans-serif';
    ctx.fillText(diasHelada > 0 ? `${diasHelada} ${diasHelada === 1 ? 'día' : 'días'} con helada (≤ 0 °C)` : 'Sin heladas (Tmín > 0 °C) en el periodo', 654, 927);

    _dibujarFooterTempSoloSenamhi(
        ctx,
        `Fuente: SENAMHI · Estación convencional ${estData.nombre || '--'} (${estData.cate || 'CO'}) · Datos preliminares, sujetos a revisión`
    );
}

// ==========================================================
// PLANTILLA 3: MONITOREO DEL RÍO — ESTACIÓN HIDROLÓGICA
// ==========================================================
function _dibujarMiniMapaPeruPuno(ctx, bx, by, bw, bh) {
    if (typeof peruDepartamentosGeo === 'undefined' || !peruDepartamentosGeo?.features) return;
    const lonMin = -81.5, lonMax = -68.5, latMin = -18.6, latMax = 0.2;
    const sx = bw / (lonMax - lonMin);
    const sy = bh / (latMax - latMin);
    const sc = Math.min(sx, sy);
    const ox = bx + (bw - (lonMax - lonMin) * sc) / 2;
    const oy = by + (bh - (latMax - latMin) * sc) / 2;
    const proj = (lon, lat) => [ox + (lon - lonMin) * sc, oy + (latMax - lat) * sc];

    const trazar = (geom) => {
        const rings = geom.type === 'Polygon'
            ? [geom.coordinates[0]]
            : (geom.type === 'MultiPolygon' ? geom.coordinates.map(p => p[0]) : []);
        rings.forEach(ring => {
            if (!ring || ring.length < 3) return;
            ring.forEach((pt, i) => {
                const [x, y] = proj(pt[0], pt[1]);
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            });
            ctx.closePath();
        });
    };

    ctx.save();
    let featPuno = null;
    ctx.beginPath();
    peruDepartamentosGeo.features.forEach(f => {
        const nom = String((f.properties || {}).NOMBDEP || '').toUpperCase();
        if (nom.includes('PUNO')) featPuno = f;
        else trazar(f.geometry);
    });
    ctx.fillStyle = 'rgba(147, 197, 253, 0.35)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (featPuno) {
        ctx.beginPath();
        trazar(featPuno.geometry);
        ctx.fillStyle = '#f97316';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
    }
    ctx.restore();
}

function dibujarReporteRio(ctx, estData) {
    // Fondo azul SENAMHI hidrológico
    const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
    bg.addColorStop(0, '#0056a8');
    bg.addColorStop(1, '#00367a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1080);

    // Caja título superior izquierda con borde amarillo
    _rr(ctx, 48, 42, 688, 178, 22);
    ctx.fillStyle = '#002c6a';
    ctx.fill();
    _rr(ctx, 48, 42, 12, 178, 6);
    ctx.fillStyle = '#facc15';
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '500 30px Inter, Arial, sans-serif';
    ctx.fillText('Monitoreo del', 90, 98);

    const nomEst = estData.nombre || 'Estación Hidrológica';
    const nomRio = estData.rio || nomEst;
    ctx.fillStyle = '#ffffff';
    ctx.font = nomRio.length > 18 ? '800 50px Inter, Arial, sans-serif' : '800 66px Inter, Arial, sans-serif';
    ctx.fillText(nomRio, 90, 178);

    // Mini mapa Perú + Puno arriba derecha
    _dibujarMiniMapaPeruPuno(ctx, 810, 30, 195, 195);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(858, 255, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px Inter, Arial, sans-serif';
    ctx.fillText('Puno', 876, 266);

    // Fecha y hora pill blanca
    const ultTxt = String(estData.fecha_hora || '');
    const partesF = ultTxt.split(' ');
    const fRaw = partesF[0] || '';
    const fPart = /^\d{4}-\d{2}-\d{2}$/.test(fRaw) ? _fmtFechaCorta(fRaw) : (fRaw || _fmtFechaCorta(_hoyPeruIso(0)));
    const hPart = partesF[1] ? `${partesF[1].slice(0, 5)} horas` : 'Último reporte';

    _rr(ctx, 48, 234, 496, 56, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#0f2957';
    ctx.font = '700 24px Inter, Arial, sans-serif';
    ctx.fillText(`📅  ${fPart}     🕒  ${hPart}`, 74, 270);

    // Variable monitoreada (NIVEL en m o CAUDAL en m³/s) y umbrales oficiales PHISIS
    const esCaudal = String(estData.variable || 'NIVEL').toUpperCase() === 'CAUDAL';
    const unidad = estData.unidad || (esCaudal ? 'm³/s' : 'm');
    const lblVar = esCaudal ? 'CAUDAL DEL RÍO' : 'NIVEL DEL RÍO';
    const nivel = estData.valor != null ? Number(estData.valor) : 0;

    const uMod = parseFloat(document.getElementById('rep-u-mod')?.value);
    const uFue = parseFloat(document.getElementById('rep-u-fue')?.value);
    const uExt = parseFloat(document.getElementById('rep-u-ext')?.value);

    const modVal = Number.isFinite(uMod) ? uMod : Number((Math.max(0.5, nivel * 0.85)).toFixed(2));
    const fueVal = Number.isFinite(uFue) ? uFue : Number((modVal + 0.35).toFixed(2));
    const extVal = Number.isFinite(uExt) ? uExt : Number((fueVal + 0.35).toFixed(2));
    const paso = Math.max(0.15, (extVal - modVal) * 0.55);
    const uMinCalc = Number(Math.max(0, modVal - paso * 1.4).toFixed(2));
    const uMin = (esCaudal || nivel < uMinCalc) ? 0 : uMinCalc;
    const uMax = Number((extVal + paso * 0.65).toFixed(2));

    let catTxt = 'NORMAL', catCol = '#0284c7';
    if (nivel >= extVal) { catTxt = 'EXTREMO'; catCol = '#dc2626'; }
    else if (nivel >= fueVal) { catTxt = 'FUERTE'; catCol = '#f97316'; }
    else if (nivel >= modVal) { catTxt = 'MODERADO'; catCol = '#eab308'; }

    // Tarjeta principal blanca
    _rr(ctx, 48, 322, 984, 386, 30);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.fillStyle = '#0f2957';
    ctx.font = nomEst.length > 26 ? '800 32px Inter, Arial, sans-serif' : '800 38px Inter, Arial, sans-serif';
    ctx.fillText(`📍 Estación: ${nomEst}`, 88, 388);
    ctx.fillStyle = '#64748b';
    ctx.font = '500 23px Inter, Arial, sans-serif';
    ctx.fillText(`Estación hidrológica (${estData.cate || 'H'}) · ${nomRio}, Puno`, 90, 428);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 24px Inter, Arial, sans-serif';
    ctx.fillText(lblVar, 92, 496);

    // Píldora categoría
    _rr(ctx, 396, 462, 194, 48, 24);
    ctx.fillStyle = catCol;
    ctx.fill();
    ctx.fillStyle = catTxt === 'MODERADO' ? '#111827' : '#ffffff';
    ctx.font = '800 23px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(catTxt, 396 + 97, 494);

    // Número gigante
    ctx.textAlign = 'left';
    ctx.fillStyle = '#00368c';
    const nivStr = nivel >= 1000 ? nivel.toFixed(1) : nivel.toFixed(2);
    ctx.font = nivStr.length >= 6 ? '800 108px Inter, Arial, sans-serif' : '800 138px Inter, Arial, sans-serif';
    ctx.fillText(nivStr, 86, 648);
    const wNiv = ctx.measureText(nivStr).width;
    ctx.font = esCaudal ? '800 46px Inter, Arial, sans-serif' : '800 58px Inter, Arial, sans-serif';
    ctx.fillText(unidad, 86 + wNiv + 14, 648);

    // Emblema circular derecho (ondas de agua)
    ctx.save();
    ctx.beginPath();
    ctx.arc(886, 540, 102, 0, Math.PI * 2);
    const wg = ctx.createLinearGradient(784, 438, 988, 642);
    wg.addColorStop(0, '#dbeafe');
    wg.addColorStop(1, '#3b82f6');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#60a5fa';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 72px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🌊', 886, 544);
    ctx.restore();

    // Sección Umbrales de alerta
    const esOficial = !!(estData.umbrales && estData.umbrales.oficiales);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, Arial, sans-serif';
    ctx.fillText(`Umbrales de alerta · ${nomEst} (${unidad})`, 48, 750);

    const barL = 48, barW = 984, barY = 820, barH = 34;
    const segs = [
        { lbl: 'Normal', x0: 0, x1: 0.40, col: '#dbeafe', tCol: '#0f2957', vStart: uMin, vEnd: modVal },
        { lbl: 'Moderado', x0: 0.40, x1: 0.63, col: '#facc15', tCol: '#111827', vStart: modVal, vEnd: fueVal },
        { lbl: 'Fuerte', x0: 0.63, x1: 0.83, col: '#f97316', tCol: '#ffffff', vStart: fueVal, vEnd: extVal },
        { lbl: 'Extremo', x0: 0.83, x1: 1.00, col: '#dc2626', tCol: '#ffffff', vStart: extVal, vEnd: uMax },
    ];

    ctx.save();
    _rr(ctx, barL, barY, barW, barH, 12);
    ctx.clip();
    segs.forEach(s => {
        ctx.fillStyle = s.col;
        ctx.fillRect(barL + s.x0 * barW, barY, (s.x1 - s.x0) * barW, barH);
    });
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 18px Inter, Arial, sans-serif';
    segs.forEach(s => {
        ctx.fillStyle = s.tCol;
        ctx.fillText(s.lbl, barL + ((s.x0 + s.x1) / 2) * barW, barY + barH / 2 + 1);
    });

    // Marcas de umbral debajo
    const fmtU = v => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2));
    const marcas = [
        { x: 0, v: uMin }, { x: 0.40, v: modVal }, { x: 0.63, v: fueVal }, { x: 0.83, v: extVal }, { x: 1.0, v: uMax }
    ];
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 19px Inter, Arial, sans-serif';
    ctx.textBaseline = 'top';
    marcas.forEach((m, idx) => {
        const px = barL + m.x * barW;
        ctx.textAlign = idx === 0 ? 'left' : (idx === marcas.length - 1 ? 'right' : 'center');
        ctx.fillText(fmtU(m.v), px, barY + barH + 14);
    });

    // Callout blanco con valor actual sobre la barra
    let frac = 0.5;
    for (const s of segs) {
        if (nivel <= s.vEnd || s === segs[segs.length - 1]) {
            const span = Math.max(0.01, s.vEnd - s.vStart);
            const localF = Math.max(0, Math.min(1, (nivel - s.vStart) / span));
            frac = s.x0 + localF * (s.x1 - s.x0);
            break;
        }
    }
    const callTxt = `${nivStr} ${unidad}`;
    const callW = Math.max(136, callTxt.length * 14 + 30);
    const callX = Math.max(barL + callW / 2 + 6, Math.min(barL + barW - callW / 2 - 6, barL + frac * barW));
    _rr(ctx, callX - callW / 2, barY - 48, callW, 38, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#0f2957';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(callTxt, callX, barY - 29);

    const notaPie = esOficial
        ? 'Umbrales oficiales de alerta hidrológica SENAMHI (PHISIS). Datos sujetos a validación.'
        : 'Umbrales referenciales editables (estación sin umbrales publicados en PHISIS).';
    _dibujarFooterSoloSenamhi(ctx, '', notaPie);
}

// ==========================================================
// PLANTILLAS 4 y 5: COMPARACIÓN EMAs / CONVENCIONALES (ESTILO SENAMHI)
// ==========================================================
function dibujarReporteComparacion(ctx, payload, red) {
    _dibujarFondoAzulSenamhi(ctx);
    const d1 = payload.dia1;
    const d2 = payload.dia2;
    _dibujarHeaderPunoYPeriodo(
        ctx,
        `Día 1: ${_fmtFechaCorta(d1)}`,
        `Día 2: ${_fmtFechaCorta(d2)}`
    );

    _rr(ctx, 60, 210, 565, 60, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#092466';
    ctx.font = '800 38px Inter, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Precipitación acumulada', 78, 241);

    const subTitulo = red === 'reales' ? 'Comparación Convencionales' : 'Comparación EMAs (Puno)';
    _rr(ctx, 60, 282, 790, 74, 14);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#092466';
    ctx.font = '800 48px Inter, Arial, sans-serif';
    ctx.fillText(subTitulo, 78, 320);

    const listaRaw = (red === 'reales' ? payload.reales : payload.emas) || [];
    const clean = listaRaw
        .map(r => ({ ...r, v1: r.p1 != null ? Number(r.p1) : 0, v2: r.p2 != null ? Number(r.p2) : 0 }))
        .sort((a, b) => (b.v1 + b.v2) - (a.v1 + a.v2))
        .slice(0, 18);

    const v1Arr = clean.map(r => r.v1);
    const v2Arr = clean.map(r => r.v2);
    const max1 = Math.max(0, ...v1Arr);
    const max2 = Math.max(0, ...v2Arr);
    const prom1 = v1Arr.length ? (v1Arr.reduce((a, b) => a + b, 0) / v1Arr.length) : 0;
    const prom2 = v2Arr.length ? (v2Arr.reduce((a, b) => a + b, 0) / v2Arr.length) : 0;

    // Tarjeta resumen
    _rr(ctx, 60, 374, 960, 102, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    _rr(ctx, 94, 404, 22, 22, 6);
    ctx.fillStyle = '#60a5fa';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.fillText(_fmtFechaCorta(d1), 128, 422);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px Inter, Arial, sans-serif';
    ctx.fillText(`Prom: ${prom1.toFixed(1)} mm  |  Máx: ${max1.toFixed(1)} mm`, 128, 452);

    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(540, 392);
    ctx.lineTo(540, 458);
    ctx.stroke();

    _rr(ctx, 574, 404, 22, 22, 6);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 22px Inter, Arial, sans-serif';
    ctx.fillText(_fmtFechaCorta(d2), 608, 422);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px Inter, Arial, sans-serif';
    ctx.fillText(`Prom: ${prom2.toFixed(1)} mm  |  Máx: ${max2.toFixed(1)} mm`, 608, 452);

    // Panel gráfica de barras agrupadas
    _rr(ctx, 60, 492, 960, 404, 26);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const chartL = 114, chartR = 988, chartT = 532, chartB = 786;
    const chartW = chartR - chartL;
    const chartH = chartB - chartT;
    const maxY = Math.max(5, Math.ceil((Math.max(max1, max2, 1) * 1.18) / 5) * 5);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let s = 0; s <= 5; s++) {
        const v = (maxY / 5) * s;
        const y = chartB - (s / 5) * chartH;
        ctx.beginPath();
        ctx.moveTo(chartL, y);
        ctx.lineTo(chartR, y);
        ctx.stroke();
        ctx.fillText(v.toFixed(0), chartL - 10, y);
    }

    const n = Math.max(1, clean.length);
    const groupW = chartW / n;
    const bw = Math.max(7, Math.min(20, groupW * 0.36));

    clean.forEach((item, i) => {
        const cx = chartL + groupW * (i + 0.5);
        const h1 = (item.v1 / maxY) * chartH;
        const h2 = (item.v2 / maxY) * chartH;

        if (h1 > 1) {
            _rr(ctx, cx - bw - 1, chartB - h1, bw, h1, 4);
            ctx.fillStyle = '#60a5fa';
            ctx.fill();
        }
        if (h2 > 1) {
            _rr(ctx, cx + 1, chartB - h2, bw, h2, 4);
            ctx.fillStyle = '#fbbf24';
            ctx.fill();
        }

        ctx.save();
        ctx.font = n > 14 ? '700 11px Inter, Arial, sans-serif' : '700 12.5px Inter, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        if (item.v1 > 0) {
            ctx.fillStyle = '#bae6fd';
            ctx.fillText(item.v1.toFixed(1), cx - bw / 2 - 1, chartB - h1 - 3);
        }
        if (item.v2 > 0) {
            ctx.fillStyle = '#fde047';
            ctx.fillText(item.v2.toFixed(1), cx + bw / 2 + 1, chartB - h2 - 3);
        }
        ctx.restore();

        // Etiqueta estación rotada
        ctx.save();
        ctx.translate(cx, chartB + 10);
        ctx.rotate(-Math.PI / 3.4);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f1f5f9';
        ctx.font = '600 13px Inter, Arial, sans-serif';
        const nm = item.nombre.length > 15 ? item.nombre.slice(0, 14) + '…' : item.nombre;
        ctx.fillText(nm, 0, 0);
        ctx.restore();
    });

    const nota1 = red === 'reales'
        ? 'Estaciones meteorológicas convencionales (REAL) de la red del SENAMHI — Región Puno.'
        : 'Estaciones meteorológicas automáticas (EMAs, día pluviométrico 07:00–07:00) — SENAMHI Puno.';
    _dibujarFooterSoloSenamhi(ctx, nota1, 'Nota: Datos sujetos a revisión y validación.');
}

// ==========================================================
// CONTROLADOR DEL MODAL DE REPORTES
// ==========================================================
function _inicializarControlesReporte() {
    const d1 = document.getElementById('rep-date-1');
    const d2 = document.getElementById('rep-date-2');
    if (d1 && !d1.value) d1.value = _hoyPeruIso(-2);
    if (d2 && !d2.value) d2.value = _hoyPeruIso(-1);

    const hIni = document.getElementById('rep-hora-ini');
    const hFin = document.getElementById('rep-hora-fin');
    if (hIni && hIni.options.length === 0) {
        for (let h = 0; h <= 23; h++) {
            const lbl = `${String(h).padStart(2, '0')}:00`;
            hIni.add(new Option(lbl, String(h)));
            if (hFin) hFin.add(new Option(lbl, String(h)));
        }
        hIni.value = '0';
        if (hFin) hFin.value = '23';
    }
}

function _obtenerContextoEstacionReporte() {
    const est = (typeof todasEstaciones !== 'undefined' && typeof codigoActivo !== 'undefined')
        ? todasEstaciones.find(e => e.cod === codigoActivo)
        : null;
    if (est && (est.ico === 'H' || est.tipo === 'Hidrológica')) {
        return {
            est,
            categoria: 'hidro',
            red: 'emas',
            tabs: ['rio'],
            defaultTab: 'rio',
        };
    }
    if (est && est.estado === 'AUTOMATICA') {
        return {
            est,
            categoria: 'auto',
            red: 'emas',
            tabs: ['estacion', 'temp_horaria', 'ranking', 'comp_emas'],
            defaultTab: 'estacion',
        };
    }
    return {
        est,
        categoria: 'conv',
        red: 'reales',
        tabs: ['estacion_15d', 'temp_15d', 'ranking', 'comp_conv'],
        defaultTab: 'estacion_15d',
    };
}

const HIDRO_ESTACIONES_HORARIAS = new Set([
    '47256412', // Enafer (Lago Titicaca)
    '270001',   // Desaguadero (EHA)
    '270700',   // Puente Internacional Desaguadero
    '47251282', // Puente Carretera Ramis (EHMA)
    '210101',   // Puente Carretera Ramis (HLG -> PHISIS 47251282)
    '472E112A', // Ilave (EHMA)
    '210301',   // Puente Ilave (HLG -> PHISIS 472E112A)
    '210003',   // Huancasaya
]);
const HORAS_SINOPTICAS_HIDRO = ['06:00', '10:00', '14:00', '18:00'];

function _poblarHorasReporteRio(cod) {
    const sel = document.getElementById('rep-hora-select');
    if (!sel) return;
    const prev = sel.value;
    const esHoraria = HIDRO_ESTACIONES_HORARIAS.has(String(cod || '').toUpperCase());
    const horas = esHoraria
        ? Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)
        : HORAS_SINOPTICAS_HIDRO;

    sel.innerHTML = '<option value="">Última</option>' +
        horas.map(h => `<option value="${h}">${h}</option>`).join('');
    sel.title = esHoraria
        ? 'Estación automática: lecturas cada hora (00:00–23:00)'
        : 'Estación convencional: solo horarios sinópticos (06:00, 10:00, 14:00, 18:00)';
    sel.value = horas.includes(prev) ? prev : '';
}

function _actualizarTabsYEtiquetaEstacion() {
    const ctx = _obtenerContextoEstacionReporte();
    const allTabs = ['estacion', 'temp_horaria', 'estacion_15d', 'temp_15d', 'rio', 'ranking', 'comp_emas', 'comp_conv'];
    allTabs.forEach(t => {
        const btn = document.getElementById(`rep-tab-${t}`);
        if (btn) btn.style.display = ctx.tabs.includes(t) ? 'inline-flex' : 'none';
    });
    const tabRank = document.getElementById('rep-tab-ranking');
    if (tabRank) {
        tabRank.textContent = ctx.red === 'reales' ? '🏆 Ranking Conv.' : '🏆 Ranking EMAs';
    }
    const badge = document.getElementById('rep-station-badge');
    if (badge) {
        badge.textContent = ctx.est ? `${ctx.est.nombre} [${ctx.est.cate}]` : (codigoActivo || '--');
    }
    if (ctx.categoria === 'hidro') {
        _poblarHorasReporteRio(ctx.est ? ctx.est.cod : codigoActivo);
    }
    return ctx;
}

function _actualizarVisibilidadControlesReporte() {
    const show = (id, vis) => {
        const el = document.getElementById(id);
        if (el) el.style.display = vis ? 'inline-flex' : 'none';
    };
    const usaRangoFechas = repTipoActual === 'comp_emas' || repTipoActual === 'comp_conv' || repTipoActual === 'temp_15d';
    show('rep-ctrl-estacion', ['estacion', 'temp_horaria', 'estacion_15d', 'temp_15d', 'rio'].includes(repTipoActual));
    show('rep-ctrl-dia1', usaRangoFechas);
    show('rep-ctrl-dia2', true);
    show('rep-ctrl-hora', repTipoActual === 'rio');
    show('rep-ctrl-rango-hora', repTipoActual === 'temp_horaria');
    show('rep-ctrl-umbrales', repTipoActual === 'rio');

    const lbl1 = document.getElementById('rep-lbl-dia1');
    const lbl2 = document.getElementById('rep-lbl-dia2');
    if (lbl1) lbl1.textContent = repTipoActual === 'temp_15d' ? 'Desde:' : 'Día 1:';
    if (lbl2) lbl2.textContent = repTipoActual === 'temp_15d' ? 'Hasta:' : (usaRangoFechas ? 'Día 2:' : 'Fecha:');
}

function abrirModalReportes(tipoInicial = null) {
    _inicializarControlesReporte();
    const ctx = _actualizarTabsYEtiquetaEstacion();
    const d2 = document.getElementById('rep-date-2');
    const hr = document.getElementById('rep-hora-select');
    if (ctx.categoria === 'hidro') {
        if (d2) d2.value = _hoyPeruIso(0);
        if (hr) hr.value = '';
    }
    const modal = document.getElementById('reportes-modal');
    if (modal) modal.style.display = 'flex';
    const tipoElegido = (tipoInicial && ctx.tabs.includes(tipoInicial)) ? tipoInicial : ctx.defaultTab;
    seleccionarTipoReporte(tipoElegido);
}

function abrirReporteEstacionActual() {
    const ctx = _obtenerContextoEstacionReporte();
    abrirModalReportes(ctx.defaultTab);
}

function cerrarModalReportes() {
    const modal = document.getElementById('reportes-modal');
    if (modal) modal.style.display = 'none';
}

function seleccionarTipoReporte(tipo) {
    const ctx = _actualizarTabsYEtiquetaEstacion();
    repTipoActual = ctx.tabs.includes(tipo) ? tipo : ctx.defaultTab;
    ['ranking', 'estacion', 'temp_horaria', 'estacion_15d', 'temp_15d', 'rio', 'comp_emas', 'comp_conv'].forEach(t => {
        document.getElementById(`rep-tab-${t}`)?.classList.toggle('active', t === repTipoActual);
    });
    if (repTipoActual === 'temp_15d') {
        const d1 = document.getElementById('rep-date-1');
        const d2 = document.getElementById('rep-date-2');
        const fin = (d2 && d2.value) ? d2.value : _hoyPeruIso(-1);
        if (d2) d2.value = fin;
        if (d1) d1.value = _desplazarDiasIso(fin, -14);
    } else if (repTipoActual === 'comp_emas' || repTipoActual === 'comp_conv') {
        const d1 = document.getElementById('rep-date-1');
        const d2 = document.getElementById('rep-date-2');
        const fin = (d2 && d2.value) ? d2.value : _hoyPeruIso(-1);
        if (d1 && (!d1.value || d1.value >= fin)) d1.value = _desplazarDiasIso(fin, -1);
    }
    _actualizarVisibilidadControlesReporte();
    generarReporteActual(false);
}

function redibujarReporteDesdeCache() {
    if (!repDatosCache) return;
    const cv = document.getElementById('reporte-preview-canvas');
    if (!cv) return;
    const ctxEst = _obtenerContextoEstacionReporte();
    const ctx = cv.getContext('2d');
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0); // 2160×2160 Ultra-HD sobre espacio lógico 1080×1080
    if (repTipoActual === 'ranking') {
        dibujarReporteRanking(ctx, repDatosCache, ctxEst.red);
    } else if (repTipoActual === 'comp_emas') {
        dibujarReporteComparacion(ctx, repDatosCache, 'emas');
    } else if (repTipoActual === 'comp_conv') {
        dibujarReporteComparacion(ctx, repDatosCache, 'reales');
    } else if (repTipoActual === 'estacion') {
        const dia = document.getElementById('rep-date-2')?.value || _hoyPeruIso(-1);
        dibujarReporteEstacionHoraria(ctx, repDatosCache, dia);
    } else if (repTipoActual === 'temp_horaria') {
        const dia = document.getElementById('rep-date-2')?.value || _hoyPeruIso(-1);
        const hIni = parseInt(document.getElementById('rep-hora-ini')?.value || '0', 10);
        const hFin = parseInt(document.getElementById('rep-hora-fin')?.value || '23', 10);
        dibujarReporteTempHoraria(ctx, repDatosCache, dia, hIni, hFin);
    } else if (repTipoActual === 'estacion_15d') {
        const dia = document.getElementById('rep-date-2')?.value || _hoyPeruIso(-1);
        dibujarReporteEstacion15Dias(ctx, repDatosCache, dia);
    } else if (repTipoActual === 'temp_15d') {
        const dFin = document.getElementById('rep-date-2')?.value || _hoyPeruIso(-1);
        const dIni = document.getElementById('rep-date-1')?.value || _desplazarDiasIso(dFin, -14);
        dibujarReporteTemp15Dias(ctx, repDatosCache, dIni, dFin);
    } else if (repTipoActual === 'rio') {
        dibujarReporteRio(ctx, repDatosCache);
    }
    ctx.restore();
}

async function generarReporteActual(forzar = false) {
    const status = document.getElementById('rep-status-txt');
    if (status) status.textContent = 'Obteniendo datos actualizados de SENAMHI...';
    await _asegurarLogoSenamhi();
    const ctxEst = _obtenerContextoEstacionReporte();

    try {
        const d1 = document.getElementById('rep-date-1')?.value || _hoyPeruIso(-2);
        const d2 = document.getElementById('rep-date-2')?.value || _hoyPeruIso(-1);

        if (repTipoActual === 'ranking' || repTipoActual === 'comp_emas' || repTipoActual === 'comp_conv') {
            const tipo = repTipoActual === 'comp_emas' ? 'emas'
                : (repTipoActual === 'comp_conv' ? 'reales' : ctxEst.red);
            const res = await fetch(`/api/reportes/lluvia-puno?dia1=${encodeURIComponent(d1)}&dia2=${encodeURIComponent(d2)}&tipo=${encodeURIComponent(tipo)}${forzar ? '&refresh=1' : ''}`);
            repDatosCache = await res.json();
            if (status) status.textContent = `Reporte actualizado · ${repDatosCache.generado || ''}`;
        } else if (repTipoActual === 'estacion' || repTipoActual === 'temp_horaria') {
            const cod = (ctxEst.est && ctxEst.est.cod) || codigoActivo || '472DD33A';
            const dIni = repTipoActual === 'estacion' ? _diaAnteriorIso(d2) : d2;
            const res = await fetch(`/api/estacion/${encodeURIComponent(cod)}?desde=${encodeURIComponent(dIni)}&hasta=${encodeURIComponent(d2)}${forzar ? '&refresh=1' : ''}`);
            repDatosCache = await res.json();
            if (status) status.textContent = `Estación ${repDatosCache.nombre || cod} · ${d2}`;
        } else if (repTipoActual === 'estacion_15d' || repTipoActual === 'temp_15d') {
            const cod = (ctxEst.est && ctxEst.est.cod) || codigoActivo || '100110';
            const dIniQ = repTipoActual === 'temp_15d' ? (d1 || _desplazarDiasIso(d2, -14)) : _desplazarDiasIso(d2, -14);
            const res = await fetch(`/api/estacion/${encodeURIComponent(cod)}?desde=${encodeURIComponent(dIniQ)}&hasta=${encodeURIComponent(d2)}${forzar ? '&refresh=1' : ''}`);
            repDatosCache = await res.json();
            if (status) status.textContent = `Estación ${repDatosCache.nombre || cod} · ${dIniQ} al ${d2}`;
        } else if (repTipoActual === 'rio') {
            const cod = (ctxEst.est && ctxEst.est.cod) || codigoActivo || '260501';
            const fechaRio = document.getElementById('rep-date-2')?.value || _hoyPeruIso(0);
            const horaRio = document.getElementById('rep-hora-select')?.value || '';
            const qs = new URLSearchParams();
            if (fechaRio) qs.set('fecha', fechaRio);
            if (horaRio) qs.set('hora', horaRio);
            if (forzar) qs.set('refresh', '1');
            const res = await fetch(`/api/reportes/hidro/${encodeURIComponent(cod)}?${qs.toString()}`);
            repDatosCache = await res.json();

            const cambioEstacion = (cod !== repUltimaEstacionRio) || forzar;
            repUltimaEstacionRio = cod;

            const lblU = document.getElementById('rep-lbl-umbrales');
            if (lblU) lblU.textContent = `Umbrales (${repDatosCache.unidad || 'm'}):`;

            if (cambioEstacion) {
                const um = document.getElementById('rep-u-mod');
                const uf = document.getElementById('rep-u-fue');
                const ue = document.getElementById('rep-u-ext');
                const u = repDatosCache.umbrales || {};
                const val = repDatosCache.valor != null ? Number(repDatosCache.valor) : 1.0;

                if (u.amarillo != null && u.naranja != null && u.rojo != null) {
                    if (um) um.value = Number(u.amarillo).toFixed(2);
                    if (uf) uf.value = Number(u.naranja).toFixed(2);
                    if (ue) ue.value = Number(u.rojo).toFixed(2);
                } else if (u.rojo != null) {
                    // Estaciones donde PHISIS solo publica umbral Rojo (ej. Enafer 3810.25 m, Desaguadero 10.0 m)
                    const rojoNum = Number(u.rojo);
                    const delta = rojoNum > 100 ? 0.5 : Math.max(0.5, rojoNum * 0.12);
                    if (ue) ue.value = rojoNum.toFixed(2);
                    if (uf) uf.value = (rojoNum - delta).toFixed(2);
                    if (um) um.value = (rojoNum - delta * 2).toFixed(2);
                } else {
                    const baseMod = Math.max(0.5, val * 1.15);
                    if (um) um.value = baseMod.toFixed(2);
                    if (uf) uf.value = (baseMod + 0.35).toFixed(2);
                    if (ue) ue.value = (baseMod + 0.70).toFixed(2);
                }
            }

            const tagOficial = repDatosCache?.umbrales?.oficiales
                ? 'Umbrales oficiales PHISIS'
                : 'Umbrales referenciales editables';
            if (status) {
                status.textContent = `${repDatosCache.rio || repDatosCache.nombre} (${repDatosCache.nombre}) · ${tagOficial} · Últ. dato: ${repDatosCache.fecha_hora || '--'}`;
            }
        }
        redibujarReporteDesdeCache();
    } catch (err) {
        console.error('Error generando reporte:', err);
        if (status) status.textContent = 'Error obteniendo datos de SENAMHI.';
    }
}

function descargarReportePng() {
    const cv = document.getElementById('reporte-preview-canvas');
    if (!cv) return;
    const d2 = document.getElementById('rep-date-2')?.value || _hoyPeruIso(0);
    const nomExtra = ['estacion', 'temp_horaria', 'estacion_15d', 'temp_15d', 'rio'].includes(repTipoActual)
        ? `_${(repDatosCache?.nombre || 'estacion').replace(/[^\w-]+/g, '_')}`
        : '';
    const link = document.createElement('a');
    link.download = `SENAMHI_Puno_${repTipoActual}${nomExtra}_${d2}.png`;
    link.href = cv.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
}
