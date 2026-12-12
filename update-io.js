'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execute = promisify(execFile);
const TRUSTED = new Set(['api.github.com', 'github.com', 'nodejs.org', 'www.gyan.dev', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
function safeURL(value) {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || !TRUSTED.has(url.hostname)) throw new Error('La actualización requiere un origen HTTPS oficial.');
    return url;
}
function hashFile(file) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        fs.createReadStream(file).on('error', reject).on('data', data => hash.update(data)).on('end', () => resolve(hash.digest('hex')));
    });
}
class UpdateIO {
    constructor(root) { this.root = root; }
    async response(url, optional = false, redirects = 0, timeout = 20000) {
        if (redirects > 6) throw new Error('Demasiadas redirecciones de actualización.');
        const response = await fetch(safeURL(url), { redirect: 'manual', signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'ClinicaPC-Tools-Updater', 'Accept': 'application/vnd.github+json' } });
        if ([301, 302, 303, 307, 308].includes(response.status)) { await response.body?.cancel(); return this.response(new URL(response.headers.get('location'), url).href, optional, redirects + 1, timeout); }
        if (optional && response.status === 404) return null;
        if (!response.ok) throw new Error('HTTP ' + response.status + ' al consultar ' + new URL(url).hostname);
        return response;
    }
    async text(url) { const response = await this.response(url); const text = await response.text(); if (text.length > 10 * 1024 * 1024) throw new Error('Metadatos demasiado grandes.'); return text; }
    async json(url, optional = false) { const response = await this.response(url, optional); if (!response) return null; const text = await response.text(); if (text.length > 10 * 1024 * 1024) throw new Error('Metadatos demasiado grandes.'); return JSON.parse(text); }
    async download(url, target, expectedHash) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const response = await this.response(url, false, 0, 1800000);
        let size = 0;
        async function* limited(stream) { for await (const chunk of stream) { size += chunk.length; if (size > 1024 * 1024 * 1024) throw new Error('Archivo de actualización demasiado grande.'); yield chunk; } }
        try {
            await pipeline(Readable.from(limited(response.body)), fs.createWriteStream(target));
            if ((await hashFile(target)).toLowerCase() !== expectedHash.toLowerCase()) throw new Error('SHA-256 incorrecto: descarga descartada.');
        } catch (error) { fs.rmSync(target, { force: true }); throw error; }
    }
    async extract(archive, destination, files) {
        const request = archive + '.extract.json';
        fs.writeFileSync(request, JSON.stringify({ archive, destination, files }));
        try { await execute(path.join(process.env.WINDIR, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(this.root, 'Extract-Update.ps1'), '-Request', request], { windowsHide: true, timeout: 180000 }); }
        finally { fs.rmSync(request, { force: true }); }
    }
    async probe(file, args) { return (await execute(file, args, { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 })).stdout.trim(); }
}
module.exports = { UpdateIO, hashFile, safeURL };
