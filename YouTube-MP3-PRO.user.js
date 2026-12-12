// ==UserScript==
// @name         YouTube MP3 PRO (ClinicaPC-Tools)
// @match        *://*.youtube.com/*
// @grant        GM_cookie
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @noframes
// @version      9.0
// @description  Descarga MP3/M4A/FLAC/OPUS - con selector de formato/bitrate, configuración independiente, progreso real y abrir archivo/carpeta
// @downloadURL  https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/YouTube-MP3-PRO.user.js
// @updateURL    https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/YouTube-MP3-PRO.user.js
// ==/UserScript==

(function() {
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

    // BEGIN CPC CLIP CONTROLS
    const clipTools = (() => { const module = {exports:{}};
'use strict';
function parseClipTime(value) {
    const text = String(value ?? '').trim().replace(',', '.');
    if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(text)) throw new Error('Usa segundos, mm:ss o hh:mm:ss (por ejemplo 01:30).');
    const parts = text.split(':').map(Number);
    if (parts.length > 1 && parts.slice(1).some(part => part >= 60)) throw new Error('Los minutos y segundos después de «:» deben ser menores que 60.');
    const seconds = parts.reduce((total, part) => total * 60 + part, 0);
    if (!Number.isFinite(seconds) || seconds > Number.MAX_SAFE_INTEGER / 1000) throw new Error('Tiempo de recorte demasiado grande.');
    return Math.round(seconds * 1000) / 1000;
}
function normalizeClip(clip) {
    if (clip === undefined || clip === null) return null;
    if (typeof clip !== 'object' || Array.isArray(clip) || typeof clip.start !== 'number' || typeof clip.end !== 'number' ||
        !Number.isFinite(clip.start) || !Number.isFinite(clip.end) || clip.start < 0 || clip.end > Number.MAX_SAFE_INTEGER / 1000) throw new Error('Inicio y final del recorte no válidos.');
    const start = Math.round(clip.start * 1000) / 1000, end = Math.round(clip.end * 1000) / 1000;
    if (end <= start) throw new Error('El final del recorte debe ser mayor que el inicio.');
    return { start, end };
}
function clipArgs(clip) {
    const range = normalizeClip(clip);
    return range ? ['--download-sections', '*' + range.start + '-' + range.end, '--force-keyframes-at-cuts'] : [];
}
function clipTimeLabel(seconds) {
    const whole = Math.floor(seconds);
    return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60].map(part => String(part).padStart(2, '0')).join(':') + (seconds % 1 ? '.' + String(Math.round((seconds % 1) * 1000)).padStart(3, '0') : '');
}
function clipTitle(title, clip) {
    return clip ? title + ' [Recorte ' + clipTimeLabel(clip.start).replace(/:/g, '-') + ' a ' + clipTimeLabel(clip.end).replace(/:/g, '-') + ']' : title;
}
module.exports = { parseClipTime, normalizeClip, clipArgs, clipTimeLabel, clipTitle };

return module.exports; })();
    function createClipControls(panel, type) {
        const box = document.createElement('fieldset'); box.id = type + '-clip';
        box.setAttribute('data-video-id', new URLSearchParams(location.search).get('v') || '');
        box.style.cssText = 'border:1px solid #444;border-radius:8px;margin:0 0 10px;padding:8px;color:#ddd';
        const label = document.createElement('label'); label.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer';
        const enabled = document.createElement('input'); enabled.type = 'checkbox'; enabled.id = type + '-clip-enabled';
        label.appendChild(enabled); const caption = document.createElement('span'); caption.textContent = 'Recortar (opcional)'; label.appendChild(caption); box.appendChild(label);
        const fields = document.createElement('div'); fields.hidden = true; fields.style.marginTop = '8px';
        for (const [part, title] of [['start', 'Inicio'], ['end', 'Final']]) {
            const row = document.createElement('label'); row.style.cssText = 'display:block;margin-bottom:8px';
            const name = document.createElement('span'); name.textContent = title; row.appendChild(name);
            const input = document.createElement('input'); input.type = 'text'; input.id = type + '-clip-' + part;
            input.placeholder = part === 'start' ? '00:00:00' : '00:01:00'; input.value = part === 'start' ? '00:00:00' : '';
            input.setAttribute('aria-label', title + ' del recorte');
            input.style.cssText = 'display:block;box-sizing:border-box;width:100%;margin-top:4px;padding:6px;background:#1a1a1a;color:white;border:1px solid #555;border-radius:5px'; row.appendChild(input); fields.appendChild(row);
            const current = document.createElement('button'); current.type = 'button'; current.textContent = title + ' en posición actual';
            current.style.cssText = 'margin:0 4px 8px 0;padding:5px;border:1px solid #555;border-radius:5px;background:#292929;color:white;cursor:pointer';
            current.addEventListener('click', () => {
                const player = document.querySelector('video');
                if (player && Number.isFinite(player.currentTime)) input.value = clipTools.clipTimeLabel(Math.floor(player.currentTime * 1000) / 1000);
            }); fields.appendChild(current);
        }
        const help = document.createElement('small'); help.style.cssText = 'display:block;font-size:11px;line-height:1.45;color:#aaa'; help.textContent = 'Usa hh:mm:ss, mm:ss o segundos. Se descargará solo ese tramo. El corte preciso puede tardar más.'; fields.appendChild(help);
        enabled.addEventListener('change', () => { fields.hidden = !enabled.checked; });
        box.appendChild(fields); panel.appendChild(box);
    }
    function readClipSelection(type) {
        const box = document.getElementById(type + '-clip'), enabled = document.getElementById(type + '-clip-enabled');
        if (!enabled?.checked) return null;
        if (box.getAttribute('data-video-id') !== new URLSearchParams(location.search).get('v')) throw new Error('Cambiaste de video. Cierra y abre el panel para elegir otro recorte.');
        const range = clipTools.normalizeClip({ start: clipTools.parseClipTime(document.getElementById(type + '-clip-start').value || '0'), end: clipTools.parseClipTime(document.getElementById(type + '-clip-end').value) });
        const duration = document.querySelector('video')?.duration;
        if (Number.isFinite(duration) && duration > 0 && (range.start >= duration || range.end > duration + 0.1)) throw new Error('El recorte supera la duración del video (' + clipTools.clipTimeLabel(Math.floor(duration)) + ').');
        return range;
    }
    function refreshClipVideo(type) {
        const box = document.getElementById(type + '-clip');
        const id = new URLSearchParams(location.search).get('v') || '';
        if (box && box.getAttribute('data-video-id') !== id) {
            box.setAttribute('data-video-id', id);
            const enabled = document.getElementById(type + '-clip-enabled'); enabled.checked = false;
            document.getElementById(type + '-clip-start').value = '00:00:00'; document.getElementById(type + '-clip-end').value = '';
            enabled.dispatchEvent(new Event('change'));
        }
    }

    // END CPC CLIP CONTROLS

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


    // Transporte de Tampermonkey: conexión local y progreso sin depender del fetch de YouTube.
    function fetch(url, options = {}) {
        return new Promise((resolve, reject) => {
            let controller, started = false, offset = 0, finished = false;
            const stream = new ReadableStream({ start(value) { controller = value; } });
            const encoder = new TextEncoder();
            const begin = response => {
                if (started || !response.status) return;
                started = true;
                resolve(new Response(stream, { status: response.status, statusText: response.statusText || '' }));
            };
            const append = response => {
                begin(response);
                const text = response.responseText || '';
                if (text.length > offset) {
                    controller.enqueue(encoder.encode(text.slice(offset)));
                    offset = text.length;
                }
            };
            const fail = error => {
                if (finished) return;
                finished = true;
                if (started) controller.error(error);
                else reject(error);
            };
            const xhr = GM_xmlhttpRequest({
                method: options.method || 'GET', url: String(url),
                headers: options.headers || {}, data: options.body,
                anonymous: true, timeout: 12 * 60 * 60 * 1000,
                onreadystatechange: response => { if (response.readyState >= 2) begin(response); },
                onprogress: response => { if (!finished) append(response); },
                onload: response => {
                    if (finished) return;
                    if (!response.status) { fail(new Error('Servidor local no disponible')); return; }
                    append(response); finished = true; controller.close();
                },
                onerror: () => fail(new Error('No se pudo conectar con el servidor local')),
                ontimeout: () => fail(new Error('Tiempo de espera agotado')),
                onabort: () => fail(new DOMException('Solicitud cancelada', 'AbortError'))
            });
            if (options.signal) {
                const abort = () => { fail(options.signal.reason || new DOMException('Solicitud cancelada', 'AbortError')); xhr.abort(); };
                if (options.signal.aborted) abort();
                else options.signal.addEventListener('abort', abort, { once: true });
            }
        });
    }


    console.log('MP3 PRO v9.0 iniciado');

    const SERVER = 'http://127.0.0.1:9876';

    // Estado de progreso y ruta del último archivo descargado
    let currentPercent = 0;
    let lastDownloadPath = '';

    // Opciones de formato (primero los específicos, 'best' al final)
    const FORMAT_OPTIONS = [
        { value: 'mp3', label: 'MP3 (Clásico)' },
        { value: 'm4a', label: 'M4A (AAC)' },
        { value: 'flac', label: 'FLAC (Sin pérdida)' },
        { value: 'opus', label: 'Opus (Formato Original)' },
        { value: 'best', label: 'Calidad Original (.Opus) ' }
    ];

    // Opciones de bitrate (primero los específicos, 'best' al final)
    const BITRATE_OPTIONS = [
        { value: '320', label: '320 kbps (Máxima Calidad)' },
        { value: '256', label: '256 kbps' },
        { value: '192', label: '192 kbps' },
        { value: '128', label: '128 kbps' },
        { value: '64', label: '64 kbps (Ahorro de espacio)' },
        { value: 'best', label: 'Automático (Mejor posible)' }
    ];

    // Configuración local por defecto
    let userConfig = {
        downloadPath: '',
        buttonColor: '#8900c8',
        defaultFormat: 'best',
        defaultBitrate: 'best'
    };

    // --------------------------------------------------------------
    // Comunicación con el servidor (type=mp3)
    // --------------------------------------------------------------
    async function fetchConfig() {
        try {
            const res = await fetch(`${SERVER}/config?type=mp3`, { signal: AbortSignal.timeout(3000) });
            if (!res.ok) throw new Error();
            const data = await res.json();
            userConfig = {
                downloadPath: data.downloadPath || '',
                buttonColor: data.buttonColor || '#8900c8',
                defaultFormat: data.defaultFormat || 'best',
                defaultBitrate: data.defaultBitrate || 'best'
            };
            localStorage.setItem('mp3pro_config', JSON.stringify(userConfig));
            applyButtonColor();
            return true;
        } catch (e) {
            console.warn('No se pudo obtener configuración del servidor, usando localStorage');
            const local = localStorage.getItem('mp3pro_config');
            if (local) {
                try {
                    userConfig = JSON.parse(local);
                } catch(_) {}
            }
            return false;
        }
    }

    async function saveConfigToServer(newConfig) {
        try {
            const res = await fetch(`${SERVER}/config`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...newConfig, type: 'mp3' })
            });
            if (res.ok) {
                const data = await res.json();
                if (data.ok) {
                    userConfig = data.config;
                    localStorage.setItem('mp3pro_config', JSON.stringify(userConfig));
                    applyButtonColor();
                    return true;
                }
            }
            throw new Error();
        } catch(e) {
            console.error('Error guardando configuración en servidor', e);
            return false;
        }
    }

    function applyButtonColor() {
        const btn = document.getElementById('mp3-pro-btn');
        if (btn) {
            btn.style.backgroundColor = userConfig.buttonColor;
            const panelTitle = document.getElementById('mp3-panel-title');
            if (panelTitle) panelTitle.style.color = userConfig.buttonColor;
            const newBtn = btn.cloneNode(true);
            btn.parentNode.replaceChild(newBtn, btn);
            newBtn.addEventListener('mouseenter', () => {
                newBtn.style.backgroundColor = adjustBrightness(userConfig.buttonColor, 30);
            });
            newBtn.addEventListener('mouseleave', () => {
                newBtn.style.backgroundColor = userConfig.buttonColor;
            });
            newBtn.addEventListener('click', downloadMP3);
        }
    }

    function adjustBrightness(hex, percent) {
        if (hex.startsWith('#')) hex = hex.slice(1);
        if (hex.length === 3) hex = hex.split('').map(c => c+c).join('');
        let r = parseInt(hex.substring(0,2), 16);
        let g = parseInt(hex.substring(2,4), 16);
        let b = parseInt(hex.substring(4,6), 16);
        r = Math.min(255, Math.max(0, r + percent));
        g = Math.min(255, Math.max(0, g + percent));
        b = Math.min(255, Math.max(0, b + percent));
        return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
    }

    // --------------------------------------------------------------
    // Gestión de cookies
    // --------------------------------------------------------------
    function jsonToNetscapeMapper(cookies) {
        return cookies.map(function(cookie) {
            var domain = cookie.domain;
            var includeSubDomain = (domain && domain.indexOf('.') === 0) ? true : false;
            var expiry = cookie.expirationDate ? cookie.expirationDate.toFixed() : '0';
            var arr = [
                domain,
                includeSubDomain,
                cookie.path || '/',
                cookie.secure || false,
                expiry,
                cookie.name,
                cookie.value
            ];
            return arr.map(function(v) {
                return typeof v === 'boolean' ? v.toString().toUpperCase() : v;
            });
        });
    }

    function cookiesToNetscapeFormat(cookies) {
        if (!cookies || !cookies.length) return null;
        var netscapeTable = jsonToNetscapeMapper(cookies);
        var text = [
            '# Netscape HTTP Cookie File',
            '# https://curl.haxx.se/rfc/cookie_spec.html',
            '# This is a generated file! Do not edit.',
            '',
            netscapeTable.map(function(row) { return row.join('\t'); }).join('\n'),
            ''
        ].join('\n');
        return text;
    }

    function getYouTubeCookies() {
        return new Promise(function(resolve, reject) {
            if (typeof GM_cookie === 'undefined') {
                reject(new Error('GM_cookie no disponible. Concede permiso.'));
                return;
            }
            GM_cookie.list({ domain: '.youtube.com' }, function(cookies, error) {
                if (error) reject(error);
                else if (!cookies || cookies.length === 0) reject(new Error('No se encontraron cookies.'));
                else {
                    var filtered = cookies.filter(function(c) {
                        return c.domain && c.domain.indexOf('youtube.com') !== -1;
                    });
                    if (filtered.length === 0) reject(new Error('No hay cookies de youtube.com'));
                    else resolve(filtered);
                }
            });
        });
    }

    async function sendCookies(netscapeText) {
        try {
            const response = await fetch(SERVER + '/save-cookies', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: netscapeText })
            });
            const data = await response.json();
            return data.ok === true;
        } catch (e) {
            console.error('Error enviando cookies:', e);
            return false;
        }
    }

    // --------------------------------------------------------------
    // UI: Panel flotante y funciones de progreso
    // --------------------------------------------------------------
    function updateProgress(text, percent) {
        if (typeof percent === 'number' && !isNaN(percent)) {
            currentPercent = Math.max(0, Math.min(100, percent));
        }
        const status = document.getElementById('mp3-status');
        const bar = document.getElementById('mp3-bar');
        if (status) status.textContent = text;
        if (bar) {
            bar.style.width = currentPercent + '%';
            bar.style.background = currentPercent === 100 ? '#00c853' : userConfig.buttonColor;
        }
        if (currentPercent === 100) setTimeout(() => hideProgress(), 300000);
    }

    function showProgress() {
        const panel = document.getElementById('mp3-panel');
        if (panel) showDownloadPanel(panel);
    }

    function hideProgress() {
        const panel = document.getElementById('mp3-panel');
        if (panel) hideDownloadPanel(panel);
    }

    // Muestra u oculta los botones de abrir archivo/carpeta
    function showOpenButtons(filePath) {
        lastDownloadPath = filePath || '';
        const wrap = document.getElementById('mp3-open-wrap');
        if (wrap) wrap.style.display = lastDownloadPath ? 'flex' : 'none';
    }

    function hideOpenButtons() {
        lastDownloadPath = '';
        const wrap = document.getElementById('mp3-open-wrap');
        if (wrap) wrap.style.display = 'none';
    }

    async function openDownloaded(which) {
        if (!lastDownloadPath) return;
        try {
            const res = await fetch(SERVER + (which === 'file' ? '/open-file' : '/open-folder'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: lastDownloadPath })
            });
            const data = await res.json().catch(() => ({}));
            if (!data.ok) {
                updateProgress('No se pudo abrir: ' + (data.error || 'ruta no permitida'), currentPercent);
            }
        } catch (e) {
            updateProgress('Error al abrir: ' + e.message, currentPercent);
        }
    }

    function showPanel(id) {
        const captcha = document.getElementById('mp3-captcha-panel');
        const manual = document.getElementById('mp3-manual-panel');
        if (captcha) captcha.style.display = id === 'captcha' ? 'block' : 'none';
        if (manual) manual.style.display = id === 'manual' ? 'block' : 'none';
        if (id === 'captcha') {
            const check = document.getElementById('mp3-captcha-check');
            if (check) {
                check.style.backgroundColor = 'transparent';
                check.style.borderColor = '#555';
                check.textContent = '';
            }
            const box = document.getElementById('mp3-captcha-box');
            if (box) box.style.pointerEvents = 'auto';
        }
    }

    // --------------------------------------------------------------
    // Creación del panel principal (con valores por defecto aplicados)
    // --------------------------------------------------------------
    function createProgressPanel() {
        if (document.getElementById('mp3-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'mp3-panel';
        panel.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            width: 280px;
            background: #0f0f0f;
            border-radius: 12px;
            padding: 12px;
            z-index: 999998;
            color: white;
            font-family: Arial, sans-serif;
            font-size: 12px;
            border: 1px solid #282828;
            box-shadow: 0 4px 12px rgba(0,0,0,0.6);
            display: none;
        `;

        // Cabecera
        const header = document.createElement('div');
        header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;';
        const title = document.createElement('span');
        title.id = 'mp3-panel-title';
        title.style.fontSize = '14px';
        title.textContent = 'DESCARGAR AUDIO';
        title.style.fontWeight = 'bold';
        title.style.color = userConfig.buttonColor;
        const headerRight = document.createElement('div');
        headerRight.style.cssText = 'display:flex; gap:8px;';
        const settingsBtn = document.createElement('span');
        settingsBtn.textContent = '⚙';
        settingsBtn.style.cssText = 'cursor:pointer; font-size:16px; opacity:0.7;';
        settingsBtn.title = 'Configuración';
        const closeBtn = document.createElement('span');
        closeBtn.textContent = '×';
        closeBtn.style.cssText = 'cursor:pointer; font-size:16px; color:#aaa;';
        closeBtn.onclick = () => hideDownloadPanel(panel);
        headerRight.appendChild(settingsBtn);
        headerRight.appendChild(closeBtn);
        header.appendChild(title);
        header.appendChild(headerRight);
        panel.appendChild(header);

        // Selector de formato
        const formatLabel = document.createElement('label');
        formatLabel.textContent = 'Formato:';
        formatLabel.style.cssText = 'display:block; color:#888; font-size:11px; margin-bottom:4px;';
        panel.appendChild(formatLabel);

        const formatSelect = document.createElement('select');
        formatSelect.id = 'mp3-format';
        formatSelect.style.cssText = 'width:100%; margin-bottom:10px; padding:6px; background:#1a1a1a; color:#fff; border:1px solid #333; border-radius:6px; font-size:12px;';
        FORMAT_OPTIONS.forEach(f => {
            const opt = document.createElement('option');
            opt.value = f.value;
            opt.textContent = f.label;
            formatSelect.appendChild(opt);
        });
        // Asignar valor por defecto desde la configuración
        if (userConfig.defaultFormat && formatSelect.querySelector(`option[value="${userConfig.defaultFormat}"]`)) {
            formatSelect.value = userConfig.defaultFormat;
        }
        panel.appendChild(formatSelect);

        // Selector de bitrate
        const bitrateLabel = document.createElement('label');
        bitrateLabel.textContent = 'Calidad (bitrate):';
        bitrateLabel.style.cssText = 'display:block; color:#888; font-size:11px; margin-bottom:4px;';
        panel.appendChild(bitrateLabel);

        const bitrateSelect = document.createElement('select');
        bitrateSelect.id = 'mp3-bitrate';
        bitrateSelect.style.cssText = 'width:100%; margin-bottom:10px; padding:6px; background:#1a1a1a; color:#fff; border:1px solid #333; border-radius:6px; font-size:12px;';
        BITRATE_OPTIONS.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b.value;
            opt.textContent = b.label;
            bitrateSelect.appendChild(opt);
        });
        // Asignar valor por defecto desde la configuración
        if (userConfig.defaultBitrate && bitrateSelect.querySelector(`option[value="${userConfig.defaultBitrate}"]`)) {
            bitrateSelect.value = userConfig.defaultBitrate;
        }
        panel.appendChild(bitrateSelect);
        createClipControls(panel, 'mp3');

        // Botón descargar
        const dlBtn = document.createElement('button');
        dlBtn.id = 'mp3-dl-btn';
        dlBtn.textContent = 'Descargar audio';
        dlBtn.style.cssText = `width:100%; padding:8px; background:${userConfig.buttonColor}; border:none; border-radius:8px; color:#fff; font-weight:bold; cursor:pointer; margin-bottom:10px; font-size:13px;`;
        dlBtn.addEventListener('click', runDownload);
        panel.appendChild(dlBtn);

        // Status
        const status = document.createElement('div');
        status.id = 'mp3-status';
        status.style.cssText = 'margin-bottom:8px; color:#aaa; line-height:1.5; word-break:break-word;';
        status.textContent = 'Listo';
        panel.appendChild(status);

        // Barra progreso
        const barContainer = document.createElement('div');
        barContainer.style.cssText = 'width:100%; height:4px; background:#1a1a1a; border-radius:2px;';
        const bar = document.createElement('div');
        bar.id = 'mp3-bar';
        bar.style.cssText = `width:0%; height:100%; background:${userConfig.buttonColor}; border-radius:2px; transition:width 0.3s;`;
        barContainer.appendChild(bar);
        panel.appendChild(barContainer);

        // Botones de acción: abrir archivo / abrir carpeta
        const openWrap = document.createElement('div');
        openWrap.id = 'mp3-open-wrap';
        openWrap.style.cssText = 'display:none; gap:8px; margin-top:10px;';
        const openFileBtn = document.createElement('button');
        openFileBtn.id = 'mp3-open-file';
        openFileBtn.textContent = 'Abrir archivo';
        openFileBtn.style.cssText = 'flex:1; padding:7px; background:#2a2a2a; border:1px solid #444; border-radius:6px; color:#fff; cursor:pointer; font-size:12px;';
        const openFolderBtn = document.createElement('button');
        openFolderBtn.id = 'mp3-open-folder';
        openFolderBtn.textContent = 'Abrir carpeta';
        openFolderBtn.style.cssText = 'flex:1; padding:7px; background:#2a2a2a; border:1px solid #444; border-radius:6px; color:#fff; cursor:pointer; font-size:12px;';
        openFileBtn.addEventListener('mouseenter', () => { openFileBtn.style.background = '#3a3a3a'; });
        openFileBtn.addEventListener('mouseleave', () => { openFileBtn.style.background = '#2a2a2a'; });
        openFolderBtn.addEventListener('mouseenter', () => { openFolderBtn.style.background = '#3a3a3a'; });
        openFolderBtn.addEventListener('mouseleave', () => { openFolderBtn.style.background = '#2a2a2a'; });
        openFileBtn.addEventListener('click', () => openDownloaded('file'));
        openFolderBtn.addEventListener('click', () => openDownloaded('folder'));
        openWrap.appendChild(openFileBtn);
        openWrap.appendChild(openFolderBtn);
        panel.appendChild(openWrap);

        // Paneles captcha y manual
        const captchaPanel = document.createElement('div');
        captchaPanel.id = 'mp3-captcha-panel';
        captchaPanel.style.display = 'none';
        captchaPanel.style.marginTop = '12px';
        const captchaInner = document.createElement('div');
        captchaInner.style.cssText = 'background:#111; border:1px solid #333; border-radius:6px; padding:8px;';
        const captchaText = document.createElement('p');
        captchaText.textContent = 'Por politicas de Google, confirma que no eres un robot.';
        captchaText.style.margin = '0 0 8px';
        captchaInner.appendChild(captchaText);
        const captchaBox = document.createElement('div');
        captchaBox.id = 'mp3-captcha-box';
        captchaBox.style.cssText = 'display:flex; align-items:center; gap:8px; background:#1a1a1a; padding:6px; border-radius:4px; cursor:pointer;';
        const captchaCheck = document.createElement('div');
        captchaCheck.id = 'mp3-captcha-check';
        captchaCheck.style.cssText = 'width:18px; height:18px; border:2px solid #555; border-radius:3px;';
        const captchaLabel = document.createElement('span');
        captchaLabel.textContent = 'No soy un robot';
        captchaBox.appendChild(captchaCheck);
        captchaBox.appendChild(captchaLabel);
        captchaInner.appendChild(captchaBox);
        captchaPanel.appendChild(captchaInner);
        panel.appendChild(captchaPanel);

        const manualPanel = document.createElement('div');
        manualPanel.id = 'mp3-manual-panel';
        manualPanel.style.display = 'none';
        manualPanel.style.marginTop = '12px';
        const textarea = document.createElement('textarea');
        textarea.id = 'mp3-cookie-input';
        textarea.rows = 2;
        textarea.placeholder = 'Pega cookies.txt aqui...';
        textarea.style.cssText = 'width:100%; background:#0a0a0a; color:#fff; border:1px solid #444; border-radius:4px; padding:4px; font-size:11px;';
        manualPanel.appendChild(textarea);
        const saveManualBtn = document.createElement('button');
        saveManualBtn.textContent = 'Continuar';
        saveManualBtn.style.cssText = 'margin-top:6px; width:100%; background:#00c853; border:none; border-radius:4px; padding:4px; color:white; cursor:pointer; font-weight:bold;';
        manualPanel.appendChild(saveManualBtn);
        panel.appendChild(manualPanel);

        mountDownloadPanel(panel);

        // Eventos
        captchaBox.addEventListener('click', handleCaptchaClick);
        saveManualBtn.addEventListener('click', saveManualAndDownload);
        textarea.addEventListener('paste', () => setTimeout(saveManualAndDownload, 150));
        settingsBtn.addEventListener('click', showConfigModal);
    }

    // --------------------------------------------------------------
    // Modal de configuración (sin cambios relevantes)
    // --------------------------------------------------------------
    function showConfigModal() {
        console.log('Abriendo modal de configuración MP3...');
        try {
            const oldOverlay = document.getElementById('mp3-config-overlay');
            if (oldOverlay) oldOverlay.remove();

            const overlay = document.createElement('div');
            overlay.id = 'mp3-config-overlay';
            overlay.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.85);
                z-index: 9999999;
                display: flex;
                align-items: center;
                justify-content: center;
                backdrop-filter: blur(2px);
            `;

            const modal = document.createElement('div');
            modal.id = 'mp3-config-modal';
            modal.style.cssText = `
                background: #1e1e1e;
                border-radius: 20px;
                width: 360px;
                max-width: 90%;
                padding: 24px;
                color: white;
                font-family: Arial, sans-serif;
                box-shadow: 0 10px 30px rgba(0,0,0,0.6);
                border: 1px solid #555;
                position: relative;
            `;

            const header = document.createElement('div');
            header.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;';
            const titleSpan = document.createElement('strong');
            titleSpan.style.fontSize = '18px';
            titleSpan.textContent = 'Configuración';
            const closeSpan = document.createElement('span');
            closeSpan.textContent = '×';
            closeSpan.style.cssText = 'cursor: pointer; font-size: 24px; line-height: 1; color: #aaa;';
            closeSpan.id = 'mp3-config-close';
            header.appendChild(titleSpan);
            header.appendChild(closeSpan);
            modal.appendChild(header);

            const pathLabel = document.createElement('label');
            pathLabel.style.cssText = 'display: block; margin-bottom: 8px; font-weight: bold; font-size: 14px;';
            pathLabel.textContent = 'Carpeta de descargas:';
            modal.appendChild(pathLabel);

            const pathInput = document.createElement('input');
            pathInput.type = 'text';
            pathInput.id = 'mp3-download-path';
            pathInput.style.cssText = 'width: 100%; padding: 8px; background: #0a0a0a; border: 1px solid #444; color: white; border-radius: 8px; margin-bottom: 12px; box-sizing: border-box;';
            pathInput.placeholder = 'Ruta absoluta o relativa';
            pathInput.value = (userConfig.downloadPath || '').replace(/\\/g, '/');
            modal.appendChild(pathInput);

            const smallHint = document.createElement('small');
            smallHint.style.cssText = 'display: block; margin-bottom: 8px; font-weight: normal; font-style: italic; font-size: 11px;';
            smallHint.textContent = 'Ej: C:/Users/TuUsuario/Música o "Descargas"';
            modal.appendChild(smallHint);

            const colorLabel = document.createElement('label');
            colorLabel.style.cssText = 'display: block; margin-bottom: 8px; font-weight: bold; font-size: 14px;';
            colorLabel.textContent = 'Color del botón:';
            modal.appendChild(colorLabel);

            const colorWrapper = document.createElement('div');
            colorWrapper.style.cssText = 'display: flex; justify-content: left; margin-bottom: 16px;';
            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.id = 'mp3-button-color';
            colorInput.style.cssText = 'width: 60px; height: 35px; border: 1px solid #555; border-radius: 6px; cursor: pointer; background: #0a0a0a;';
            colorInput.value = userConfig.buttonColor;
            colorWrapper.appendChild(colorInput);
            modal.appendChild(colorWrapper);

            const formatLabelModal = document.createElement('label');
            formatLabelModal.style.cssText = 'display: block; margin-bottom: 8px; font-weight: bold; font-size: 14px;';
            formatLabelModal.textContent = 'Formato por defecto:';
            modal.appendChild(formatLabelModal);

            const formatSelectModal = document.createElement('select');
            formatSelectModal.id = 'mp3-default-format';
            formatSelectModal.style.cssText = 'width: 100%; padding: 8px; background: #0a0a0a; color: white; border: 1px solid #444; border-radius: 8px; margin-bottom: 8px;';
            FORMAT_OPTIONS.forEach(f => {
                const opt = document.createElement('option');
                opt.value = f.value;
                opt.textContent = f.label;
                if (userConfig.defaultFormat === f.value) opt.selected = true;
                formatSelectModal.appendChild(opt);
            });
            modal.appendChild(formatSelectModal);

            const bitrateLabelModal = document.createElement('label');
            bitrateLabelModal.style.cssText = 'display: block; margin-bottom: 8px; font-weight: bold; font-size: 14px;';
            bitrateLabelModal.textContent = 'Calidad por defecto (bitrate):';
            modal.appendChild(bitrateLabelModal);

            const bitrateSelectModal = document.createElement('select');
            bitrateSelectModal.id = 'mp3-default-bitrate';
            bitrateSelectModal.style.cssText = 'width: 100%; padding: 8px; background: #0a0a0a; color: white; border: 1px solid #444; border-radius: 8px; margin-bottom: 8px;';
            BITRATE_OPTIONS.forEach(b => {
                const opt = document.createElement('option');
                opt.value = b.value;
                opt.textContent = b.label;
                if (userConfig.defaultBitrate === b.value) opt.selected = true;
                bitrateSelectModal.appendChild(opt);
            });
            modal.appendChild(bitrateSelectModal);

            const qualityNote = document.createElement('div');
            qualityNote.style.cssText = 'font-size: 11px; color: #aaa; margin-bottom: 24px;';
            qualityNote.textContent = 'Si la calidad seleccionada es mayor a la máxima del audio, se usará la mejor disponible.';
            modal.appendChild(qualityNote);

            const buttonDiv = document.createElement('div');
            buttonDiv.style.cssText = 'display: flex; gap: 12px;';
            const saveBtn = document.createElement('button');
            saveBtn.textContent = 'Guardar';
            saveBtn.style.cssText = 'flex: 1; padding: 10px; background: #0066ff; border: none; border-radius: 8px; color: white; font-weight: bold; cursor: pointer; font-size: 14px;';
            const cancelBtn = document.createElement('button');
            cancelBtn.textContent = 'Cancelar';
            cancelBtn.style.cssText = 'flex: 1; padding: 10px; background: #444; border: none; border-radius: 8px; color: white; font-weight: bold; cursor: pointer; font-size: 14px;';
            buttonDiv.appendChild(saveBtn);
            buttonDiv.appendChild(cancelBtn);
            modal.appendChild(buttonDiv);

            overlay.appendChild(modal);
            document.body.appendChild(overlay);

            function closeModal() { overlay.remove(); }
            closeSpan.addEventListener('click', closeModal);
            cancelBtn.addEventListener('click', closeModal);
            overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });

            saveBtn.addEventListener('click', async () => {
                const newPath = pathInput.value.trim();
                const newColor = colorInput.value;
                const newFormat = formatSelectModal.value;
                const newBitrate = bitrateSelectModal.value;
                const newConfig = {
                    downloadPath: newPath,
                    buttonColor: newColor,
                    defaultFormat: newFormat,
                    defaultBitrate: newBitrate
                };
                const ok = await saveConfigToServer(newConfig);
                if (ok) {
                    closeModal();
                    updateProgress('Configuración guardada', 100);
                    const formatSelect = document.getElementById('mp3-format');
                    if (formatSelect) formatSelect.value = newFormat;
                    const bitrateSelect = document.getElementById('mp3-bitrate');
                    if (bitrateSelect) bitrateSelect.value = newBitrate;
                    applyButtonColor();
                } else {
                    updateProgress('Error al guardar configuración', 0);
                    const errorMsg = document.createElement('div');
                    errorMsg.textContent = 'Error al guardar. Revisa la consola.';
                    errorMsg.style.cssText = 'color:#ff6666; margin-top:12px; font-size:12px; text-align:center;';
                    modal.appendChild(errorMsg);
                    setTimeout(() => errorMsg.remove(), 3000);
                }
            });
        } catch (error) {
            console.error('Error en showConfigModal:', error);
            updateProgress('Error al abrir configuración: ' + error.message, 0);
        }
    }

    // --------------------------------------------------------------
    // Funciones de captcha y descarga
    // --------------------------------------------------------------
    async function handleCaptchaClick() {
        const box = document.getElementById('mp3-captcha-box');
        const check = document.getElementById('mp3-captcha-check');
        if (box) box.style.pointerEvents = 'none';
        if (check) {
            check.style.backgroundColor = userConfig.buttonColor;
            check.style.borderColor = userConfig.buttonColor;
            check.textContent = '✓';
        }
        updateProgress('Obteniendo cookies del navegador...', 30);
        try {
            const cookies = await getYouTubeCookies();
            const netscape = cookiesToNetscapeFormat(cookies);
            if (!netscape) throw new Error('Error al convertir cookies');
            updateProgress('Enviando cookies al servidor...', 50);
            const ok = await sendCookies(netscape);
            if (!ok) throw new Error('El servidor rechazó las cookies');
            showPanel(null);
            await runDownload();
        } catch (err) {
            console.error(err);
            updateProgress('Error: ' + err.message + '. Usa el método manual.', 0);
            showPanel('manual');
        } finally {
            if (box) box.style.pointerEvents = 'auto';
        }
    }

    async function saveManualAndDownload() {
        const ta = document.getElementById('mp3-cookie-input');
        const content = ta ? ta.value.trim() : '';
        if (!content || content.indexOf('# Netscape') === -1) {
            updateProgress('Pega un archivo cookies.txt en formato Netscape', 0);
            return;
        }
        showPanel(null);
        updateProgress('Enviando cookies manuales...', 30);
        const ok = await sendCookies(content);
        if (ok) await runDownload();
        else updateProgress('Error del servidor', 0);
    }

    async function runDownload() {
        const videoId = new URLSearchParams(location.search).get('v');
        if (!videoId) { updateProgress('No hay video activo', 0); return; }
        const format = document.getElementById('mp3-format')?.value || userConfig.defaultFormat || 'best';
        const bitrate = document.getElementById('mp3-bitrate')?.value || userConfig.defaultBitrate || 'best';
        const videoUrl = 'https://www.youtube.com/watch?v=' + videoId;
        hideOpenButtons();
        updateProgress('Solicitando descarga...', 0);
        try {
            const clip = readClipSelection('mp3');
            if (clip) {
                const ping = await (await fetch(SERVER + '/ping', { signal: AbortSignal.timeout(3000) })).json();
                if (ping.clipApi !== 1) throw new Error('Actualiza y reinicia el servidor para descargar recortes.');
            }
            const res = await fetch(SERVER + '/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ videoUrl, format: 'mp3', audioFormat: format, bitrate, type: 'mp3', clip })
            });
            if (!res.ok) { const data = await res.json(); throw new Error(data.error || 'HTTP ' + res.status); }
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop();
                for (const line of lines) {
                    if (!line.startsWith('data:')) continue;
                    try {
                        const data = JSON.parse(line.slice(5).trim());
                        if (data.status === 'progress') {
                            const label = data.stage === 'postproceso' ? 'Procesando' : 'Descargando';
                            updateProgress(`${label} ${data.percent}%`, data.percent);
                        } else if (data.status === 'info') {
                            updateProgress(data.message, currentPercent);
                        } else if (data.status === 'done') {
                            updateProgress(`${data.title} guardado`, 100);
                            showOpenButtons(data.path || '');
                        } else if (data.status === 'error') {
                            if (data.hint === 'NEED_MANUAL') {
                                updateProgress('Se requieren cookies. Confirma que no eres un robot.', 0);
                                showPanel('captcha');
                                return;
                            } else updateProgress('Error: ' + data.message, 0);
                        }
                    } catch(e) {}
                }
            }
        } catch (err) {
            updateProgress('Error: ' + err.message, 0);
        }
    }

    // --------------------------------------------------------------
    // Inicialización y botón en YouTube
    // --------------------------------------------------------------
    async function downloadMP3() {
        console.log('Botón MP3 clickeado');
        createProgressPanel();
        refreshClipVideo('mp3');
        showProgress();
        updateProgress('Conectando con servidor...', 5);
        try {
            const ping = await fetch(SERVER + '/ping', { signal: AbortSignal.timeout(2000) });
            if (!ping.ok) throw new Error();
            updateProgress('Servidor listo. Selecciona formato y calidad y pulsa Descargar audio.', 10);
        } catch (e) {
            updateProgress('Servidor MP3 no activo. Inicia el servidor en tu PC.', 0);
        }
    }

    function addButton() {
        const existing = document.getElementById('mp3-pro-btn');
        if (existing || !isDownloadPage()) { mountDownloadButton(existing); return; }
        const btn = document.createElement('button');
        btn.id = 'mp3-pro-btn';
        btn.textContent = 'AUDIO';
        btn.style.cssText = `
            margin-left: 8px;
            padding: 8px 16px;
            background: ${userConfig.buttonColor};
            border: none;
            border-radius: 18px;
            color: white;
            font-family: Arial, sans-serif;
            font-weight: bold;
            font-size: 13px;
            cursor: pointer;
            transition: background 0.2s;
        `;
        btn.addEventListener('mouseenter', () => {
            btn.style.backgroundColor = adjustBrightness(userConfig.buttonColor, 30);
        });
        btn.addEventListener('mouseleave', () => {
            btn.style.backgroundColor = userConfig.buttonColor;
        });
        btn.addEventListener('click', downloadMP3);
        mountDownloadButton(btn);
        console.log('Botón MP3 PRO añadido');
    }

    function init() {
        // Los botones no dependen de la conexión con el servidor.
        addButton();
        watchDownloadLayout(addButton);
        setInterval(addButton, 2000);
        document.addEventListener('yt-navigate-finish', addButton);
        document.addEventListener('yt-page-data-updated', addButton);
        fetchConfig().catch(error => console.warn('No se pudo cargar la configuración:', error));
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
