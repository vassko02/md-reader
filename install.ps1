# Installs MD Reader for the current user and makes it the handler of .md and .markdown files.
# No administrator rights are needed.
param([string] $Source = (Join-Path $PSScriptRoot 'dist'))
. (Join-Path $PSScriptRoot 'tools\association.ps1')
. (Join-Path $PSScriptRoot 'tools\deploy.ps1')

if (-not (Test-Path (Join-Path $Source 'MdReader.exe'))) {
    throw "No build found in $Source. Run build.ps1 first."
}
Assert-AppNotRunning

Restore-InterruptedSwap $InstallFolder
if ((Test-Path $InstallFolder) -and (Get-ChildItem $InstallFolder) -and -not (Test-Path $Executable)) {
    throw "$InstallFolder is not empty and does not look like an earlier installation."
}
Copy-Folder $Source $InstallFolder

$link = (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut)
$link.TargetPath = $Executable
$link.WorkingDirectory = $InstallFolder
$link.Save()
# The shortcut is named after the application, so an earlier name would leave a second entry.
Remove-AppShortcuts (Split-Path $Shortcut) $Executable $Shortcut

$openCommand = "`"$Executable`" `"%1`""
$documentType = "Markdown Document"
Set-RegistryValue "Software\Classes\$ProgId" '' $documentType
Set-RegistryValue "Software\Classes\$ProgId" 'FriendlyTypeName' $documentType
Set-RegistryValue "Software\Classes\$ProgId\DefaultIcon" '' "`"$Executable`",0"
Set-RegistryValue "Software\Classes\$ProgId\shell\open\command" '' $openCommand
Set-RegistryValue "Software\Classes\Applications\MdReader.exe" 'FriendlyAppName' $DisplayName
Set-RegistryValue "Software\Classes\Applications\MdReader.exe\shell\open\command" '' $openCommand

Set-RegistryValue "$ApplicationKey\Capabilities" 'ApplicationName' $DisplayName
Set-RegistryValue "$ApplicationKey\Capabilities" 'ApplicationDescription' 'Markdown reader and editor'
Set-RegistryValue 'Software\RegisteredApplications' $AppName "$ApplicationKey\Capabilities"

foreach ($extension in $Extensions) {
    $key = "Software\Classes\$extension"
    $previous = Get-RegistryValue $key ''
    # A repeated installation must not record our own ProgID as the value to restore.
    if ($previous -and $previous -ne $ProgId) { Set-RegistryValue $BackupKey $extension $previous }
    Set-RegistryValue $key '' $ProgId
    Set-RegistryValue "$key\OpenWithProgids" $ProgId ''
    Set-RegistryValue "Software\Classes\Applications\MdReader.exe\SupportedTypes" $extension ''
    Set-RegistryValue "$ApplicationKey\Capabilities\FileAssociations" $extension $ProgId
}
Update-ShellAssociations

$pending = $Extensions | Where-Object { (Get-AssociatedExecutable $_) -ne $Executable }
Write-Host "Installed to $InstallFolder"
if (-not $pending) {
    Write-Host "Windows now opens $($Extensions -join ' and ') files with this application."
    return
}

# Windows protects the user's own choice; only the user can change it, in Settings.
Write-Warning "Windows still uses another program for: $($pending -join ', ')"
Write-Host "Settings opens now. Choose '$DisplayName' there for each listed file type."
Start-Process "ms-settings:defaultapps?registeredAppUser=$AppName"
