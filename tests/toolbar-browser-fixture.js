'use strict';
// Página aislada para revisar el CSS real de las barras sin una cuenta ni descargas.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1:19877');
    if (url.pathname === '/suite.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(fs.readFileSync(path.join(root, 'ClinicaPC-YouTube.user.js'))); return;
    }
    const layout = url.searchParams.get('layout') || 'modern';
    const header = '<h1>Video de prueba · botones de descarga</h1>';
    const meta = layout === 'modern' ? '<ytd-watch-metadata><div id="title">'+header+'</div><div id="top-row">Canal de prueba <span>Me gusta · Compartir · Guardar</span></div><p>Descripción del video</p></ytd-watch-metadata>' :
        layout === 'clipped' ? header+'<div id="actions" style="width:180px;height:40px;overflow:hidden">Acciones</div>' : header+'<p>Diseño sin los contenedores conocidos de YouTube.</p>';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><style>body{background:#111;color:#eee;font:16px Arial;margin:24px}main{max-width:1000px}ytd-watch-metadata{display:block}#top-row{display:flex;justify-content:space-between}a{color:#9df;margin-right:20px}.video{height:320px;background:linear-gradient(130deg,#283642,#324739);display:grid;place-items:center;border-radius:12px}h1{font-size:22px}</style><main><nav><a href="/watch?v=0e3GPea1Tyg&layout=modern">Diseño moderno</a><a href="/watch?v=0e3GPea1Tyg&layout=unknown">Diseño desconocido</a><a href="/watch?v=0e3GPea1Tyg&layout=clipped">Acciones recortadas</a></nav><p>Prueba visual aislada. No conecta con YouTube ni descarga archivos.</p><div hidden><div id="top-level-buttons-computed"></div></div><div class="video">REPRODUCTOR DE PRUEBA</div>'+meta+'</main><script>window.ytInitialPlayerResponse={streamingData:{formats:[{height:144}]}};window.GM_xmlhttpRequest=(request)=>{if(request.url.endsWith("/ping"))queueMicrotask(()=>request.onload({status:200,responseText:JSON.stringify({clipApi:1})}));return {abort(){}}};</script><script src="/suite.js"></script>');
});
server.listen(19877, '127.0.0.1', () => console.log('Prueba visual lista en http://127.0.0.1:19877/watch?v=0e3GPea1Tyg'));
