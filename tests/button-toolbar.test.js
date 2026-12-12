'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createDOM } = require('./toolbar-dom');
const suite = fs.readFileSync(path.join(__dirname, '..', 'ClinicaPC-YouTube.user.js'), 'utf8');
function page() {
    const dom = createDOM(), intervals = [], timeouts = [], observers = [];
    const context = {
        ...dom, ReadableStream, Response, TextEncoder, DOMException, URLSearchParams, AbortSignal,
        console: { log() {}, warn() {}, error() {} },
        location: { hostname: 'www.youtube.com', pathname: '/watch', search: '?v=0e3GPea1Tyg' },
        localStorage: { setItem() {}, getItem() { return null; } },
        setInterval(fn) { intervals.push(fn); }, setTimeout(fn) { timeouts.push(fn); },
        MutationObserver: class { constructor(fn) { observers.push(fn); } observe() {} },
        GM_xmlhttpRequest() { return { abort() {} }; }
    };
    return { ...dom, context, intervals, timeouts, observers,
        start() { vm.runInNewContext(suite, context); },
        get(id) { return dom.document.getElementById(id); },
        anchor(selector, hidden = false) {
            const node = dom.document.body.appendChild(new dom.Element('div')); node.hidden = hidden;
            const values = dom.selectors.get(selector) || []; values.push(node); dom.selectors.set(selector, values);
            return node;
        } };
}
const ids = ['mp3-pro-btn', 'mp4-pro-btn', 'subtitles-pro-btn'];
function checkButtons(p) {
    const toolbar = p.get('cpc-download-buttons'); assert.ok(toolbar);
    assert.deepEqual(toolbar.children.filter(child => ids.includes(child.id)).map(child => child.id), ids);
    for (const id of ids) { assert.ok(p.get(id).isConnected); assert.equal(p.get(id).style.display, 'inline-flex'); }
    return toolbar;
}
test('diseño moderno: ignora información oculta y muestra los tres botones bajo la fila visible', () => {
    const p = page(); p.anchor('ytd-watch-metadata #top-row', true);
    const visible = p.anchor('ytd-watch-metadata #top-row'); p.start();
    const toolbar = checkButtons(p);
    assert.equal(toolbar.previousElementSibling, visible);
    assert.equal(toolbar.getAttribute('data-cpc-placement'), 'metadata');
});
test('diseño anterior: ignora acciones ocultas y comparte una barra entre los tres módulos', () => {
    const p = page(); p.anchor('#top-level-buttons-computed', true);
    const actions = p.anchor('#top-level-buttons-computed'); p.start();
    assert.equal(checkButtons(p).parentNode, actions);
});
test('un diseño desconocido o una barra recortada conserva los tres botones flotantes', () => {
    for (const clipped of [false, true]) {
        const p = page();
        if (clipped) {
            const actions = p.anchor('#actions'); actions.style.overflowX = 'hidden';
            actions.bounds = { left: 0, top: 0, right: 180, bottom: 60 };
        }
        p.start(); const toolbar = checkButtons(p);
        assert.equal(toolbar.parentNode, p.document.body);
        assert.equal(toolbar.getAttribute('data-cpc-placement'), 'floating');
    }
});
test('carga tardía y navegación: reubica la barra, recupera botones y se retira fuera del video', () => {
    const p = page(); p.start(); checkButtons(p);
    const anchor = p.anchor('ytd-watch-metadata #top-row');
    p.events['yt-navigate-finish']();
    assert.equal(checkButtons(p).previousElementSibling, anchor);
    p.get('cpc-download-buttons').remove(); p.events['yt-page-data-updated'](); checkButtons(p);
    p.context.location.pathname = '/'; p.context.location.search = ''; p.events['yt-navigate-finish']();
    assert.equal(p.get('cpc-download-buttons'), undefined);
    p.context.location.pathname = '/watch'; p.context.location.search = '?v=jNQXAC9IVRw'; p.events['yt-navigate-finish'](); checkButtons(p);
});
test('el observador ignora sus propios movimientos y oculta la alternativa en pantalla completa', () => {
    const p = page(); p.start(); const toolbar = checkButtons(p), before = p.timeouts.length;
    const mutation = { target: p.document.body, addedNodes: [toolbar], removedNodes: [] };
    for (const observer of p.observers) observer([mutation]);
    assert.equal(p.timeouts.length, before);
    p.document.fullscreenElement = p.document.body; p.events.fullscreenchange();
    assert.equal(toolbar.style.display, 'none');
    p.document.fullscreenElement = null; p.events.fullscreenchange();
    assert.equal(toolbar.style.display, 'flex');
});
test('un error al iniciar AUDIO no impide iniciar VIDEO y SUBTÍTULOS', () => {
    const p = page();
    p.context.console.log = message => { if (message.startsWith('MP3 PRO')) throw new Error('Fallo simulado de AUDIO'); };
    p.start(); assert.ok(p.get('mp4-pro-btn')); assert.ok(p.get('subtitles-pro-btn'));
});
test('la X oculta el widget hasta recargar, sin reaparecer por el temporizador ni al cambiar de video', async () => {
    const p = page(); p.start(); checkButtons(p);
    await p.get('cpc-hide-download-buttons').click();
    p.events['yt-navigate-finish'](); p.events['yt-page-data-updated'](); p.intervals[0]();
    assert.equal(p.get('cpc-download-buttons'), undefined);
    const reload = page(); reload.start(); checkButtons(reload);
});
