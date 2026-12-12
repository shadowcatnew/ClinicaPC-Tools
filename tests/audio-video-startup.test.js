'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDOM } = require('./toolbar-dom');

function start(type, targetAvailable = true, sourceOverride) {
    const { document, Element, events, selectors, getComputedStyle } = createDOM();
    const body = document.body, target = new Element('div');
    body.appendChild(target);
    const registerTarget = () => selectors.set('ytd-watch-metadata #top-row', [target]);
    if (targetAvailable) registerTarget();
    const find = (node, id) => node.id === id ? node : node.children.map(child => find(child, id)).find(Boolean);
    const intervals = [], requests = [];
    const context = {
        ReadableStream, Response, TextEncoder, DOMException, URLSearchParams, AbortSignal,
        console: { log() {}, warn() {}, error() {} },
        location: { hostname: 'www.youtube.com', pathname: '/watch', search: '?v=0e3GPea1Tyg' },
        localStorage: { setItem() {}, getItem() { return null; } },
        document, getComputedStyle,
        setInterval(callback) { intervals.push(callback); }, setTimeout() {},
        // La configuración queda pendiente: reproduce el fallo sin depender de la red.
        GM_xmlhttpRequest(request) { requests.push(request); return { abort() {} }; }
    };
    vm.runInNewContext(sourceOverride || fs.readFileSync(path.join(__dirname, '..', 'YouTube-' + type + '-PRO.user.js'), 'utf8'), context);
    return { getButton: () => find(body, type.toLowerCase() + '-pro-btn'), get: id => find(body, id), intervals, events, requests,
        makeTargetAvailable() { registerTarget(); } };
}

test('una sola instalación del complemento crea AUDIO, VIDEO y SUBTÍTULOS sin esperar al servidor', () => {
    const { buildSuite } = require('../packaging/Build-Userscripts');
    const source = buildSuite();
    assert.equal((source.match(/\/\/ ==UserScript==/g) || []).length, 1);
    const page = start('MP3', true, source);
    assert.equal(page.get('mp3-pro-btn').textContent, 'AUDIO');
    assert.equal(page.get('mp4-pro-btn').textContent, 'VIDEO');
    assert.equal(page.get('subtitles-pro-btn').textContent, 'SUBTÍTULOS');
    assert.equal(page.get('mp3-pro-btn').parent, page.get('subtitles-pro-btn').parent);
});

test('el complemento único confirma su instalación en la guía sin ejecutar los paneles de YouTube', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'ClinicaPC-YouTube.user.js'), 'utf8');
    let installed;
    vm.runInNewContext(source, { location: { hostname: '127.0.0.1', pathname: '/instalar' }, document: {
        documentElement: { setAttribute(key, value) { installed = { key, value }; } }
    } });
    assert.deepEqual(installed, { key: 'data-clinicapc-suite', value: require('../release.json').version });
});

for (const type of ['MP3', 'MP4']) {
    test(type + ': el botón aparece aunque el servidor no responda a la configuración', () => {
        const page = start(type);
        assert.equal(page.requests.length, 1);
        assert.equal(page.getButton()?.textContent, type === 'MP3' ? 'AUDIO' : 'VIDEO');
        assert.ok(page.requests[0].url.includes('/config?type='));
    });
    test(type + ': recupera el botón tras navegar en YouTube sin esperar al servidor', () => {
        const page = start(type, false);
        assert.ok(page.getButton());
        assert.equal(page.get('cpc-download-buttons').getAttribute('data-cpc-placement'), 'floating');
        page.makeTargetAvailable();
        page.events['yt-navigate-finish']?.();
        assert.ok(page.getButton());
        assert.equal(page.get('cpc-download-buttons').getAttribute('data-cpc-placement'), 'metadata');
        page.getButton().remove();
        page.intervals[0]?.();
        assert.ok(page.getButton());
    });
}
