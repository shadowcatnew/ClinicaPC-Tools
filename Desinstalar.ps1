[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'Medium')]
param([switch]$RemoveData, [switch]$NoShortcuts)
$ErrorActionPreference = 'Stop'
$target = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
$marker = Join-Path $target 'installation.json'
if (-not (Test-Path -LiteralPath $marker)) { throw 'No se encontró una instalación válida en esta carpeta.' }
$installation = Get-Content -LiteralPath $marker -Raw | ConvertFrom-Json
if ($installation.app -ne 'ClinicaPC-Tools' -or $installation.path.TrimEnd('\') -ne $target -or
    $target -eq [IO.Path]::GetPathRoot($target).TrimEnd('\')) { throw 'La ruta de desinstalación no es válida.' }
if (-not $PSCmdlet.ShouldProcess($target, 'Desinstalar Servidor de descarga YT')) { return }
$ownExecutables = @((Join-Path $target 'Servidor de descarga YT.exe'), (Join-Path $target 'node\node.exe'))
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $ownExecutables -contains $_.ExecutablePath } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
if (-not $NoShortcuts) {
    $menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'ClinicaPC-Tools'
    $links = @(
        (Join-Path ([Environment]::GetFolderPath('Startup')) 'Servidor de descarga YT.lnk'),
        (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Instalar botones YouTube.lnk'),
        (Join-Path $menu 'Servidor de descarga YT.lnk'), (Join-Path $menu 'Instalar botones YouTube.lnk'),
        (Join-Path $menu 'Desinstalar.lnk'))
    $shell = New-Object -ComObject WScript.Shell
    foreach ($link in $links) {
        if (Test-Path -LiteralPath $link) {
            $destination = $shell.CreateShortcut($link).TargetPath
            if ($destination.StartsWith($target + '\', [StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $link -Force }
        }
    }
    $registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ClinicaPC-Tools'
    if ((Get-ItemProperty -Path $registry -ErrorAction SilentlyContinue).InstallLocation -eq $target) { Remove-Item -LiteralPath $registry -Recurse -Force }
}
$manifest = Get-Content -LiteralPath (Join-Path $target 'manifest.json') -Raw | ConvertFrom-Json
foreach ($entry in $manifest.PSObject.Properties.Name) {
    $resolved = [IO.Path]::GetFullPath((Join-Path $target $entry))
    if (-not $resolved.StartsWith($target + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta de manifiesto inválida.' }
    if (Test-Path -LiteralPath $resolved -PathType Leaf) { Remove-Item -LiteralPath $resolved -Force }
}
Remove-Item -LiteralPath (Join-Path $target 'manifest.json'), $marker -Force
if ($RemoveData) {
    $dataDir = [IO.Path]::GetFullPath((Join-Path $target 'data'))
    if ($dataDir -ne ($target + '\data')) { throw 'Ruta de datos inválida.' }
    if (Test-Path -LiteralPath $dataDir) { Remove-Item -LiteralPath $dataDir -Recurse -Force }
}
Write-Output 'Servidor desinstalado. Las preferencias se conservan salvo que se use -RemoveData. Elimina los tres scripts desde Tampermonkey si ya no los necesitas.'
