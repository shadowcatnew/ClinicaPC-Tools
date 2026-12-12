/**
 * ClinicaPC-Tools — YouTube MP3/MP4/Subtitles Server v9.0
 * Puerto: 9876
 * MOV = MP4 renombrado, subtítulos independientes con configuración propia.
 */
const http   = require('http');
const { execFile, spawn } = require('child_process');
const path   = require('path');
const os     = require('os');
const fs     = require('fs');
const APP_VERSION = require('./release.json').version;
const { normalizeClip, clipArgs, clipTitle } = require('./clip');

const PORT        = Number(process.env.CLINICAPC_PORT || 9876);
const BASE        = __dirname;
const YTDLP       = path.join(BASE, 'yt-dlp.exe');
const NODE_DIR    = path.join(BASE, 'node');
const DEFAULT_OUT = path.join(os.homedir(), 'Downloads');
const COOKIES_DIR = process.env.CLINICAPC_DATA_DIR || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ClinicaPC-Tools', 'data');
const COOKIES_FILE = path.join(COOKIES_DIR, 'cookies.txt');
const CONFIG_FILE = path.join(COOKIES_DIR, 'config.json');

const DEFAULT_CONFIG = {
    mp4: {
        downloadPath: DEFAULT_OUT,
        buttonColor: '#0066ff',
        defaultQuality: '1080',
        defaultContainer: 'mp4'
    },
    mp3: {
        downloadPath: DEFAULT_OUT,
        buttonColor: '#8900c8',
        defaultFormat: 'best',
        defaultBitrate: 'best'
    },
    subtitles: {
        downloadPath: DEFAULT_OUT,
        buttonColor: '#ffd400',
        defaultLanguage: '',
        defaultFormat: 'srt',
        removeNumbers: false,
        removeTimestamps: false,
        plainText: false
    }
};

if (!fs.existsSync(COOKIES_DIR)) fs.mkdirSync(COOKIES_DIR, { recursive: true });
if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2));
}

let config;
try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); }
catch (_) { config = {}; }
for (const type of Object.keys(DEFAULT_CONFIG)) config[type] = { ...DEFAULT_CONFIG[type], ...config[type] };
if (!config.mp4) config.mp4 = DEFAULT_CONFIG.mp4;
if (!config.mp3) config.mp3 = DEFAULT_CONFIG.mp3;
if (!config.subtitles) config.subtitles = DEFAULT_CONFIG.subtitles;
if (!config.mp4.defaultContainer) config.mp4.defaultContainer = 'mp4';
if (!config.subtitles.defaultLanguage) config.subtitles.defaultLanguage = '';
if (!config.subtitles.defaultFormat) config.subtitles.defaultFormat = 'srt';
if (config.subtitles.buttonColor === '#2c2c2c') config.subtitles.buttonColor = '#ffd400';

let lastRefresh = 0;
const CACHE_TTL = 90 * 60 * 1000;

function getUniqueFilePath(filePath) {
    const ext = path.extname(filePath);
    const base = filePath.slice(0, -ext.length);
    let counter = 1;
    let newPath = filePath;
    while (fs.existsSync(newPath)) {
        newPath = `${base} (${counter})${ext}`;
        counter++;
    }
    return newPath;
}

function getEnv() {
    const env = Object.assign({}, process.env);
    env.PATH = BASE + path.delimiter + NODE_DIR + path.delimiter + (env.PATH || '');
    env.PYTHONUTF8 = '1';
    env.PYTHONIOENCODING = 'utf-8';
    return env;
}

function cors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

// Valida que la ruta esté dentro de alguna carpeta de descargas configurada
function resolveDownloadPath(target) {
    if (!target) return null;
    let p = path.normalize(path.isAbsolute(target) ? target : path.join(os.homedir(), target));
    const roots = ['mp4', 'mp3', 'subtitles']
        .map(t => config[t] && config[t].downloadPath)
        .filter(Boolean)
        .map(r => path.normalize(path.isAbsolute(r) ? r : path.join(os.homedir(), r)).toLowerCase());
    const low = p.toLowerCase();
    const inRoot = roots.some(r => low === r || low.startsWith(r + path.sep));
    if (!inRoot || !fs.existsSync(p)) return null;
    return p;
}

// Abre el archivo con su programa por defecto, o la carpeta con el archivo seleccionado
function openInExplorer(target, select) {
    return new Promise((resolve, reject) => {
        try {
            const args = select ? ['/select,' + target] : [target];
            const child = spawn('explorer.exe', args, { detached: true, stdio: 'ignore', windowsHide: true });
            child.on('error', reject);
            child.unref();
            resolve();
        } catch (e) { reject(e); }
    });
}

function cleanFileName(n) {
    return n
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
        .replace(/\uFFFD/g, '')
        .trim()
        .slice(0, 180);
}

function isYouTubeUrl(url) {
    try {
        const u = new URL(url);
        return ['http:', 'https:'].includes(u.protocol) && (u.hostname === 'youtube.com' || u.hostname.endsWith('.youtube.com') || u.hostname === 'youtu.be');
    } catch (_) { return false; }
}

function hasCookies() {
    try {
        if (!fs.existsSync(COOKIES_FILE)) return false;
        const content = fs.readFileSync(COOKIES_FILE, 'utf8');
        return content.includes('# Netscape') && content.includes('youtube.com') && content.length > 200;
    } catch (_) { return false; }
}

function detectBrowser() {
    const checks = [
        { name: 'chrome', path: path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'User Data') },
        { name: 'edge',   path: path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'Edge', 'User Data') },
        { name: 'brave',  path: path.join(os.homedir(), 'AppData', 'Local', 'BraveSoftware', 'Brave-Browser', 'User Data') },
        { name: 'firefox',path: path.join(os.homedir(), 'AppData', 'Roaming', 'Mozilla', 'Firefox', 'Profiles') },
    ];
    for (const b of checks) if (fs.existsSync(b.path)) return b.name;
    return 'chrome';
}

function refreshCookies() {
    if (process.env.CLINICAPC_SKIP_BROWSER_COOKIES === '1') return Promise.resolve(false);
    return new Promise((resolve) => {
        const browser = detectBrowser();
        const tmpCookies = path.join(os.tmpdir(), 'yt-cookies-' + Date.now() + '.txt');
        console.log('[COOKIES] Intentando desde navegador:', browser);
        managedExecFile([
            '--cookies-from-browser', browser,
            '--cookies', tmpCookies,
            '--no-warnings', '--skip-download',
            '--print', '%(title)s',
            'https://www.youtube.com/watch?v=jNQXAC9IVRw'
        ], { timeout: 30000, env: getEnv() }, (err) => {
            try {
                if (!err && fs.existsSync(tmpCookies)) {
                    const content = fs.readFileSync(tmpCookies, 'utf8');
                    if (content.includes('# Netscape') && content.includes('youtube.com')) {
                        fs.copyFileSync(tmpCookies, COOKIES_FILE);
                        try { fs.unlinkSync(tmpCookies); } catch (_) {}
                        lastRefresh = Date.now();
                        console.log('[COOKIES] ✅ Auto-refresh OK desde', browser);
                        resolve(true);
                        return;
                    }
                }
            } catch (_) {}
            try { fs.unlinkSync(tmpCookies); } catch (_) {}
            if (hasCookies()) {
                lastRefresh = Date.now();
                console.log('[COOKIES] Usando cookies guardadas');
                resolve(true);
            } else {
                console.warn('[COOKIES] ⚠️ Sin cookies disponibles');
                resolve(false);
            }
        });
    });
}

function buildArgs() {
    const args = ['--ignore-config', '--no-playlist', '--no-warnings'];
    if (hasCookies()) args.push('--cookies', COOKIES_FILE);
    return args;
}

// Ejecuta yt-dlp en streaming para reportar progreso real de la descarga.
// onProgress({ percent, stage }) — percent 0..100
function runYtdlp(args, onProgress) {
    return updater.run(() => new Promise((resolve, reject) => {
        const child = spawn(YTDLP, ['--newline', ...args], { env: getEnv(), windowsHide: true });
        let stderr = '';
        let outBuf = '';
        let maxPct = 0;
        let inPost = false;
        let finalOutputPath = '';

        const emit = p => { if (onProgress) { try { onProgress(p); } catch (_) {} } };

        const handleLine = (line) => {
            if (line.startsWith('__CPC_PATH__')) { finalOutputPath = line.slice('__CPC_PATH__'.length).trim(); return; }
            if (/^\[(Merger|ExtractAudio|EmbedThumbnail|Metadata|FixupM3u8|VideoConvertor|VideoRemuxer|VideoRecode)[^\]]*\]/.test(line)) {
                if (!inPost) { inPost = true; emit({ percent: 92, stage: 'postproceso' }); }
                return;
            }
            const m = line.match(/^\[download\]\s+([\d.]+)%/);
            if (m) {
                const pct = parseFloat(m[1]);
                if (pct > maxPct) maxPct = pct;
                emit({ percent: Math.round(Math.min(90, maxPct * 0.9)), stage: 'descarga' });
            }
        };

        child.stdout.setEncoding('utf8');
        child.stdout.on('data', d => {
            outBuf += d.toString();
            const parts = outBuf.split(/\r?\n|\r/);
            outBuf = parts.pop();
            for (const ln of parts) handleLine(ln);
        });
        child.stderr.on('data', d => { stderr += d.toString(); });
        const killer = setTimeout(() => { try { child.kill(); } catch (_) {} }, 12 * 60 * 60 * 1000);
        child.on('error', e => { clearTimeout(killer); reject(e); });
        child.on('close', code => {
            clearTimeout(killer);
            if (outBuf) handleLine(outBuf);
            if (code === 0) resolve(finalOutputPath);
            else reject(new Error(stderr.trim() || ('yt-dlp terminó con código ' + code)));
        });
    }));
}

function getTitle(url) {
    return new Promise(resolve => {
        const tmpFile = path.join(os.tmpdir(), 'yt-title-' + Date.now() + '.txt');
        managedExecFile([
            ...buildArgs(),
            '--print-to-file', '%(title)s', tmpFile,
            '--skip-download', url
        ], { timeout: 30000, env: getEnv() }, () => {
            try {
                if (fs.existsSync(tmpFile)) {
                    const t = fs.readFileSync(tmpFile, 'utf8').trim();
                    fs.unlinkSync(tmpFile);
                    return resolve(t || 'audio');
                }
            } catch (_) {}
            resolve('audio');
        });
    });
}

// Descarga de audio (sin cambios)
async function dlAudio(url, outputDir, titleRaw, audioFormat, bitrate, onProgress, clip) {
    const safeTitle = cleanFileName(titleRaw);
    let ext = audioFormat === 'best' ? 'audio' : audioFormat;
    let outFile = path.join(outputDir, `${safeTitle}.${ext}`);
    outFile = getUniqueFilePath(outFile);
    const args = [...buildArgs(), ...clipArgs(clip)];
    if (audioFormat === 'best') {
        let stem = safeTitle, counter = 1;
        const existing = new Set(fs.readdirSync(outputDir).map(file => path.parse(file).name.toLowerCase()));
        while (existing.has(stem.toLowerCase())) stem = safeTitle + ' (' + counter++ + ')';
        outFile = path.join(outputDir, stem).replace(/%/g, '%%') + '.%(ext)s';
    }
    args.push('--no-simulate', '--print', 'after_move:__CPC_PATH__%(filepath)s', '--progress');
    if (audioFormat === 'best') {
        args.push('-f', 'bestaudio/best');
    } else {
        args.push('-f', 'bestaudio/best');
        args.push('--audio-format', audioFormat);
    }
    args.push('-x');
    if (bitrate !== 'best' && !isNaN(parseInt(bitrate))) {
        args.push('--audio-quality', bitrate);
    }
    args.push(
        '--embed-thumbnail', '--add-metadata',
        '--ffmpeg-location', BASE,
        '--retries', '3', '--fragment-retries', '3',
        '-o', outFile, url
    );
    const actualPath = await runYtdlp(args, onProgress);
    if (actualPath && fs.existsSync(actualPath)) return actualPath;
    if (fs.existsSync(outFile)) return outFile;
    throw new Error('No se pudo localizar el archivo de audio generado.');
}

// Descarga MP4 estándar
async function dlMp4(url, outputDir, titleRaw, quality, onProgress, clip) {
    const safeTitle = cleanFileName(titleRaw);
    let outFile = path.join(outputDir, `${safeTitle}.mp4`);
    outFile = getUniqueFilePath(outFile);
    let fmt;
    if (quality === 'best') {
        fmt = 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best';
    } else {
        fmt = `bestvideo[height<=${quality}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`;
    }
    await runYtdlp([
        ...buildArgs(), ...clipArgs(clip),
        '-f', fmt,
        '--merge-output-format', 'mp4',
        '--embed-thumbnail', '--add-metadata',
        '--ffmpeg-location', BASE,
        '--retries', '3', '--fragment-retries', '3',
        '-o', outFile, url
    ], onProgress);
    return outFile;
}

// MOV = MP4 renombrado
async function dlMov(url, outputDir, titleRaw, quality, onProgress, clip) {
    const mp4Path = await dlMp4(url, outputDir, titleRaw, quality, onProgress, clip);
    const movPath = mp4Path.replace(/\.mp4$/, '.mov');
    fs.renameSync(mp4Path, movPath);
    return movPath;
}

// MKV con remux
async function dlMkv(url, outputDir, titleRaw, quality, onProgress, clip) {
    const safeTitle = cleanFileName(titleRaw);
    let outFile = path.join(outputDir, `${safeTitle}.mkv`);
    outFile = getUniqueFilePath(outFile);
    let fmt;
    if (quality === 'best') {
        fmt = 'bestvideo+bestaudio/best';
    } else {
        fmt = `bestvideo[height<=${quality}]+bestaudio/best`;
    }
    await runYtdlp([
        ...buildArgs(), ...clipArgs(clip),
        '-f', fmt,
        '--remux-video', 'mkv',
        '--merge-output-format', 'mkv',
        '--embed-thumbnail', '--add-metadata',
        '--ffmpeg-location', BASE,
        '--retries', '3', '--fragment-retries', '3',
        '-o', outFile, url
    ], onProgress);
    return outFile;
}

// WEBM con recodificación
async function dlWebm(url, outputDir, titleRaw, quality, onProgress, clip) {
    const safeTitle = cleanFileName(titleRaw);
    let outFile = path.join(outputDir, `${safeTitle}.webm`);
    outFile = getUniqueFilePath(outFile);
    let fmt;
    if (quality === 'best') {
        fmt = 'bestvideo+bestaudio/best';
    } else {
        fmt = `bestvideo[height<=${quality}]+bestaudio/best`;
    }
    await runYtdlp([
        ...buildArgs(), ...clipArgs(clip),
        '-f', fmt,
        '--recode-video', 'webm',
        '--merge-output-format', 'webm',
        '--ffmpeg-location', BASE,
        '--retries', '3', '--fragment-retries', '3',
        '-o', outFile, url
    ], onProgress);
    return outFile;
}

// AV1 con fallback
async function dlAv1(url, outputDir, titleRaw, quality, onProgress, clip) {
    const safeTitle = cleanFileName(titleRaw);
    let outFile = path.join(outputDir, `${safeTitle}.mp4`);
    outFile = getUniqueFilePath(outFile);
    let fmt;
    if (quality === 'best') {
        fmt = 'bestvideo[vcodec^=av1]/bestvideo+bestaudio/best';
    } else {
        fmt = `bestvideo[vcodec^=av1][height<=${quality}]/bestvideo[height<=${quality}]+bestaudio/best`;
    }
    await runYtdlp([
        ...buildArgs(), ...clipArgs(clip),
        '-f', fmt,
        '--merge-output-format', 'mp4',
        '--embed-thumbnail', '--add-metadata',
        '--ffmpeg-location', BASE,
        '--retries', '3', '--fragment-retries', '3',
        '-o', outFile, url
    ], onProgress);
    return outFile;
}


process.title = 'Servidor de descarga YT';
const { ToolsUpdater } = require('./tool-updater');
const { createSubtitleHandler } = require('./subtitles');
const updater = new ToolsUpdater({ root: BASE, dataDirectory: COOKIES_DIR,
    restart: () => setTimeout(() => process.exit(75), 800) });
function managedExecFile(args, options, callback) {
    updater.run(() => new Promise(resolve => {
        execFile(YTDLP, args, { env: getEnv(), ...options, windowsHide: true }, (...result) => {
            try { callback(...result); } finally { resolve(); }
        });
    })).catch(error => callback(error, '', ''));
}
const handleSubtitles = createSubtitleHandler({ exec: managedExecFile, buildArgs, base: BASE,
    getConfig: () => config.subtitles, resolveUnique: getUniqueFilePath });
const installFiles = new Map([
    ['/scripts/ClinicaPC-YouTube.user.js', ['ClinicaPC-YouTube.user.js', 'application/javascript; charset=utf-8']],
    ['/instalar', ['instalar.html', 'text/html; charset=utf-8']],
    ['/', ['instalar.html', 'text/html; charset=utf-8']],
    ...['MP3', 'MP4', 'Subtitulos'].map(type => {
        const file = 'YouTube-' + type + '-PRO.user.js';
        return ['/scripts/' + file, [file, 'application/javascript; charset=utf-8']];
    })
]);

// ── Servidor ──────────────────────────────────────────────────────────────────
http.createServer(async (req, res) => {
    cors(res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const u = new URL(req.url, 'http://localhost:' + PORT);

    if (['/download', '/subtitles/list', '/subtitles/download', '/refresh-cookies'].includes(u.pathname)) {
        try {
            const release = await updater.acquire();
            res.once('finish', release); res.once('close', release);
        } catch (error) {
            res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '3' }); res.end(JSON.stringify({ error: error.message })); return;
        }
    }
    if (u.pathname === '/updates/status' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ...updater.state, active: updater.active, running: !!updater.pending })); return;
    }
    if (u.pathname === '/updates/check' && req.method === 'POST') {
        const origin = req.headers.origin;
        if ((origin && !['http://127.0.0.1:' + PORT, 'http://localhost:' + PORT].includes(origin)) || req.headers['sec-fetch-site'] === 'cross-site') {
            res.writeHead(403, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Abre las actualizaciones desde la guía local.' })); return;
        }
        updater.check(true);
        res.writeHead(202, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, phase: updater.state.phase || 'checking' })); return;
    }

    if (u.pathname === '/setup/browser' && req.method === 'GET') {
        const names = { opera: 'Opera', 'opera-gx': 'Opera GX', chrome: 'Google Chrome', edge: 'Microsoft Edge', firefox: 'Mozilla Firefox' };
        let browser = null;
        try {
            const saved = JSON.parse(fs.readFileSync(path.join(COOKIES_DIR, 'browser.json'), 'utf8'));
            if (Object.hasOwn(names, saved.id) && typeof saved.executable === 'string' && fs.existsSync(saved.executable)) {
                browser = { id: saved.id, name: names[saved.id] };
            }
        } catch (_) {}
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ configured: !!browser, browser }));
        return;
    }
    if (u.pathname === '/setup/browser' && req.method === 'POST') {
        try {
            let body = '';
            for await (const chunk of req) { body += chunk; if (body.length > 1024) throw new Error('Solicitud demasiado grande'); }
            const { action } = JSON.parse(body);
            if (!['choose', 'guide', 'extension', 'permissions', 'install', 'youtube'].includes(action)) throw new Error('Acción de instalación inválida');
            // El selector puede permanecer abierto mientras el usuario decide; no debe caducar ni bloquear el servidor.
            const browser = spawn(path.join(BASE, 'Servidor de descarga YT.exe'), ['--browser-action', action], { detached: true, stdio: 'ignore' });
            browser.once('error', () => {
                res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ error: 'No se pudo abrir el navegador. Usa el acceso directo Instalar botones YouTube.' }));
            });
            browser.once('spawn', () => {
                browser.unref();
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ ok: true }));
            });
        } catch (error) { res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: error.message })); }
        return;
    }

    if (req.method === 'GET' && installFiles.has(u.pathname)) {
        const [file, contentType] = installFiles.get(u.pathname);
        res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff' });
        fs.createReadStream(path.join(BASE, file)).on('error', () => res.destroy()).pipe(res);
        return;
    }
    // Ping
    if (u.pathname === '/ping') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, version: APP_VERSION, subtitlesApi: 2, clipApi: 1, updatesApi: 1, app: 'ClinicaPC-Tools', pid: process.pid, base: BASE, updater: updater.state, hasCookies: hasCookies(), browser: detectBrowser() }));
        return;
    }

    // Config GET (para mp4, mp3 o subtitles)
    if (u.pathname === '/config' && req.method === 'GET') {
        const type = u.searchParams.get('type') || 'mp4';
        if (!['mp4', 'mp3', 'subtitles'].includes(type)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Tipo inválido. Use mp4, mp3 o subtitles' }));
            return;
        }
        const cfg = config[type];
        let response = {};
        if (type === 'mp4') {
            response = {
                downloadPath: cfg.downloadPath,
                buttonColor: cfg.buttonColor,
                defaultQuality: cfg.defaultQuality,
                defaultContainer: cfg.defaultContainer
            };
        } else if (type === 'mp3') {
            response = {
                downloadPath: cfg.downloadPath,
                buttonColor: cfg.buttonColor,
                defaultFormat: cfg.defaultFormat,
                defaultBitrate: cfg.defaultBitrate
            };
        } else { // subtitles
            response = {
                downloadPath: cfg.downloadPath,
                buttonColor: cfg.buttonColor,
                defaultLanguage: cfg.defaultLanguage,
                defaultFormat: cfg.defaultFormat,
                removeNumbers: cfg.removeNumbers,
                removeTimestamps: cfg.removeTimestamps,
                plainText: cfg.plainText
            };
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(response));
        return;
    }

    // Config POST
    if (u.pathname === '/config' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const newConfig = JSON.parse(body);
                const type = newConfig.type || 'mp4';
                if (!['mp4', 'mp3', 'subtitles'].includes(type)) throw new Error('Tipo inválido');
                const target = config[type];
                if (type === 'subtitles') {
                    for (const key of ['removeNumbers', 'removeTimestamps', 'plainText']) {
                        if (newConfig[key] !== undefined && typeof newConfig[key] !== 'boolean') throw new Error('Opción de texto inválida');
                    }
                }
                if (newConfig.downloadPath !== undefined) {
                    let newPath = newConfig.downloadPath;
                    if (!path.isAbsolute(newPath)) newPath = path.join(os.homedir(), newPath);
                    if (!fs.existsSync(newPath)) fs.mkdirSync(newPath, { recursive: true });
                    target.downloadPath = newPath;
                }
                if (newConfig.buttonColor !== undefined) target.buttonColor = newConfig.buttonColor;
                if (type === 'mp4') {
                    if (newConfig.defaultQuality !== undefined) target.defaultQuality = newConfig.defaultQuality;
                    if (newConfig.defaultContainer !== undefined) target.defaultContainer = newConfig.defaultContainer;
                }
                if (type === 'mp3') {
                    if (newConfig.defaultFormat !== undefined) target.defaultFormat = newConfig.defaultFormat;
                    if (newConfig.defaultBitrate !== undefined) target.defaultBitrate = newConfig.defaultBitrate;
                }
                if (type === 'subtitles') {
                    if (newConfig.defaultLanguage !== undefined) target.defaultLanguage = newConfig.defaultLanguage;
                    if (newConfig.defaultFormat !== undefined) target.defaultFormat = newConfig.defaultFormat;
                    for (const key of ['removeNumbers', 'removeTimestamps', 'plainText']) {
                        if (newConfig[key] !== undefined) target[key] = newConfig[key];
                    }
                }
                fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true, config: target }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        });
        return;
    }

    // Guardar cookies (sin cambios)
    if (u.pathname === '/save-cookies' && req.method === 'POST') {
        let b = '';
        req.on('data', d => b += d);
        req.on('end', () => {
            try {
                const { content } = JSON.parse(b);
                if (!content || !content.includes('# Netscape') || !content.includes('youtube.com')) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Formato invalido — debe ser Netscape cookies' }));
                    return;
                }
                fs.writeFileSync(COOKIES_FILE, content, 'utf8');
                lastRefresh = Date.now();
                console.log('[COOKIES] ✅ Guardado manual OK');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true }));
            } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        });
        return;
    }

    // Refrescar cookies
    if (u.pathname === '/refresh-cookies' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        const send = d => { try { res.write('data: ' + JSON.stringify(d) + '\n\n'); } catch (_) {} };
        send({ status: 'info', message: 'Obteniendo sesion de ' + detectBrowser() + '...' });
        lastRefresh = 0;
        const ok = await refreshCookies();
        if (ok) send({ status: 'done', message: 'Sesion lista' });
        else    send({ status: 'error', message: 'No se pudo obtener sesion automaticamente', hint: 'NEED_MANUAL' });
        res.end();
        return;
    }

    if (await handleSubtitles(req, res, u)) return;

    // Descarga principal (vídeo/audio)
    if (u.pathname === '/download' && req.method === 'POST') {
        let b = '';
        req.on('data', d => b += d);
        req.on('end', async () => {
            try {
                const body = JSON.parse(b);
                let clip;
                try { clip = normalizeClip(body.clip); }
                catch (error) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: error.message })); return; }
                const { videoUrl } = body;
                const format = body.format === 'mp4' ? 'mp4' : 'mp3';
                const type = body.type || (format === 'mp4' ? 'mp4' : 'mp3');
                const cfg = config[type] || (format === 'mp4' ? config.mp4 : config.mp3);
                
                const quality = body.quality || cfg.defaultQuality || 'best';
                const videoContainer = body.videoContainer || cfg.defaultContainer || 'mp4';
                const audioFormat = body.audioFormat || cfg.defaultFormat || 'best';
                const bitrate = body.bitrate || cfg.defaultBitrate || 'best';
                const outputDir = cfg.downloadPath;
                fs.mkdirSync(outputDir, { recursive: true });

                if (!videoUrl || !isYouTubeUrl(videoUrl)) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'URL invalida' }));
                    return;
                }

                res.writeHead(200, {
                    'Content-Type': 'text/event-stream',
                    'Cache-Control': 'no-cache',
                    'Connection': 'keep-alive'
                });
                const send = d => { try { res.write('data: ' + JSON.stringify(d) + '\n\n'); } catch (_) {} };
                const onProgress = p => send({ status: 'progress', percent: p.percent, stage: p.stage });

                const needRefresh = hasCookies() && (Date.now() - lastRefresh) > CACHE_TTL;
                if (needRefresh) {
                    send({ status: 'info', message: 'Verificando sesion...' });
                    await refreshCookies();
                }
                let title = 'audio';
                try { title = cleanFileName(await getTitle(videoUrl)); } catch (_) {}
                title = clipTitle(title, clip);

                send({ status: 'info', message: `Descargando: ${title}` });
                console.log(`[${format.toUpperCase()}] Iniciando: ${title}`);

                let finalPath = '';
                try {
                    if (format === 'mp4') {
                        switch (videoContainer) {
                            case 'mov': finalPath = await dlMov(videoUrl, outputDir, title, quality, onProgress, clip); break;
                            case 'mkv': finalPath = await dlMkv(videoUrl, outputDir, title, quality, onProgress, clip); break;
                            case 'webm': finalPath = await dlWebm(videoUrl, outputDir, title, quality, onProgress, clip); break;
                            case 'av1': finalPath = await dlAv1(videoUrl, outputDir, title, quality, onProgress, clip); break;
                            default: finalPath = await dlMp4(videoUrl, outputDir, title, quality, onProgress, clip);
                        }
                    } else {
                        finalPath = await dlAudio(videoUrl, outputDir, title, audioFormat, bitrate, onProgress, clip);
                    }
                    const baseName = path.basename(finalPath);
                    send({ status: 'done', title: baseName, path: finalPath });
                    console.log(`[${format.toUpperCase()}] Guardado: ${baseName}`);
                } catch (e) {
                    const isBotErr = e.message.includes('Sign in') || e.message.includes('bot') || e.message.includes('cookies');
                    if (isBotErr) {
                        send({ status: 'info', message: 'Renovando sesion...' });
                        lastRefresh = 0;
                        const ok = await refreshCookies();
                        if (ok) {
                            try {
                                if (format === 'mp4') {
                                    switch (videoContainer) {
                                        case 'mov': finalPath = await dlMov(videoUrl, outputDir, title, quality, onProgress, clip); break;
                                        case 'mkv': finalPath = await dlMkv(videoUrl, outputDir, title, quality, onProgress, clip); break;
                                        case 'webm': finalPath = await dlWebm(videoUrl, outputDir, title, quality, onProgress, clip); break;
                                        case 'av1': finalPath = await dlAv1(videoUrl, outputDir, title, quality, onProgress, clip); break;
                                        default: finalPath = await dlMp4(videoUrl, outputDir, title, quality, onProgress, clip);
                                    }
                                } else {
                                    finalPath = await dlAudio(videoUrl, outputDir, title, audioFormat, bitrate, onProgress, clip);
                                }
                                const baseName = path.basename(finalPath);
                                send({ status: 'done', title: baseName, path: finalPath });
                                res.end(); return;
                            } catch (e2) {
                                send({ status: 'error', message: e2.message, hint: 'NEED_MANUAL' });
                            }
                        } else {
                            send({ status: 'error', message: 'Sesion expirada', hint: 'NEED_MANUAL' });
                        }
                    } else {
                        send({ status: 'error', message: e.message });
                    }
                    console.error(`[${format.toUpperCase()}] ERR:`, e.message);
                }
                res.end();
            } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        });
        return;
    }

    // ---------- ABRIR ARCHIVO / CARPETA ----------
    if ((u.pathname === '/open-file' || u.pathname === '/open-folder') && req.method === 'POST') {
        let body = '';
        req.on('data', d => body += d);
        req.on('end', async () => {
            try {
                const { path: target } = JSON.parse(body || '{}');
                const resolved = resolveDownloadPath(target);
                if (!resolved) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'Ruta inválida o fuera de las descargas' }));
                    return;
                }
                await openInExplorer(resolved, u.pathname === '/open-folder');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true }));
            } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        });
        return;
    }

    res.writeHead(404); res.end();
}).listen(PORT, '127.0.0.1', () => {
    console.log(`\n✅ ClinicaPC-Tools Server v${APP_VERSION} en http://127.0.0.1:${PORT}`);
    console.log(`   Browser : ${detectBrowser()}`);
    console.log(`   Cookies : ${hasCookies() ? '✅ OK' : '⏳ Pendiente'}`);
    console.log(`   Descargas MP4: ${config.mp4.downloadPath}`);
    console.log(`   Descargas MP3: ${config.mp3.downloadPath}`);
    console.log(`   Subtítulos : ${config.subtitles.downloadPath}\n`);
    if (process.env.CLINICAPC_DISABLE_BACKGROUND !== '1') updater.start();
}).on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? '\n⚠️ Puerto ya en uso' : `\n❌ ${e.message}`);
    process.exit(1);
});
