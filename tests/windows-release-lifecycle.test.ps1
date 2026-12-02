$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$modulePath = Join-Path $repoRoot 'scripts/windows-release-lifecycle.psm1'
Import-Module -Name $modulePath -Force

$artifactRoot = Join-Path $repoRoot 'task-artifacts/aieb-release-audit'
$tempRoot = Join-Path $artifactRoot ('release-lifecycle-test-' + [Guid]::NewGuid().ToString('N'))
$previousTemp = $env:TEMP
$previousTmp = $env:TMP
New-Item -ItemType Directory -Path $tempRoot | Out-Null
$env:TEMP = $tempRoot
$env:TMP = $tempRoot

function Assert-Aieb([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw "Assertion failed: $Message" }
}

try {
    $packageRoot = Join-Path $tempRoot 'package-root'
    $recoveryRoot = Join-Path $packageRoot 'recovery/cargo-target/release'
    New-Item -ItemType Directory -Path $recoveryRoot -Force | Out-Null
    $packagedExe = Join-Path $packageRoot 'AiEducationalBook.exe'
    $repositoryExe = Join-Path $recoveryRoot 'AiEducationalBook.exe'
    [System.IO.File]::WriteAllBytes($packagedExe, [byte[]](1, 2, 3))
    [System.IO.File]::WriteAllBytes($repositoryExe, [byte[]](4, 5, 6))
    $selected = Resolve-AiebCandidateExecutable -CandidateExe '' -PackageRoot $packageRoot -RepositoryCandidate $repositoryExe
    Assert-Aieb ($selected -eq [System.IO.Path]::GetFullPath($packagedExe)) 'packaged executable should take precedence'
    $explicit = Resolve-AiebCandidateExecutable -CandidateExe $repositoryExe -PackageRoot $packageRoot -RepositoryCandidate $packagedExe
    Assert-Aieb ($explicit -eq [System.IO.Path]::GetFullPath($repositoryExe)) 'explicit candidate should take precedence'

    $rollbackRoot = Join-Path $tempRoot 'rollback'
    New-Item -ItemType Directory -Path $rollbackRoot | Out-Null
    $backupNames = @('AiEducationalBook-20261201-000000001.exe', 'AiEducationalBook-20261202-000000001.exe', 'AiEducationalBook-20261203-000000001.exe')
    for ($i = 0; $i -lt $backupNames.Count; $i++) {
        $path = Join-Path $rollbackRoot $backupNames[$i]
        [System.IO.File]::WriteAllBytes($path, [byte[]]@((10 + $i), (20 + $i), (30 + $i)))
        $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
        [System.IO.File]::WriteAllText("$path.sha256", $hash)
        (Get-Item -LiteralPath $path).LastWriteTimeUtc = [DateTime]::UtcNow.AddDays(-$i)
    }
    $corrupt = Join-Path $rollbackRoot 'AiEducationalBook-corrupt.exe'
    [System.IO.File]::WriteAllBytes($corrupt, [byte[]](99, 98, 97))
    [System.IO.File]::WriteAllText("$corrupt.sha256", ('0' * 64))
    $removed = @(Remove-AiebExpiredRollbackBackups -RollbackRoot $rollbackRoot -KeepLatest 2 -MinimumBytes 1)
    Assert-Aieb ($removed.Count -eq 1) 'pruning should remove only the expired verified backup'
    Assert-Aieb (-not (Test-Path -LiteralPath (Join-Path $rollbackRoot $backupNames[0]))) 'oldest verified backup should be removed'
    Assert-Aieb (Test-Path -LiteralPath (Join-Path $rollbackRoot $backupNames[1])) 'second newest verified backup should remain'
    Assert-Aieb (Test-Path -LiteralPath (Join-Path $rollbackRoot $backupNames[2])) 'newest verified backup should remain'
    Assert-Aieb (Test-Path -LiteralPath $corrupt) 'invalid backup should be preserved for review'

    $oldExe = Join-Path $tempRoot 'old.exe'
    [System.IO.File]::WriteAllBytes($oldExe, [byte[]](55, 66, 77))
    $newBackup = New-AiebRollbackBackup -SourceExe $oldExe -RollbackRoot (Join-Path $tempRoot 'verified-backup') -MinimumBytes 1
    Assert-Aieb (Test-AiebRollbackBackup -Path $newBackup -MinimumBytes 1) 'new rollback backup should have a verified sidecar hash'

    $installRoot = Join-Path $tempRoot 'install'
    New-Item -ItemType Directory -Path (Join-Path $installRoot 'UserData') -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $installRoot 'recovery') -Force | Out-Null
    foreach ($name in @('AiEducationalBook.exe', 'readest_thumbnail.dll', 'install-receipt.txt', 'unrecognized.dat')) {
        [System.IO.File]::WriteAllText((Join-Path $installRoot $name), $name)
    }
    [System.IO.File]::WriteAllText((Join-Path $installRoot 'UserData/saved-book.txt'), 'preserve')
    [System.IO.File]::WriteAllText((Join-Path $installRoot 'recovery/rollback.exe'), 'preserve')
    $uninstall = Remove-AiebInstalledPayload -InstallRoot $installRoot
    Assert-Aieb ($uninstall.Removed.Count -eq 3) 'uninstall should remove only the three known program files'
    Assert-Aieb (Test-Path -LiteralPath (Join-Path $installRoot 'UserData/saved-book.txt')) 'user data must be preserved'
    Assert-Aieb (Test-Path -LiteralPath (Join-Path $installRoot 'recovery/rollback.exe')) 'recovery files must be preserved'
    Assert-Aieb (Test-Path -LiteralPath (Join-Path $installRoot 'unrecognized.dat')) 'unknown files must be preserved'

    $inputs = Join-Path $tempRoot 'package-inputs'
    New-Item -ItemType Directory -Path $inputs | Out-Null
    $exe = Join-Path $inputs 'candidate.exe'
    $dll = Join-Path $inputs 'readest_thumbnail.dll'
    $sbom = Join-Path $inputs 'sbom.spdx.json'
    $mit = Join-Path $inputs 'mit.txt'
    $agpl = Join-Path $inputs 'agpl.txt'
    $notices = Join-Path $inputs 'notices.md'
    $installer = Join-Path $inputs 'install.ps1'
    $uninstaller = Join-Path $inputs 'uninstall.ps1'
    foreach ($pair in @(@($exe,'candidate'), @($dll,'thumbnail'), @($sbom,'{}'), @($mit,'MIT'), @($agpl,'AGPL'), @($notices,'notices'), @($installer,'install'), @($uninstaller,'uninstall'))) {
        [System.IO.File]::WriteAllText($pair[0], $pair[1])
    }
    $outputZip = Join-Path $tempRoot 'candidate.zip'
    $package = New-AiebWindowsCandidatePackage -CandidateExe $exe -ThumbnailDllPath $dll -SbomPath $sbom -MitLicensePath $mit -AgplLicensePath $agpl -NoticesPath $notices -InstallerPath $installer -UninstallerPath $uninstaller -LifecycleModulePath $modulePath -OutputZip $outputZip -Version '0.2.5' -SourceRevision 'abcdef0123456789'
    Assert-Aieb (Test-Path -LiteralPath $package.Package) 'candidate ZIP should be created'
    Assert-Aieb (Test-Path -LiteralPath "$($package.Package).sha256") 'ZIP should have an external SHA-256 sidecar'
    $extract = Join-Path $tempRoot 'extracted'
    [System.IO.Compression.ZipFile]::ExtractToDirectory($package.Package, $extract)
    foreach ($name in @('AiEducationalBook.exe','readest_thumbnail.dll','SBOM.spdx.json','LICENSE-MIT.txt','LICENSE-AGPL-3.0.txt','THIRD-PARTY-NOTICES.md','Install-Windows.ps1','Uninstall-Windows.ps1','scripts/windows-release-lifecycle.psm1','README.txt','BUILD-PROVENANCE.txt','SHA256.txt')) {
        Assert-Aieb (Test-Path -LiteralPath (Join-Path $extract $name) -PathType Leaf) "package is missing $name"
    }
    $packedExeHash = (Get-FileHash -LiteralPath (Join-Path $extract 'AiEducationalBook.exe') -Algorithm SHA256).Hash
    Assert-Aieb ($packedExeHash -eq $package.ExecutableSha256) 'packaged executable checksum should match the produced archive metadata'
    $originalPackageHash = (Get-FileHash -LiteralPath $package.Package -Algorithm SHA256).Hash
    $overwriteRefused = $false
    try {
        New-AiebWindowsCandidatePackage -CandidateExe $exe -ThumbnailDllPath $dll -SbomPath $sbom -MitLicensePath $mit -AgplLicensePath $agpl -NoticesPath $notices -InstallerPath $installer -UninstallerPath $uninstaller -LifecycleModulePath $modulePath -OutputZip $outputZip -Version '0.2.5' -SourceRevision 'abcdef0123456789' | Out-Null
    } catch { $overwriteRefused = $true }
    Assert-Aieb $overwriteRefused 'package generation must refuse to overwrite an existing ZIP'
    Assert-Aieb ((Get-FileHash -LiteralPath $package.Package -Algorithm SHA256).Hash -eq $originalPackageHash) 'existing package must remain unchanged after overwrite refusal'

    Write-Output 'Windows release lifecycle tests passed (candidate selection, verified rollback retention, data-preserving uninstall, ZIP contents, and checksums).'
} finally {
    $env:TEMP = $previousTemp
    $env:TMP = $previousTmp
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
}
