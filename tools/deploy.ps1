# Replaces a whole folder so that a failure or an interruption never leaves a half written one.
# Used for the installation (install.ps1) and for dist\ (build.ps1).

function Get-FullFolder([string] $Path) {
    [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)).TrimEnd('\')
}

# If the script stopped between the two renames of a swap, only the backup is left: put it back.
function Restore-InterruptedSwap([string] $Target) {
    $backup = "$Target.old"
    if (-not (Test-Path -LiteralPath $Target) -and (Test-Path -LiteralPath $backup)) {
        [IO.Directory]::Move($backup, $Target)
    }
}

function Switch-Folder([string] $Staging, [string] $Target) {
    $backup = "$Target.old"
    Restore-InterruptedSwap $Target
    if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }
    $replacing = Test-Path -LiteralPath $Target
    if ($replacing) { [IO.Directory]::Move($Target, $backup) }
    try { [IO.Directory]::Move($Staging, $Target) }
    catch {
        if ($replacing) { [IO.Directory]::Move($backup, $Target) }
        throw
    }
    if ($replacing) {
        try { Remove-Item -LiteralPath $backup -Recurse -Force }
        catch { Write-Warning "The previous version could not be removed yet: $backup" }
    }
}

function Copy-Folder([string] $Source, [string] $Target) {
    $from = Get-FullFolder $Source
    $to = Get-FullFolder $Target
    foreach ($used in $to, "$to.new", "$to.old") {
        if ("$from\".StartsWith("$used\", [StringComparison]::OrdinalIgnoreCase)) {
            throw "The source must not be the target folder or inside it: $from"
        }
    }
    $staging = "$to.new"
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
    New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
    Copy-Item -LiteralPath $from -Destination $staging -Recurse
    Switch-Folder $staging $to
}

function Assert-NotRunningFrom([string] $Folder) {
    $prefix = (Get-FullFolder $Folder) + '\'
    $running = Get-Process -Name MdReader -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -and $_.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) }
    if ($running) { throw "A copy of the application is running from $Folder. Close it, then run the script again." }
}
