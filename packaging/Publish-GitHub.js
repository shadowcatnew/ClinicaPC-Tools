'use strict';
// Las credenciales se obtienen del entorno de CI o de Git; nunca se escriben al paquete ni se imprimen.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Readable } = require('node:stream');
const { hashFile } = require('../update-io');
const root = path.resolve(__dirname, '..');
const repository = JSON.parse(fs.readFileSync(path.join(root, 'update-source.json'))).repository;
const version = JSON.parse(fs.readFileSync(path.join(root, 'release.json'))).version;
function authorization() {
    if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
    const credential = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\nusername=' + repository.split('/')[0] + '\n\n', encoding: 'utf8', windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });
    const token = credential.split(/\r?\n/).find(line => line.startsWith('password='))?.slice(9);
    if (!token) throw new Error('No hay una sesión de GitHub para publicar.');
    return token;
}
(async () => {
    const token = authorization(), base = 'https://api.github.com/repos/' + repository;
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'ClinicaPC-Tools-Publisher', 'X-GitHub-Api-Version': '2022-11-28' };
    const api = async (url, options = {}) => {
        const response = await fetch(url, { ...options, headers: { ...headers, ...options.headers } });
        const body = await response.json();
        if (!response.ok) throw new Error('GitHub ' + response.status + ': ' + body.message);
        return body;
    };
    const files = ['ClinicaPC-Tools-Setup.exe', 'ClinicaPC-Tools-Paquete.zip', 'SHA256SUMS.txt'];
    const scripts = ['ClinicaPC-YouTube.user.js', 'YouTube-MP3-PRO.user.js', 'YouTube-MP4-PRO.user.js', 'YouTube-Subtitulos-PRO.user.js', 'runtime-versions.json'];
    const checksums = fs.readFileSync(path.join(root, 'dist/SHA256SUMS.txt'), 'utf8');
    for (const file of files.slice(0, 2)) if (!checksums.toLowerCase().includes(await hashFile(path.join(root, 'dist', file)))) throw new Error('Integridad local incorrecta: ' + file);
    const tag = 'v' + version;
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
    let release;
    const existing = await fetch(base + '/releases/tags/' + tag, { headers });
    if (existing.ok) { release = await existing.json(); if (!release.draft) throw new Error('Esa versión ya está publicada; incrementa release.json.'); }
    else if (existing.status !== 404) throw new Error('No se pudo consultar la publicación: ' + existing.status);
    else release = await api(base + '/releases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tag_name: tag, target_commitish: head, name: 'ClinicaPC-Tools ' + version,
        body: 'Instalador para Windows 10/11 x64. Incluye servidor silencioso, AUDIO, VIDEO, subtítulos y actualizaciones automáticas. Descarga ClinicaPC-Tools-Setup.exe. Fuentes, versiones y hashes incluidos en el paquete.', draft: true, prerelease: false }) });
    const assets = [...files.map(file => ({ file: path.join(root, 'dist', file), name: file })), ...scripts.map(file => ({ file: path.join(root, file), name: file }))];
    for (const asset of assets) {
        const size = fs.statSync(asset.file).size;
        const previous = release.assets?.find(item => item.name === asset.name);
        if (previous) {
            if (previous.size === size && previous.digest === 'sha256:' + await hashFile(asset.file)) { console.log('Ya verificado en el borrador: ' + asset.name); continue; }
            throw new Error('El borrador contiene otra copia de ' + asset.name + '; revísalo antes de reintentar.');
        }
        const response = await fetch(release.upload_url.replace(/\{.*$/, '') + '?name=' + encodeURIComponent(asset.name), { method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) }, body: Readable.toWeb(fs.createReadStream(asset.file)), duplex: 'half', signal: AbortSignal.timeout(1800000) });
        const uploaded = await response.json();
        if (!response.ok || uploaded.size !== size) throw new Error('No se pudo subir ' + asset.name + ': ' + (uploaded.message || response.status));
        if (!uploaded.digest || uploaded.digest.toLowerCase() !== 'sha256:' + await hashFile(asset.file)) throw new Error('GitHub no confirmó el SHA-256 de ' + asset.name);
        console.log('Verificado en GitHub: ' + asset.name);
    }
    const published = await api(base + '/releases/' + release.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft: false, make_latest: 'true' }) });
    console.log('Publicado: ' + published.html_url);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
