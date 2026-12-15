param(
    [switch]$SkipFrontend,
    [switch]$NoCloseRunning
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$appDir = Join-Path $root 'apps\ai-educational-book-unified\apps\readest-app'
$installer = Join-Path $root 'Install-Windows.ps1'

$cargoTarget = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $root 'apps\ai-educational-book-unified\target' }
$candidateExe = Join-Path $cargoTarget 'release\AiEducationalBook.exe'

Push-Location $appDir
try {
    if (-not $SkipFrontend) {
        Write-Host '[1/3] Building Next.js frontend (8 GiB V8 heap)...'
        $env:NODE_OPTIONS = '--max-old-space-size=8192'
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "Frontend build failed with exit code $LASTEXITCODE" }
    }

    Write-Host '[2/3] Compiling Tauri release binary (AiEducationalBook.exe)...'
    $env:AIEB_TAURI_RELEASE_GUARD = '1'
    $tmpCfg = Join-Path $env:TEMP ('aieb-tauri-nobuild-' + [Guid]::NewGuid().ToString('N') + '.json')
    '{"build":{"beforeBuildCommand":""}}' | Set-Content -Path $tmpCfg -Encoding UTF8
    try {
        & node scripts/tauri.mjs build --no-bundle --config $tmpCfg
        if ($LASTEXITCODE -ne 0) { throw "Tauri build failed with exit code $LASTEXITCODE" }
    } finally {
        Remove-Item -LiteralPath $tmpCfg -Force -ErrorAction SilentlyContinue
    }
} finally {
    Pop-Location
}

Write-Host '[3/3] Running smoke test & atomic install via Install-Windows.ps1...'
if ($NoCloseRunning) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $installer -CandidateExe $candidateExe
} else {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $installer -CandidateExe $candidateExe -CloseRunning
}
if ($LASTEXITCODE -ne 0) { throw "Install-Windows.ps1 failed with exit code $LASTEXITCODE" }
Write-Host 'ALL DONE: AiEducationalBook.exe built, smoke-tested, and installed.'
