'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cleanSubtitleFile, subtitleFileName, exportSubtitleText } = require('../subtitles');

test('elimina bloques duplicados con el mismo tiempo y conserva repeticiones de diálogo en otros momentos', () => {
    const source = '\uFEFF1\r\n00:00:00,133 --> 00:00:01,934\r\n\u200BHola\u200B\r\n\r\n' +
        '2\r\n00:00:00,133 --> 00:00:01,934\r\nHola\r\n\r\n' +
        '3\r\n00:00:04,000 --> 00:00:05,000\r\nHola\r\n\r\n' +
        '4\r\n00:00:04,000 --> 00:00:05,000\r\nOtra persona\r\n';
    const result = cleanSubtitleFile(source);
    assert.equal(result.duplicatesRemoved, 1);
    assert.equal(result.cues, 3);
    assert.equal((result.content.match(/Hola/g) || []).length, 2);
    assert.match(result.content, /3\n00:00:04,000 --> 00:00:05,000\nOtra persona/);
    assert.doesNotMatch(result.content, /\u200B/);
});

test('exporta numeración, hora y texto plano de forma independiente sin borrar números del diálogo', () => {
    const input = '1\n00:00:00,000 --> 00:00:01,000\n<i>Tenemos 456</i>\npersonas &amp; más\n\n2\n00:00:02,000 --> 00:00:03,000\nHola de nuevo\n';
    assert.deepEqual(exportSubtitleText(input, 'srt'), { content: input, extension: 'srt' });
    const numbers = exportSubtitleText(input, 'srt', { removeNumbers: true });
    assert.equal(numbers.extension, 'txt');
    assert.match(numbers.content, /^00:00:00/);
    assert.match(numbers.content, /Tenemos 456/);
    const time = exportSubtitleText(input, 'srt', { removeTimestamps: true });
    assert.match(time.content, /^1\n/);
    assert.doesNotMatch(time.content, /-->/);
    const both = exportSubtitleText(input, 'srt', { removeNumbers: true, removeTimestamps: true });
    assert.match(both.content, /^<i>Tenemos 456/);
    assert.match(both.content, /\n\nHola/);
    const plain = exportSubtitleText(input, 'srt', { plainText: true });
    assert.equal(plain.extension, 'txt');
    assert.equal(plain.content.trim(), 'Tenemos 456 personas & más Hola de nuevo');
});

test('conserva cabecera, identificadores y tiempos de VTT al quitar duplicados', () => {
    const result = cleanSubtitleFile('WEBVTT\n\nuno\n00:00:01.000 --> 00:00:02.000\nHola\n\n' +
        'dos\n00:00:01.000 --> 00:00:02.000\nHola\n', 'vtt');
    assert.equal(result.duplicatesRemoved, 1);
    assert.match(result.content, /^WEBVTT\n\nuno\n/);
    assert.equal(result.cues, 1);
});

test('nombres con título, idioma y región y caracteres permitidos por Windows', () => {
    assert.equal(subtitleFileName('Mi video', 'es', 'srt'), 'Subtítulos ES - Mi video.srt');
    assert.equal(subtitleFileName('Mi video', 'en-US', 'vtt'), 'Subtítulos EN-US - Mi video.vtt');
    assert.equal(subtitleFileName('Original', 'en-orig', 'srt'), 'Subtítulos EN - Original.srt');
    assert.equal(subtitleFileName('Prueba: <uno>? / dos. ', 'pt-BR', 'srt'), 'Subtítulos PT-BR - Prueba uno dos.srt');
    assert.ok(subtitleFileName('🎬'.repeat(200), 'es', 'srt').length <= 200);
    assert.throws(() => subtitleFileName('', 'es', 'srt'), /título/);
    assert.throws(() => cleanSubtitleFile('archivo vacío'), /bloques/);
});
