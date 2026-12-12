'use strict';
const VERSION = /^v?\d+(?:\.\d+){1,3}$/;
function version(value) {
    if (!VERSION.test(String(value))) throw new Error('Versión de actualización inválida.');
    return String(value).replace(/^v/, '');
}
function newer(candidate, installed) {
    const a = version(candidate).split('.').map(Number), b = version(installed).split('.').map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    return false;
}
function sha(value) {
    const hash = String(value).trim().replace(/^sha256:/, '');
    if (!/^[a-f\d]{64}$/i.test(hash)) throw new Error('No hay un SHA-256 válido para la descarga.');
    return hash.toLowerCase();
}
function checksum(text, filename) {
    for (const line of text.split(/\r?\n/)) {
        const match = line.match(/^([a-f\d]{64})\s+\*?(.+)$/i);
        if (match && match[2].trim() === filename) return sha(match[1]);
    }
    throw new Error('Falta el SHA-256 de ' + filename);
}
function githubAsset(release, name, repository) {
    if (release.draft || release.prerelease) throw new Error('La publicación no es estable.');
    const asset = release.assets.find(item => item.name === name);
    if (!asset) throw new Error('Falta el archivo oficial ' + name);
    const url = new URL(asset.browser_download_url);
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' || !url.pathname.startsWith('/' + repository + '/releases/download/')) throw new Error('Origen de descarga no permitido.');
    return asset;
}
async function githubRelease(io, repository, optional = false) {
    return io.json('https://api.github.com/repos/' + repository + '/releases/latest', optional);
}
async function catalog(io, repository) {
    const providers = {
        application: async () => {
            if (!/^[A-Za-z\d_.-]+\/[A-Za-z\d_.-]+$/.test(repository)) throw new Error('Repositorio de actualizaciones inválido.');
            const release = await githubRelease(io, repository, true);
            if (!release) return null;
            const asset = githubAsset(release, 'ClinicaPC-Tools-Paquete.zip', repository);
            let hash;
            if (asset.digest) hash = sha(asset.digest);
            else hash = checksum(await io.text(githubAsset(release, 'SHA256SUMS.txt', repository).browser_download_url), asset.name);
            return { id: 'application', name: 'Servidor y scripts', version: version(release.tag_name), url: asset.browser_download_url, sha256: hash, application: true };
        },
        node: async () => {
            const releases = (await io.json('https://nodejs.org/dist/index.json')).filter(item => item.lts && VERSION.test(item.version) && item.files.includes('win-x64-zip'));
            releases.sort((a, b) => newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0);
            if (!releases.length) throw new Error('No se encontró Node.js LTS para Windows x64.');
            const latest = releases[0], v = version(latest.version), file = 'node-v' + v + '-win-x64.zip', prefix = 'node-v' + v + '-win-x64/';
            const base = 'https://nodejs.org/dist/v' + v + '/';
            return { id: 'node', name: 'Node.js LTS', version: v, url: base + file, sha256: checksum(await io.text(base + 'SHASUMS256.txt'), file), files: [
                { entry: prefix + 'node.exe', path: 'node/node.exe' }, { entry: prefix + 'LICENSE', path: 'node/LICENSE' }, { entry: prefix + 'README.md', path: 'node/README.md' }] };
        },
        deno: async () => {
            const release = await githubRelease(io, 'denoland/deno');
            const asset = githubAsset(release, 'deno-x86_64-pc-windows-msvc.zip', 'denoland/deno');
            return { id: 'deno', name: 'Deno', version: version(release.tag_name), url: asset.browser_download_url, sha256: sha(asset.digest), files: [{ entry: 'deno.exe', path: 'deno.exe' }] };
        },
        ytdlp: async () => {
            const release = await githubRelease(io, 'yt-dlp/yt-dlp');
            const asset = githubAsset(release, 'yt-dlp.exe', 'yt-dlp/yt-dlp');
            const hash = asset.digest ? sha(asset.digest) : checksum(await io.text(githubAsset(release, 'SHA2-256SUMS', 'yt-dlp/yt-dlp').browser_download_url), asset.name);
            return { id: 'ytdlp', name: 'yt-dlp', version: version(release.tag_name), url: asset.browser_download_url, sha256: hash, direct: 'yt-dlp.exe' };
        },
        ffmpeg: async () => {
            const base = 'https://www.gyan.dev/ffmpeg/builds/';
            const v = version((await io.text(base + 'release-version')).trim());
            const prefix = 'ffmpeg-' + v + '-essentials_build/';
            return { id: 'ffmpeg', name: 'FFmpeg y FFprobe', version: v, url: base + 'packages/ffmpeg-' + v + '-essentials_build.zip', sha256: sha(await io.text(base + 'packages/ffmpeg-' + v + '-essentials_build.zip.sha256')), files: [
                { entry: prefix + 'bin/ffmpeg.exe', path: 'ffmpeg.exe' }, { entry: prefix + 'bin/ffprobe.exe', path: 'ffprobe.exe' },
                { entry: prefix + 'LICENSE', path: 'third-party/ffmpeg-LICENSE.txt' }, { entry: prefix + 'README.txt', path: 'third-party/ffmpeg-README.txt' }] };
        }
    };
    return providers;
}
module.exports = { catalog, checksum, newer, sha, version, githubAsset };
