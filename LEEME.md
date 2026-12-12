# ClinicaPC-Tools 9.0 · Servidor de descarga YT

## Para enviar a otro equipo

Envía únicamente `dist/ClinicaPC-Tools-Setup.exe`. Incluye servidor, Node.js, Deno, FFmpeg, FFprobe, yt-dlp y los botones. Windows 10/11 x64. No requiere instalar Python ni Node.js, ni permisos de administrador.

1. Ejecuta el setup. Se instala para ese usuario en `%LOCALAPPDATA%\ClinicaPC-Tools` y pregunta en qué navegador quieres configurarlo: **Opera, Opera GX, Chrome, Edge o Firefox**. Elige uno y pulsa **Continuar**. Si no se detecta, **Examinar** permite seleccionar su ejecutable, también en instalaciones portables.
2. La guía se abre en el navegador elegido. Pulsa **Abrir Tampermonkey** y confirma su instalación en la tienda de ese navegador. En Opera y Opera GX se abre el catálogo de Opera. Pulsa **Abrir el permiso de scripts** y comprueba que Tampermonkey esté activado; habilita **Permitir scripts de usuario** o **Modo de desarrollador** si lo solicita. Firefox usa su propio administrador de complementos.
3. Pulsa **Instalar los 3 botones juntos** y confirma **Instalar** una sola vez. El complemento **ClinicaPC YouTube - AUDIO, VIDEO y SUBTÍTULOS** incluye los tres botones.
4. Vuelve a la guía, pulsa **Comprobar instalación** y abre YouTube. Recarga las pestañas de YouTube que ya estuvieran abiertas.

Las confirmaciones de la extensión y sus permisos se completan en el navegador. El setup prepara los archivos y abre las pantallas correspondientes; no modifica los perfiles ni concede permisos del navegador por su cuenta.

Si se muestra el código en lugar de la pantalla de instalación, la misma guía incluye **Copiar dirección** para Tampermonkey → Panel de control → Utilidades → Instalar desde URL. También ofrece **Copiar complemento** para pegarlo en un script nuevo, sin descargar tres archivos separados.

Si ya tenías los tres scripts individuales, desactívalos en Tampermonkey al usar el complemento único. Se conservan las versiones individuales como alternativa en la guía.

## Inicio automático y segundo plano

El setup crea **Servidor de descarga YT** en la carpeta Inicio del usuario. Al entrar en Windows inicia el servidor automáticamente, sin consola, con ese nombre en el Administrador de tareas. Puede verse además su proceso hijo `node.exe`. Es un proceso por usuario; empieza al iniciar sesión y solo escucha en `127.0.0.1:9876`.

**Instalar botones YouTube** abre la guía en el navegador que elegiste e inicia el servidor si hace falta. Está disponible en el escritorio y el menú Inicio. La elección se guarda en `data/browser.json`; **Elegir o cambiar navegador** permite modificarla. Si el navegador se elimina o cambia de ubicación, se pide elegirlo de nuevo. No se cambia automáticamente a Chrome. Cada navegador necesita su propia instalación de Tampermonkey y del complemento.

El servidor, los scripts, yt-dlp, Node.js LTS, Deno, FFmpeg y FFprobe se comprueban cada 24 horas mientras el servidor está activo. Si el equipo estaba apagado, comprueba el vencimiento al arrancar. La guía permite **Buscar actualizaciones ahora** y muestra las versiones y los errores.

El programa consulta las publicaciones estables de [shadowcatnew/ClinicaPC-Tools](https://github.com/shadowcatnew/ClinicaPC-Tools/releases). Las herramientas se consultan directamente en Node.js, los repositorios oficiales de Deno/yt-dlp y las compilaciones de FFmpeg de Gyan. Descarga por HTTPS, verifica SHA-256 y comprueba que los ejecutables funcionen antes de preparar la instalación. Una herramienta que falle no se reemplaza.

Las descargas de actualizaciones se preparan en segundo plano; el reemplazo espera a que terminen todas las operaciones activas. Un ayudante externo permite reemplazar también Node y el propio lanzador, reiniciando sin ventanas. Si el servidor actualizado no arranca, se restaura la copia anterior. Una versión del programa que haya fallado no se vuelve a aplicar automáticamente hasta que se publique otra; el botón de búsqueda permite reintentar expresamente. Si falla la red o una comprobación, reintenta después de una hora. Se conserva la última copia de recuperación en `data/updates/jobs` y se limpian los demás temporales del actualizador.

Tampermonkey comprueba el complemento desde los archivos de la última publicación de GitHub, aunque el servidor local no esté abierto. La instalación inicial y las confirmaciones de permisos las realiza el usuario; después se usan las actualizaciones de Tampermonkey. La propia extensión se actualiza mediante la tienda del navegador. La guía sigue ofreciendo **Instalar los 3 botones juntos** para forzar una actualización.

## Descargas y ajustes

Los tres botones se agrupan en una barra propia bajo la información del video. Se ignoran contenedores ocultos de YouTube. En diseños desconocidos o barras de acciones recortadas, la barra aparece flotante abajo a la izquierda y se reubica si termina de cargar la información. Su **×** la oculta hasta recargar la página, sin guardar esa decisión de forma permanente. No depende de la conexión al servidor. Se recupera al cambiar de video y se oculta en pantalla completa o al salir de la página del video.

Los paneles comparten la esquina inferior derecha. Cada panel nuevo se abre a la izquierda; al cerrar uno se compactan.

La guía diferencia entre complemento ejecutándose, versión antigua y complemento no detectado. Si Tampermonkey dice que está activado pero la guía no lo detecta, revisa los permisos para ejecutar scripts y el acceso a YouTube y a la guía local. Después de actualizar el setup, pulsa **Instalar los 3 botones juntos**, confirma **Actualizar** en Tampermonkey y recarga YouTube: sustituir el servidor no actualiza inmediatamente el script de un navegador que aún conserve la versión anterior.

Cada botón tiene sus propios ajustes de carpeta y formato. Los videos públicos se intentan descargar sin pedir cookies. Si YouTube exige autenticación, los paneles ofrecen la conexión de sesión. **Conectar sesión de YouTube** guarda las cookies en este equipo; no se incluyen en el setup que se envía a otra persona.

AUDIO y VIDEO incluyen **Recortar (opcional)**: activa la casilla, introduce **Inicio** y **Final** en segundos, `mm:ss` o `hh:mm:ss` y pulsa Descargar. Los botones **Inicio/Final en posición actual** toman el tiempo del reproductor. Si desactivas la casilla, se descarga el archivo completo. El final debe ser mayor que el inicio y estar dentro de la duración del video. Los archivos llevan `[Recorte inicio a final]` en el nombre. Se usan las secciones temporales de yt-dlp y FFmpeg; el corte preciso puede necesitar recodificar y tardar más. Al abrir otro video se desactiva el recorte anterior.

SUBTÍTULOS permite elegir pistas manuales y automáticas, incluidos los idiomas traducidos ofrecidos por YouTube. Las automáticas esperan 60 segundos antes de solicitar el archivo para dar tiempo a su preparación. Si YouTube sigue respondiendo con HTTP 429 se informa del límite, sin afirmar que el video no tiene subtítulos.

Los archivos se nombran `Subtítulos ES - Título del video.srt`, `Subtítulos EN-US - Título del video.vtt`, etc. Se eliminan los bloques duplicados que tengan idénticos tiempos y texto. Las repeticiones del diálogo en otros momentos se conservan. La tuerca permite **Eliminar numeración**, **Eliminar hora** y **Eliminar renglones (texto plano)**. Estas opciones exportan TXT; texto plano une el diálogo en un párrafo sin numeración ni tiempos.

## Datos y desinstalación

Preferencias, cookies y registros: `%LOCALAPPDATA%\ClinicaPC-Tools\data`. El setup conserva esos datos al reinstalar. `runtime-versions.json` enumera las versiones, fuentes oficiales y hashes SHA-256 de las herramientas incluidas, comprobadas el 12 de diciembre de 2026.

Desinstala desde Aplicaciones de Windows, el menú Inicio o `Desinstalar.cmd`. Se retiran el servidor y su inicio automático, conservando las descargas y `data`. `Desinstalar.ps1 -RemoveData` elimina también las preferencias. El complemento se retira desde Tampermonkey.

## Reconstrucción

Ejecuta `powershell -NoProfile -ExecutionPolicy Bypass -File packaging\Build.ps1`. Genera el complemento único a partir de los tres scripts, compila el lanzador y el setup, y crea el EXE, un ZIP alternativo y sus hashes en `dist`. `tests/packaging-smoke.ps1` verifica el EXE en una carpeta aislada sin registrar inicio automático ni cambiar la instalación activa.

Para preparar herramientas en una copia limpia, ejecuta `node packaging/Fetch-Runtime.js` con Node instalado. Para publicar una versión nueva, cambia `release.json`, sube el código a `main` y ejecuta el workflow **Verificar y publicar instalador**, marcando **publish**. La compilación genera las versiones de los scripts, el instalador y el lanzador desde `release.json`. El workflow comprueba el paquete y la recuperación antes de publicar. Alternativamente, después de compilar y probar localmente, `node packaging/Publish-GitHub.js` sube los archivos a un borrador, verifica los hashes y lo publica cuando están completos. Usa la sesión de Git o `GH_TOKEN`; las credenciales nunca se guardan en la aplicación.

El EXE no está firmado digitalmente. El paquete contiene solo los archivos seleccionados en el manifiesto, sin registros, preferencias personales, cookies ni servidores antiguos.

## Fuentes y licencias

- [Tampermonkey: permiso para ejecutar scripts](https://www.tampermonkey.net/faq.php?locale=en&q=Q209).
- [Tampermonkey en el catálogo oficial de Opera](https://addons.opera.com/en/extensions/details/tampermonkey-beta/).
- [Tampermonkey: importación desde URL y archivos](https://www.tampermonkey.net/faq.php?locale=en&q=Q106).
- [yt-dlp: descarga por rangos de tiempo y cortes con recodificación](https://github.com/yt-dlp/yt-dlp#download-options).
- [Node.js LTS](https://nodejs.org/en/download/), [Deno](https://github.com/denoland/deno/releases), [yt-dlp](https://github.com/yt-dlp/yt-dlp/releases) y [FFmpeg para Windows](https://www.gyan.dev/ffmpeg/builds/).

Las licencias de terceros se incluyen en `node/LICENSE` y `third-party`. `LicenciaLite.html` corresponde a la herramienta de Clínica del PC.
