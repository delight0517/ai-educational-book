[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param()

$ErrorActionPreference = 'Stop'
$modulePath = Join-Path $PSScriptRoot 'scripts/windows-release-lifecycle.psm1'
if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    throw "Release lifecycle module missing: $modulePath"
}
Import-Module -Name $modulePath -Force

$processName = 'AiEducationalBook'
$installRoot = Join-Path $env:LOCALAPPDATA 'AI Educational Book'
$running = @(Get-Process -Name $processName -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
    $pids = ($running | ForEach-Object { $_.Id }) -join ', '
    throw "Close AI Educational Book before uninstalling. No process was stopped. Running PID(s): $pids"
}
if (-not (Test-Path -LiteralPath $installRoot -PathType Container)) {
    Write-Host "AI Educational Book is not installed at $installRoot."
    return
}

$knownPayload = @('AiEducationalBook.exe', 'readest_thumbnail.dll', 'install-receipt.txt')
$present = @($knownPayload | Where-Object { Test-Path -LiteralPath (Join-Path $installRoot $_) -PathType Leaf })
if ($present.Count -eq 0) {
    Write-Host "No known AI Educational Book program files were found at $installRoot. Existing files and user data were left untouched."
    return
}

$action = "Remove only these program files: $($present -join ', '). Preserve UserData, settings, books, unknown files, recovery files, and Documents\서재."
if ($PSCmdlet.ShouldProcess($installRoot, $action)) {
    $result = Remove-AiebInstalledPayload -InstallRoot $installRoot
    if ($result.Removed.Count -gt 0) {
        Write-Host "Removed: $($result.Removed -join ', ')"
    }
    if ($result.Remaining.Count -eq 0) {
        Remove-Item -LiteralPath $installRoot -Force
        Write-Host 'Removed the now-empty application folder.'
    } else {
        Write-Host "Preserved existing data and files: $($result.Remaining -join ', ')"
    }
}
