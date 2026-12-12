'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { catalog } = require('../update-catalog');
const { UpdateIO, hashFile } = require('../update-io');
const { BINARIES } = require('../tool-updater');
const root = path.resolve(__dirname, '..'), work = path.join(root, '.runtime-downloads');
(async () => {
    fs.mkdirSync(work, { recursive: true });
    const io = new UpdateIO(root), providers = await catalog(io, 'shadowcatnew/ClinicaPC-Tools'), tools = [];
    for (const id of ['node', 'deno', 'ytdlp', 'ffmpeg']) {
        const candidate = await providers[id]();
        const archive = path.join(work, id + (candidate.direct ? '.exe' : '.zip'));
        console.log('Preparando ' + candidate.name + ' ' + candidate.version);
        await io.download(candidate.url, archive, candidate.sha256);
        if (candidate.direct) fs.copyFileSync(archive, path.join(root, candidate.direct));
        else await io.extract(archive, root, candidate.files);
        for (const [file, args] of BINARIES[id]) {
            const result = await io.probe(path.join(root, file), args);
            if (!result.includes(candidate.version)) throw new Error('No coincide la versión de ' + file);
            tools.push({ file, version: candidate.version, source: candidate.url, sha256: (await hashFile(path.join(root, file))).toUpperCase() });
        }
    }
    fs.writeFileSync(path.join(root, 'runtime-versions.json'), JSON.stringify({ checkedAt: new Date().toISOString().slice(0, 10), tools }, null, 2));
    if (path.resolve(work) === path.join(root, '.runtime-downloads')) fs.rmSync(work, { recursive: true, force: true });
})().catch(error => { console.error(error.message); process.exitCode = 1; });
