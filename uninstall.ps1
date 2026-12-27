# Removes what install.ps1 created and restores the previous default handlers.
. (Join-Path $PSScriptRoot 'tools\association.ps1')
Assert-AppNotRunning

foreach ($extension in $Extensions) {
    $key = "Software\Classes\$extension"
    if ((Get-RegistryValue $key '') -eq $ProgId) {
        $previous = Get-RegistryValue $BackupKey $extension
        if ($previous) { Set-RegistryValue $key '' $previous }
        else { Remove-RegistryValue $key '' }
    }
    Remove-RegistryValue "$key\OpenWithProgids" $ProgId
    Remove-EmptyRegistryKey "$key\OpenWithProgids"
    Remove-EmptyRegistryKey $key
}

$CurrentUser.DeleteSubKeyTree("Software\Classes\$ProgId", $false)
$CurrentUser.DeleteSubKeyTree('Software\Classes\Applications\MdReader.exe', $false)
$CurrentUser.DeleteSubKeyTree($ApplicationKey, $false)
Remove-RegistryValue 'Software\RegisteredApplications' $AppName

Remove-AppShortcuts (Split-Path $Shortcut) $Executable
if (Test-Path $Shortcut) { Remove-Item $Shortcut }
if (Test-Path $Executable) { Remove-Item $InstallFolder -Recurse -Force }
# Leftovers of an interrupted installation.
foreach ($leftover in "$InstallFolder.new", "$InstallFolder.old") {
    if (Test-Path $leftover) { Remove-Item $leftover -Recurse -Force }
}
# Only the browser cache is removed; recovered documents, if any, stay.
$userData = Join-Path $env:LOCALAPPDATA 'md-reader'
$cache = Join-Path $userData 'webview2'
if (Test-Path $cache) { Remove-Item $cache -Recurse -Force }
if ((Test-Path $userData) -and -not (Get-ChildItem $userData -Force)) { Remove-Item $userData }

Update-ShellAssociations
Write-Host "$DisplayName has been removed."
