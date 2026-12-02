Set-StrictMode -Version Latest

function Resolve-AiebCandidateExecutable {
    [CmdletBinding()]
    param(
        [string]$CandidateExe,
        [Parameter(Mandatory)][string]$PackageRoot,
        [Parameter(Mandatory)][string]$RepositoryCandidate
    )
    if (-not [string]::IsNullOrWhiteSpace($CandidateExe)) { return [System.IO.Path]::GetFullPath($CandidateExe) }
    $packaged = Join-Path $PackageRoot 'AiEducationalBook.exe'
    if (Test-Path -LiteralPath $packaged -PathType Leaf) { return [System.IO.Path]::GetFullPath($packaged) }
    return [System.IO.Path]::GetFullPath($RepositoryCandidate)
}

function Test-AiebRollbackBackup {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Path, [long]$MinimumBytes = 78643200L)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    $item = Get-Item -LiteralPath $Path
    if ($item.Length -lt $MinimumBytes) { return $false }
    $hashPath = "$Path.sha256"
    if (-not (Test-Path -LiteralPath $hashPath -PathType Leaf)) { return $false }
    $expected = (Get-Content -LiteralPath $hashPath -Raw).Trim()
    if ($expected -notmatch '^[A-Fa-f0-9]{64}$') { return $false }
    $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
    return $actual.Equals($expected, [System.StringComparison]::OrdinalIgnoreCase)
}

function New-AiebRollbackBackup {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$SourceExe,
        [Parameter(Mandatory)][string]$RollbackRoot,
        [long]$MinimumBytes = 78643200L
    )
    if (-not (Test-Path -LiteralPath $SourceExe -PathType Leaf)) { return $null }
    if ((Get-Item -LiteralPath $SourceExe).Length -lt $MinimumBytes) { return $null }
    New-Item -ItemType Directory -Path $RollbackRoot -Force | Out-Null
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmssfff')
    $backup = Join-Path $RollbackRoot "AiEducationalBook-$stamp.exe"
    $hashPath = "$backup.sha256"
    try {
        Copy-Item -LiteralPath $SourceExe -Destination $backup
        $hash = (Get-FileHash -LiteralPath $SourceExe -Algorithm SHA256).Hash
        $copiedHash = (Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash
        if (-not $copiedHash.Equals($hash, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Rollback backup hash verification failed.' }
        [System.IO.File]::WriteAllText($hashPath, $hash, [System.Text.Encoding]::ASCII)
        if (-not (Test-AiebRollbackBackup -Path $backup -MinimumBytes $MinimumBytes)) { throw 'Rollback backup receipt verification failed.' }
        return $backup
    } catch {
        Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $hashPath -Force -ErrorAction SilentlyContinue
        throw
    }
}

function Remove-AiebExpiredRollbackBackups {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$RollbackRoot,
        [ValidateRange(1, 20)][int]$KeepLatest = 2,
        [long]$MinimumBytes = 78643200L
    )
    if (-not (Test-Path -LiteralPath $RollbackRoot -PathType Container)) { return @() }
    $verified = @(
        Get-ChildItem -LiteralPath $RollbackRoot -Filter 'AiEducationalBook-*.exe' -File |
            Where-Object { $_.BaseName -match '^AiEducationalBook-[0-9]{8}-[0-9]{6,9}' -and (Test-AiebRollbackBackup -Path $_.FullName -MinimumBytes $MinimumBytes) } |
            Sort-Object Name -Descending
    )
    $expired = @($verified | Select-Object -Skip $KeepLatest)
    foreach ($item in $expired) {
        Remove-Item -LiteralPath $item.FullName -Force
        Remove-Item -LiteralPath "$($item.FullName).sha256" -Force -ErrorAction SilentlyContinue
    }
    return @($expired | ForEach-Object { $_.Name })
}

function Remove-AiebInstalledPayload {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$InstallRoot)
    $removed = [System.Collections.Generic.List[string]]::new()
    foreach ($name in @('AiEducationalBook.exe', 'readest_thumbnail.dll', 'install-receipt.txt')) {
        $path = Join-Path $InstallRoot $name
        if (Test-Path -LiteralPath $path -PathType Leaf) {
            Remove-Item -LiteralPath $path -Force
            $removed.Add($name)
        }
    }
    $remaining = @()
    if (Test-Path -LiteralPath $InstallRoot -PathType Container) {
        $remaining = @(Get-ChildItem -LiteralPath $InstallRoot -Force | ForEach-Object { $_.Name })
    }
    return [PSCustomObject]@{ Removed = @($removed); Remaining = $remaining }
}

function New-AiebWindowsCandidatePackage {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$CandidateExe,
        [string]$ThumbnailDllPath,
        [Parameter(Mandatory)][string]$SbomPath,
        [Parameter(Mandatory)][string]$MitLicensePath,
        [Parameter(Mandatory)][string]$AgplLicensePath,
        [Parameter(Mandatory)][string]$NoticesPath,
        [Parameter(Mandatory)][string]$InstallerPath,
        [Parameter(Mandatory)][string]$UninstallerPath,
        [Parameter(Mandatory)][string]$LifecycleModulePath,
        [Parameter(Mandatory)][string]$OutputZip,
        [Parameter(Mandatory)][string]$Version,
        [Parameter(Mandatory)][string]$SourceRevision
    )
    if ($Version -notmatch '^[A-Za-z0-9.+_-]+$') { throw 'Version contains unsupported filename characters.' }
    if ($SourceRevision -notmatch '^[A-Fa-f0-9]{7,64}$') { throw 'SourceRevision must be a Git commit hash.' }
    $inputs = @($CandidateExe, $SbomPath, $MitLicensePath, $AgplLicensePath, $NoticesPath, $InstallerPath, $UninstallerPath, $LifecycleModulePath)
    if (-not [string]::IsNullOrWhiteSpace($ThumbnailDllPath)) { $inputs += $ThumbnailDllPath }
    foreach ($path in $inputs) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Required package input is missing: $path" }
    }
    $outputFull = [System.IO.Path]::GetFullPath($OutputZip)
    $sidecarPath = "$outputFull.sha256"
    if ((Test-Path -LiteralPath $outputFull) -or (Test-Path -LiteralPath $sidecarPath)) {
        throw "Refusing to overwrite an existing package or checksum: $outputFull"
    }
    $outputDir = Split-Path -Parent $outputFull
    if ($outputDir) { New-Item -ItemType Directory -Path $outputDir -Force | Out-Null }
    $stage = Join-Path ([System.IO.Path]::GetTempPath()) ('aieb-package-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage | Out-Null
    try {
        Copy-Item -LiteralPath $CandidateExe -Destination (Join-Path $stage 'AiEducationalBook.exe')
        if (-not [string]::IsNullOrWhiteSpace($ThumbnailDllPath)) {
            Copy-Item -LiteralPath $ThumbnailDllPath -Destination (Join-Path $stage 'readest_thumbnail.dll')
        }
        Copy-Item -LiteralPath $SbomPath -Destination (Join-Path $stage 'SBOM.spdx.json')
        Copy-Item -LiteralPath $MitLicensePath -Destination (Join-Path $stage 'LICENSE-MIT.txt')
        Copy-Item -LiteralPath $AgplLicensePath -Destination (Join-Path $stage 'LICENSE-AGPL-3.0.txt')
        Copy-Item -LiteralPath $NoticesPath -Destination (Join-Path $stage 'THIRD-PARTY-NOTICES.md')
        Copy-Item -LiteralPath $InstallerPath -Destination (Join-Path $stage 'Install-Windows.ps1')
        Copy-Item -LiteralPath $UninstallerPath -Destination (Join-Path $stage 'Uninstall-Windows.ps1')
        $scripts = Join-Path $stage 'scripts'
        New-Item -ItemType Directory -Path $scripts | Out-Null
        Copy-Item -LiteralPath $LifecycleModulePath -Destination (Join-Path $scripts 'windows-release-lifecycle.psm1')

        $exeHash = (Get-FileHash -LiteralPath (Join-Path $stage 'AiEducationalBook.exe') -Algorithm SHA256).Hash
        $nl = [Environment]::NewLine
        [System.IO.File]::WriteAllText((Join-Path $stage 'SHA256.txt'), "$exeHash  AiEducationalBook.exe$nl", [System.Text.UTF8Encoding]::new($false))
        $provenance = @(
            'Product: AI Educational Book unified Windows candidate',
            "Version: $Version",
            'Architecture: x64',
            "Source revision: $SourceRevision",
            "Executable SHA-256: $exeHash",
            'Signature: unsigned candidate; verify signing status before distribution'
        ) -join $nl
        [System.IO.File]::WriteAllText((Join-Path $stage 'BUILD-PROVENANCE.txt'), "$provenance$nl", [System.Text.UTF8Encoding]::new($false))

        $readme = @(
            'AI Educational Book — unified Windows x64 candidate',
            "Version: $Version",
            '',
            'Requirements: Windows x64 and the Microsoft Edge WebView2 Runtime.',
            'The candidate is not code-signed. Review BUILD-PROVENANCE.txt and verify SHA256.txt before installation.',
            '',
            'Install: extract this archive and run .\Install-Windows.ps1 -SkipLibrarySetup in PowerShell.',
            'The installer performs a temporary visible-window smoke check before replacing the per-user app binary.',
            'The installer keeps the two newest hash-verified rollback executables under .\recovery\install-rollback.',
            'Keep the extracted folder if you want to retain those rollback copies.',
            '',
            'Uninstall: close the app, then run .\Uninstall-Windows.ps1. It removes only the known app executable, thumbnail helper, and install receipt.',
            'UserData, settings, books, unknown files, and the Documents\서재 folder are preserved.',
            '',
            'This archive includes the repository MIT and unified-app AGPL-3.0 license texts, a dependency SBOM, and the current third-party notice inventory.',
            'The license files are both included for review; their inclusion does not decide which terms apply to each component.',
            'The SBOM describes the unified source and build dependency inventory, not a legal conclusion or a signature.'
        ) -join $nl
        [System.IO.File]::WriteAllText((Join-Path $stage 'README.txt'), "$readme$nl", [System.Text.UTF8Encoding]::new($false))

        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $outputFull, [System.IO.Compression.CompressionLevel]::Optimal, $false)
        $zipHash = (Get-FileHash -LiteralPath $outputFull -Algorithm SHA256).Hash
        $sidecar = "$outputFull.sha256"
        [System.IO.File]::WriteAllText($sidecar, "$zipHash  $(Split-Path -Leaf $outputFull)$nl", [System.Text.UTF8Encoding]::new($false))
        return [PSCustomObject]@{ Package = $outputFull; PackageSha256 = $zipHash; ExecutableSha256 = $exeHash }
    } finally {
        Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Export-ModuleMember -Function Resolve-AiebCandidateExecutable, Test-AiebRollbackBackup, New-AiebRollbackBackup, Remove-AiebExpiredRollbackBackups, Remove-AiebInstalledPayload, New-AiebWindowsCandidatePackage
