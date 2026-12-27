# Names and helpers shared by install.ps1 and uninstall.ps1. Everything is per user (HKCU).
$ErrorActionPreference = 'Stop'

$AppName = 'md-reader'
$ProgId = 'MdReader.md'
$DisplayName = 'MD Reader'
$Extensions = '.md', '.markdown'
$InstallFolder = Join-Path $env:LOCALAPPDATA 'Programs\md-reader'
$Executable = Join-Path $InstallFolder 'MdReader.exe'
$Shortcut = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$DisplayName.lnk"
$ApplicationKey = 'Software\md-reader'
$BackupKey = "$ApplicationKey\PreviousDefaults"
$CurrentUser = [Microsoft.Win32.Registry]::CurrentUser

function Set-RegistryValue([string] $Path, [string] $Name, [string] $Value) {
    $key = $CurrentUser.CreateSubKey($Path)
    try { $key.SetValue($Name, $Value) } finally { $key.Close() }
}

function Get-RegistryValue([string] $Path, [string] $Name) {
    $key = $CurrentUser.OpenSubKey($Path)
    if (-not $key) { return $null }
    try { $key.GetValue($Name) } finally { $key.Close() }
}

function Remove-RegistryValue([string] $Path, [string] $Name) {
    $key = $CurrentUser.OpenSubKey($Path, $true)
    if (-not $key) { return }
    try { $key.DeleteValue($Name, $false) } finally { $key.Close() }
}

function Remove-EmptyRegistryKey([string] $Path) {
    $key = $CurrentUser.OpenSubKey($Path)
    if (-not $key) { return }
    $empty = $key.ValueCount -eq 0 -and $key.SubKeyCount -eq 0
    $key.Close()
    if ($empty) { $CurrentUser.DeleteSubKey($Path, $false) }
}

function Assert-AppNotRunning {
    $running = Get-Process -Name MdReader -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Executable }
    if ($running) { throw "Close $DisplayName first, then run the script again." }
}

# Removes the shortcuts in the folder that start the target, except the one to keep.
function Remove-AppShortcuts([string] $Folder, [string] $Target, [string] $Keep) {
    if (-not (Test-Path -LiteralPath $Folder)) { return }
    $shell = New-Object -ComObject WScript.Shell
    foreach ($file in Get-ChildItem -LiteralPath $Folder -Filter '*.lnk' -File) {
        if ($file.FullName -eq $Keep) { continue }
        try { $pointsTo = $shell.CreateShortcut($file.FullName).TargetPath }
        catch {
            # Shortcuts of other programs must not stop the installation.
            Write-Warning "Shortcut could not be read: $($file.FullName)"
            continue
        }
        if ($pointsTo -eq $Target) { Remove-Item -LiteralPath $file.FullName }
    }
}

function Update-ShellAssociations {
    if (-not ('MdReaderSetup.Shell' -as [type])) {
        Add-Type -Namespace MdReaderSetup -Name Shell -MemberDefinition @'
[DllImport("shell32.dll")]
public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
[DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
public static extern int AssocQueryStringW(int flags, int str, string assoc, string extra, System.Text.StringBuilder result, ref int length);
'@
    }
    # SHCNE_ASSOCCHANGED tells Explorer to drop its cached associations.
    [MdReaderSetup.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
}

# The program Windows would start for the extension, or $null.
function Get-AssociatedExecutable([string] $Extension) {
    $length = 2048
    $buffer = New-Object System.Text.StringBuilder $length
    $assocStrExecutable = 2
    # A plain $null reaches native code as "", which would ask about a verb with an empty name.
    $status = [MdReaderSetup.Shell]::AssocQueryStringW(0, $assocStrExecutable, $Extension, [NullString]::Value, $buffer, [ref] $length)
    if ($status -ne 0) { return $null }
    $buffer.ToString()
}
