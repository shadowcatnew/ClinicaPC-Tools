$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$testRoot = [IO.Path]::GetFullPath((Join-Path $root '.test-work'))
$work = Join-Path $testRoot ('reinicio-' + [guid]::NewGuid().ToString('N'))
$package = Join-Path $work 'paquete'
$install = Join-Path $work 'servidor con espacios'
$data = Join-Path $install 'data'
$port = 19878
$powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$originalVersion = (Get-Content (Join-Path $root 'release.json') -Raw | ConvertFrom-Json).version
function Wait-Server([string]$version, [int]$oldPid = 0, [int]$attempts = 130) {
    for ($i = 0; $i -lt $attempts; $i++) {
        try {
            $ping = Invoke-RestMethod ('http://127.0.0.1:{0}/ping' -f $port) -TimeoutSec 1
            if ($ping.app -eq 'ClinicaPC-Tools' -and $ping.base -eq $install -and $ping.version -eq $version -and (!$oldPid -or $ping.pid -ne $oldPid)) {
                $status = Invoke-RestMethod ('http://127.0.0.1:{0}/updates/status' -f $port) -TimeoutSec 1
                if ($status.phase -ne 'applying') { return $ping }
            }
        } catch { }
        Start-Sleep -Milliseconds 250
    }
    $state = if (Test-Path -LiteralPath (Join-Path $data 'updates-state.json')) { Get-Content -LiteralPath (Join-Path $data 'updates-state.json') -Raw } else { 'sin estado' }
    throw ('No inició la versión esperada. ' + $state)
}
function Stage-Plan([string]$version, [switch]$Broken) {
    $job = Join-Path $data ('updates\jobs\' + [guid]::NewGuid().ToString())
    $files = Join-Path $job 'files'
    New-Item -ItemType Directory -Path (Join-Path $files 'node') -Force | Out-Null
    $source = [IO.File]::ReadAllText((Join-Path $install 'server.js'))
    if ($Broken) { $source = 'throw new Error("Fallo intencional de la prueba de recuperación");' }
    else { $source = $source.Replace($originalVersion, $version) }
    [IO.File]::WriteAllText((Join-Path $files 'server.js'), $source, (New-Object Text.UTF8Encoding($false)))
    [IO.File]::WriteAllText((Join-Path $files 'release.json'), ('{"version":"' + $version + '"}'), (New-Object Text.UTF8Encoding($false)))
    Copy-Item -LiteralPath (Join-Path $install 'node\node.exe') -Destination (Join-Path $files 'node\node.exe')
    Copy-Item -LiteralPath (Join-Path $install 'Servidor de descarga YT.exe') -Destination (Join-Path $files 'Servidor de descarga YT.exe')
    $entries = @('server.js','release.json','node/node.exe','Servidor de descarga YT.exe') | ForEach-Object {
        @{ path = $_; sha256 = (Get-FileHash -LiteralPath (Join-Path $files $_) -Algorithm SHA256).Hash.ToLowerInvariant() }
    }
    $plan = @{ schema = 1; root = $install; work = $job; expectedVersion = $version; entries = @($entries); tools = @('application','node') }
    [IO.File]::WriteAllText((Join-Path $data 'updates\pending.json'), ($plan | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
}
try {
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    $process = Start-Process -FilePath (Join-Path $root 'dist\ClinicaPC-Tools-Setup.exe') -ArgumentList ('--extract-only "{0}"' -f $package) -WindowStyle Hidden -PassThru -Wait
    if ($process.ExitCode) { throw 'No se pudo extraer el instalador.' }
    & $powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $package 'Instalar.ps1') -InstallDir $install -NoStart -NoShortcuts -Quiet
    if ($LASTEXITCODE) { throw 'Falló la instalación aislada.' }
    $env:CLINICAPC_DATA_DIR = $data; $env:CLINICAPC_PORT = [string]$port; $env:CLINICAPC_DISABLE_BACKGROUND = '1'
    [IO.File]::WriteAllText((Join-Path $data 'config-personal.txt'), 'conservar')
    Start-Process -FilePath (Join-Path $install 'Servidor de descarga YT.exe') -WindowStyle Hidden -WorkingDirectory $install | Out-Null
    $before = Wait-Server $originalVersion
    $targetVersion = $originalVersion + '.1'
    Stage-Plan $targetVersion
    Invoke-RestMethod ('http://127.0.0.1:{0}/updates/check' -f $port) -Method Post | Out-Null
    $after = Wait-Server $targetVersion $before.pid
    if (-not (Test-Path -LiteralPath (Join-Path $data 'config-personal.txt'))) { throw 'No se conservaron los datos.' }
    Write-Output 'OK: reemplazo de Node.exe y del lanzador bloqueados, actualización del servidor y reinicio silencioso con datos conservados.'
    Stage-Plan ($originalVersion + '.2') -Broken
    Invoke-RestMethod ('http://127.0.0.1:{0}/updates/check' -f $port) -Method Post | Out-Null
    $restored = Wait-Server $targetVersion $after.pid
    $state = Get-Content -LiteralPath (Join-Path $data 'updates-state.json') -Raw | ConvertFrom-Json
    if ($state.phase -ne 'error' -or $state.error -notmatch 'revertida') { throw ('No se confirmó la recuperación: ' + $state.error) }
    if ($state.rejectedVersion -ne ($originalVersion + '.2')) { throw 'No se registró la versión que no debe volver a aplicarse automáticamente.' }
    if ([IO.File]::ReadAllText((Join-Path $data 'config-personal.txt')) -ne 'conservar') { throw 'Cambió un dato personal durante la recuperación.' }
    Write-Output 'OK: una versión que falla al arrancar se revierte automáticamente y vuelve a iniciar la versión anterior.'
} finally {
    $executables = @((Join-Path $install 'node\node.exe'), (Join-Path $install 'Servidor de descarga YT.exe'))
    Get-CimInstance Win32_Process | Where-Object { ($_.ExecutablePath -and $executables -contains $_.ExecutablePath) -or
        ($_.Name -eq 'powershell.exe' -and $_.CommandLine -and $_.CommandLine.Contains((Join-Path $data 'updates\Apply-Updates.ps1'))) } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Remove-Item Env:\CLINICAPC_DATA_DIR, Env:\CLINICAPC_PORT, Env:\CLINICAPC_DISABLE_BACKGROUND -ErrorAction SilentlyContinue
    $resolved = [IO.Path]::GetFullPath($work)
    if ($resolved.StartsWith($testRoot + '\', [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolved)) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
