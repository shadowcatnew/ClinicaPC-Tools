// ==UserScript==
// @name         YouTube Subtítulos PRO (ClinicaPC-Tools)
// @namespace    ClinicaPC-Tools
// @version      9.0
// @description  Botón amarillo SUBTÍTULOS: idiomas manuales/automáticos de YouTube y generación de SRT/VTT.
// @match        https://*.youtube.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_cookie
// @connect      127.0.0.1
// @run-at       document-idle
// @noframes
// @downloadURL  https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/YouTube-Subtitulos-PRO.user.js
// @updateURL    https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/YouTube-Subtitulos-PRO.user.js
// ==/UserScript==

(() => {
    'use strict';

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

    const SERVER = 'http://127.0.0.1:9876';
    const BUTTON_COLOR = '#ffd400';
    let config = { downloadPath: '', buttonColor: BUTTON_COLOR, defaultLanguage: '', defaultFormat: 'srt',
        removeNumbers: false, removeTimestamps: false, plainText: false };
    let panel, status, notice, language, format, download, folder, settingsOverlay;
    let available = [];
    let loadSequence = 0;
    let busy = false;
    let loadedVideo = null;
    let lastPath = '';
    const videoId = () => new URLSearchParams(location.search).get('v');

    function request(route, body) {
        return new Promise((resolve, reject) => GM_xmlhttpRequest({
            method: body ? 'POST' : 'GET', url: SERVER + route,
            headers: { 'Content-Type': 'application/json' },
            data: body ? JSON.stringify(body) : undefined,
            anonymous: true, timeout: 240000,
            onload: response => {
                try {
                    const data = JSON.parse(response.responseText);
                    if (response.status < 200 || response.status >= 300) {
                        const error = new Error(data.error || 'HTTP ' + response.status);
                        error.code = data.code;
                        throw error;
                    }
                    resolve(data);
                } catch (e) { reject(e); }
            },
            onerror: () => reject(new Error('Servidor no disponible. Abre «Servidor de descarga YT» en tu PC.')),
            ontimeout: () => reject(new Error('Se agotó el tiempo de espera; vuelve a intentarlo.'))
        }));
    }

    function element(tag, text, parent = panel) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        parent.appendChild(node);
        return node;
    }
    function action(label, handler) {
        const button = element('button', label);
        button.type = 'button';
        button.addEventListener('click', handler);
        return button;
    }
    function field(label, tag) {
        const wrapper = element('label', label);
        return element(tag, '', wrapper);
    }
    function languagePlaceholder(text) {
        language.replaceChildren();
        const option = element('option', text, language);
        option.value = '';
        option.disabled = true;
        option.selected = true;
        language.disabled = true;
    }
    function selectedSubtitle() {
        if (!language.value) return null;
        const [code, automatic] = JSON.parse(language.value);
        return available.find(sub => sub.language_code === code && sub.automatic === automatic);
    }
    function usesTextExport() { return config.removeNumbers || config.removeTimestamps || config.plainText; }
    function updateNotice() {
        const sub = selectedSubtitle();
        if (!sub) { notice.textContent = ''; return; }
        const label = sub.language_name + ' (' + sub.language_code + ')';
        const extension = usesTextExport() ? 'TXT' : format.value.toUpperCase();
        const hasManual = available.some(item => !item.automatic && item.language_code === sub.language_code);
        const messages = [];
        if (sub.automatic) {
            messages.push(hasManual ? 'Has elegido la versión automática de YouTube en ' + label + '.' :
                'No hay subtítulos manuales en ' + label + '. Se usarán subtítulos automáticos o su traducción de YouTube.');
            messages.push('La preparación de la pista automática puede tardar alrededor de un minuto.');
        } else messages.push('Se usarán los subtítulos manuales disponibles en ' + label + '.');
        if (usesTextExport()) {
            messages.push(config.plainText ? 'Se guardará un TXT con el texto continuo, sin numeración ni tiempos.' :
                'Se guardará un TXT aplicando las opciones elegidas en ajustes.');
        } else if (Array.isArray(sub.formats) && !sub.formats.includes(format.value)) {
            messages.push('YouTube no ofrece un archivo .' + format.value + ' para esta pista; se generará un archivo ' + extension + ' a partir de los subtítulos disponibles.');
        } else messages.push('Se guardará un archivo ' + extension + ' en la carpeta seleccionada.');
        notice.textContent = messages.join(' ');
    }
    function createPanel() {
        const style = document.createElement('style');
        style.textContent = '#cpc-sub-panel{position:fixed;right:24px;bottom:24px;width:340px;max-width:85vw;max-height:80vh;overflow:auto;z-index:99999;background:#181818;color:#fff;border:1px solid #666;border-radius:16px;padding:20px;font:14px Arial;box-shadow:0 10px 35px #0008}#cpc-sub-panel label{display:block;margin:12px 0}#cpc-sub-panel select,#cpc-sub-panel input{display:block;box-sizing:border-box;width:100%;padding:8px;margin-top:6px;background:#292929;color:#fff;border:1px solid #666;border-radius:6px}#cpc-sub-panel button{padding:9px 12px;margin:5px 6px 5px 0;border:0;border-radius:8px;cursor:pointer}#cpc-sub-panel button:disabled{opacity:.5;cursor:wait}#cpc-sub-panel p{line-height:1.5;overflow-wrap:anywhere}';
        document.head.appendChild(style);
        panel = document.createElement('section');
        panel.id = 'cpc-sub-panel';
        panel.setAttribute('aria-label', 'Descargar subtítulos');
        mountDownloadPanel(panel);
        hideDownloadPanel(panel);
        const header = element('div');
        header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px';
        const title = element('h3', 'Subtítulos PRO', header);
        title.style.margin = '0';
        const controls = element('div', '', header);
        controls.style.cssText = 'display:flex;align-items:center;gap:8px';
        const settings = element('button', '⚙', controls);
        settings.type = 'button';
        settings.title = 'Configuración independiente';
        settings.setAttribute('aria-label', 'Ajustes de subtítulos');
        settings.style.cssText = 'margin:0;font-size:20px;background:transparent;color:#aaa;padding:4px';
        settings.addEventListener('click', showSettings);
        const close = element('button', 'Cerrar', controls);
        close.type = 'button';
        close.style.cssText = 'margin:0;flex-shrink:0';
        close.setAttribute('aria-label', 'Cerrar panel de subtítulos');
        close.addEventListener('click', () => hideDownloadPanel(panel));
        language = field('Idioma y origen', 'select');
        languagePlaceholder('Obteniendo idiomas...');
        format = field('Formato', 'select');
        for (const value of ['srt', 'vtt']) {
            const option = element('option', value.toUpperCase(), format);
            option.value = value;
        }
        notice = element('p', '');
        notice.id = 'cpc-sub-notice';
        notice.setAttribute('role', 'note');
        notice.style.cssText = 'background:#ffd40018;border-left:3px solid #ffd400;padding:10px';
        language.addEventListener('change', updateNotice);
        format.addEventListener('change', updateNotice);
        download = action('Descargar subtítulos', async () => {
            if (!videoId() || videoId() !== loadedVideo) { await loadLanguages(); return; }
            if (!language.value) { status.textContent = 'Selecciona un idioma disponible.'; return; }
            const sub = selectedSubtitle();
            if (!sub || busy) return;
            const requestedId = loadedVideo;
            busy = true;
            download.disabled = true;
            language.disabled = true;
            format.disabled = true;
            folder.hidden = true;
            updateNotice();
            status.textContent = (sub.automatic ? 'Preparando subtítulos automáticos de YouTube (espera aproximada de 60 segundos)' : 'Descargando subtítulos manuales') +
                ' y generando el archivo ' + (usesTextExport() ? 'TXT' : format.value.toUpperCase()) + '…';
            try {
                const [lang, automatic] = JSON.parse(language.value);
                const result = await request('/subtitles/download', { videoId: requestedId, lang, automatic, format: format.value,
                    removeNumbers: Boolean(config.removeNumbers), removeTimestamps: Boolean(config.removeTimestamps), plainText: Boolean(config.plainText) });
                lastPath = result.path;
                status.textContent = 'Guardado: ' + result.path +
                    (result.duplicatesRemoved ? ' · Se eliminaron ' + result.duplicatesRemoved + ' bloques duplicados.' : '');
                folder.hidden = false;
            } catch (e) {
                const manual = available.find(item => !item.automatic && item.language_code === sub.language_code);
                status.textContent = e.message + (e.code === 'YOUTUBE_RATE_LIMIT' && manual ? ' También puedes elegir la pista Manual en este idioma.' : '');
            }
            finally {
                busy = false;
                language.disabled = false;
                format.disabled = false;
                download.disabled = !available.length;
                if (videoId() !== requestedId) await loadLanguages();
            }
        });
        download.disabled = true;
        action('Actualizar idiomas', loadLanguages);
        action('Conectar sesión de YouTube', async () => {
            status.textContent = 'Exportando la sesión al servidor local…';
            try {
                const cookies = await new Promise((resolve, reject) => {
                    if (typeof GM_cookie === 'undefined') { reject(new Error('Este navegador no ofrece GM_cookie. Usa el panel AUDIO/VIDEO para importar cookies manualmente.')); return; }
                    GM_cookie.list({ domain: '.youtube.com' }, (items, error) => error ? reject(new Error(String(error))) : resolve(items || []));
                });
                const rows = cookies.filter(cookie => cookie.domain === 'youtube.com' || cookie.domain.endsWith('.youtube.com')).map(cookie =>
                    [cookie.domain, cookie.domain.startsWith('.') ? 'TRUE' : 'FALSE', cookie.path || '/', cookie.secure ? 'TRUE' : 'FALSE',
                        Math.floor(cookie.expirationDate || 0), cookie.name, cookie.value].join('\t'));
                if (!rows.length) throw new Error('No hay cookies disponibles. Inicia sesión en YouTube o importa cookies desde el panel AUDIO/VIDEO.');
                await request('/save-cookies', { content: '# Netscape HTTP Cookie File\n' + rows.join('\n') + '\n' });
                await loadLanguages();
            } catch (e) { status.textContent = e.message; }
        });
        folder = action('Abrir carpeta', async () => {
            try { await request('/open-folder', { path: lastPath }); }
            catch (e) { status.textContent = e.message; }
        });
        folder.hidden = true;
        status = element('p', '');
        status.setAttribute('role', 'status');
    }
    function showSettings() {
        if (settingsOverlay) return;
        const overlay = document.createElement('div');
        settingsOverlay = overlay;
        overlay.id = 'cpc-sub-settings';
        overlay.style.cssText = 'position:fixed;inset:0;background:#0009;z-index:1000000;display:flex;align-items:center;justify-content:center;font:14px Arial;color:white;padding:20px';
        const modal = element('section', '', overlay);
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Ajustes de subtítulos');
        modal.style.cssText = 'background:#181818;border:1px solid #555;border-radius:14px;padding:24px;width:380px;max-width:90vw;max-height:85vh;overflow:auto;box-sizing:border-box';
        const create = (tag, text, parent = modal) => element(tag, text, parent);
        const heading = create('div');
        heading.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:18px';
        create('strong', 'AJUSTES DE SUBTÍTULOS', heading).style.color = BUTTON_COLOR;
        const close = create('button', '×', heading);
        close.type = 'button';
        close.setAttribute('aria-label', 'Cerrar ajustes');
        close.style.cssText = 'background:transparent;border:0;color:#aaa;font-size:24px;cursor:pointer';
        const closeModal = () => { overlay.remove(); settingsOverlay = null; document.removeEventListener('keydown', onKey); };
        const onKey = event => { if (event.key === 'Escape') closeModal(); };
        close.addEventListener('click', closeModal);
        overlay.addEventListener('click', event => { if (event.target === overlay) closeModal(); });
        document.addEventListener('keydown', onKey);
        const field = (label, tag) => {
            const wrapper = create('label', label);
            wrapper.style.cssText = 'display:block;margin:12px 0';
            const input = create(tag, '', wrapper);
            input.style.cssText = 'display:block;box-sizing:border-box;width:100%;padding:8px;margin-top:6px;background:#292929;color:white;border:1px solid #666;border-radius:6px';
            return input;
        };
        const outputPath = field('Carpeta de descarga', 'input');
        outputPath.value = config.downloadPath || '';
        const preferred = field('Idioma preferido', 'select');
        const any = create('option', 'Seleccionar en cada video', preferred);
        any.value = '';
        const languages = new Map(available.map(sub => [sub.language_code, sub.language_name]));
        if (config.defaultLanguage && !languages.has(config.defaultLanguage)) languages.set(config.defaultLanguage, config.defaultLanguage);
        for (const [code, name] of languages) {
            const option = create('option', name + ' (' + code + ')', preferred);
            option.value = code;
        }
        preferred.value = config.defaultLanguage || '';
        const defaultFormat = field('Formato de subtítulos por defecto', 'select');
        for (const value of ['srt', 'vtt']) { const option = create('option', value.toUpperCase(), defaultFormat); option.value = value; }
        defaultFormat.value = config.defaultFormat || 'srt';
        const checkbox = (label, key) => {
            const wrapper = create('label');
            wrapper.style.cssText = 'display:flex;align-items:center;gap:8px;margin:14px 0';
            const input = create('input', '', wrapper);
            input.type = 'checkbox'; input.id = 'cpc-sub-' + key; input.checked = Boolean(config[key]);
            create('span', label, wrapper);
            return input;
        };
        const removeNumbers = checkbox('Eliminar numeración', 'removeNumbers');
        const removeTimestamps = checkbox('Eliminar hora', 'removeTimestamps');
        const plainText = checkbox('Eliminar renglones (texto plano)', 'plainText');
        const syncPlainText = () => {
            if (plainText.checked) { removeNumbers.checked = true; removeTimestamps.checked = true; }
            removeNumbers.disabled = plainText.checked; removeTimestamps.disabled = plainText.checked;
        };
        plainText.addEventListener('change', syncPlainText);
        syncPlainText();
        create('p', 'Estas opciones exportan un archivo TXT. Texto plano elimina numeración y tiempos y une el texto en un solo párrafo.').style.cssText = 'color:#aaa;line-height:1.5;font-size:12px';
        const message = create('p');
        message.setAttribute('role', 'status');
        const save = create('button', 'Guardar ajustes');
        save.style.cssText = 'background:#ffd400;color:#171717;border:0;border-radius:8px;padding:10px 16px;font-weight:bold;cursor:pointer';
        save.addEventListener('click', async () => {
            save.disabled = true;
            try {
                const data = await request('/config', { type: 'subtitles', downloadPath: outputPath.value.trim(), buttonColor: BUTTON_COLOR,
                    defaultLanguage: preferred.value, defaultFormat: defaultFormat.value,
                    removeNumbers: removeNumbers.checked, removeTimestamps: removeTimestamps.checked, plainText: plainText.checked });
                config = data.config;
                format.value = config.defaultFormat;
                const selected = Array.from(language.options).find(option => option.value && JSON.parse(option.value)[0] === config.defaultLanguage);
                if (selected) selected.selected = true;
                addButton();
                updateNotice();
                status.textContent = 'Configuración guardada.';
                closeModal();
            } catch (e) { message.textContent = e.message; save.disabled = false; }
        });
        const cancel = create('button', 'Cancelar');
        cancel.style.cssText = 'background:#444;color:white;border:0;border-radius:8px;padding:10px 16px;margin-left:10px;cursor:pointer';
        cancel.addEventListener('click', closeModal);
        document.body.appendChild(overlay);
    }
    async function loadLanguages() {
        if (busy) return;
        const sequence = ++loadSequence;
        const id = videoId();
        languagePlaceholder('Obteniendo idiomas...');
        available = [];
        updateNotice();
        loadedVideo = null;
        download.disabled = true;
        folder.hidden = true;
        if (!id) { languagePlaceholder('Abre un video de YouTube'); status.textContent = 'Abre un video de YouTube.'; return; }
        status.textContent = 'Buscando idiomas manuales y automáticos…';
        try {
            const data = await request('/subtitles/list?videoId=' + encodeURIComponent(id));
            if (sequence !== loadSequence) return;
            if (id !== videoId()) { status.textContent = 'Cambiaste de video. Pulsa Actualizar idiomas.'; return; }
            if (data.subtitlesApi !== 2) throw new Error('El servidor de subtítulos es antiguo. Instala la actualización 9.0 y reinicia el servidor para detectar subtítulos manuales y automáticos.');
            available = (data.subtitles || []).filter(sub => sub.language_code && typeof sub.automatic === 'boolean');
            language.replaceChildren();
            for (const sub of available) {
                const option = element('option', sub.language_name + ' (' + sub.language_code + ') · ' + (sub.automatic ? 'Automático / traducción de YouTube' : 'Manual'), language);
                option.value = JSON.stringify([sub.language_code, sub.automatic]);
            }
            const preferred = Array.from(language.options).find(o => JSON.parse(o.value)[0] === config.defaultLanguage);
            if (preferred) preferred.selected = true;
            language.disabled = !available.length;
            if (!available.length) languagePlaceholder('Sin idiomas detectados');
            loadedVideo = id;
            download.disabled = !available.length;
            updateNotice();
            status.textContent = available.length ? 'Selecciona el idioma y pulsa Descargar.' :
                'No se detectaron pistas de subtítulos. Si YouTube las muestra, pulsa «Conectar sesión de YouTube» y vuelve a actualizar los idiomas. Solo se puede generar SRT/VTT cuando YouTube ofrece una pista manual o automática.';
        } catch (e) {
            if (sequence === loadSequence) {
                languagePlaceholder('No se pudieron obtener idiomas');
                status.textContent = e.message;
            }
        }
    }
    async function open() {
        if (!panel) createPanel();
        showDownloadPanel(panel);
        try {
            config = await request('/config?type=subtitles');
            format.value = config.defaultFormat;
            await loadLanguages();
        } catch (e) {
            languagePlaceholder('No se pudieron obtener idiomas');
            status.textContent = e.message;
        }
    }
    function addButton() {
        const existing = document.getElementById('subtitles-pro-btn');
        if (!isDownloadPage()) { mountDownloadButton(existing); return; }
        if (existing) {
            if (existing.textContent !== 'SUBTÍTULOS') existing.textContent = 'SUBTÍTULOS';
            existing.style.backgroundColor = BUTTON_COLOR;
            existing.style.color = '#171717';
            mountDownloadButton(existing);
            return;
        }
        const button = document.createElement('button');
        button.id = 'subtitles-pro-btn';
        button.textContent = 'SUBTÍTULOS';
        button.style.cssText = 'margin-left:8px;padding:8px 16px;border:0;border-radius:18px;color:#171717;font:bold 13px Arial;cursor:pointer';
        button.style.backgroundColor = BUTTON_COLOR;
        button.addEventListener('click', open);
        mountDownloadButton(button);
    }
    document.addEventListener('yt-navigate-finish', () => {
        addButton();
        if (panel && !panel.hidden) loadLanguages();
    });
    setInterval(addButton, 2000);
    watchDownloadLayout(addButton);
    addButton();
})();
