'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { clipArgs } = require('../clip');
const run = promisify(execFile);
const root = path.resolve(__dirname, '..');
const work = fs.mkdtempSync(path.join(root, '.test-work', 'clip-local-'));
const source = path.join(work, 'fuente.mp4');
const binary = name => path.join(root, name + '.exe');
const server = http.createServer((req, res) => {
    const total = fs.statSync(source).size;
    const match = (req.headers.range || '').match(/^bytes=(\d+)-(\d*)$/);
    const start = match ? Number(match[1]) : 0, end = match?.[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
    if (start >= total) { res.writeHead(416); res.end(); return; }
    const headers = { 'Content-Type': 'video/mp4', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' };
    if (match) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + total;
    res.writeHead(match ? 206 : 200, headers);
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(source, { start, end }).pipe(res);
});
(async () => {
    try {
        await run(binary('ffmpeg'), ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '19', '-c:v', 'libx264', '-g', '50', '-c:a', 'aac', '-movflags', '+faststart', source], { windowsHide: true });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const url = 'http://127.0.0.1:' + server.address().port + '/fuente.mp4';
        for (const format of ['mp3', 'mp4']) {
            const output = path.join(work, 'Recorte 5 a 10.' + format);
            await run(binary('yt-dlp'), ['--ignore-config', '--no-playlist', '--no-warnings', ...clipArgs({ start: 5, end: 10 }), '--ffmpeg-location', root, ...(format === 'mp3' ? ['-x', '--audio-format', 'mp3'] : ['-f', 'best', '--merge-output-format', 'mp4']), '-o', output, url], { windowsHide: true, timeout: 90000, maxBuffer: 4 * 1024 * 1024 });
            const probe = JSON.parse((await run(binary('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name', '-of', 'json', output], { windowsHide: true })).stdout);
            const duration = Number(probe.format.duration);
            if (Math.abs(duration - 5) > 0.3) throw new Error(format + ': duración incorrecta ' + duration);
            if (!probe.streams.some(stream => stream.codec_type === 'audio') || (format === 'mp4' && !probe.streams.some(stream => stream.codec_type === 'video'))) throw new Error('Faltan pistas en ' + format);
            console.log(JSON.stringify({ format, duration, codecs: probe.streams.map(stream => stream.codec_name), ok: true }));
        }
        console.log('OK: yt-dlp y FFmpeg descargan y recortan una fuente de 19 segundos a un tramo de 5 segundos.');
    } finally { server.closeAllConnections(); server.close(); console.log('Archivos de prueba: ' + work); }
})().catch(error => { console.error(error.stderr || error.message); process.exitCode = 1; });
