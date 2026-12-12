'use strict';
// Comprobación manual con Internet; no forma parte de las pruebas automáticas.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const output = fs.mkdtempSync(path.join(root, '.test-work', 'live-9.0-'));
const results = [];

(async () => {
    const reservation = http.createServer();
    await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    const dataDirectory = path.join(output, 'data');
    const testCookies = path.join(dataDirectory, 'cookies.txt');
    if (process.argv.includes('--use-existing-session')) {
        fs.mkdirSync(dataDirectory, { recursive: true });
        const source = path.join(process.env.LOCALAPPDATA, 'ClinicaPC-Tools', 'data', 'cookies.txt');
        fs.copyFileSync(source, testCookies);
    }
    const child = spawn(process.execPath, [path.join(root, 'server.js')], { windowsHide: true,
        env: { ...process.env, CLINICAPC_PORT: String(port), CLINICAPC_DATA_DIR: path.join(output, 'data'), CLINICAPC_DISABLE_BACKGROUND: '1', CLINICAPC_SKIP_BROWSER_COOKIES: '1' } });
    child.stdout.on('data', () => {});
    child.stderr.on('data', data => process.stderr.write(data));
    const base = 'http://127.0.0.1:' + port;
    const request = async (route, body) => {
        const response = await fetch(base + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(240000) });
        const text = await response.text();
        if (!response.ok) throw new Error(route + ': ' + text);
        return text;
    };
    try {
        for (let i = 0; i < 80; i++) {
            try { await request('/ping'); break; } catch (_) { await new Promise(resolve => setTimeout(resolve, 100)); }
        }
        for (const type of ['mp3', 'mp4', 'subtitles']) await request('/config', { type, downloadPath: path.join(output, type) });
        async function media(label, body) {
            const text = await request('/download', body);
            const events = text.split('\n').filter(line => line.startsWith('data: ')).map(line => JSON.parse(line.slice(6)));
            const failure = events.find(event => event.status === 'error');
            if (failure) throw new Error(label + ': ' + failure.message);
            const done = events.find(event => event.status === 'done');
            if (!done || !fs.existsSync(done.path)) throw new Error(label + ': no se encontró el archivo final');
            const probe = JSON.parse(execFileSync(path.join(root, 'ffprobe.exe'), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,codec_type', '-of', 'json', done.path], { windowsHide: true, encoding: 'utf8' }));
            if (!(Number(probe.format.duration) > 0)) throw new Error(label + ': duración inválida');
            const progressEvents = events.filter(event => event.status === 'progress').length;
            if (label === 'MP3 sin cookies' && !progressEvents) throw new Error('El audio no informó progreso de descarga');
            if (body.clip && Math.abs(Number(probe.format.duration) - (body.clip.end - body.clip.start)) > 0.3) throw new Error(label + ': el archivo no tiene la duración recortada: ' + probe.format.duration);
            const entry = { label, ok: true, file: path.basename(done.path), bytes: fs.statSync(done.path).size, duration: Number(probe.format.duration), codecs: probe.streams.map(stream => stream.codec_name), progressEvents };
            results.push(entry); console.log(JSON.stringify(entry));
        }
        const videoUrl = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
        if (process.argv.includes('--clips-only')) {
            await media('MP3 recortado de 5 a 10 segundos', { videoUrl, format: 'mp3', type: 'mp3', audioFormat: 'mp3', bitrate: '128', clip: { start: 5, end: 10 } });
            await media('MP4 recortado de 5 a 10 segundos', { videoUrl, format: 'mp4', type: 'mp4', videoContainer: 'mp4', quality: '144', clip: { start: 5, end: 10 } });
            return;
        }
        await media('MP3 sin cookies', { videoUrl, format: 'mp3', type: 'mp3', audioFormat: 'mp3', bitrate: '128' });
        if (process.argv.includes('--quick')) return;
        await media('MP4 sin cookies', { videoUrl, format: 'mp4', type: 'mp4', videoContainer: 'mp4', quality: '144' });
        await media('Audio original con ruta final correcta', { videoUrl, format: 'mp3', type: 'mp3', audioFormat: 'best', bitrate: 'best' });
        const list = JSON.parse(await request('/subtitles/list?videoId=0e3GPea1Tyg'));
        const manual = list.subtitles.find(sub => sub.language_code === 'es' && !sub.automatic);
        if (!manual) throw new Error('No se detectó el subtítulo manual en español del video de prueba');
        for (const automatic of [false, true]) {
            const result = JSON.parse(await request('/subtitles/download', { videoId: '0e3GPea1Tyg', lang: 'es', automatic, format: 'srt', plainText: !automatic }));
            const content = fs.readFileSync(result.path, 'utf8');
            if (!content.trim() || (!automatic && content.includes(' --> ')) || (automatic && !content.includes(' --> '))) throw new Error('Contenido inválido en subtítulos');
            const entry = { label: automatic ? 'Subtítulos automáticos ES en SRT' : 'Subtítulos manuales ES en TXT', ok: true, file: path.basename(result.path), bytes: fs.statSync(result.path).size, duplicatesRemoved: result.duplicatesRemoved };
            results.push(entry); console.log(JSON.stringify(entry));
        }
    } finally {
        child.kill();
        fs.rmSync(testCookies, { force: true });
        fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
        console.log('Resultados: ' + output);
    }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
