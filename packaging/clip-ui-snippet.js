    function createClipControls(panel, type) {
        const box = document.createElement('fieldset'); box.id = type + '-clip';
        box.setAttribute('data-video-id', new URLSearchParams(location.search).get('v') || '');
        box.style.cssText = 'border:1px solid #444;border-radius:8px;margin:0 0 10px;padding:8px;color:#ddd';
        const label = document.createElement('label'); label.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer';
        const enabled = document.createElement('input'); enabled.type = 'checkbox'; enabled.id = type + '-clip-enabled';
        label.appendChild(enabled); const caption = document.createElement('span'); caption.textContent = 'Recortar (opcional)'; label.appendChild(caption); box.appendChild(label);
        const fields = document.createElement('div'); fields.hidden = true; fields.style.marginTop = '8px';
        for (const [part, title] of [['start', 'Inicio'], ['end', 'Final']]) {
            const row = document.createElement('label'); row.style.cssText = 'display:block;margin-bottom:8px';
            const name = document.createElement('span'); name.textContent = title; row.appendChild(name);
            const input = document.createElement('input'); input.type = 'text'; input.id = type + '-clip-' + part;
            input.placeholder = part === 'start' ? '00:00:00' : '00:01:00'; input.value = part === 'start' ? '00:00:00' : '';
            input.setAttribute('aria-label', title + ' del recorte');
            input.style.cssText = 'display:block;box-sizing:border-box;width:100%;margin-top:4px;padding:6px;background:#1a1a1a;color:white;border:1px solid #555;border-radius:5px'; row.appendChild(input); fields.appendChild(row);
            const current = document.createElement('button'); current.type = 'button'; current.textContent = title + ' en posición actual';
            current.style.cssText = 'margin:0 4px 8px 0;padding:5px;border:1px solid #555;border-radius:5px;background:#292929;color:white;cursor:pointer';
            current.addEventListener('click', () => {
                const player = document.querySelector('video');
                if (player && Number.isFinite(player.currentTime)) input.value = clipTools.clipTimeLabel(Math.floor(player.currentTime * 1000) / 1000);
            }); fields.appendChild(current);
        }
        const help = document.createElement('small'); help.style.cssText = 'display:block;font-size:11px;line-height:1.45;color:#aaa'; help.textContent = 'Usa hh:mm:ss, mm:ss o segundos. Se descargará solo ese tramo. El corte preciso puede tardar más.'; fields.appendChild(help);
        enabled.addEventListener('change', () => { fields.hidden = !enabled.checked; });
        box.appendChild(fields); panel.appendChild(box);
    }
    function readClipSelection(type) {
        const box = document.getElementById(type + '-clip'), enabled = document.getElementById(type + '-clip-enabled');
        if (!enabled?.checked) return null;
        if (box.getAttribute('data-video-id') !== new URLSearchParams(location.search).get('v')) throw new Error('Cambiaste de video. Cierra y abre el panel para elegir otro recorte.');
        const range = clipTools.normalizeClip({ start: clipTools.parseClipTime(document.getElementById(type + '-clip-start').value || '0'), end: clipTools.parseClipTime(document.getElementById(type + '-clip-end').value) });
        const duration = document.querySelector('video')?.duration;
        if (Number.isFinite(duration) && duration > 0 && (range.start >= duration || range.end > duration + 0.1)) throw new Error('El recorte supera la duración del video (' + clipTools.clipTimeLabel(Math.floor(duration)) + ').');
        return range;
    }
    function refreshClipVideo(type) {
        const box = document.getElementById(type + '-clip');
        const id = new URLSearchParams(location.search).get('v') || '';
        if (box && box.getAttribute('data-video-id') !== id) {
            box.setAttribute('data-video-id', id);
            const enabled = document.getElementById(type + '-clip-enabled'); enabled.checked = false;
            document.getElementById(type + '-clip-start').value = '00:00:00'; document.getElementById(type + '-clip-end').value = '';
            enabled.dispatchEvent(new Event('change'));
        }
    }
