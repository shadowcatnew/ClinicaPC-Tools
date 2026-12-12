    // BEGIN CPC PANEL DOCK
    // El contenedor DOM es compartido incluso entre los sandboxes de Tampermonkey.
    function mountDownloadPanel(panel) {
        let dock = document.getElementById('cpc-download-dock');
        if (!dock) {
            dock = document.createElement('div');
            dock.id = 'cpc-download-dock';
            dock.setAttribute('aria-label', 'Paneles de descarga');
            dock.style.cssText = 'position:fixed;right:20px;bottom:20px;display:flex;flex-flow:row-reverse wrap-reverse;align-items:flex-start;gap:12px;max-width:calc(100vw - 40px);max-height:calc(100dvh - 40px);overflow:auto;z-index:999998;pointer-events:none';
            document.body.appendChild(dock);
        }
        panel.style.position = 'relative';
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        panel.style.margin = '0';
        panel.style.boxSizing = 'border-box';
        panel.style.maxWidth = 'calc(100vw - 40px)';
        panel.style.maxHeight = 'calc(100dvh - 40px)';
        panel.style.overflowY = 'auto';
        panel.style.flex = '0 0 auto';
        panel.style.pointerEvents = 'auto';
        dock.appendChild(panel);
        return dock;
    }
    function showDownloadPanel(panel) {
        const dock = document.getElementById('cpc-download-dock') || mountDownloadPanel(panel);
        if (panel.hidden || panel.style.display === 'none' || panel.getAttribute('data-cpc-open') !== 'true') {
            const order = Number(dock.getAttribute('data-cpc-next-order') || 0) + 1;
            dock.setAttribute('data-cpc-next-order', String(order));
            panel.style.order = String(order);
        }
        panel.setAttribute('data-cpc-open', 'true');
        panel.hidden = false;
        panel.style.display = 'block';
    }
    function hideDownloadPanel(panel) {
        panel.setAttribute('data-cpc-open', 'false');
        panel.hidden = true;
        panel.style.display = 'none';
    }
    // END CPC PANEL DOCK
