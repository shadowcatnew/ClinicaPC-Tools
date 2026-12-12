param([Parameter(Mandatory=$true)][string]$Root, [Parameter(Mandatory=$true)][string]$DataDirectory, [int]$WaitProcessId = 0)
$ErrorActionPreference = 'Stop'
$Root = [IO.Path]::GetFullPath($Root).TrimEnd('\')
if ($Root -eq [IO.Path]::GetPathRoot($Root).TrimEnd('\')) { throw 'No se puede actualizar la raíz del disco.' }
$DataDirectory = [IO.Path]::GetFullPath($DataDirectory).TrimEnd('\')
$updates = Join-Path $DataDirectory 'updates'
$pending = Join-Path $updates 'pending.json'
$statePath = Join-Path $DataDirectory 'updates-state.json'
$rollback = New-Object Collections.Generic.List[object]
$work = $null
function Write-State([string]$phase, [string]$message) {
    $state = if (Test-Path -LiteralPath $statePath) { Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json } else { New-Object PSObject }
    $state | Add-Member -NotePropertyName phase -NotePropertyValue $phase -Force
    if ($message -or $phase -eq 'error') { $state | Add-Member -NotePropertyName error -NotePropertyValue $message -Force }
    $state | Add-Member -NotePropertyName lastApplied -NotePropertyValue ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) -Force
    if ($phase -eq 'idle' -and $state.items) {
        foreach ($item in $state.items.PSObject.Properties) {
            if ($item.Value.status -eq 'prepared') {
                $item.Value | Add-Member -NotePropertyName previousVersion -NotePropertyValue $item.Value.version -Force
                $item.Value.status = 'updated'
                $item.Value.version = $item.Value.available
            }
        }
    }
    if ($phase -eq 'error' -and $state.items) {
        $state | Add-Member -NotePropertyName lastSuccess -NotePropertyValue 0 -Force
        $state | Add-Member -NotePropertyName lastAttempt -NotePropertyValue ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) -Force
        if ($plan -and $plan.tools -contains 'application') { $state | Add-Member -NotePropertyName rejectedVersion -NotePropertyValue $plan.expectedVersion -Force }
        foreach ($item in $state.items.PSObject.Properties) {
            if ($item.Value.status -in @('prepared', 'updated')) {
                $item.Value.status = 'rolledback'
                if ($item.Value.previousVersion) { $item.Value.version = $item.Value.previousVersion }
            }
        }
    }
    $temporary = $statePath + '.apply.tmp'
    [IO.File]::WriteAllText($temporary, ($state | ConvertTo-Json -Depth 12), (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temporary -Destination $statePath -Force
}
function Start-Server {
    $env:CLINICAPC_DATA_DIR = $DataDirectory
    Start-Process -FilePath (Join-Path $Root 'Servidor de descarga YT.exe') -WorkingDirectory $Root -WindowStyle Hidden | Out-Null
}
function Stop-OwnServer {
    $executables = @((Join-Path $Root 'Servidor de descarga YT.exe'), (Join-Path $Root 'node\node.exe'))
    Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $executables -contains $_.ExecutablePath } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 400
}
try {
    if ($WaitProcessId) {
        Wait-Process -Id $WaitProcessId -Timeout 45 -ErrorAction SilentlyContinue
        if (Get-Process -Id $WaitProcessId -ErrorAction SilentlyContinue) { throw 'El servidor anterior sigue activo; no se reemplazarán archivos bloqueados.' }
    }
    $plan = Get-Content -LiteralPath $pending -Raw | ConvertFrom-Json
    $work = [IO.Path]::GetFullPath($plan.work).TrimEnd('\')
    $jobs = [IO.Path]::GetFullPath((Join-Path $updates 'jobs')).TrimEnd('\')
    if ($plan.schema -ne 1 -or [IO.Path]::GetFullPath($plan.root).TrimEnd('\') -ne $Root -or
        -not $work.StartsWith($jobs + '\', [StringComparison]::OrdinalIgnoreCase) -or
        (Split-Path -Leaf $work) -notmatch '^[a-f0-9-]{36}$' -or @($plan.entries).Count -gt 220 -or @($plan.entries).Count -eq 0) { throw 'Plan de actualización inválido.' }
    $files = Join-Path $work 'files'
    $backup = Join-Path $work 'backup'
    $seen = @{}
    foreach ($entry in $plan.entries) {
        $relative = [string]$entry.path
        if ($relative -match '(^[\/]|:|\\|(^|/)\.|^(data|updates|cookies\.txt|config\.json|browser\.json|installation\.json)(/|$))' -or $entry.sha256 -notmatch '^[a-f0-9]{64}$' -or $seen.ContainsKey($relative)) { throw 'Archivo del plan no permitido.' }
        $seen[$relative] = $true
        $source = [IO.Path]::GetFullPath((Join-Path $files $relative))
        $destination = [IO.Path]::GetFullPath((Join-Path $Root $relative))
        if (-not $source.StartsWith($files + '\', [StringComparison]::OrdinalIgnoreCase) -or -not $destination.StartsWith($Root + '\', [StringComparison]::OrdinalIgnoreCase) -or
            (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $entry.sha256) { throw 'La integridad de la actualización no es válida.' }
        $saved = Join-Path $backup $relative
        $existed = Test-Path -LiteralPath $destination -PathType Leaf
        if ($existed) { New-Item -ItemType Directory -Path (Split-Path -Parent $saved) -Force | Out-Null; Copy-Item -LiteralPath $destination -Destination $saved -Force }
        $rollback.Add(@{ path = $destination; backup = $saved; existed = $existed; source = $source; hash = $entry.sha256 })
    }
    Write-State 'applying' $null
    foreach ($entry in $rollback) {
        New-Item -ItemType Directory -Path (Split-Path -Parent $entry.path) -Force | Out-Null
        Copy-Item -LiteralPath $entry.source -Destination $entry.path -Force
        if ((Get-FileHash -LiteralPath $entry.path -Algorithm SHA256).Hash -ne $entry.hash) { throw 'No se pudo verificar el archivo instalado.' }
    }
    Move-Item -LiteralPath $pending -Destination (Join-Path $work 'applied-plan.json') -Force
    # El servidor nuevo sigue bloqueando otras actualizaciones hasta terminar esta verificación.
    Write-State 'applying' $null
    Start-Server
    $port = if ($env:CLINICAPC_PORT) { [int]$env:CLINICAPC_PORT } else { 9876 }
    $ready = $false
    for ($i = 0; $i -lt 50; $i++) {
        try {
            $ping = Invoke-RestMethod ('http://127.0.0.1:{0}/ping' -f $port) -TimeoutSec 1
            if ($ping.app -eq 'ClinicaPC-Tools' -and $ping.base.TrimEnd('\') -eq $Root -and $ping.version -eq $plan.expectedVersion) { $ready = $true; break }
        } catch { }
        Start-Sleep -Milliseconds 200
    }
    if (-not $ready) { throw 'La nueva versión no pudo iniciar; restaurando la anterior.' }
    # Se conserva la última copia de recuperación; los otros temporales pertenecen a este actualizador.
    foreach ($child in Get-ChildItem -LiteralPath $work -Force) {
        $resolved = [IO.Path]::GetFullPath($child.FullName)
        if ($child.Name -notin @('backup', 'applied-plan.json') -and $resolved.StartsWith($work + '\', [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue }
    }
    foreach ($old in Get-ChildItem -LiteralPath $jobs -Directory) {
        $resolved = [IO.Path]::GetFullPath($old.FullName)
        if ($resolved -ne $work -and $old.Name -match '^[a-f0-9-]{36}$' -and $resolved.StartsWith($jobs + '\', [StringComparison]::OrdinalIgnoreCase) -and -not ($old.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue }
    }
    Write-State 'idle' $null
    exit 0
} catch {
    $message = $_.Exception.Message
    if ($rollback.Count) {
        Stop-OwnServer
        foreach ($entry in $rollback) {
            if ($entry.existed) { Copy-Item -LiteralPath $entry.backup -Destination $entry.path -Force }
            elseif (Test-Path -LiteralPath $entry.path) { Remove-Item -LiteralPath $entry.path -Force }
        }
    }
    if (Test-Path -LiteralPath $pending) { Move-Item -LiteralPath $pending -Destination ($pending + '.failed') -Force }
    Write-State 'error' ('Actualización revertida: ' + $message)
    Start-Server
    exit 1
}
