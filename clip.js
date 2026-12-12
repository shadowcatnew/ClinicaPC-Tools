'use strict';
function parseClipTime(value) {
    const text = String(value ?? '').trim().replace(',', '.');
    if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(text)) throw new Error('Usa segundos, mm:ss o hh:mm:ss (por ejemplo 01:30).');
    const parts = text.split(':').map(Number);
    if (parts.length > 1 && parts.slice(1).some(part => part >= 60)) throw new Error('Los minutos y segundos después de «:» deben ser menores que 60.');
    const seconds = parts.reduce((total, part) => total * 60 + part, 0);
    if (!Number.isFinite(seconds) || seconds > Number.MAX_SAFE_INTEGER / 1000) throw new Error('Tiempo de recorte demasiado grande.');
    return Math.round(seconds * 1000) / 1000;
}
function normalizeClip(clip) {
    if (clip === undefined || clip === null) return null;
    if (typeof clip !== 'object' || Array.isArray(clip) || typeof clip.start !== 'number' || typeof clip.end !== 'number' ||
        !Number.isFinite(clip.start) || !Number.isFinite(clip.end) || clip.start < 0 || clip.end > Number.MAX_SAFE_INTEGER / 1000) throw new Error('Inicio y final del recorte no válidos.');
    const start = Math.round(clip.start * 1000) / 1000, end = Math.round(clip.end * 1000) / 1000;
    if (end <= start) throw new Error('El final del recorte debe ser mayor que el inicio.');
    return { start, end };
}
function clipArgs(clip) {
    const range = normalizeClip(clip);
    return range ? ['--download-sections', '*' + range.start + '-' + range.end, '--force-keyframes-at-cuts'] : [];
}
function clipTimeLabel(seconds) {
    const whole = Math.floor(seconds);
    return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60].map(part => String(part).padStart(2, '0')).join(':') + (seconds % 1 ? '.' + String(Math.round((seconds % 1) * 1000)).padStart(3, '0') : '');
}
function clipTitle(title, clip) {
    return clip ? title + ' [Recorte ' + clipTimeLabel(clip.start).replace(/:/g, '-') + ' a ' + clipTimeLabel(clip.end).replace(/:/g, '-') + ']' : title;
}
module.exports = { parseClipTime, normalizeClip, clipArgs, clipTimeLabel, clipTitle };
