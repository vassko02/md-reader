# Builds the web UI, runs all tests and publishes the Release application into dist\.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'tools\deploy.ps1')

function Invoke-Step([string] $Command, [string[]] $Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command $Arguments failed with exit code $LASTEXITCODE" }
}

Push-Location (Join-Path $PSScriptRoot 'ui')
try {
    Invoke-Step npm @('ci', '--no-audit', '--no-fund')
    Invoke-Step npm @('run', 'build')
    Invoke-Step npm @('test')
}
finally { Pop-Location }

Invoke-Step dotnet @('test', (Join-Path $PSScriptRoot 'tests\MdReader.Core.Tests'), '--nologo')
& (Join-Path $PSScriptRoot 'tests\deploy.tests.ps1')

# dist\ is replaced only now, after every test passed, and as a whole.
$dist = Join-Path $PSScriptRoot 'dist'
$staging = "$dist.new"
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
Invoke-Step dotnet @('publish', (Join-Path $PSScriptRoot 'src\MdReader.App'), '-c', 'Release', '-r', 'win-x64',
    '--self-contained', 'false', '-o', $staging, '--nologo')
Assert-NotRunningFrom $dist
Switch-Folder $staging $dist
