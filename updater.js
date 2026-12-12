'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// Exclusión entre la actualización del ejecutable y cualquier uso de yt-dlp.
class YtDlpUpdater {
    constructor({ executable, stateFile, env, execute = execFile, now = Date.now, log = console.log }) {
        Object.assign(this, { executable, stateFile, env, execute, now, log });
        this.active = 0;
        this.pending = null;
        try { this.state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); }
        catch (_) { this.state = {}; }
    }

    async run(operation) {
        while (this.pending) await this.pending;
        this.active++;
        try { return await operation(); }
        finally { this.active--; }
    }

    check() {
        if (this.pending) return this.pending;
        const now = this.now();
        if (this.active || now - (this.state.lastSuccess || 0) < 86400000 ||
            now - (this.state.lastAttempt || 0) < 3600000) return Promise.resolve(false);
        this.pending = new Promise(resolve => {
            // Ejecutar en el siguiente turno permite establecer el bloqueo antes del callback.
            setImmediate(() => {
                this.state.lastAttempt = now;
                const finish = (err, stdout, stderr) => {
                    if (!err) this.state.lastSuccess = this.now();
                    this.state.error = err ? String(stderr || err.message).slice(-2000) : null;
                    this.state.result = String(stdout || '').slice(-2000);
                    try {
                        fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
                        fs.writeFileSync(this.stateFile + '.tmp', JSON.stringify(this.state, null, 2));
                        fs.renameSync(this.stateFile + '.tmp', this.stateFile);
                    } catch (e) { this.log('[ACTUALIZADOR] No se pudo guardar el estado:', e.message); }
                    this.log('[ACTUALIZADOR]', err ? 'Error; se reintentará en una hora.' : 'yt-dlp comprobado/actualizado.', this.state.error || this.state.result);
                    this.pending = null;
                    resolve(!err);
                };
                try {
                    this.execute(this.executable, ['--ignore-config', '--update-to', 'stable'], {
                        windowsHide: true, timeout: 180000, maxBuffer: 1024 * 1024, env: this.env
                    }, finish);
                } catch (e) { finish(e, '', ''); }
            });
        });
        return this.pending;
    }

    start() {
        this.initialTimer = setTimeout(() => this.check(), 10000);
        this.timer = setInterval(() => this.check(), 15 * 60000);
        this.initialTimer.unref();
        this.timer.unref();
    }
}
module.exports = { YtDlpUpdater };
