$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$testRoot = [IO.Path]::GetFullPath((Join-Path $root '.test-work'))
$work = Join-Path $testRoot ('navegadores con espacios-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work -Force | Out-Null
try {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $recorder = Join-Path $work 'navegador de prueba.exe'
    & $compiler /nologo /target:winexe "/out:$recorder" (Join-Path $PSScriptRoot 'BrowserRecorder.cs')
    if ($LASTEXITCODE) { throw 'No se pudo compilar el navegador de prueba.' }
    $harness = Join-Path $work 'pruebas.exe'
    & $compiler /nologo /target:exe "/out:$harness" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll (Join-Path $root 'packaging\BrowserSupport.cs') (Join-Path $PSScriptRoot 'BrowserSupportTests.cs')
    if ($LASTEXITCODE) { throw 'No se pudieron compilar las pruebas.' }
    & $harness $work
    if ($LASTEXITCODE) { throw 'Fallaron las pruebas del navegador.' }
} finally {
    $resolved = [IO.Path]::GetFullPath($work)
    if ($resolved.StartsWith($testRoot + '\', [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolved)) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
