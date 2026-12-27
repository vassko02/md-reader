# Test helper: operates the windows of one process through UI Automation.
param([int] $ProcessId, [string] $Action, [string] $Name)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

if ($Action -eq 'close') {
    $null = (Get-Process -Id $ProcessId).CloseMainWindow()
    return
}

$automation = [System.Windows.Automation.AutomationElement]
$byProcess = New-Object System.Windows.Automation.PropertyCondition $automation::ProcessIdProperty, $ProcessId
$windows = $automation::RootElement.FindAll('Children', $byProcess)
$elements = foreach ($window in $windows) {
    $window
    $window.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)
}

if ($Action -eq 'list') {
    $elements | ForEach-Object { $_.Current.Name } | Where-Object { $_ }
    return
}

$button = $elements | Where-Object { $_.Current.Name -eq $Name -and $_.Current.ClassName -eq 'Button' } | Select-Object -First 1
if (-not $button) { throw "Button not found: $Name" }
$pattern = $null
if ($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref] $pattern)) {
    $pattern.Invoke()
    return
}
# The only button of a system message box offers no pattern; closing that box answers it the same way.
$dialog = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($button)
$dialog.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
