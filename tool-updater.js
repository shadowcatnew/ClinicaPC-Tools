'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { catalog, newer, version } = require('./update-catalog');
const { UpdateIO, hashFile } = require('./update-io');
const BINARIES = {
    node: [['node/node.exe', ['--version']]], deno: [['deno.exe', ['--version']]],
    ytdlp: [['yt-dlp.exe', ['--version']]], ffmpeg: [['ffmpeg.exe', ['-version']], ['ffprobe.exe', ['-version']]]
};
function readJSON(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (_) { return fallback; } }
function writeJSON(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2)); fs.renameSync(file + '.tmp', file); }
function safeRelative(file) {
    return typeof file === 'string' && file.length < 240 && !file.includes('\\') && !file.includes(':') && !file.startsWith('/') &&
        !file.split('/').some(part => !part || part === '.' || part === '..' || part.startsWith('.')) &&
        !/^(?:data|updates|cookies\.txt|config\.json|browser\.json|installation\.json)(?:\/|$)/i.test(file);
}
class ToolsUpdater {
    constructor({ root, dataDirectory, io = new UpdateIO(root), now = Date.now, restart = () => {}, log = console.log, providers = catalog }) {
        Object.assign(this, { root, dataDirectory, io, now, restart, log, providers });
        this.stateFile = path.join(dataDirectory, 'updates-state.json');
        this.state = readJSON(this.stateFile, { items: {} }); this.state.items ||= {};
        this.active = 0; this.pending = null; this.restarting = false;
        this.readyToRestart = fs.existsSync(path.join(dataDirectory, 'updates', 'pending.json'));
        if (['checking', 'downloading', 'restarting'].includes(this.state.phase)) this.state.phase = 'idle';
    }
    save() { this.state.updatedAt = this.now(); writeJSON(this.stateFile, this.state); }
    status() {
        if (this.state.phase === 'applying') {
            const external = readJSON(this.stateFile, this.state);
            if (external.phase !== 'applying') this.state = external;
            else if (this.now() - (external.lastApplied || this.now()) > 300000) {
                this.state.phase = 'error'; this.state.error = 'La verificación del reinicio quedó interrumpida. El servidor está activo; puedes volver a buscar actualizaciones.'; this.save();
            }
        }
        return { ...this.state, active: this.active, running: !!this.pending };
    }
    async acquire() {
        if (this.restarting) throw new Error('El servidor está reiniciándose para aplicar actualizaciones. Reintenta en unos segundos.');
        this.active++; let released = false;
        return () => {
            if (released) return; released = true; this.active--;
            if (!this.active && this.readyToRestart) this.commit();
            else if (!this.active && this.state.phase === 'waiting') { this.deferredTimer = setTimeout(() => this.check(this.deferredForce), 250); this.deferredTimer.unref(); }
        };
    }
    async run(operation) { const release = await this.acquire(); try { return await operation(); } finally { release(); } }
    async installed(id, folder = this.root) {
        const values = [];
        for (const [file, args] of BINARIES[id]) {
            try {
                const text = await this.io.probe(path.join(folder, file), args);
                const match = text.match(/(?:^|\s)v?(\d+(?:\.\d+){1,3})/);
                values.push(match ? version(match[1]) : '0.0');
            } catch (_) { values.push('0.0'); }
        }
        return values;
    }
    check(force = false) {
        this.status();
        if (this.pending) return this.pending;
        if (this.restarting) return Promise.resolve(false);
        if (this.state.phase === 'applying') {
            this.deferredForce = force || this.deferredForce;
            clearTimeout(this.deferredTimer);
            this.deferredTimer = setTimeout(() => this.check(this.deferredForce), 1000); this.deferredTimer.unref();
            return Promise.resolve(false);
        }
        this.readyToRestart ||= fs.existsSync(path.join(this.dataDirectory, 'updates', 'pending.json'));
        if (this.readyToRestart) { if (!this.active) this.commit(); else { this.state.phase = 'waiting'; this.save(); } return Promise.resolve(false); }
        const now = this.now();
        if (!force && (now - (this.state.lastSuccess || 0) < 86400000 || now - (this.state.lastAttempt || 0) < 3600000)) return Promise.resolve(false);
        if (this.active) { this.state.phase = 'waiting'; this.deferredForce = force || this.deferredForce; this.save(); return Promise.resolve(false); }
        this.deferredForce = false;
        this.pending = Promise.resolve().then(() => this.perform(force)).catch(error => {
            this.state.error = error.message; this.state.phase = 'error'; this.save(); this.log('[ACTUALIZADOR]', error.message); return false;
        }).finally(() => { this.pending = null; });
        return this.pending;
    }
    async perform(allowRejected = false) {
        this.state.lastAttempt = this.now(); this.state.error = null; this.state.phase = 'checking'; this.save();
        const source = readJSON(path.join(this.root, 'update-source.json'), {});
        const providers = await this.providers(this.io, source.repository);
        const work = path.join(this.dataDirectory, 'updates', 'jobs', crypto.randomUUID());
        const filesDir = path.join(work, 'files'); fs.mkdirSync(filesDir, { recursive: true });
        const entries = new Map(), changed = [], errors = [];
        let expectedVersion = readJSON(path.join(this.root, 'release.json'), {}).version;
        let runtime = readJSON(path.join(this.root, 'runtime-versions.json'), { tools: [] });
        let manifest = readJSON(path.join(this.root, 'manifest.json'), {});
        for (const [id, discover] of Object.entries(providers)) {
            let candidate, merging = false;
            try {
                candidate = await discover();
                if (!candidate) { this.state.items[id] = { name: 'Servidor y scripts', version: expectedVersion, status: 'current' }; continue; }
                const baseline = changed.includes('application') ? filesDir : this.root;
                const installed = id === 'application' ? [expectedVersion] : await this.installed(id, baseline);
                this.state.items[id] = { name: candidate.name, version: installed.join(' / '), available: candidate.version, status: 'current' };
                if (!installed.some(value => newer(candidate.version, value))) { this.save(); continue; }
                if (candidate.application && !allowRejected && candidate.version === this.state.rejectedVersion) throw new Error('Esta versión no pudo arrancar y se restauró la anterior. Se esperará una versión nueva; «Buscar actualizaciones ahora» permite reintentar.');
                this.state.phase = 'downloading'; this.state.items[id].status = 'downloading'; this.save();
                const archive = path.join(work, id + (candidate.direct ? '.exe' : '.zip'));
                await this.io.download(candidate.url, archive, candidate.sha256);
                const candidateDir = path.join(work, id); fs.mkdirSync(candidateDir, { recursive: true });
                let selected;
                if (candidate.application) {
                    await this.io.extract(archive, candidateDir, [{ entry: 'manifest.json', path: 'manifest.json' }, { entry: 'package-files.json', path: 'package-files.json' }]);
                    const appManifest = readJSON(path.join(candidateDir, 'manifest.json'), null);
                    const packageFiles = readJSON(path.join(candidateDir, 'package-files.json'), null);
                    if (!appManifest || !Array.isArray(packageFiles) || packageFiles.length > 200 || !packageFiles.every(safeRelative)) throw new Error('Paquete de programa inválido.');
                    selected = packageFiles.map(file => ({ entry: file, path: file }));
                    await this.io.extract(archive, candidateDir, selected);
                    for (const item of selected) if (!/^[a-f\d]{64}$/i.test(appManifest[item.path] || '') || (await hashFile(path.join(candidateDir, item.path))).toLowerCase() !== appManifest[item.path].toLowerCase()) throw new Error('Paquete de programa con integridad incorrecta: ' + item.path);
                    const release = readJSON(path.join(candidateDir, 'release.json'), {});
                    if (release.version !== candidate.version) throw new Error('La versión del paquete no coincide con la publicación.');
                    for (const tool of Object.keys(BINARIES)) if ((await this.installed(tool, candidateDir)).some(value => value === '0.0')) throw new Error('El nuevo programa contiene una herramienta incompatible con este equipo: ' + tool);
                    await this.io.probe(path.join(candidateDir, 'node/node.exe'), ['--check', path.join(candidateDir, 'server.js')]);
                    manifest = appManifest; runtime = readJSON(path.join(candidateDir, 'runtime-versions.json'), { tools: [] });
                    expectedVersion = candidate.version;
                } else if (candidate.direct) {
                    selected = [{ path: candidate.direct }]; fs.copyFileSync(archive, path.join(candidateDir, candidate.direct));
                } else { selected = candidate.files; await this.io.extract(archive, candidateDir, selected); }
                if (!candidate.application) {
                    const probed = await this.installed(id, candidateDir);
                    if (probed.some(value => value !== candidate.version)) throw new Error('La herramienta descargada no pasa la comprobación de versión.');
                }
                // Solo se incorporan archivos de un candidato después de verificarlo por completo.
                merging = true;
                for (const item of selected) {
                    if (!safeRelative(item.path)) throw new Error('Ruta de actualización inválida.');
                    const file = path.join(filesDir, item.path); fs.mkdirSync(path.dirname(file), { recursive: true });
                    fs.copyFileSync(path.join(candidateDir, item.path), file);
                    const digest = await hashFile(file); entries.set(item.path, { path: item.path, sha256: digest });
                    const tool = runtime.tools.find(tool => tool.file === item.path);
                    if (tool && !candidate.application) Object.assign(tool, { version: candidate.version, source: candidate.url, sha256: digest.toUpperCase() });
                }
                this.state.items[id].status = 'prepared'; changed.push(id);
            } catch (error) {
                if (merging) throw error;
                errors.push(id + ': ' + error.message);
                this.state.items[id] = { ...this.state.items[id], name: candidate?.name || id, status: 'error', error: error.message };
            }
            this.save();
        }
        this.state.error = errors.length ? errors.join('\n') : null;
        if (!errors.length) this.state.lastSuccess = this.now();
        if (!entries.size) {
            this.state.phase = errors.length ? 'error' : 'idle'; this.save();
            fs.rmSync(work, { recursive: true, force: true }); return !errors.length;
        }
        runtime.checkedAt = new Date(this.now()).toISOString().slice(0, 10);
        writeJSON(path.join(filesDir, 'runtime-versions.json'), runtime);
        entries.set('runtime-versions.json', { path: 'runtime-versions.json', sha256: await hashFile(path.join(filesDir, 'runtime-versions.json')) });
        for (const entry of entries.values()) manifest[entry.path] = entry.sha256.toUpperCase();
        writeJSON(path.join(filesDir, 'manifest.json'), manifest);
        entries.set('manifest.json', { path: 'manifest.json', sha256: await hashFile(path.join(filesDir, 'manifest.json')) });
        const plan = { schema: 1, root: this.root, work, expectedVersion, entries: [...entries.values()], tools: changed };
        writeJSON(path.join(this.dataDirectory, 'updates', 'pending.json'), plan);
        this.readyToRestart = true;
        if (this.active) { this.state.phase = 'waiting'; this.save(); }
        else this.commit();
        return true;
    }
    commit() {
        if (this.restarting || this.active || !this.readyToRestart) return;
        this.state.phase = 'restarting'; this.save(); this.restarting = true;
        this.log('[ACTUALIZADOR] Reinicio silencioso para aplicar actualizaciones verificadas.');
        this.restart();
    }
    start() {
        this.initialTimer = setTimeout(() => this.check(), 10000);
        this.timer = setInterval(() => this.check(), 15 * 60000);
        this.initialTimer.unref(); this.timer.unref();
    }
    stop() { clearTimeout(this.initialTimer); clearInterval(this.timer); clearTimeout(this.deferredTimer); }
}
module.exports = { ToolsUpdater, safeRelative, readJSON, writeJSON, BINARIES };
