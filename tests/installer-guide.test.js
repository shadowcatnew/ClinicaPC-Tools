'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const CURRENT_VERSION = require('../release.json').version;

function guide(browser = null, suiteVersion = null) {
    const elements = new Map();
    const element = id => {
        if (!elements.has(id)) elements.set(id, { textContent: '', style: {}, dataset: {}, addEventListener(event, callback) { this[event] = callback; } });
        return elements.get(id);
    };
    const actions = ['choose', 'guide', 'extension', 'permissions', 'install', 'youtube'].map(action => {
        const button = element('action-' + action);
        button.dataset.action = action;
        button.disabled = !['choose', 'guide'].includes(action);
        return button;
    });
    const requests = [], intervals = [];
    const context = {
        AbortSignal, console,
        document: { getElementById: element, querySelectorAll: () => actions, documentElement: { getAttribute: () => suiteVersion } },
        location: { reload() {} }, setInterval(callback) { intervals.push(callback); },
        async fetch(url, options = {}) {
            requests.push({ url, options });
            return { ok: true, async json() {
                if (url === '/ping') return { app: 'ClinicaPC-Tools', version: CURRENT_VERSION };
                if (options.method === 'POST') return { ok: true };
                return { configured: !!browser, browser };
            } };
        }
    };
    const html = fs.readFileSync(path.join(__dirname, '..', 'instalar.html'), 'utf8');
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
    return { element, requests, update(browserChoice) { browser = browserChoice; intervals[0](); } };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('la guía exige elegir navegador y actualiza la elección al volver del selector', async () => {
    const page = guide(); await flush();
    assert.equal(page.element('action-extension').disabled, true);
    assert.equal(page.element('action-choose').disabled, false);
    await page.element('action-choose').click();
    assert.deepEqual(JSON.parse(page.requests.find(call => call.options.method === 'POST').options.body), { action: 'choose' });
    page.update({ id: 'opera', name: 'Opera' }); await flush();
    assert.equal(page.element('action-extension').disabled, false);
    assert.equal(page.element('browser-status').textContent, 'Navegador elegido: Opera');
    assert.match(page.element('permission-help').textContent, /opera:\/\/extensions\//);
    await page.element('action-install').click();
    assert.match(page.element('action-message').textContent, /abrir Opera/);
    assert.doesNotMatch(page.element('action-message').textContent, /Chrome/);
});

test('la guía adapta los permisos a Firefox y vuelve a pedir selección si falta el navegador', async () => {
    const page = guide({ id: 'firefox', name: 'Mozilla Firefox' }); await flush();
    assert.match(page.element('permission-help').textContent, /about:addons/);
    page.update(null); await flush();
    assert.equal(page.element('action-install').disabled, true);
    assert.match(page.element('browser-status').textContent, /Elige el navegador/);
});

test('la guía distingue un complemento sin ejecutar, uno antiguo y la versión actual', async () => {
    for (const [version, expected] of [[null, /No se detecta.*ejecutándose/], ['8.6', /Complemento antiguo.*Actualizar/], [CURRENT_VERSION, /Complemento ejecutándose/]]) {
        const page = guide({ id: 'opera', name: 'Opera' }, version); await flush();
        assert.match(page.element('suite-status').textContent, expected);
    }
});
