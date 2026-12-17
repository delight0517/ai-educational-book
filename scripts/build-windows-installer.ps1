[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$PayloadZip,
    [Parameter(Mandatory)][string]$OutputExe,
    [Parameter(Mandatory)][string]$Version
)

$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$') {
    throw 'Version must be a semantic numeric version.'
}

$payloadPath = [System.IO.Path]::GetFullPath($PayloadZip)
$outputPath = [System.IO.Path]::GetFullPath($OutputExe)
if (-not (Test-Path -LiteralPath $payloadPath -PathType Leaf)) { throw "Payload ZIP not found: $payloadPath" }
if ([System.IO.Path]::GetExtension($payloadPath) -ne '.zip') { throw 'Installer payload must be a ZIP file.' }
if ([System.IO.Path]::GetFileName($outputPath) -ne 'AI-Educational-Book-Setup.exe') {
    throw 'The output must be named AI-Educational-Book-Setup.exe.'
}
if (Test-Path -LiteralPath $outputPath) { throw "Refusing to overwrite an existing installer: $outputPath" }

$project = Join-Path $PSScriptRoot 'windows-installer\Installer.csproj'
if (-not (Test-Path -LiteralPath $project -PathType Leaf)) { throw "Installer project not found: $project" }
$payloadHash = (Get-FileHash -LiteralPath $payloadPath -Algorithm SHA256).Hash.ToLowerInvariant()
$stageRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('aieb-installer-publish-' + [Guid]::NewGuid().ToString('N'))
$publishRoot = Join-Path $stageRoot 'publish'
$objRoot = Join-Path $stageRoot 'obj'
New-Item -ItemType Directory -Path $stageRoot | Out-Null
New-Item -ItemType Directory -Path $publishRoot | Out-Null
New-Item -ItemType Directory -Path $objRoot | Out-Null

try {
    $dotnetArgs = @(
        'publish', $project,
        '--configuration', 'Release',
        '--runtime', 'win-x64',
        '--self-contained', 'true',
        '--output', $publishRoot,
        "-p:PayloadZip=$payloadPath",
        "-p:PayloadSha256=$payloadHash",
        "-p:AiebSetupVersion=$Version",
        '-p:PublishSingleFile=true',
        '-p:IncludeAllContentForSelfExtract=true',
        "-p:BaseIntermediateOutputPath=$objRoot\",
        "-p:MSBuildProjectExtensionsPath=$objRoot\",
        "-p:BaseOutputPath=$stageRoot\bin\",
        '-p:DebugType=None',
        '-p:DebugSymbols=false'
    )
    & dotnet @dotnetArgs
    if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed with exit code $LASTEXITCODE." }

    $candidate = Join-Path $publishRoot 'AI-Educational-Book-Setup.exe'
    if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { throw 'Single-file installer executable was not produced.' }
    if ((Get-Item -LiteralPath $candidate).Length -lt 80MB) { throw 'Installer is unexpectedly small; the app payload may not be embedded.' }

    $verify = Start-Process -FilePath $candidate -ArgumentList '--verify-package' -Wait -PassThru -WindowStyle Hidden
    if ($verify.ExitCode -ne 0) { throw 'The generated installer failed its embedded payload/hash verification.' }

    $outputDirectory = Split-Path -Parent $outputPath
    if (-not (Test-Path -LiteralPath $outputDirectory -PathType Container)) {
        New-Item -ItemType Directory -Path $outputDirectory | Out-Null
    }
    Copy-Item -LiteralPath $candidate -Destination $outputPath
    $candidateHash = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash
    $outputHash = (Get-FileHash -LiteralPath $outputPath -Algorithm SHA256).Hash
    if (-not $candidateHash.Equals($outputHash, [System.StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $outputPath -Force
        throw 'Copied installer SHA-256 did not match the verified candidate.'
    }

    $signature = Get-AuthenticodeSignature -FilePath $outputPath
    [PSCustomObject]@{
        InstallerPath = $outputPath
        InstallerSha256 = $outputHash
        InstallerBytes = (Get-Item -LiteralPath $outputPath).Length
        PayloadZipSha256 = $payloadHash
        AuthenticodeStatus = [string]$signature.Status
        AuthenticodeSigner = if ($signature.SignerCertificate) { $signature.SignerCertificate.Subject } else { $null }
    }
}
finally {
    $tempRoot = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath())
    $resolvedStage = [System.IO.Path]::GetFullPath($stageRoot)
    if ($resolvedStage.StartsWith($tempRoot, [System.StringComparison]::OrdinalIgnoreCase) -and
        [System.IO.Path]::GetFileName($resolvedStage) -match '^aieb-installer-publish-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force -ErrorAction SilentlyContinue
    }
}
