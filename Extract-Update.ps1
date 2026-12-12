param([Parameter(Mandatory=$true)][string]$Request)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$job = Get-Content -LiteralPath $Request -Raw | ConvertFrom-Json
$destination = [IO.Path]::GetFullPath($job.destination).TrimEnd('\')
$zip = [IO.Compression.ZipFile]::OpenRead($job.archive)
try {
    foreach ($item in $job.files) {
        $relative = $item.path.Replace('/', '\')
        $target = [IO.Path]::GetFullPath((Join-Path $destination $relative))
        if (-not $target.StartsWith($destination + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta de extracción inválida.' }
        $entry = $zip.GetEntry($item.entry)
        if (-not $entry -or $entry.Length -gt 1GB) { throw ('Archivo de actualización inválido: ' + $item.entry) }
        New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
    }
} finally { $zip.Dispose() }
