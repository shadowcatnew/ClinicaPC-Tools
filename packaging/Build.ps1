[CmdletBinding()]
param([string]$OutputDir = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
& (Join-Path $root 'node\node.exe') (Join-Path $PSScriptRoot 'Build-Userscripts.js')
if ($LASTEXITCODE) { throw 'No se pudo generar el complemento único.' }
if (-not $OutputDir) { $OutputDir = Join-Path $root 'dist' }
$OutputDir = [IO.Path]::GetFullPath($OutputDir)
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) { throw 'No se encontró el compilador .NET Framework 4.x de Windows.' }
$buildDir = Join-Path $OutputDir 'build'
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null
$appVersion = (Get-Content -LiteralPath (Join-Path $root 'release.json') -Raw | ConvertFrom-Json).version
$assemblyVersion = ($appVersion.Split('.') + @('0','0','0','0'))[0..3] -join '.'
foreach ($sourceFile in @('ServerLauncher.cs','Setup.cs')) {
    $code = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $sourceFile))
    $code = $code -replace 'AssemblyVersion\("[^"]+"\)', ('AssemblyVersion("' + $assemblyVersion + '")')
    [IO.File]::WriteAllText((Join-Path $buildDir $sourceFile), $code, (New-Object Text.UTF8Encoding($false)))
}
$launcher = Join-Path $buildDir 'Servidor de descarga YT.exe'
& $compiler /nologo /target:winexe /platform:anycpu "/out:$launcher" "/win32icon:$root\mp3pro.ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll (Join-Path $buildDir 'ServerLauncher.cs') (Join-Path $PSScriptRoot 'BrowserSupport.cs')
if ($LASTEXITCODE) { throw 'No se pudo compilar el lanzador.' }
try { Copy-Item -LiteralPath $launcher -Destination (Join-Path $root 'Servidor de descarga YT.exe') -Force }
catch { Write-Warning 'El lanzador local está en uso. El instalador incluirá la versión nueva sin interrumpir el servidor activo.' }
function Get-PackageSource([string]$relative) {
    if ($relative -eq 'Servidor de descarga YT.exe') { return $launcher }
    return (Join-Path $root $relative)
}
$bootstrap = Join-Path $OutputDir 'setup-bootstrap.exe'
& $compiler /nologo /target:winexe /platform:anycpu "/out:$bootstrap" "/win32icon:$root\mp3pro.ico" /reference:System.Windows.Forms.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll (Join-Path $buildDir 'Setup.cs')
if ($LASTEXITCODE) { throw 'No se pudo compilar el instalador.' }
$files = Get-Content -LiteralPath (Join-Path $root 'package-files.json') -Raw | ConvertFrom-Json
$manifest = [ordered]@{}
foreach ($relative in $files) {
    $manifest[$relative] = (Get-FileHash -LiteralPath (Get-PackageSource $relative) -Algorithm SHA256).Hash
}
$manifestFile = Join-Path $OutputDir 'manifest.json'
$manifest | ConvertTo-Json | Set-Content -LiteralPath $manifestFile -Encoding UTF8
if ($manifestFile -ne (Join-Path $root 'manifest.json')) {
    $sourceManifest = [ordered]@{}
    foreach ($relative in $files) {
        $sourceManifest[$relative] = (Get-FileHash -LiteralPath (Join-Path $root $relative) -Algorithm SHA256).Hash
    }
    $sourceManifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'manifest.json') -Encoding UTF8
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipFile = Join-Path $OutputDir 'ClinicaPC-Tools-Paquete.zip'
$zipStream = [IO.File]::Open($zipFile, [IO.FileMode]::Create)
$archive = New-Object IO.Compression.ZipArchive($zipStream, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($relative in $files) {
        Write-Output "Empaquetando $relative"
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Get-PackageSource $relative), $relative, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $manifestFile, 'manifest.json') | Out-Null
} finally { $archive.Dispose(); $zipStream.Dispose() }
$setup = Join-Path $OutputDir 'ClinicaPC-Tools-Setup.exe'
$output = [IO.File]::Open($setup, [IO.FileMode]::Create)
try {
    $inputExe = [IO.File]::OpenRead($bootstrap)
    try { $inputExe.CopyTo($output) } finally { $inputExe.Dispose() }
    $offset = $output.Position
    $inputZip = [IO.File]::OpenRead($zipFile)
    try { $inputZip.CopyTo($output) } finally { $inputZip.Dispose() }
    $writer = New-Object IO.BinaryWriter($output)
    $writer.Write([long]$offset)
    $writer.Write([Text.Encoding]::ASCII.GetBytes('CLINICAPC_ZIP_V1'))
    $writer.Flush()
} finally { $output.Dispose() }
Get-FileHash -LiteralPath $setup, $zipFile -Algorithm SHA256 | ForEach-Object { '{0}  {1}' -f $_.Hash, (Split-Path -Leaf $_.Path) } |
    Set-Content -LiteralPath (Join-Path $OutputDir 'SHA256SUMS.txt') -Encoding ASCII
Write-Output "Instalador listo: $setup"
