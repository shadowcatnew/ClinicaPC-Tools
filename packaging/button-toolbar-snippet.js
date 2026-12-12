    // BEGIN CPC BUTTON TOOLBAR
    // La barra DOM se comparte entre los tres scripts aunque Tampermonkey los aísle.
    function isDownloadPage() {
        return (!location.pathname || location.pathname === '/watch') && /^[A-Za-z0-9_-]{11}$/.test(new URLSearchParams(location.search).get('v') || '');
    }
    function visibleDownloadAnchor(element) {
        if (!element || !element.isConnected || element.closest('[hidden], [aria-hidden="true"]')) return false;
        if (!element.getClientRects().length) return false;
        const style = getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse';
    }
    function findDownloadAnchor(selectors) {
        for (const selector of selectors) {
            for (const element of document.querySelectorAll(selector)) if (visibleDownloadAnchor(element)) return element;
        }
        return null;
    }
    function mountDownloadButton(button) {
        let toolbar = document.getElementById('cpc-download-buttons');
        if (!isDownloadPage()) { if (toolbar) toolbar.remove(); return; }
        if (document.documentElement.getAttribute('data-cpc-buttons-dismissed') === 'true') { if (toolbar) toolbar.remove(); return; }
        if (!document.body) return;
        if (!toolbar) {
            toolbar = document.createElement('div');
            toolbar.id = 'cpc-download-buttons';
            toolbar.setAttribute('role', 'toolbar');
            toolbar.setAttribute('aria-label', 'Descargar audio, video y subtítulos');
            const close = document.createElement('button');
            close.id = 'cpc-hide-download-buttons'; close.type = 'button'; close.textContent = '×';
            close.setAttribute('aria-label', 'Ocultar botones hasta recargar');
            close.title = 'Ocultar botones hasta recargar la página';
            close.style.cssText = 'order:99;flex:0 0 auto;background:transparent;color:#ddd;border:0;font:22px Arial;cursor:pointer;padding:0 5px';
            close.addEventListener('click', () => {
                document.documentElement.setAttribute('data-cpc-buttons-dismissed', 'true'); toolbar.remove();
            });
            toolbar.appendChild(close);
        }
        if (button.parentNode !== toolbar) toolbar.appendChild(button);
        button.style.setProperty('display', 'inline-flex', 'important');
        button.style.setProperty('visibility', 'visible', 'important');
        button.style.setProperty('opacity', '1', 'important');
        button.style.flex = '0 0 auto';
        button.style.whiteSpace = 'nowrap';
        button.style.margin = '0';
        button.style.order = String(['mp3-pro-btn', 'mp4-pro-btn', 'subtitles-pro-btn'].indexOf(button.id));
        const metadata = findDownloadAnchor([
            'ytd-watch-metadata #top-row',
            'ytd-watch-metadata #title',
            'ytd-video-primary-info-renderer #container',
            '#above-the-fold #title'
        ]);
        const actions = metadata ? null : findDownloadAnchor([
            'ytd-watch-metadata #actions',
            'ytd-watch-flexy:not([hidden]) #top-level-buttons-computed',
            'ytd-video-primary-info-renderer #top-level-buttons-computed',
            '#top-level-buttons-computed', '#actions'
        ]);
        let mode = metadata ? 'metadata' : actions ? 'actions' : 'floating';
        toolbar.style.cssText = 'all:initial;box-sizing:border-box;display:flex;flex-flow:row wrap;align-items:center;gap:8px;isolation:isolate;min-width:0;max-width:100%;padding:8px 0;clear:both';
        toolbar.style.setProperty('display', 'flex', 'important');
        if (metadata) {
            if (toolbar.parentNode !== metadata.parentNode || toolbar.previousElementSibling !== metadata) {
                metadata.parentNode.insertBefore(toolbar, metadata.nextSibling);
            }
        } else if (actions) {
            toolbar.style.flex = '0 0 auto';
            if (toolbar.parentNode !== actions) actions.appendChild(toolbar);
        }
        // En barras estrechas YouTube puede recortar sus acciones; en ese caso se usa la alternativa flotante.
        if (mode === 'actions' && button.isConnected) {
            const rect = toolbar.getBoundingClientRect();
            for (let parent = toolbar.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
                const style = getComputedStyle(parent);
                const bounds = parent.getBoundingClientRect();
                if ((/hidden|clip|auto|scroll/.test(style.overflowX) && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) ||
                    (/hidden|clip|auto|scroll/.test(style.overflowY) && (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1))) { mode = 'floating'; break; }
            }
        }
        if (mode === 'floating') {
            toolbar.style.cssText += ';position:fixed;left:16px;bottom:16px;z-index:2147483646;max-width:calc(100vw - 32px);padding:10px;background:#161616;border:1px solid #555;border-radius:22px;box-shadow:0 3px 14px #0008';
            if (toolbar.parentNode !== document.body) document.body.appendChild(toolbar);
        }
        toolbar.setAttribute('data-cpc-placement', mode);
        document.getElementById('cpc-hide-download-buttons')?.style.setProperty('display', mode === 'floating' ? 'inline-block' : 'none');
        if (document.fullscreenElement) toolbar.style.setProperty('display', 'none', 'important');
    }
    function watchDownloadLayout(update) {
        document.addEventListener('yt-page-data-updated', update);
        document.addEventListener('fullscreenchange', update);
        if (typeof MutationObserver === 'undefined') return;
        let queued = false;
        new MutationObserver(changes => {
            const ownNode = node => node.id === 'cpc-download-buttons' || (node.closest && node.closest('#cpc-download-buttons'));
            if (queued || changes.every(change => ownNode(change.target) ||
                (change.addedNodes.length + change.removedNodes.length > 0 && [...change.addedNodes, ...change.removedNodes].every(ownNode)))) return;
            queued = true;
            setTimeout(() => { queued = false; update(); }, 120);
        }).observe(document.documentElement, { childList: true, subtree: true });
    }
    // END CPC BUTTON TOOLBAR
