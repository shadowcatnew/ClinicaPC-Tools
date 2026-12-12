'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const CUE_TIMESTAMP = /^((?:\d{2,}:)?\d{2}:\d{2}[,.]\d{3})\s+-->\s+((?:\d{2,}:)?\d{2}:\d{2}[,.]\d{3})(?:\s.*)?$/;

function cleanSubtitleFile(content, format = 'srt') {
    const blocks = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[\t ]*\n+/);
    const seen = new Set();
    const output = [];
    let cues = 0, duplicatesRemoved = 0;
    for (const block of blocks) {
        const lines = block.split('\n');
        const timingIndex = lines.findIndex(line => CUE_TIMESTAMP.test(line.trim()));
        if (timingIndex < 0) { if (format === 'vtt' && block) output.push(block); continue; }
        const timing = lines[timingIndex].trim();
        const text = lines.slice(timingIndex + 1).join('\n').replace(/\u200B/g, '').trim();
        // Solo se elimina una repetición si coinciden texto y tiempos completos.
        // Una frase repetida en otro momento es un diálogo válido y se conserva.
        const key = timing.replace(/\s+/g, ' ') + '\n' + text.normalize('NFC').replace(/\s+/g, ' ');
        if (seen.has(key)) { duplicatesRemoved++; continue; }
        seen.add(key);
        cues++;
        const prefix = format === 'srt' ? String(cues) + '\n' :
            (timingIndex ? lines.slice(0, timingIndex).join('\n') + '\n' : '');
        output.push(prefix + timing + '\n' + text);
    }
    if (!cues) throw new Error('El archivo de subtítulos no contiene bloques de tiempo válidos.');
    return { content: output.join('\n\n') + '\n', cues, duplicatesRemoved };
}

function exportSubtitleText(content, format, options = {}) {
    const { removeNumbers = false, removeTimestamps = false, plainText = false } = options;
    if (!removeNumbers && !removeTimestamps && !plainText) return { content, extension: format };
    const blocks = [];
    for (const block of content.split(/\n[\t ]*\n+/)) {
        const lines = block.split('\n');
        const index = lines.findIndex(line => CUE_TIMESTAMP.test(line.trim()));
        if (index < 0) continue;
        const text = lines.slice(index + 1).join('\n').trim();
        if (plainText) {
            blocks.push(text.replace(/<\/?(?:c(?:\.[\w-]+)*|v|lang|b|i|u|font|ruby|rt)(?:\s[^>]*)?>/gi, '')
                .replace(/<\d{2}:\d{2}(?::\d{2})?\.\d{3}>/g, '')
                .replace(/&(amp|lt|gt|nbsp|quot|#39);/g, (_, entity) => ({ amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', '#39': "'" })[entity]));
        } else {
            blocks.push([!removeNumbers && String(blocks.length + 1), !removeTimestamps && lines[index], text].filter(Boolean).join('\n'));
        }
    }
    return { content: (plainText ? blocks.join(' ').replace(/\s+/g, ' ').trim() : blocks.join('\n\n')) + '\n', extension: 'txt' };
}

function subtitleFileName(title, language, format) {
    if (typeof title !== 'string' || !title.trim()) throw new Error('No se pudo obtener el título del video para nombrar el subtítulo.');
    const code = language.replace(/-orig$/i, '').toUpperCase();
    const prefix = 'Subtítulos ' + code + ' - ';
    const suffix = '.' + format;
    const cleanTitle = title.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim()
        .slice(0, Math.max(1, 200 - prefix.length - suffix.length)).replace(/[\uD800-\uDBFF]$/, '').replace(/[. ]+$/, '');
    if (!cleanTitle) throw new Error('El título del video no permite generar un nombre de archivo válido.');
    return prefix + cleanTitle + suffix;
}

function createSubtitleHandler({ exec, buildArgs, base, getConfig, resolveUnique }) {
    const execute = (args, options) => new Promise((resolve, reject) =>
        exec(args, options, (error, stdout, stderr) => error ? reject(error) : resolve({ stdout, stderr })));
    const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(id);
    const json = (res, status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(data));
    };
    return async function handle(req, res, url) {
        if (url.pathname === '/subtitles/list' && req.method === 'GET') {
            const id = url.searchParams.get('videoId');
            if (!validId(id)) { json(res, 400, { error: 'videoId inválido' }); return true; }
            try {
                const { stdout } = await execute([...buildArgs(), '--dump-single-json', '--skip-download', '--ignore-no-formats-error',
                    'https://www.youtube.com/watch?v=' + id], { timeout: 60000, maxBuffer: 20 * 1024 * 1024 });
                const metadata = JSON.parse(stdout);
                const subtitles = [];
                for (const [key, automatic] of [['subtitles', false], ['automatic_captions', true]]) {
                    for (const [code, formats] of Object.entries(metadata[key] || {})) {
                        if (code === 'live_chat' || !Array.isArray(formats) || !formats.length) continue;
                        subtitles.push({ language_code: code, language_name: formats.find(format => format.name)?.name || code,
                            automatic, formats: [...new Set(formats.map(format => format.ext).filter(Boolean))] });
                    }
                }
                json(res, 200, { subtitles, subtitlesApi: 2 });
            } catch (e) { json(res, 502, { error: 'No se pudieron listar los subtítulos: ' + e.message }); }
            return true;
        }
        if (url.pathname !== '/subtitles/download' || req.method !== 'POST') return false;
        let temporary;
        try {
            let body = '';
            for await (const chunk of req) {
                body += chunk;
                if (body.length > 16384) throw new Error('Solicitud demasiado grande');
            }
            const request = JSON.parse(body);
            const { videoId, lang, automatic = false, format = 'srt' } = request;
            const exportOptions = Object.fromEntries(['removeNumbers', 'removeTimestamps', 'plainText'].map(key =>
                [key, request[key] ?? getConfig()[key] ?? false]));
            if (!validId(videoId) || typeof lang !== 'string' || !/^[\w.-]{1,80}$/.test(lang) ||
                !['srt', 'vtt'].includes(format) || typeof automatic !== 'boolean' ||
                Object.values(exportOptions).some(value => typeof value !== 'boolean')) {
                json(res, 400, { error: 'Video, idioma o formato inválido' }); return true;
            }
            temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'clinicAPC-subs-'));
            await execute([...buildArgs(), '--ignore-no-formats-error',
                automatic ? '--no-write-subs' : '--no-write-auto-subs', automatic ? '--write-auto-subs' : '--write-subs',
                '--sub-langs', '^' + lang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$',
                '--sub-format', format + '/vtt/best', '--convert-subs', format,
                ...(automatic ? ['--sleep-subtitles', '60'] : []),
                '--ffmpeg-location', base, '--skip-download', '--write-info-json', '-o', path.join(temporary, '%(id)s.%(ext)s'),
                'https://www.youtube.com/watch?v=' + videoId], { timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
            const file = fs.readdirSync(temporary).find(name => name.endsWith('.' + format));
            if (!file) { json(res, 404, { error: 'YouTube no devolvió el subtítulo seleccionado. Actualiza los idiomas o conecta tu sesión y vuelve a intentarlo.' }); return true; }
            const metadata = JSON.parse(fs.readFileSync(path.join(temporary, videoId + '.info.json'), 'utf8'));
            const cleaned = cleanSubtitleFile(fs.readFileSync(path.join(temporary, file), 'utf8'), format);
            const exported = exportSubtitleText(cleaned.content, format, exportOptions);
            const name = subtitleFileName(metadata.title, lang, exported.extension);
            const output = getConfig().downloadPath;
            fs.mkdirSync(output, { recursive: true });
            const destination = resolveUnique(path.join(output, name));
            fs.writeFileSync(destination, exported.content, { encoding: 'utf8', flag: 'wx' });
            json(res, 200, { ok: true, path: destination, title: path.basename(destination), videoTitle: metadata.title,
                automatic, language: lang, format: exported.extension, duplicatesRemoved: cleaned.duplicatesRemoved });
        } catch (e) {
            if (/HTTP(?: Error)? 429|Too Many Requests/i.test(e.message || '')) {
                res.setHeader('Retry-After', '60');
                json(res, 429, { code: 'YOUTUBE_RATE_LIMIT', error: 'YouTube está limitando la descarga de subtítulos. Espera antes de reintentar o carga el idioma en YouTube y pulsa «Conectar sesión de YouTube».' });
            } else json(res, e instanceof SyntaxError ? 400 : 502, { error: e.message });
        }
        finally {
            if (temporary) {
                try { fs.rmSync(temporary, { recursive: true, force: true }); }
                catch (e) { console.warn('[SUBTÍTULOS] No se pudo limpiar la carpeta temporal:', e.message); }
            }
        }
        return true;
    };
}
module.exports = { createSubtitleHandler, cleanSubtitleFile, subtitleFileName, exportSubtitleText };
