// ==========================================================
// EXPORTADOR GIF89a PURO EN NAVEGADOR (CON REGIONES Y PUNO DELIMITADOS)
// ==========================================================
function construirPaletaGif256() {
    // 216 colores cubo RGB 6x6x6 + 40 niveles de gris exactos para nubes/fondo IR
    const pal = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
        for (let g = 0; g < 6; g++) {
            for (let b = 0; b < 6; b++) {
                pal[idx * 3] = Math.round((r * 255) / 5);
                pal[idx * 3 + 1] = Math.round((g * 255) / 5);
                pal[idx * 3 + 2] = Math.round((b * 255) / 5);
                idx++;
            }
        }
    }
    for (let k = 0; k < 40; k++) {
        const v = Math.round((k * 255) / 39);
        pal[idx * 3] = v;
        pal[idx * 3 + 1] = v;
        pal[idx * 3 + 2] = v;
        idx++;
    }
    return pal;
}

function cuantizarFrameAPaleta(rgba, numPixels) {
    const indices = new Uint8Array(numPixels);
    for (let i = 0; i < numPixels; i++) {
        const r = rgba[i * 4];
        const g = rgba[i * 4 + 1];
        const b = rgba[i * 4 + 2];
        // Si es casi gris puro (nubes IR / tierra), usar rampa fina de 40 grises para suavidad máxima
        if (Math.abs(r - g) <= 6 && Math.abs(g - b) <= 6 && Math.abs(r - b) <= 6) {
            const lum = (r + g + b) / 3;
            indices[i] = 216 + Math.round((lum * 39) / 255);
        } else {
            const ri = Math.round((r * 5) / 255);
            const gi = Math.round((g * 5) / 255);
            const bi = Math.round((b * 5) / 255);
            indices[i] = ri * 36 + gi * 6 + bi;
        }
    }
    return indices;
}

function codificarLzwGif(indices, minCodeSize = 8) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    const bytes = [];
    let bitBuf = 0;
    let bitCount = 0;
    let subBlock = [];

    function pushBits(code, size) {
        bitBuf |= (code << bitCount);
        bitCount += size;
        while (bitCount >= 8) {
            subBlock.push(bitBuf & 0xff);
            if (subBlock.length === 255) {
                bytes.push(255, ...subBlock);
                subBlock = [];
            }
            bitBuf >>= 8;
            bitCount -= 8;
        }
    }

    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    // Tabla hash directa (prefix * 256 + k) -> code
    const dict = new Int32Array(4096 * 256).fill(-1);

    pushBits(clearCode, codeSize);
    if (indices.length === 0) {
        pushBits(eoiCode, codeSize);
    } else {
        let prefix = indices[0];
        for (let i = 1; i < indices.length; i++) {
            const k = indices[i];
            const key = (prefix << 8) | k;
            const hit = dict[key];
            if (hit !== -1) {
                prefix = hit;
            } else {
                pushBits(prefix, codeSize);
                if (nextCode < 4096) {
                    dict[key] = nextCode++;
                    if (nextCode > (1 << codeSize) && codeSize < 12) {
                        codeSize++;
                    }
                } else {
                    pushBits(clearCode, codeSize);
                    dict.fill(-1);
                    codeSize = minCodeSize + 1;
                    nextCode = eoiCode + 1;
                }
                prefix = k;
            }
        }
        pushBits(prefix, codeSize);
        pushBits(eoiCode, codeSize);
    }

    if (bitCount > 0) {
        subBlock.push(bitBuf & 0xff);
    }
    if (subBlock.length > 0) {
        bytes.push(subBlock.length, ...subBlock);
    }
    bytes.push(0); // Fin de bloques LZW
    return new Uint8Array(bytes);
}

function dibujarRegionesEnCanvas(ctx, scale) {
    const tieneRegiones = mostrarLimites && peruDepartamentosGeo && peruDepartamentosGeo.features;
    const tieneEstacion = typeof estacionSeleccionadaSat !== 'undefined' && estacionSeleccionadaSat;
    if (!tieneRegiones && !tieneEstacion) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, satMapYTop * scale, satImgNaturalW * scale, satMapHeight * scale);
    ctx.clip();

    if (tieneRegiones) {
        const trazarFeature = feat => {
            const rings = obtenerAnillosPoligono(feat.geometry);
            for (const ring of rings) {
                if (!ring || ring.length < 3) continue;
                for (let i = 0; i < ring.length; i++) {
                    const [x, y] = proyectarLonLatAPixel(ring[i][0], ring[i][1]);
                    if (i === 0) ctx.moveTo(x * scale, y * scale);
                    else ctx.lineTo(x * scale, y * scale);
                }
                ctx.closePath();
            }
        };

        let featPuno = null;
        ctx.beginPath();
        for (const feat of peruDepartamentosGeo.features) {
            const nom = String((feat.properties || {}).NOMBDEP || '').toUpperCase();
            if (nom.includes('PUNO')) featPuno = feat;
            else trazarFeature(feat);
        }
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,0.68)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        if (featPuno) {
            ctx.beginPath();
            trazarFeature(featPuno);
            ctx.fillStyle = 'rgba(253, 224, 71, 0.08)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.94)';
            ctx.lineWidth = 4.0;
            ctx.stroke();
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 2.1;
            ctx.stroke();

            const c = calcularCentroideAnilloPrincipal(featPuno);
            if (c) {
                const [cx, cy] = proyectarLonLatAPixel(c[0], c[1]);
                ctx.font = `800 ${Math.round((satAreaActual === 'SPe' ? 22 : 16) * scale)}px Inter, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.lineWidth = 3.5;
                ctx.strokeStyle = '#000000';
                ctx.strokeText('PUNO', cx * scale, cy * scale);
                ctx.fillStyle = '#fde047';
                ctx.fillText('PUNO', cx * scale, cy * scale);
            }
        }
    }

    if (tieneEstacion) {
        const [sx, sy] = proyectarLonLatAPixel(estacionSeleccionadaSat.lon, estacionSeleccionadaSat.lat);
        if (sx >= 0 && sx <= satImgNaturalW && sy >= satMapYTop && sy <= satMapYTop + satMapHeight) {
            const px = sx * scale;
            const py = sy * scale;
            const rOuter = (satAreaActual === 'SPe' ? 11 : 8) * scale;
            const rInner = (satAreaActual === 'SPe' ? 5.5 : 4) * scale;
            ctx.beginPath();
            ctx.arc(px, py, rOuter, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
            ctx.fill();
            ctx.lineWidth = 1.4;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(px, py, rInner, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();

            ctx.font = `800 ${Math.max(10, Math.round((satAreaActual === 'SPe' ? 16 : 13) * scale))}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.lineWidth = 3.2;
            ctx.strokeStyle = '#000000';
            ctx.strokeText(estacionSeleccionadaSat.nombre, px, py - rOuter - 3);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(estacionSeleccionadaSat.nombre, px, py - rOuter - 3);
        }
    }
    ctx.restore();
}

async function descargarGifSatelite() {
    const framesValidos = satLoadedImages
        .map((img, i) => ({ img, meta: satFrames[i], idxOrig: i }))
        .filter(x => x.img && x.img.naturalWidth > 0);

    if (!framesValidos.length) return;

    const framesValidos2 = (typeof satSplitActivo !== 'undefined' && satSplitActivo && typeof satLoadedImages2 !== 'undefined')
        ? satLoadedImages2
            .map((img, i) => ({ img, meta: satFrames2[i] }))
            .filter(x => x.img && x.img.naturalWidth > 0)
        : [];
    const esDoble = framesValidos2.length > 0;

    const btn = document.getElementById('btn-download-gif');
    const textoOrig = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ GIF...';

    try {
        await new Promise(r => setTimeout(r, 30));
        const maxAnchoPanel = esDoble ? 540 : 960;
        const scale = Math.min(1, maxAnchoPanel / satImgNaturalW);
        const pw = Math.round(satImgNaturalW * scale);
        const ph = Math.round(satImgNaturalH * scale);
        const gap = esDoble ? 4 : 0;
        const gw = esDoble ? (pw * 2 + gap) : pw;
        const gh = ph;

        const cv = document.createElement('canvas');
        cv.width = gw;
        cv.height = gh;
        const ctx = cv.getContext('2d', { willReadFrequently: true });

        const paleta = construirPaletaGif256();
        const partes = [];

        // Cabecera GIF89a + Logical Screen Descriptor (tabla global de 256 colores)
        partes.push(new Uint8Array([
            0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
            gw & 0xff, (gw >> 8) & 0xff,
            gh & 0xff, (gh >> 8) & 0xff,
            0xf7, 0x00, 0x00
        ]));
        partes.push(paleta);

        // Extensión NETSCAPE2.0 (bucle infinito)
        partes.push(new Uint8Array([
            0x21, 0xff, 0x0b,
            0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
            0x03, 0x01, 0x00, 0x00, 0x00
        ]));

        for (let idx = 0; idx < framesValidos.length; idx++) {
            btn.textContent = `⏳ ${idx + 1}/${framesValidos.length}`;
            await new Promise(r => setTimeout(r, 5));

            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, gw, gh);

            // Panel 1 (izquierdo)
            ctx.drawImage(framesValidos[idx].img, 0, 0, pw, ph);
            dibujarRegionesEnCanvas(ctx, scale);

            // Panel 2 (derecho, sincronizado con sus regiones y Puno)
            if (esDoble) {
                const ratio = framesValidos.length > 1 ? (idx / (framesValidos.length - 1)) : 1;
                const i2 = Math.max(0, Math.min(framesValidos2.length - 1, Math.round(ratio * (framesValidos2.length - 1))));
                ctx.save();
                ctx.translate(pw + gap, 0);
                ctx.drawImage(framesValidos2[i2].img, 0, 0, pw, ph);
                dibujarRegionesEnCanvas(ctx, scale);
                ctx.restore();
            }

            const rgba = ctx.getImageData(0, 0, gw, gh).data;
            const indices = cuantizarFrameAPaleta(rgba, gw * gh);
            const lzw = codificarLzwGif(indices, 8);
            const delayCs = idx === framesValidos.length - 1 ? 95 : 45;

            partes.push(new Uint8Array([
                0x21, 0xf9, 0x04, 0x00,
                delayCs & 0xff, (delayCs >> 8) & 0xff,
                0x00, 0x00,
                0x2c, 0x00, 0x00, 0x00, 0x00,
                gw & 0xff, (gw >> 8) & 0xff,
                gh & 0xff, (gh >> 8) & 0xff,
                0x00,
                0x08
            ]));
            partes.push(lzw);
        }

        // Trailer GIF
        partes.push(new Uint8Array([0x3b]));

        const blob = new Blob(partes, { type: 'image/gif' });
        const urlBlob = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const stamp = (framesValidos[framesValidos.length - 1].meta?.hora_peru || '').replace(/[^\d]/g, '');
        a.href = urlBlob;
        a.download = esDoble
            ? `SENAMHI_${satProductoActual}_${satAreaActual}_${satBandaActual}_vs_${satBanda2}_${stamp || 'anim'}.gif`
            : `SENAMHI_${satProductoActual}_${satAreaActual}_${satBandaActual}_${stamp || 'anim'}.gif`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(urlBlob), 5000);
    } catch (err) {
        console.error('Error generando GIF satelital:', err);
    } finally {
        btn.disabled = false;
        btn.textContent = textoOrig;
    }
}
