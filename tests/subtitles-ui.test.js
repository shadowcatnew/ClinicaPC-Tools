'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDOM } = require('./toolbar-dom');

// Superficie DOM mínima para ejecutar el userscript completo y sus eventos.
function browser(subtitles, apiVersion = 2) {
    const { document, Element, getComputedStyle, selectors } = createDOM();
    const body = document.body, target = new Element('div');
    body.appendChild(target);
    selectors.set('ytd-watch-metadata #top-row', [target]);
    const walk = (node, predicate) => predicate(node) ? node : node.children.map(child => walk(child, predicate)).find(Boolean);
    const calls = [];
    const config = { downloadPath: 'C:/Downloads', buttonColor: '#2c2c2c', defaultLanguage: 'es', defaultFormat: 'srt' };
    const context = {
        location: { search: '?v=jNQXAC9IVRw' }, URLSearchParams, console,
        document, getComputedStyle,
        setInterval() {},
        GM_xmlhttpRequest(request) {
            calls.push(request);
            const route = new URL(request.url).pathname;
            if (route === '/config' && request.method === 'POST') Object.assign(config, JSON.parse(request.data));
            const data = route === '/config' ? (request.method === 'POST' ? { ok: true, config } : config) : route === '/subtitles/list' ? { subtitles, subtitlesApi: apiVersion } :
                { ok: true, path: 'C:/Downloads/video.es.srt' };
            queueMicrotask(() => request.onload({ status: 200, responseText: JSON.stringify(data) }));
        }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'YouTube-Subtitulos-PRO.user.js'), 'utf8'), context);
    const get = id => context.document.getElementById(id);
    const find = predicate => walk(body, predicate);
    return { get, find, calls, button: get('subtitles-pro-btn') };
}

test('botón amarillo en mayúsculas y manuales reales sin falso aviso de automáticos', async () => {
    const page = browser([
        { language_code: 'es', language_name: 'Español', automatic: false, formats: ['vtt'] },
        { language_code: 'en', language_name: 'Inglés', automatic: true, formats: ['vtt'] }
    ]);
    assert.equal(page.button.textContent, 'SUBTÍTULOS');
    assert.equal(page.button.style.backgroundColor, '#ffd400');
    await page.button.click();
    const notice = page.get('cpc-sub-notice').textContent;
    assert.match(notice, /subtítulos manuales disponibles/);
    assert.match(notice, /no ofrece un archivo \.srt.*generará un archivo SRT/);
    assert.doesNotMatch(notice, /No hay subtítulos manuales/);
    const download = page.find(node => node.tag === 'button' && node.textContent === 'Descargar subtítulos');
    assert.equal(download.disabled, false);
    await download.click();
    const body = JSON.parse(page.calls.find(call => call.url.endsWith('/subtitles/download')).data);
    assert.deepEqual(body, { videoId: 'jNQXAC9IVRw', lang: 'es', automatic: false, format: 'srt', removeNumbers: false, removeTimestamps: false, plainText: false });
});

test('la tuerca abre ajustes independientes y guarda las tres opciones de texto', async () => {
    const page = browser([{ language_code: 'es', language_name: 'Español', automatic: false, formats: ['srt'] }]);
    await page.button.click();
    assert.equal(page.find(node => node.tag === 'details'), undefined);
    await page.find(node => node['aria-label'] === 'Ajustes de subtítulos' && node.tag === 'button').click();
    assert.ok(page.get('cpc-sub-settings'));
    const plain = page.get('cpc-sub-plainText');
    plain.checked = true;
    plain.events.change();
    assert.equal(page.get('cpc-sub-removeNumbers').checked, true);
    assert.equal(page.get('cpc-sub-removeTimestamps').disabled, true);
    await page.find(node => node.tag === 'button' && node.textContent === 'Guardar ajustes').click();
    assert.equal(page.get('cpc-sub-settings'), undefined);
    const body = JSON.parse(page.calls.find(call => call.url.endsWith('/config') && call.method === 'POST').data);
    assert.equal(body.type, 'subtitles');
    assert.equal(body.plainText, true);
    assert.equal(body.removeNumbers, true);
    assert.equal(body.removeTimestamps, true);
    assert.match(page.get('cpc-sub-notice').textContent, /TXT con el texto continuo/);
    await page.find(node => node.tag === 'button' && node.textContent === 'Descargar subtítulos').click();
    const download = JSON.parse(page.calls.find(call => call.url.endsWith('/subtitles/download')).data);
    assert.equal(download.plainText, true);
});

test('ofrece idioma automático, explica generación SRT y solicita la pista automática', async () => {
    const page = browser([{ language_code: 'es', language_name: 'Español', automatic: true, formats: ['vtt'] }]);
    await page.button.click();
    assert.match(page.get('cpc-sub-notice').textContent, /No hay subtítulos manuales en Español/);
    assert.match(page.get('cpc-sub-notice').textContent, /automáticos.*generará un archivo SRT/);
    assert.match(page.get('cpc-sub-notice').textContent, /alrededor de un minuto/);
    await page.find(node => node.tag === 'button' && node.textContent === 'Descargar subtítulos').click();
    assert.equal(JSON.parse(page.calls.find(call => call.url.endsWith('/subtitles/download')).data).automatic, true);
});

test('al cambiar el idioma y formato actualiza el aviso; una pista SRT evita aviso de conversión', async () => {
    const page = browser([
        { language_code: 'es', language_name: 'Español', automatic: false, formats: ['srt', 'vtt'] },
        { language_code: 'de', language_name: 'Alemán', automatic: true, formats: ['vtt'] }
    ]);
    await page.button.click();
    assert.doesNotMatch(page.get('cpc-sub-notice').textContent, /no ofrece un archivo/);
    const select = page.find(node => node.tag === 'select');
    select.value = JSON.stringify(['de', true]);
    select.events.change();
    assert.match(page.get('cpc-sub-notice').textContent, /No hay subtítulos manuales en Alemán/);
    const formats = page.find(node => node.tag === 'select' && node.options[0]?.value === 'srt');
    formats.value = 'vtt'; formats.events.change();
    assert.match(page.get('cpc-sub-notice').textContent, /guardará un archivo VTT/);
});

test('un servidor antiguo muestra instrucciones de actualización, no ausencia de subtítulos', async () => {
    const page = browser([], undefined);
    // La API antigua no anunciaba su versión.
    const legacy = browser([], 1);
    await legacy.button.click();
    assert.match(legacy.find(node => node.role === 'status').textContent, /servidor de subtítulos es antiguo/);
    assert.equal(legacy.find(node => node.tag === 'button' && node.textContent === 'Descargar subtítulos').disabled, true);
    await page.button.click();
    assert.match(page.find(node => node.role === 'status').textContent, /No se detectaron pistas/);
});
