'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createDOM } = require('./toolbar-dom');
const { parseClipTime, normalizeClip, clipArgs, clipTitle } = require('../clip');

test('recorte: tiempos válidos, rangos inválidos y argumentos sin interpolar comandos', () => {
    assert.equal(parseClipTime('1:02:03.125'), 3723.125);
    assert.equal(parseClipTime('01:30'), 90);
    assert.equal(parseClipTime('2,5'), 2.5);
    for (const text of ['', '-1', '00:99', '1:61:00', '1;cmd.exe', 'Infinity']) assert.throws(() => parseClipTime(text));
    for (const clip of [{ start: 5, end: 4 }, { start: 0, end: 0 }, { start: -1, end: 5 }, { start: 0, end: Infinity }, { start: '1', end: 5 }]) assert.throws(() => normalizeClip(clip));
    assert.deepEqual(clipArgs(null), []);
    assert.deepEqual(clipArgs({ start: 2, end: 7.5 }), ['--download-sections', '*2-7.5', '--force-keyframes-at-cuts']);
    assert.equal(clipTitle('Título', { start: 2, end: 7.5 }), 'Título [Recorte 00-00-02 a 00-00-07.500]');
});

for (const type of ['mp3', 'mp4']) test(type + ': descarga el rango elegido y rechaza tiempos inválidos o un servidor antiguo', async () => {
    const dom = createDOM(), calls = [];
    const player = dom.document.body.appendChild(new dom.Element('video')); player.duration = 90; player.currentTime = 12.5;
    dom.selectors.set('video', [player]);
    let clipApi = 1;
    const context = {
        ...dom, ReadableStream, Response, TextEncoder, TextDecoder, DOMException, URLSearchParams, AbortSignal, Event,
        console: { log() {}, warn() {}, error() {} }, window: { ytInitialPlayerResponse: { streamingData: { formats: [{ height: 144 }] } } },
        location: { hostname: 'www.youtube.com', pathname: '/watch', search: '?v=0e3GPea1Tyg' },
        localStorage: { setItem() {}, getItem() { return null; } }, setInterval() {}, setTimeout() {},
        GM_xmlhttpRequest(request) {
            calls.push(request);
            if (request.url.includes('/config')) return { abort() {} };
            const responseText = request.url.endsWith('/ping') ? JSON.stringify({ clipApi }) : 'data: {"status":"done","title":"Recorte.mp3","path":"C:/Downloads/Recorte.mp3"}\n\n';
            queueMicrotask(() => request.onload({ status: 200, responseText })); return { abort() {} };
        }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'YouTube-' + (type === 'mp3' ? 'MP3' : 'MP4') + '-PRO.user.js'), 'utf8'), context);
    const get = id => dom.document.getElementById(type + '-' + id);
    await get('pro-btn').click();
    get('clip-enabled').checked = true; get('clip-enabled').dispatchEvent(new Event('change'));
    assert.equal(get('clip').children[1].hidden, false);
    const currentStart = dom.walk(get('clip'), node => node.textContent === 'Inicio en posición actual'); await currentStart.click();
    assert.equal(get('clip-start').value, '00:00:12.500');
    get('clip-start').value = '0:05'; get('clip-end').value = '00:10'; await get('dl-btn').click();
    const downloads = () => calls.filter(call => call.url.endsWith('/download'));
    assert.deepEqual(JSON.parse(downloads()[0].data).clip, { start: 5, end: 10 });
    assert.equal(get('status').textContent, 'Recorte.mp3 guardado');
    assert.equal(dom.walk(get('panel'), node => node.textContent === 'Abrir archivo').textContent, 'Abrir archivo');
    get('clip-end').value = '00:01'; await get('dl-btn').click(); assert.equal(downloads().length, 1);
    assert.match(get('status').textContent, /final del recorte/);
    get('clip-end').value = '02:00'; await get('dl-btn').click(); assert.equal(downloads().length, 1);
    assert.match(get('status').textContent, /duración del video/);
    get('clip-end').value = '00:10'; clipApi = null; await get('dl-btn').click(); assert.equal(downloads().length, 1);
    assert.match(get('status').textContent, /Actualiza y reinicia/);
    context.location.search = '?v=jNQXAC9IVRw'; await get('pro-btn').click(); assert.equal(get('clip-enabled').checked, false);
    await get('dl-btn').click(); assert.equal(JSON.parse(downloads()[1].data).clip, null);
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'YouTube-' + type.toUpperCase() + '-PRO.user.js'), 'utf8'), /�/);
});
