'use strict';
// DOM de prueba con visibilidad y movimiento de nodos para los diseños de YouTube.
function createDOM() {
    class Style {
        set cssText(value) {
            for (const key of Object.keys(this)) delete this[key];
            this._cssText = value;
            for (const declaration of value.split(';')) {
                const colon = declaration.indexOf(':');
                if (colon < 0) continue;
                this.setProperty(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
            }
        }
        get cssText() { return this._cssText || ''; }
        setProperty(key, value) { this[key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value; }
    }
    class Element {
        constructor(tag) { this.tag = tag; this.children = []; this.style = new Style(); this.events = {}; this.attributes = {}; this.textContent = ''; }
        appendChild(child) { if (child.parent) child.remove(); this.children.push(child); child.parent = this; return child; }
        insertBefore(child, reference) {
            if (child === reference) return child;
            if (child.parent) child.remove();
            const index = reference ? this.children.indexOf(reference) : this.children.length;
            this.children.splice(index, 0, child); child.parent = this; return child;
        }
        remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
        replaceChildren() { for (const child of [...this.children]) child.remove(); }
        get parentNode() { return this.parent || null; }
        get parentElement() { return this.parentNode; }
        get nextSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1] || null; }
        get previousElementSibling() { return this.parent?.children[this.parent.children.indexOf(this) - 1] || null; }
        get isConnected() { return this === document.documentElement || !!this.parent?.isConnected; }
        setAttribute(name, value) { this.attributes[name] = value; this[name] = value; }
        getAttribute(name) { return this.attributes[name] ?? null; }
        addEventListener(name, handler) { this.events[name] = handler; }
        dispatchEvent(event) { this.events[event.type]?.(event); }
        querySelector(selector) { const match = selector.match(/^option\[value="(.*)"\]$/); return match ? this.options.find(option => option.value === match[1]) || null : null; }
        get selectedOptions() { return this.options.filter(option => option.selected); }
        async click() { if (!this.disabled && this.events.click) await this.events.click(); }
        closest(selector) {
            for (let node = this; node; node = node.parentElement) {
                if (selector.startsWith('#') ? node.id === selector.slice(1) : node.hidden || node.attributes['aria-hidden'] === 'true') return node;
            }
            return null;
        }
        getClientRects() { return this.isConnected && !this.closest('[hidden]') ? [this.getBoundingClientRect()] : []; }
        getBoundingClientRect() { return this.bounds || { left: 0, top: 0, right: 900, bottom: 60, width: 900, height: 60 }; }
        get options() { return this.children.filter(child => child.tag === 'option'); }
        get value() { return this.tag === 'select' ? (this.options.find(option => option.selected) || this.options[0])?.value || '' : this._value || ''; }
        set value(value) { if (this.tag === 'select') for (const option of this.options) option.selected = option.value === value; else this._value = value; }
    }
    const walk = (node, predicate) => predicate(node) ? node : node.children.map(child => walk(child, predicate)).find(Boolean);
    const selectors = new Map(), events = {}, listeners = {};
    const document = {
        readyState: 'complete', createElement: tag => new Element(tag),
        getElementById: id => walk(document.documentElement, node => node.id === id),
        querySelectorAll: selector => selectors.get(selector) || [],
        querySelector: selector => document.querySelectorAll(selector)[0] || null,
        addEventListener(name, callback) {
            (listeners[name] ||= []).push(callback);
            events[name] = (...args) => { for (const handler of listeners[name]) handler(...args); };
        }, removeEventListener() {}
    };
    document.documentElement = new Element('html');
    document.head = document.documentElement.appendChild(new Element('head'));
    document.body = document.documentElement.appendChild(new Element('body'));
    const getComputedStyle = node => ({ display: node.style.display || 'block', visibility: node.style.visibility || 'visible', overflowX: node.style.overflowX || 'visible', overflowY: node.style.overflowY || 'visible' });
    return { document, Element, walk, selectors, events, getComputedStyle };
}
module.exports = { createDOM };
