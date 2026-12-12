'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('los scripts comparten el dock, respetan el orden de apertura y compactan los paneles al cerrar', () => {
    class Element {
        constructor() { this.children = []; this.style = {}; this.attributes = {}; }
        appendChild(child) { this.children.push(child); return child; }
        setAttribute(name, value) { this.attributes[name] = value; }
        getAttribute(name) { return this.attributes[name] ?? null; }
    }
    const body = new Element();
    const find = (node, id) => node.id === id ? node : node.children.map(child => find(child, id)).find(Boolean);
    const document = { body, createElement: () => new Element(), getElementById: id => find(body, id) };
    const source = fs.readFileSync(path.join(__dirname, '..', 'packaging', 'panel-dock-snippet.js'), 'utf8');
    const worlds = Array.from({ length: 3 }, () => {
        const context = vm.createContext({ document });
        vm.runInContext(source, context);
        return context;
    });
    const panels = worlds.map(world => { const panel = new Element(); panel.style.display = 'none'; world.mountDownloadPanel(panel); return panel; });
    const dock = document.getElementById('cpc-download-dock');
    assert.equal(body.children.length, 1);
    assert.equal(dock.children.length, 3);
    assert.match(dock.style.cssText, /row-reverse wrap-reverse/);
    worlds[1].showDownloadPanel(panels[1]);
    worlds[0].showDownloadPanel(panels[0]);
    worlds[2].showDownloadPanel(panels[2]);
    const visible = () => dock.children.filter(panel => !panel.hidden && panel.style.display !== 'none').sort((a, b) => Number(a.style.order) - Number(b.style.order));
    assert.deepEqual(visible(), [panels[1], panels[0], panels[2]]);
    worlds[1].hideDownloadPanel(panels[1]);
    assert.deepEqual(visible(), [panels[0], panels[2]]);
    worlds[1].showDownloadPanel(panels[1]);
    assert.deepEqual(visible(), [panels[0], panels[2], panels[1]]);
    const order = panels[0].style.order;
    worlds[0].showDownloadPanel(panels[0]);
    assert.equal(panels[0].style.order, order);
});
