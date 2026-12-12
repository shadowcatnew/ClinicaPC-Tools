@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0Instalar.ps1" %*
if errorlevel 1 (
  echo No se pudo completar la instalacion.
  pause
  exit /b 1
)
echo Instalacion completada. La pagina de los botones se abrira en el navegador.
