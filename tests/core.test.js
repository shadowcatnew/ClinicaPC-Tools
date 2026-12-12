'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const vm = require('vm');
const { YtDlpUpdater } = require('../updater');
const { createSubtitleHandler } = require('../subtitles');

function temporary(t) {
    const testRoot = path.resolve(__dirname, '..', '.test-work');
    fs.mkdirSync(testRoot, { recursive: true });
    const dir = fs.mkdtempSync(path.join(testRoot, 'ClinicaPC-test-'));
    assert.ok(dir.startsWith(testRoot + path.sep));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('transporte de Tampermonkey conserva SSE incremental y errores HTTP en los botones existentes', async () => {
    let xhr;
    const context = { ReadableStream, Response, TextEncoder, DOMException,
        GM_xmlhttpRequest(options) { xhr = options; return { abort() {} }; } };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'packaging', 'transport-snippet.js'), 'utf8'), context);
    const pending = context.fetch('http://127.0.0.1:9876/download', { method: 'POST', body: '{}' });
    xhr.onreadystatechange({ readyState: 2, status: 200 });
    const response = await pending;
    const reader = response.body.getReader();
    const first = 'data: {"status":"progress","percent":30}\n\n';
    xhr.onprogress({ status: 200, responseText: first });
    assert.equal(new TextDecoder().decode((await reader.read()).value), first);
    const last = 'data: {"status":"done","title":"Vídeo"}\n\n';
    xhr.onload({ status: 200, responseText: first + last });
    assert.equal(new TextDecoder().decode((await reader.read()).value), last);
    assert.equal((await reader.read()).done, true);
    const errorResponse = context.fetch('http://127.0.0.1:9876/config');
    xhr.onload({ status: 400, responseText: '{"error":"inválido"}' });
    const error = await errorResponse;
    assert.equal(error.ok, false);
    assert.equal((await error.json()).error, 'inválido');
    const offline = context.fetch('http://127.0.0.1:9876/ping');
    xhr.onerror();
    await assert.rejects(offline, /servidor local/);
});

test('actualización diaria persistente y bloqueo de operaciones durante el reemplazo', async t => {
    const dir = temporary(t);
    let now = 2000000000000, finish, calls = 0;
    const options = { executable: 'yt-dlp.exe', stateFile: path.join(dir, 'state.json'), now: () => now, log() {},
        execute(file, args, opts, callback) {
            calls++;
            assert.deepEqual(args, ['--ignore-config', '--update-to', 'stable']);
            assert.equal(opts.windowsHide, true);
            finish = callback;
        }
    };
    const updater = new YtDlpUpdater(options);
    const update = updater.check();
    assert.equal(updater.check(), update);
    await tick();
    let ran = false;
    const download = updater.run(() => { ran = true; });
    await tick();
    assert.equal(ran, false);
    finish(null, 'Already up to date', '');
    assert.equal(await update, true);
    await download;
    assert.equal(ran, true);
    const restarted = new YtDlpUpdater(options);
    now += 86399999;
    assert.equal(await restarted.check(), false);
    assert.equal(calls, 1);
    now++;
    const due = restarted.check();
    await tick(); finish(null, 'Updated', ''); await due;
    assert.equal(calls, 2);
});

test('las descargas activas aplazan la revisión; fallo de red permite reintento en una hora', async t => {
    let now = 2000000000000, finishDownload;
    const updater = new YtDlpUpdater({ executable: 'test', stateFile: path.join(temporary(t), 'state.json'),
        now: () => now, log() {}, execute(file, args, opts, callback) { callback(new Error('offline'), '', 'offline'); } });
    const download = updater.run(() => new Promise(resolve => { finishDownload = resolve; }));
    assert.equal(await updater.check(), false);
    assert.equal(updater.state.lastAttempt, undefined);
    finishDownload(); await download;
    assert.equal(await updater.check(), false);
    assert.equal(updater.state.lastSuccess, undefined);
    assert.equal(updater.state.error, 'offline');
    now += 3599999;
    assert.equal(await updater.check(), false);
    assert.equal(updater.state.lastAttempt, now - 3599999);
    now++;
    await updater.check();
    assert.equal(updater.state.lastAttempt, now);
    assert.equal(await updater.run(async () => 'operativo'), 'operativo');
});

test('subtítulos: idiomas con guion, origen automático, conversión y carpeta configurada', async t => {
    const directory = temporary(t);
    const output = path.join(directory, 'descargas');
    let lastArgs;
    let failDownload = false;
    const handler = createSubtitleHandler({ base: directory, buildArgs: () => ['--ignore-config'],
        getConfig: () => ({ downloadPath: output }),
        resolveUnique(file) { const parsed = path.parse(file); return fs.existsSync(file) ? path.join(parsed.dir, parsed.name + ' (1)' + parsed.ext) : file; },
        exec(args, opts, callback) {
            lastArgs = args;
            if (args.includes('--dump-single-json')) {
                assert.ok(args.includes('--ignore-no-formats-error'));
                callback(null, JSON.stringify({ subtitles: { 'es-419': [{ name: 'Español', ext: 'vtt' }], live_chat: [{}] },
                    automatic_captions: { 'en-US': [{ name: 'English', ext: 'vtt' }] } }), '');
            } else {
                if (failDownload) { callback(new Error('HTTP Error 429: Too Many Requests'), '', ''); return; }
                const template = args[args.indexOf('-o') + 1];
                const extension = args[args.indexOf('--convert-subs') + 1];
                const folder = path.dirname(template);
                fs.writeFileSync(path.join(folder, 'jNQXAC9IVRw.info.json'), JSON.stringify({ title: 'Video: prueba / Hola?' }));
                fs.writeFileSync(path.join(folder, 'jNQXAC9IVRw.en-US.' + extension),
                    (extension === 'vtt' ? 'WEBVTT\n\n' : '') +
                    '1\n00:00:00,000 --> 00:00:01,000\nHello\n\n2\n00:00:00,000 --> 00:00:01,000\nHello\n');
                callback(null, '', '');
            }
        }
    });
    const server = http.createServer(async (req, res) => {
        if (!await handler(req, res, new URL(req.url, 'http://localhost'))) res.writeHead(404).end();
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const list = await (await fetch(base + '/subtitles/list?videoId=jNQXAC9IVRw')).json();
    assert.deepEqual(list.subtitles.map(s => [s.language_code, s.automatic]), [['es-419', false], ['en-US', true]]);
    assert.equal(list.subtitlesApi, 2);
    assert.deepEqual(list.subtitles[0].formats, ['vtt']);
    const body = { videoId: 'jNQXAC9IVRw', lang: 'en-US', automatic: true, format: 'srt' };
    const post = data => fetch(base + '/subtitles/download', { method: 'POST', body: JSON.stringify(data) });
    const downloaded = await (await post(body)).json();
    assert.equal(downloaded.ok, true);
    assert.equal(path.dirname(downloaded.path), output);
    assert.equal(path.basename(downloaded.path), 'Subtítulos EN-US - Video prueba Hola.srt');
    assert.equal(downloaded.duplicatesRemoved, 1);
    assert.ok(lastArgs.includes('--write-info-json'));
    assert.match(fs.readFileSync(downloaded.path, 'utf8'), /Hello/);
    assert.ok(lastArgs.includes('--write-auto-subs'));
    assert.ok(lastArgs.includes('--no-write-subs'));
    assert.equal(lastArgs[lastArgs.indexOf('--sleep-subtitles') + 1], '60');
    assert.equal(lastArgs[lastArgs.indexOf('--sub-format') + 1], 'srt/vtt/best');
    assert.equal(downloaded.automatic, true);
    assert.equal(lastArgs[lastArgs.indexOf('--sub-langs') + 1], '^en-US$');
    const second = await (await post(body)).json();
    assert.notEqual(second.path, downloaded.path);
    const manual = await (await post({ ...body, automatic: false, format: 'vtt' })).json();
    assert.equal(manual.automatic, false);
    assert.match(manual.path, /\.vtt$/);
    assert.ok(lastArgs.includes('--write-subs'));
    assert.ok(lastArgs.includes('--no-write-auto-subs'));
    assert.equal(lastArgs.includes('--sleep-subtitles'), false);
    const text = await (await post({ ...body, removeNumbers: true, removeTimestamps: true, plainText: true })).json();
    assert.match(text.path, /\.txt$/);
    assert.equal(text.format, 'txt');
    assert.equal(fs.readFileSync(text.path, 'utf8').trim(), 'Hello');
    assert.equal((await post({ ...body, plainText: 'yes' })).status, 400);
    failDownload = true;
    const limited = await post(body);
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '60');
    assert.equal((await limited.json()).code, 'YOUTUBE_RATE_LIMIT');
    assert.equal((await post({ ...body, lang: '../../escape' })).status, 400);
    assert.equal((await post({ ...body, format: 'exe' })).status, 400);
    assert.equal((await fetch(base + '/subtitles/list?videoId=invalid')).status, 400);
});

test('servidor instalado: ping, página, tres scripts y configuración persistente', async t => {
    const dir = temporary(t);
    const reservation = http.createServer();
    await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
        windowsHide: true, env: { ...process.env, CLINICAPC_PORT: String(port), CLINICAPC_DATA_DIR: dir, CLINICAPC_DISABLE_BACKGROUND: '1' }
    });
    t.after(async () => {
        child.kill();
        await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
    });
    let stderr = '';
    child.stderr.on('data', data => { stderr += data; });
    const base = 'http://127.0.0.1:' + port;
    let ping;
    for (let attempt = 0; attempt < 100; attempt++) {
        try { ping = await (await fetch(base + '/ping')).json(); break; }
        catch (_) { await new Promise(resolve => setTimeout(resolve, 50)); }
    }
    assert.equal(ping?.app, 'ClinicaPC-Tools', stderr);
    assert.equal(ping.version, require('../release.json').version);
    assert.equal(ping.updatesApi, 1);
    const updates = await (await fetch(base + '/updates/status')).json();
    assert.equal(updates.active, 0); assert.equal(updates.running, false);
    const foreignCheck = await fetch(base + '/updates/check', { method: 'POST', headers: { Origin: 'https://otro-sitio.example' } });
    assert.equal(foreignCheck.status, 403);
    assert.equal(ping.subtitlesApi, 2);
    assert.equal(ping.clipApi, 1);
    const invalidClip = await fetch(base + '/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ videoUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', clip: { start: 10, end: 5 } }) });
    assert.equal(invalidClip.status, 400);
    assert.match((await invalidClip.json()).error, /final del recorte/);
    assert.match(await (await fetch(base + '/instalar')).text(), /Instalar SUBTÍTULOS/);
    for (const filename of ['ClinicaPC-YouTube.user.js', ...['MP3', 'MP4', 'Subtitulos'].map(type => 'YouTube-' + type + '-PRO.user.js')]) {
        const script = await fetch(base + '/scripts/' + filename);
        assert.equal(script.status, 200);
        assert.match(script.headers.get('content-type'), /javascript/);
        assert.match(await script.text(), /@grant\s+GM_xmlhttpRequest/);
    }
    const invalidBrowserAction = await fetch(base + '/setup/browser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cmd.exe' }) });
    assert.equal(invalidBrowserAction.status, 400);
    assert.deepEqual(await (await fetch(base + '/setup/browser')).json(), { configured: false, browser: null });
    const browserFile = path.join(dir, 'browser.json');
    fs.writeFileSync(browserFile, JSON.stringify({ id: 'opera', name: 'Incorrecto', executable: process.execPath }));
    assert.deepEqual(await (await fetch(base + '/setup/browser')).json(), { configured: true, browser: { id: 'opera', name: 'Opera' } });
    fs.writeFileSync(browserFile, JSON.stringify({ id: 'opera', executable: path.join(dir, 'no-existe.exe') }));
    assert.deepEqual(await (await fetch(base + '/setup/browser')).json(), { configured: false, browser: null });
    fs.writeFileSync(browserFile, JSON.stringify({ id: 'unknown', executable: process.execPath }));
    assert.deepEqual(await (await fetch(base + '/setup/browser')).json(), { configured: false, browser: null });
    const output = path.join(dir, 'subtitles-out');
    const saved = await fetch(base + '/config', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'subtitles', downloadPath: output, defaultLanguage: 'es-419', defaultFormat: 'vtt', removeNumbers: true, removeTimestamps: true, plainText: true }) });
    assert.equal(saved.status, 200);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'))).subtitles.downloadPath, output);
    const preferences = await (await fetch(base + '/config?type=subtitles')).json();
    assert.equal(preferences.removeNumbers, true);
    assert.equal(preferences.removeTimestamps, true);
    assert.equal(preferences.plainText, true);
    const invalidPreference = await fetch(base + '/config', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'subtitles', plainText: 'yes' }) });
    assert.equal(invalidPreference.status, 400);
    assert.equal((await (await fetch(base + '/config?type=mp3')).json()).defaultFormat, 'best');
    assert.equal((await fetch(base + '/scripts/../../cookies.txt')).status, 404);
});
