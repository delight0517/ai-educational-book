param(
    [switch]$BumpPatch,
    [switch]$SkipBuild,
    [switch]$PublishGitHub,
    [switch]$SyncMacViaForAI,
    [switch]$CreateTaskSchedule,
    [switch]$AllowDirty
)

$ErrorActionPreference = 'Stop'
if (-not (Get-Command Get-FileHash -ErrorAction SilentlyContinue)) {
    function global:Get-FileHash {
        param([Parameter(Mandatory)][string]$LiteralPath, [string]$Algorithm = 'SHA256')
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $stream = [System.IO.File]::OpenRead($LiteralPath)
        try {
            $hash = ([System.BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '')
            [pscustomobject]@{ Algorithm = $Algorithm; Hash = $hash; Path = $LiteralPath }
        } finally {
            $stream.Dispose()
            $sha.Dispose()
        }
    }
}
$repoRoot = $PSScriptRoot
if ($PublishGitHub -and -not $AllowDirty) {
    $dirtyPaths = @(git -C $repoRoot status --porcelain --untracked-files=all)
    if ($dirtyPaths.Count -gt 0) { throw 'Refusing to publish from a dirty or untracked working tree. Use the clean GitHub Actions release pipeline.' }
}
$appDir = Join-Path $repoRoot 'apps\ai-educational-book-unified\apps\readest-app'
$pkgPath = Join-Path $appDir 'package.json'
$modulePath = Join-Path $repoRoot 'scripts\windows-release-lifecycle.psm1'

if ($CreateTaskSchedule) {
    $taskName = 'AIEB-ZeroToken-Weekly-Release'
    $scriptPath = Join-Path $repoRoot 'Release-Windows.ps1'
    $action = New-ScheduledTaskAction -Execute 'pwsh.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`" -BumpPatch -PublishGitHub" -WorkingDirectory $repoRoot
    $trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Thursday -At 12:00PM
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Description 'Zero-token automated AIEB Windows build & GitHub Release publisher (with Installer & Uninstaller)' -Force | Out-Null
    Write-Host "Registered Windows Scheduled Task '$taskName' (Mon/Thu 12:00 PM)."
    return
}

$pkg = Get-Content -LiteralPath $pkgPath -Raw | ConvertFrom-Json
$version = [string]$pkg.version

if ($BumpPatch) {
    $parts = $version.Split('.')
    $version = "$($parts[0]).$($parts[1]).$([int]$parts[2] + 1)"
    $pkg.version = $version
    $pkg | ConvertTo-Json -Depth 32 | Set-Content -LiteralPath $pkgPath -Encoding utf8
    Write-Host "Bumped version -> $version"
}

if (-not $SkipBuild) {
    Push-Location $appDir
    $tauriOverridePath = Join-Path ([System.IO.Path]::GetTempPath()) ("aieb-tauri-override-" + [Guid]::NewGuid().ToString('N') + ".json")
    try {
        $envFile = Join-Path $appDir '.env.tauri'
        if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
            Copy-Item -LiteralPath (Join-Path $appDir '.env.tauri.example') -Destination $envFile -Force
        }
        $env:NODE_OPTIONS = '--max-old-space-size=8192'
        & node node_modules/dotenv-cli/cli.js -e .env.tauri -- node node_modules/next/dist/bin/next build --webpack
        if ($LASTEXITCODE -ne 0) { throw 'next build failed' }

        [System.IO.File]::WriteAllText($tauriOverridePath, '{"build":{"beforeBuildCommand":""}}')
        $env:CARGO_TARGET_DIR = Join-Path $repoRoot 'recovery\cargo-target'
        & node scripts/tauri.mjs build --no-bundle --config $tauriOverridePath
        if ($LASTEXITCODE -ne 0) { throw 'tauri build failed' }
    } finally {
        Remove-Item -LiteralPath $tauriOverridePath -Force -ErrorAction SilentlyContinue
        Pop-Location
    }
}

$candidate = Join-Path $repoRoot 'recovery\cargo-target\release\AiEducationalBook.exe'
if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
    throw "Candidate executable not found: $candidate"
}

Import-Module -Name $modulePath -Force
$outDir = Join-Path $repoRoot 'artifacts\release-windows-x64'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$sbomPath = Join-Path $outDir 'SBOM.spdx.json'
if (-not (Test-Path -LiteralPath $sbomPath -PathType Leaf)) {
    throw 'A generated source/dependency SPDX SBOM is required. Refusing to create an empty placeholder SBOM.'
}

$versionedZip = Join-Path $outDir "AI-Educational-Book-unified-windows-x64-$version.zip"
$versionOutput = Join-Path $outDir $version
$installerExe = Join-Path $versionOutput 'AI-Educational-Book-Setup.exe'
$shaFile = Join-Path $versionOutput 'SHA256SUMS.txt'
$thumbnail = Join-Path $repoRoot 'recovery\cargo-target\release\readest_thumbnail.dll'
$rev = (git -C $repoRoot rev-parse HEAD 2>$null) -join ''

$packageArgs = @{
    CandidateExe = $candidate
    SbomPath = $sbomPath
    MitLicensePath = (Join-Path $repoRoot 'LICENSE')
    AgplLicensePath = (Join-Path $repoRoot 'apps\ai-educational-book-unified\LICENSE')
    NoticesPath = (Join-Path $repoRoot 'THIRD-PARTY-NOTICES.md')
    InstallerPath = (Join-Path $repoRoot 'Install-Windows.ps1')
    UninstallerPath = (Join-Path $repoRoot 'Uninstall-Windows.ps1')
    LifecycleModulePath = $modulePath
    OutputZip = $versionedZip
    Version = $version
    SourceRevision = $(if ($rev) { $rev } else { 'local' })
}
if (Test-Path -LiteralPath $thumbnail -PathType Leaf) { $packageArgs.ThumbnailDllPath = $thumbnail }

$result = New-AiebWindowsCandidatePackage @packageArgs
New-Item -ItemType Directory -Force -Path $versionOutput | Out-Null
$installerBuilder = Join-Path $repoRoot 'scripts\build-windows-installer.ps1'
$installerOutput = & $installerBuilder -PayloadZip $versionedZip -OutputExe $installerExe -Version $version
$installerInfo = $installerOutput | Where-Object { $_.InstallerSha256 } | Select-Object -Last 1
if (-not $installerInfo) { throw 'Single-file installer build returned no verified receipt.' }
$installerHash = (Get-FileHash -LiteralPath $installerExe -Algorithm SHA256).Hash
if (-not $installerHash.Equals([string]$installerInfo.InstallerSha256, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Installer output hash differs from the verified build receipt.' }
"$installerHash  AI-Educational-Book-Setup.exe`n$($result.ExecutableSha256)  AiEducationalBook.exe" |
    Set-Content -LiteralPath $shaFile -Encoding ascii
Remove-Item -LiteralPath @($versionedZip, "$versionedZip.sha256") -Force

Write-Host "Prepared single-file Windows installer v${version}:"
Write-Host "  - $installerExe"
Write-Host "  - SHA256: $installerHash"
if ($PublishGitHub) {
    $tag = "unified-$version"
    $installScript = Join-Path $repoRoot 'Install-Windows.ps1'
    $uninstallScript = Join-Path $repoRoot 'Uninstall-Windows.ps1'
    $releaseAssets = @($installerExe, $shaFile)
    if (Test-Path -LiteralPath $installScript -PathType Leaf) { $releaseAssets += $installScript }
    if (Test-Path -LiteralPath $uninstallScript -PathType Leaf) { $releaseAssets += $uninstallScript }

    $notes = "Windows x64 single-file installer $version (includes Install-Windows.ps1 & Uninstall-Windows.ps1). Download AI-Educational-Book-Setup.exe and run it; no ZIP or PowerShell script is required."
    $existing = gh release view $tag --repo delight0517/ai-educational-book 2>$null
    if ($LASTEXITCODE -eq 0) {
        gh release upload $tag @releaseAssets --repo delight0517/ai-educational-book --clobber
    } else {
        gh release create $tag @releaseAssets --repo delight0517/ai-educational-book --title "AI Educational Book $version for Windows" --notes $notes --latest
    }
    if ($LASTEXITCODE -ne 0) { throw "gh release failed for $tag" }
    Write-Host "Published GitHub Release $tag (users will be notified automatically via UpdateFloatingBadge)."

    if ($SyncMacViaForAI) {
        $forAiCli = 'C:\Users\delig\Desktop\app dev\For_AI\For_AI_Windows_Edition\tools\for-ai-bridge\for_ai_handoff.py'
        if (Test-Path -LiteralPath $forAiCli -PathType Leaf) {
            $macTitle = "AIEB macOS Release Build & Upload ($tag)"
            $macInstructions = "Windows release $tag was published to GitHub Releases. Please pull main in ai-educational-book, build the macOS Tauri bundle (.dmg / macOS .zip), and upload the macOS artifact to the SAME GitHub release tag '$tag' via: gh release upload $tag <mac-artifact> --repo delight0517/ai-educational-book --clobber. Then mark this FOR AI handoff completed."
            & python $forAiCli handoff send --to mac --project ai-educational-book --title $macTitle --instructions $macInstructions --notify-mailbox
            Write-Host "Sent FOR AI handoff to Mac agent for release tag $tag."
        } else {
            Write-Warning "FOR AI handoff CLI not found at $forAiCli; skipped Mac release sync."
        }
    }
}
