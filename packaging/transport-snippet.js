    // Transporte de Tampermonkey: conexión local y progreso sin depender del fetch de YouTube.
    function fetch(url, options = {}) {
        return new Promise((resolve, reject) => {
            let controller, started = false, offset = 0, finished = false;
            const stream = new ReadableStream({ start(value) { controller = value; } });
            const encoder = new TextEncoder();
            const begin = response => {
                if (started || !response.status) return;
                started = true;
                resolve(new Response(stream, { status: response.status, statusText: response.statusText || '' }));
            };
            const append = response => {
                begin(response);
                const text = response.responseText || '';
                if (text.length > offset) {
                    controller.enqueue(encoder.encode(text.slice(offset)));
                    offset = text.length;
                }
            };
            const fail = error => {
                if (finished) return;
                finished = true;
                if (started) controller.error(error);
                else reject(error);
            };
            const xhr = GM_xmlhttpRequest({
                method: options.method || 'GET', url: String(url),
                headers: options.headers || {}, data: options.body,
                anonymous: true, timeout: 12 * 60 * 60 * 1000,
                onreadystatechange: response => { if (response.readyState >= 2) begin(response); },
                onprogress: response => { if (!finished) append(response); },
                onload: response => {
                    if (finished) return;
                    if (!response.status) { fail(new Error('Servidor local no disponible')); return; }
                    append(response); finished = true; controller.close();
                },
                onerror: () => fail(new Error('No se pudo conectar con el servidor local')),
                ontimeout: () => fail(new Error('Tiempo de espera agotado')),
                onabort: () => fail(new DOMException('Solicitud cancelada', 'AbortError'))
            });
            if (options.signal) {
                const abort = () => { fail(options.signal.reason || new DOMException('Solicitud cancelada', 'AbortError')); xhr.abort(); };
                if (options.signal.aborted) abort();
                else options.signal.addEventListener('abort', abort, { once: true });
            }
        });
    }
