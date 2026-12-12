# ClinicaPC-Tools

Servidor local de descargas de YouTube para Windows 10/11 x64, con botones **AUDIO**, **VIDEO** y **SUBTÍTULOS** para Tampermonkey.

[Descargar el instalador](https://github.com/shadowcatnew/ClinicaPC-Tools/releases/latest/download/ClinicaPC-Tools-Setup.exe) · [Versiones y hashes](https://github.com/shadowcatnew/ClinicaPC-Tools/releases) · [Guía completa](LEEME.md)

Ejecuta el setup y elige tu navegador: Opera, Opera GX, Chrome, Edge o Firefox. La guía abre la tienda correspondiente y permite instalar los tres botones en un solo complemento. El servidor se inicia al entrar en Windows, sin consola, con el nombre **Servidor de descarga YT**.

Incluye descarga de audio/video, recortes por inicio y final, subtítulos manuales y automáticos, y exportación SRT, VTT y texto plano. Las descargas pueden depender de la disponibilidad del video y de una sesión válida de YouTube.

El programa y las herramientas se comprueban diariamente. El servidor y los scripts se obtienen de las publicaciones de este repositorio; Node.js LTS, Deno, yt-dlp, FFmpeg y FFprobe se comprueban en sus fuentes oficiales. Los archivos se verifican antes de instalarlos y el reemplazo espera a que no haya descargas activas. Una actualización que impida arrancar el servidor se revierte automáticamente.

Este repositorio contiene código, pruebas e instrucciones de compilación. Los ejecutables se distribuyen en **Releases**. No contiene cookies, sesiones, preferencias ni registros personales. Las condiciones de la aplicación están en [LicenciaLite.html](LicenciaLite.html); las licencias de terceros se incluyen con el instalador.

Para publicar una versión: cambia `release.json`, sube los cambios a `main` y ejecuta el workflow **Verificar y publicar instalador** con **publish** activado. El workflow prepara las herramientas, ejecuta las pruebas, construye el setup y comprueba la recuperación antes de publicar.
