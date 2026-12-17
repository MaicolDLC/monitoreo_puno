// ==========================================================
// REDIMENSIONAMIENTO VERTICAL Y HORIZONTAL DE TODOS LOS PANELES
// ==========================================================
(function initPanelResizers() {
    const STORAGE_KEY = 'puno_panel_layout_v5';

    function guardarLayout(partial) {
        try {
            const prev = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prev, ...partial }));
        } catch (_) {}
    }

    function aplicarLayoutGuardado() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            const root = document.documentElement;
            Object.entries(saved).forEach(([k, v]) => {
                if (v) root.style.setProperty(`--${k}`, v);
            });
        } catch (_) {}
    }

    let rsRedrawTimer = null;
    window.notificarRedimension = function () {
        if (typeof map !== 'undefined' && map && map.invalidateSize) {
            map.invalidateSize({ animate: false });
        }
        if (typeof tempChartInstance !== 'undefined' && tempChartInstance) { tempChartInstance.resize(); tempChartInstance.update('none'); }
        if (typeof precipChartInstance !== 'undefined' && precipChartInstance) { precipChartInstance.resize(); precipChartInstance.update('none'); }
        if (typeof rsCapeCinChartInst !== 'undefined' && rsCapeCinChartInst) { rsCapeCinChartInst.resize(); rsCapeCinChartInst.update('none'); }
        if (typeof uvLiveChartInst !== 'undefined' && uvLiveChartInst) { uvLiveChartInst.resize(); uvLiveChartInst.update('none'); }
        if (typeof uvProvChartInst !== 'undefined' && uvProvChartInst) { uvProvChartInst.resize(); uvProvChartInst.update('none'); }
        if (typeof irAVista === 'function' && typeof satVista !== 'undefined') {
            irAVista(satVista, false);
        }
        if (typeof vistaPrincipalActual !== 'undefined' && vistaPrincipalActual === 'radiosonda'
            && typeof rsUltimoDetalle !== 'undefined' && rsUltimoDetalle) {
            clearTimeout(rsRedrawTimer);
            rsRedrawTimer = setTimeout(() => renderizarRadiosondaCompleta(rsUltimoDetalle), 40);
        }
    };

    window.restablecerDisenoPaneles = function () {
        const root = document.documentElement;
        ['--col-left', '--map-h', '--chart-left', '--chart-right', '--rs-left', '--rs-right']
            .forEach(v => root.style.removeProperty(v));
        localStorage.removeItem(STORAGE_KEY);
        setTimeout(window.notificarRedimension, 40);
    };

    aplicarLayoutGuardado();

    function bindColSplitter(splitterId, containerId, cssVar, minPx, maxRatio, invert = false) {
        const splitter = document.getElementById(splitterId);
        const container = document.getElementById(containerId);
        if (!splitter || !container) return;

        splitter.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            splitter.classList.add('active');
            splitter.setPointerCapture(e.pointerId);
            const rect = container.getBoundingClientRect();

            const onMove = (ev) => {
                const px = invert ? (rect.right - ev.clientX) : (ev.clientX - rect.left);
                const clamped = Math.max(minPx, Math.min(rect.width * maxRatio, px));
                const val = `${Math.round(clamped)}px`;
                document.documentElement.style.setProperty(`--${cssVar}`, val);
                guardarLayout({ [cssVar]: val });
                window.notificarRedimension();
            };

            const onUp = () => {
                splitter.classList.remove('active');
                splitter.removeEventListener('pointermove', onMove);
                splitter.removeEventListener('pointerup', onUp);
                setTimeout(window.notificarRedimension, 50);
            };

            splitter.addEventListener('pointermove', onMove);
            splitter.addEventListener('pointerup', onUp);
        });
    }

    // 1. Divisor vertical entre Satélite y Columna Derecha
    const resizerCol = document.getElementById('resizer-col');
    const dashboard = document.querySelector('.dashboard');
    if (resizerCol && dashboard) {
        resizerCol.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            resizerCol.classList.add('active');
            resizerCol.setPointerCapture(e.pointerId);
            const rect = dashboard.getBoundingClientRect();

            const onMove = (ev) => {
                const relX = ev.clientX - rect.left - 18;
                const avail = Math.max(400, rect.width - 36);
                const pct = Math.max(24, Math.min(72, (relX / avail) * 100));
                const val = `${pct.toFixed(1)}%`;
                document.documentElement.style.setProperty('--col-left', val);
                guardarLayout({ 'col-left': val });
                window.notificarRedimension();
            };

            const onUp = () => {
                resizerCol.classList.remove('active');
                resizerCol.removeEventListener('pointermove', onMove);
                resizerCol.removeEventListener('pointerup', onUp);
                setTimeout(window.notificarRedimension, 50);
            };

            resizerCol.addEventListener('pointermove', onMove);
            resizerCol.addEventListener('pointerup', onUp);
        });
    }

    // 2. Divisores horizontales de la columna derecha: ambos ajustan el mapa para que
    //    al arrastrar hacia arriba las gráficas suban sin generar barra de scroll.
    const rightPanel = document.getElementById('right-panel');
    const mapCard = document.getElementById('map-card');
    const metricsCard = document.getElementById('metrics-card');

    function bindRightVerticalResizer(splitterId) {
        const splitter = document.getElementById(splitterId);
        if (!splitter || !rightPanel || !mapCard) return;

        splitter.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            splitter.classList.add('active');
            splitter.setPointerCapture(e.pointerId);
            const startY = e.clientY;
            const startMapH = mapCard.getBoundingClientRect().height;
            const metricsH = metricsCard ? metricsCard.getBoundingClientRect().height : 120;
            const maxMapH = Math.max(140, rightPanel.clientHeight - metricsH - 195);

            const onMove = (ev) => {
                const deltaY = ev.clientY - startY;
                const newMapH = Math.max(120, Math.min(maxMapH, startMapH + deltaY));
                const val = `${Math.round(newMapH)}px`;
                document.documentElement.style.setProperty('--map-h', val);
                guardarLayout({ 'map-h': val });
                window.notificarRedimension();
            };

            const onUp = () => {
                splitter.classList.remove('active');
                splitter.removeEventListener('pointermove', onMove);
                splitter.removeEventListener('pointerup', onUp);
                setTimeout(window.notificarRedimension, 50);
            };

            splitter.addEventListener('pointermove', onMove);
            splitter.addEventListener('pointerup', onUp);
        });
    }

    bindRightVerticalResizer('resizer-map-metrics');
    bindRightVerticalResizer('resizer-metrics-charts');

    // 3. Divisor vertical entre las 2 gráficas de estaciones
    const splitCharts = document.getElementById('resizer-charts-split');
    const chartsGrid = document.getElementById('charts-grid');
    if (splitCharts && chartsGrid) {
        splitCharts.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            splitCharts.classList.add('active');
            splitCharts.setPointerCapture(e.pointerId);
            const rect = chartsGrid.getBoundingClientRect();

            const onMove = (ev) => {
                const pct = Math.max(25, Math.min(75, ((ev.clientX - rect.left) / rect.width) * 100));
                const leftVal = `${pct.toFixed(1)}%`;
                document.documentElement.style.setProperty('--chart-left', leftVal);
                document.documentElement.style.setProperty('--chart-right', '1fr');
                guardarLayout({ 'chart-left': leftVal, 'chart-right': '1fr' });
                window.notificarRedimension();
            };

            const onUp = () => {
                splitCharts.classList.remove('active');
                splitCharts.removeEventListener('pointermove', onMove);
                splitCharts.removeEventListener('pointerup', onUp);
                setTimeout(window.notificarRedimension, 50);
            };

            splitCharts.addEventListener('pointermove', onMove);
            splitCharts.addEventListener('pointerup', onUp);
        });
    }

    // 4. Radiosonda: divisores verticales (Hodógrafo <-> Skew-T <-> Diagnóstico)
    bindColSplitter('resizer-rs-1', 'rs-workspace-grid', 'rs-left', 240, 0.42, false);
    bindColSplitter('resizer-rs-2', 'rs-workspace-grid', 'rs-right', 240, 0.42, true);

    // 5. Radiación UV Puno: divisores verticales (Vigilancia <-> Gráficas <-> Tablas)
    bindColSplitter('resizer-uv-1', 'uv-puno-grid', 'uv-left', 240, 0.40, false);
    bindColSplitter('resizer-uv-2', 'uv-puno-grid', 'uv-right', 240, 0.40, true);

    window.addEventListener('resize', () => {
        setTimeout(window.notificarRedimension, 60);
    });
})();
