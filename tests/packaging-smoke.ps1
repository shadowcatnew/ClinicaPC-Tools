[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$testRoot = [IO.Path]::GetFullPath((Join-Path $root '.test-work'))
$work = Join-Path $testRoot ('package-' + [guid]::NewGuid().ToString('N'))
$extract = Join-Path $work 'paquete con espacios'
$install = Join-Path $work 'equipo de prueba'
New-Item -ItemType Directory -Path $work -Force | Out-Null
$launcher = $null
$childPid = $null
try {
    $setup = Join-Path $root 'dist\ClinicaPC-Tools-Setup.exe'
    $unpacker = Start-Process -FilePath $setup -ArgumentList ('--extract-only "{0}"' -f $extract) -WindowStyle Hidden -PassThru -Wait
    if ($unpacker.ExitCode -ne 0) { throw "Falló la extracción del instalador: $($unpacker.ExitCode)" }
    $manifest = Get-Content -LiteralPath (Join-Path $extract 'manifest.json') -Raw | ConvertFrom-Json
    foreach ($entry in $manifest.PSObject.Properties) {
        if ((Get-FileHash -LiteralPath (Join-Path $extract $entry.Name) -Algorithm SHA256).Hash -ne $entry.Value) { throw "Hash incorrecto: $($entry.Name)" }
    }
    if (Test-Path -LiteralPath (Join-Path $extract 'cookies.txt')) { throw 'El paquete contiene cookies personales.' }
    Write-Output 'OK: EXE autoextraíble, rutas con espacios y hashes de todos los archivos.'
    $runtimeVersions = Get-Content -LiteralPath (Join-Path $extract 'runtime-versions.json') -Raw | ConvertFrom-Json
    foreach ($tool in $runtimeVersions.tools) {
        if ((Get-FileHash -LiteralPath (Join-Path $extract $tool.file) -Algorithm SHA256).Hash -ne $tool.sha256) { throw "La herramienta no coincide con la versión verificada: $($tool.file)" }
    }
    Write-Output 'OK: herramientas actualizadas con hashes verificados.'
    $powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    & $powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $extract 'Instalar.ps1') -InstallDir $install -NoStart -NoShortcuts -Quiet
    if ($LASTEXITCODE) { throw 'Falló la instalación aislada.' }
    $data = Join-Path $install 'data'
    Set-Content -LiteralPath (Join-Path $data 'conservar.txt') -Value 'Preferencias del usuario'
    $browserFile = Join-Path $data 'browser.json'
    $browserPreference = @{ id = 'opera'; name = 'Opera'; executable = (Join-Path $install 'node\node.exe') } | ConvertTo-Json
    [IO.File]::WriteAllText($browserFile, $browserPreference, (New-Object Text.UTF8Encoding($false)))
    $env:CLINICAPC_DATA_DIR = $data
    $env:CLINICAPC_PORT = '19876'
    $env:CLINICAPC_DISABLE_BACKGROUND = '1'
    $launcher = Start-Process -FilePath (Join-Path $install 'Servidor de descarga YT.exe') -WorkingDirectory $install -WindowStyle Hidden -PassThru
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        try {
            $ping = Invoke-RestMethod 'http://127.0.0.1:19876/ping' -TimeoutSec 1
            if ($ping.base -eq $install -and $ping.app -eq 'ClinicaPC-Tools') { $ready = $true; $childPid = $ping.pid; break }
        } catch { }
        Start-Sleep -Milliseconds 100
    }
    if (-not $ready) { throw 'El lanzador no inició el servidor instalado.' }
    $launcher.Refresh()
    if ($launcher.HasExited -or $launcher.MainWindowHandle -ne 0 -or $launcher.ProcessName -ne 'Servidor de descarga YT') {
        throw 'El lanzador no permanece silencioso con el nombre solicitado.'
    }
    $description = (Get-Item -LiteralPath (Join-Path $install 'Servidor de descarga YT.exe')).VersionInfo.FileDescription
    if ($description -ne 'Servidor de descarga YT') { throw 'Descripción de proceso incorrecta.' }
    $second = Start-Process -FilePath (Join-Path $install 'Servidor de descarga YT.exe') -WindowStyle Hidden -PassThru -Wait
    if ($second.ExitCode -ne 0) { throw 'Falló la protección contra inicio duplicado.' }
    $html = Invoke-WebRequest 'http://127.0.0.1:19876/instalar' -UseBasicParsing
    if ($html.StatusCode -ne 200 -or $html.Content -notmatch 'Instalar los 3 botones juntos') { throw 'La guía no ofrece la instalación simplificada.' }
    $suite = Invoke-WebRequest 'http://127.0.0.1:19876/scripts/ClinicaPC-YouTube.user.js' -UseBasicParsing
    foreach ($id in @('mp3-pro-btn','mp4-pro-btn','subtitles-pro-btn')) { if ($suite.Content -notmatch $id) { throw "Falta un botón en el complemento único: $id" } }
    $currentVersion = (Get-Content -LiteralPath (Join-Path $extract 'release.json') -Raw | ConvertFrom-Json).version
    if ($suite.Content -notmatch ('@version\s+' + [regex]::Escape($currentVersion))) { throw 'El complemento no tiene la versión actual.' }
    $browserState = Invoke-RestMethod 'http://127.0.0.1:19876/setup/browser'
    if (-not $browserState.configured -or $browserState.browser.id -ne 'opera') { throw 'No se reconoce la elección de Opera.' }
    Write-Output 'OK: instalación aislada, servidor silencioso, nombre del proceso y protección contra duplicados.'
    Stop-Process -Id $launcher.Id -Force
    Stop-Process -Id $childPid -Force
    $launcher = $null; $childPid = $null
    & $powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $extract 'Instalar.ps1') -InstallDir $install -NoStart -NoShortcuts -Quiet
    if ($LASTEXITCODE -or -not (Test-Path -LiteralPath (Join-Path $data 'conservar.txt'))) { throw 'La reinstalación no conservó los datos.' }
    if ([IO.File]::ReadAllText($browserFile) -ne $browserPreference) { throw 'La reinstalación no conservó el navegador elegido.' }
    & $powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $install 'Desinstalar.ps1') -NoShortcuts
    if ($LASTEXITCODE -or (Test-Path -LiteralPath (Join-Path $install 'server.js')) -or
        -not (Test-Path -LiteralPath (Join-Path $data 'conservar.txt'))) { throw 'La desinstalación no conservó los datos correctamente.' }
    Write-Output 'OK: reinstalación y desinstalación conservan los datos personales.'
} finally {
    if ($launcher -and -not $launcher.HasExited) { Stop-Process -Id $launcher.Id -Force -ErrorAction SilentlyContinue }
    if ($childPid) { Stop-Process -Id $childPid -Force -ErrorAction SilentlyContinue }
    Remove-Item Env:\CLINICAPC_DATA_DIR, Env:\CLINICAPC_PORT, Env:\CLINICAPC_DISABLE_BACKGROUND -ErrorAction SilentlyContinue
    $resolved = [IO.Path]::GetFullPath($work)
    if ($resolved.StartsWith($testRoot + '\', [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolved)) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
