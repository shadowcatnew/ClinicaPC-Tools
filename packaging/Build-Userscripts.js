'use strict';
const fs = require('fs');
const path = require('path');

const SUITE_FILE = 'ClinicaPC-YouTube.user.js';
function buildSuite(root = path.resolve(__dirname, '..')) {
    const version = JSON.parse(fs.readFileSync(path.join(root, 'release.json'), 'utf8')).version;
    const header = `// ==UserScript==
// @name         ClinicaPC YouTube - AUDIO, VIDEO y SUBTÍTULOS
// @namespace    ClinicaPC-Tools
// @version      ${version}
// @description  Los tres botones de descarga con sus ajustes en una sola instalación.
// @match        https://*.youtube.com/*
// @match        http://127.0.0.1:9876/instalar*
// @grant        GM_xmlhttpRequest
// @grant        GM_cookie
// @connect      127.0.0.1
// @run-at       document-idle
// @noframes
// @downloadURL  https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/${SUITE_FILE}
// @updateURL    https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/${SUITE_FILE}
// ==/UserScript==

`;
    const scripts = ['MP3', 'MP4', 'Subtitulos'].map(type => {
        const file = path.join(root, 'YouTube-' + type + '-PRO.user.js');
        let source = fs.readFileSync(file, 'utf8');
        source = source.replace(/^\/\/ @version\s+.*$/m, '// @version      ' + version);
        const toolbar = fs.readFileSync(path.join(root, 'packaging', 'button-toolbar-snippet.js'), 'utf8').trimEnd();
        if (source.includes('// BEGIN CPC BUTTON TOOLBAR')) source = source.replace(/    \/\/ BEGIN CPC BUTTON TOOLBAR[\s\S]*?    \/\/ END CPC BUTTON TOOLBAR/, toolbar);
        else source = source.replace('    // BEGIN CPC PANEL DOCK', toolbar + '\n\n    // BEGIN CPC PANEL DOCK');
        if (type !== 'Subtitulos') {
            const tools = fs.readFileSync(path.join(root, 'clip.js'), 'utf8');
            const ui = fs.readFileSync(path.join(root, 'packaging', 'clip-ui-snippet.js'), 'utf8');
            const clip = '    // BEGIN CPC CLIP CONTROLS\n    const clipTools = (() => { const module = {exports:{}};\n' + tools + '\nreturn module.exports; })();\n' + ui + '\n    // END CPC CLIP CONTROLS';
            if (source.includes('// BEGIN CPC CLIP CONTROLS')) source = source.replace(/    \/\/ BEGIN CPC CLIP CONTROLS[\s\S]*?    \/\/ END CPC CLIP CONTROLS/, clip);
            else source = source.replace('    // BEGIN CPC PANEL DOCK', clip + '\n\n    // BEGIN CPC PANEL DOCK');
        }
        fs.writeFileSync(file, source, 'utf8');
        if (!source.includes('// ==/UserScript==')) throw new Error('Falta la cabecera de ' + type);
        return source.slice(source.indexOf('// ==/UserScript==') + '// ==/UserScript=='.length).trim();
    });
    const output = header + `(function () {\nif (location.hostname === '127.0.0.1' && location.pathname.startsWith('/instalar')) {\n` +
        `document.documentElement.setAttribute('data-clinicapc-suite', '${version}');\nreturn;\n}\n` +
        scripts.map(source => 'try {\n' + source + '\n} catch (error) { console.error("ClinicaPC: no se pudo iniciar un módulo", error); }').join('\n\n;\n\n') + '\n})();\n';
    fs.writeFileSync(path.join(root, SUITE_FILE), output, 'utf8');
    return output;
}
if (require.main === module) { buildSuite(); console.log('Complemento único generado.'); }
module.exports = { buildSuite, SUITE_FILE };
