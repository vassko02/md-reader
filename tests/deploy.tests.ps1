# Tests of the folder swap and the shortcut cleanup behind the scripts. Works in a temporary folder only.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\tools\association.ps1')
. (Join-Path $PSScriptRoot '..\tools\deploy.ps1')

$root = Join-Path ([IO.Path]::GetTempPath()) "mdreader-deploy-$([Guid]::NewGuid().ToString('N'))"
$source = Join-Path $root 'source'
$target = Join-Path $root 'installed'

function Set-File([string] $Path, [string] $Text) {
    New-Item -ItemType Directory -Force (Split-Path $Path) | Out-Null
    [IO.File]::WriteAllText($Path, $Text)
}

function Assert-Version([string] $Expected) {
    $actual = [IO.File]::ReadAllText((Join-Path $target 'sub\version.txt'))
    if ($actual -ne $Expected) { throw "Expected version $Expected, found $actual" }
}

function Assert-Throws([scriptblock] $Action, [string] $Case) {
    try { & $Action } catch { return }
    throw "No error: $Case"
}

# An open handle makes copying or renaming fail, as antivirus or a running program would.
function Invoke-WithLock([string] $Path, [scriptblock] $Action) {
    $stream = [IO.File]::Open($Path, 'Open', 'Read', 'None')
    try { & $Action } finally { $stream.Close() }
}

try {
    Set-File "$source\sub\version.txt" 'one'
    Copy-Folder $source $target
    Assert-Version 'one'

    Set-File "$source\sub\version.txt" 'two'
    Copy-Folder $source $target
    Assert-Version 'two'
    if (Test-Path "$target.old") { throw 'The backup was left behind' }

    Set-File "$source\sub\version.txt" 'three'
    Invoke-WithLock "$source\sub\version.txt" { Assert-Throws { Copy-Folder $source $target } 'locked source' }
    Assert-Version 'two'

    Invoke-WithLock "$target\sub\version.txt" { Assert-Throws { Copy-Folder $source $target } 'locked target' }
    Assert-Version 'two'

    Set-File "$root\staging\sub\version.txt" 'broken'
    Invoke-WithLock "$root\staging\sub\version.txt" {
        Assert-Throws { Switch-Folder "$root\staging" $target } 'failed second rename'
    }
    Assert-Version 'two'

    # Interrupted between the two renames, with a partial copy left over.
    Rename-Item $target 'installed.old'
    Set-File "$target.new\partial.txt" 'partial'
    Restore-InterruptedSwap $target
    Assert-Version 'two'
    Copy-Folder $source $target
    Assert-Version 'three'
    if (Test-Path "$target\partial.txt") { throw 'A partial copy was installed' }

    Assert-Throws { Copy-Folder $target $target } 'source is the target'
    Assert-Throws { Copy-Folder "$target\sub" "$target\" } 'source inside the target'
    Assert-Version 'three'

    $menu = Join-Path $root 'menu'
    New-Item -ItemType Directory -Force $menu | Out-Null
    $shell = New-Object -ComObject WScript.Shell
    foreach ($entry in @(('Old name', 'app.exe'), ('New name', 'app.exe'), ('Other', 'other.exe'))) {
        $link = $shell.CreateShortcut("$menu\$($entry[0]).lnk")
        $link.TargetPath = "$root\$($entry[1])"
        $link.Save()
    }
    Set-File "$menu\broken.lnk" 'not a shortcut'
    Remove-AppShortcuts $menu "$root\app.exe" "$menu\New name.lnk" 3>$null
    if (Test-Path "$menu\Old name.lnk") { throw 'The shortcut with the earlier name was kept' }
    foreach ($kept in 'New name.lnk', 'Other.lnk', 'broken.lnk') {
        if (-not (Test-Path "$menu\$kept")) { throw "Removed by mistake: $kept" }
    }
    Remove-AppShortcuts $menu "$root\app.exe" 3>$null
    if (Test-Path "$menu\New name.lnk") { throw 'Uninstalling must remove every shortcut of the application' }
    Write-Host 'Deploy tests passed.'
}
finally {
    if (Test-Path $root) { Remove-Item $root -Recurse -Force }
}
