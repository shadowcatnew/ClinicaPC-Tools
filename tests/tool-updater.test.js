'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ToolsUpdater, safeRelative } = require('../tool-updater');
const { UpdateIO, safeURL } = require('../update-io');
const { catalog, checksum, newer, sha, githubAsset } = require('../update-catalog');
function fixture(t, providers) {
    fs.mkdirSync(path.join(__dirname, '..', '.test-work'), { recursive: true });
    const root = fs.mkdtempSync(path.join(__dirname, '..', '.test-work', 'update-test-'));
    fs.writeFileSync(path.join(root, 'release.json'), '{"version":"9.0"}');
    fs.writeFileSync(path.join(root, 'update-source.json'), '{"repository":"shadowcatnew/ClinicaPC-Tools"}');
    fs.writeFileSync(path.join(root, 'runtime-versions.json'), '{"tools":[{"file":"yt-dlp.exe","version":"2026.1.1"}]}');
    fs.writeFileSync(path.join(root, 'yt-dlp.exe'), '2026.1.1');
    let now = 2000000000000, restarted = 0;
    const io = { async probe(file) { return fs.readFileSync(file, 'utf8'); }, async download(url, target) { fs.writeFileSync(target, '2026.2.2'); } };
    const options = { root, dataDirectory: path.join(root, 'data'), io, now: () => now, restart() { restarted++; }, log() {}, providers: async () => providers };
    const updater = new ToolsUpdater(options);
    t.after(() => { updater.stop(); fs.rmSync(root, { recursive: true, force: true }); });
    return { root, io, updater, options, advance(ms) { now += ms; }, get restarted() { return restarted; } };
}
const candidate = (v = '2026.2.2') => ({ id: 'ytdlp', name: 'yt-dlp', version: v, url: 'https://github.com/yt-dlp/yt-dlp/releases/download/' + v + '/yt-dlp.exe', sha256: 'a'.repeat(64), direct: 'yt-dlp.exe' });
test('versiones, sumas y orígenes: rechaza previews, URL no oficiales y rutas personales', () => {
    assert.ok(newer('v10.0', '9.9')); assert.equal(newer('9.0', '9.0.0'), false);
    assert.throws(() => newer('9.1-beta', '9.0'));
    assert.equal(checksum('a'.repeat(64)+'  file.zip', 'file.zip'), 'a'.repeat(64));
    assert.throws(() => sha('bad')); assert.throws(() => checksum('a'.repeat(64)+'  other.zip', 'file.zip'));
    for (const url of ['http://github.com/a', 'https://evil.example/a', 'https://github.com.evil.example/a', 'https://user:pass@github.com/a']) assert.throws(() => safeURL(url));
    assert.equal(safeURL('https://nodejs.org/dist/index.json').hostname, 'nodejs.org');
    for (const file of ['../cookie.txt','data/cookies.txt','C:/server.js','/server.js','.git/config','node/../cookie.txt','browser.json','node\\node.exe']) assert.equal(safeRelative(file), false);
    assert.ok(safeRelative('node/node.exe'));
    assert.throws(() => githubAsset({assets:[{name:'a',browser_download_url:'https://evil.example/a'}]}, 'a','owner/repo'));
});
test('elige Node LTS x64, Deno estable, yt-dlp y el par FFmpeg/FFprobe desde los proveedores', async () => {
    const digest = 'a'.repeat(64);
    const io = {
        async json(url) {
            if (url.includes('nodejs.org')) return [{version:'v27.0.0',lts:false,files:['win-x64-zip']},{version:'v26.15.0',lts:'LTS',files:['win-x64-zip']},{version:'v24.0.0',lts:'LTS',files:['win-x64-zip']}];
            if (url.includes('shadowcatnew/')) return null;
            const deno = url.includes('denoland'), repo = deno ? 'denoland/deno' : 'yt-dlp/yt-dlp', tag = deno ? 'v2.9.9' : '2026.12.06', name = deno ? 'deno-x86_64-pc-windows-msvc.zip' : 'yt-dlp.exe';
            return {tag_name:tag,assets:[{name,digest:'sha256:'+digest,browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}]};
        },
        async text(url) { return url.includes('SHASUMS') ? digest+'  node-v26.15.0-win-x64.zip' : url.endsWith('release-version') ? '9.1' : digest; }
    };
    const providers = await catalog(io,'shadowcatnew/ClinicaPC-Tools');
    assert.equal((await providers.node()).version,'26.15.0');
    assert.equal((await providers.deno()).version,'2.9.9'); assert.equal((await providers.ytdlp()).direct,'yt-dlp.exe');
    assert.deepEqual((await providers.ffmpeg()).files.slice(0,2).map(item=>item.path),['ffmpeg.exe','ffprobe.exe']);
    assert.equal(await providers.application(),null);
});
test('descarta una descarga con SHA-256 incorrecto y elimina su archivo', async t => {
    const f = fixture(t, {}), io = new UpdateIO(f.root), target = path.join(f.root, 'bad.zip');
    io.response = async () => new Response('bad download');
    await assert.rejects(io.download('https://github.com/test', target, '0'.repeat(64)), /SHA-256/);
    assert.equal(fs.existsSync(target),false);
});
test('comprobación diaria persistente; una herramienta actual no se descarga otra vez', async t => {
    let calls=0;
    const f = fixture(t,{ytdlp:async()=>{calls++;return candidate('2026.1.1');}});
    assert.equal(await f.updater.check(),true);assert.equal(calls,1);
    const release = await f.updater.acquire(); await f.updater.check(); assert.equal(f.updater.state.phase, 'idle'); release();
    const restarted = new ToolsUpdater(f.options); await restarted.check();assert.equal(calls,1);
    f.advance(86400000);await restarted.check();assert.equal(calls,2);restarted.stop();
});
test('prepara en segundo plano, espera una descarga nueva y reinicia únicamente al quedar libre', async t => {
    const f = fixture(t,{ytdlp:async()=>candidate()});
    let finishDownload, started;
    const downloading = new Promise(resolve=>{started=resolve;});
    f.io.download = async (url,target)=>{started();await new Promise(resolve=>{finishDownload=resolve;});fs.writeFileSync(target,'2026.2.2');};
    const checking = f.updater.check();await downloading;
    const release = await f.updater.acquire();assert.equal(f.updater.active,1);
    finishDownload();await checking;
    assert.equal(f.updater.state.phase,'waiting');assert.equal(f.restarted,0);
    assert.equal(fs.readFileSync(path.join(f.root,'yt-dlp.exe'),'utf8'),'2026.1.1');
    const plan = JSON.parse(fs.readFileSync(path.join(f.root,'data/updates/pending.json')));
    assert.ok(plan.entries.some(entry=>entry.path==='yt-dlp.exe'));
    release();assert.equal(f.restarted,1);assert.equal(f.updater.state.phase,'restarting');
    await assert.rejects(f.updater.acquire(), /reiniciándose/);
});
test('las descargas activas aplazan la búsqueda y un fallo permite reintentar en una hora', async t => {
    let calls=0;
    const f = fixture(t,{ytdlp:async()=>{calls++;throw Error('offline');}});
    const release=await f.updater.acquire();await f.updater.check(true);assert.equal(calls,0);
    release();f.updater.stop();await f.updater.check(true);assert.equal(calls,1);assert.match(f.updater.state.error,/offline/);
    await f.updater.check();assert.equal(calls,1);f.advance(3600000);await f.updater.check();assert.equal(calls,2);
    assert.equal(await f.updater.run(async()=> 'disponible'),'disponible');
});
test('una versión descargada incorrecta y un paquete con rutas privadas no llegan a instalación', async t => {
    const f=fixture(t,{ytdlp:async()=>candidate()});f.io.download=async(url,target)=>fs.writeFileSync(target,'2026.1.1');
    await f.updater.check(true);assert.match(f.updater.state.error,/versión/);assert.equal(f.restarted,0);
    assert.equal(fs.existsSync(path.join(f.root,'data/updates/pending.json')),false);
    const p=fixture(t,{application:async()=>({...candidate('10.0'),application:true,direct:undefined})});
    p.io.extract=async(archive,destination)=>{
        fs.writeFileSync(path.join(destination,'manifest.json'),'{}');fs.writeFileSync(path.join(destination,'package-files.json'),'["data/cookies.txt"]');
    };
    await p.updater.check(true);assert.match(p.updater.state.error,/Paquete de programa inválido/);assert.equal(p.restarted,0);
});
test('FFmpeg y FFprobe se verifican como un par; un componente incorrecto impide reemplazar ambos', async t => {
    const f=fixture(t,{ffmpeg:async()=>({name:'FFmpeg y FFprobe',version:'9.2',url:'https://www.gyan.dev/update.zip',sha256:'a'.repeat(64),files:[{entry:'ffmpeg.exe',path:'ffmpeg.exe'},{entry:'ffprobe.exe',path:'ffprobe.exe'}]})});
    for(const file of ['ffmpeg.exe','ffprobe.exe'])fs.writeFileSync(path.join(f.root,file),'9.1');
    f.io.extract=async(archive,destination)=>{fs.writeFileSync(path.join(destination,'ffmpeg.exe'),'9.2');fs.writeFileSync(path.join(destination,'ffprobe.exe'),'9.1');};
    await f.updater.check(true);assert.equal(f.restarted,0);
    assert.match(f.updater.state.error,/versión/);assert.equal(fs.readFileSync(path.join(f.root,'ffmpeg.exe'),'utf8'),'9.1');
});
test('un paquete completo prepara servidor, módulos nuevos y runtimes; una versión rechazada requiere reintento expreso', async t => {
    const files={'server.js':'console.log("prueba");','release.json':'{"version":"10.0"}','node/node.exe':'v26.15.0','deno.exe':'deno 2.9.9','yt-dlp.exe':'2026.12.06','ffmpeg.exe':'ffmpeg version 9.1','ffprobe.exe':'ffprobe version 9.1','new-helper.js':'module.exports = {};'};
    const manifest=Object.fromEntries(Object.entries(files).map(([name,value])=>[name,crypto.createHash('sha256').update(value).digest('hex')]));
    const f=fixture(t,{application:async()=>({...candidate('10.0'),application:true,direct:undefined})});
    f.io.extract=async(archive,destination,selected)=>{
        for(const entry of selected){const output=path.join(destination,entry.path);fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,entry.path==='manifest.json'?JSON.stringify(manifest):entry.path==='package-files.json'?JSON.stringify(Object.keys(files)):files[entry.path]);}
    };
    f.updater.state.rejectedVersion='10.0';await f.updater.check(false);assert.equal(f.restarted,0);assert.match(f.updater.state.error,/no pudo arrancar/);
    await f.updater.check(true);assert.equal(f.restarted,1);
    const plan=JSON.parse(fs.readFileSync(path.join(f.root,'data/updates/pending.json')));
    assert.equal(plan.expectedVersion,'10.0');assert.ok(plan.entries.some(entry=>entry.path==='new-helper.js'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'release.json'))).version,'9.0');
});
test('no admite otra actualización mientras el ayudante verifica el servidor reiniciado', async t => {
    let calls=0;
    const f=fixture(t,{ytdlp:async()=>{calls++;return candidate('2026.1.1');}});
    f.updater.state.phase='applying';f.updater.state.lastApplied=f.options.now();f.updater.save();
    await f.updater.check(true);assert.equal(calls,0);assert.equal(f.updater.status().phase,'applying');
    const saved=JSON.parse(fs.readFileSync(f.updater.stateFile));saved.phase='idle';fs.writeFileSync(f.updater.stateFile,JSON.stringify(saved));
    assert.equal(f.updater.status().phase,'idle');await f.updater.check(true);assert.equal(calls,1);
});
