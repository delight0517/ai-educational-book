param(
    [string]$Version = '0.2.7.0',
    [string]$IdentityName = 'delight0517.AIEducationalBook',
    [string]$Publisher = 'CN=delight0517',
    [string]$PublisherDisplayName = 'delight0517',
    [string]$DisplayName = 'AI Educational Book',
    [switch]$CreateMsixUpload
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$releaseDir = Join-Path $repoRoot 'recovery\cargo-target\release'
$exePath = Join-Path $releaseDir 'AiEducationalBook.exe'
$thumbDllPath = Join-Path $releaseDir 'readest_thumbnail.dll'
$iconsDir = Join-Path $repoRoot 'apps\ai-educational-book-unified\apps\readest-app\src-tauri\icons'
$sbomPath = Join-Path $repoRoot 'artifacts\tauri-windows-x64\SBOM.spdx.json'
$rootLicense = Join-Path $repoRoot 'LICENSE'
$unifiedLicense = Join-Path $repoRoot 'apps\ai-educational-book-unified\LICENSE'
$noticesPath = Join-Path $repoRoot 'THIRD-PARTY-NOTICES.md'

if (-not (Test-Path -LiteralPath $exePath -PathType Leaf)) {
    throw "AiEducationalBook.exe not found at $exePath"
}

$makeAppx = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin' -Recurse -Filter 'makeappx.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match '\\x64\\makeappx\.exe$' } |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName

if (-not $makeAppx) {
    throw 'makeappx.exe (x64) not found under Windows Kits 10.'
}

$outRoot = Join-Path $repoRoot "artifacts\msix\$Version"
$stageDir = Join-Path $outRoot 'staging'
$assetsDir = Join-Path $stageDir 'Assets'
if (Test-Path -LiteralPath $stageDir) {
    throw "Refusing to overwrite an existing staging directory: $stageDir"
}
New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null

Copy-Item -LiteralPath $exePath -Destination (Join-Path $stageDir 'AiEducationalBook.exe') -Force
if (Test-Path -LiteralPath $thumbDllPath -PathType Leaf) {
    Copy-Item -LiteralPath $thumbDllPath -Destination (Join-Path $stageDir 'readest_thumbnail.dll') -Force
}

$iconFiles = @(
    'Square44x44Logo.png',
    'Square71x71Logo.png',
    'Square150x150Logo.png',
    'Square310x310Logo.png',
    'StoreLogo.png'
)
foreach ($icon in $iconFiles) {
    $srcIcon = Join-Path $iconsDir $icon
    if (-not (Test-Path -LiteralPath $srcIcon -PathType Leaf)) {
        throw "Required Store asset missing: $srcIcon"
    }
    Copy-Item -LiteralPath $srcIcon -Destination (Join-Path $assetsDir $icon) -Force
}

if (Test-Path -LiteralPath $rootLicense -PathType Leaf) {
    Copy-Item -LiteralPath $rootLicense -Destination (Join-Path $stageDir 'LICENSE.txt') -Force
}
if (Test-Path -LiteralPath $unifiedLicense -PathType Leaf) {
    Copy-Item -LiteralPath $unifiedLicense -Destination (Join-Path $stageDir 'LICENSE-AGPL-3.0.txt') -Force
}
if (Test-Path -LiteralPath $noticesPath -PathType Leaf) {
    Copy-Item -LiteralPath $noticesPath -Destination (Join-Path $stageDir 'THIRD-PARTY-NOTICES.md') -Force
}
if (Test-Path -LiteralPath $sbomPath -PathType Leaf) {
    Copy-Item -LiteralPath $sbomPath -Destination (Join-Path $stageDir 'SBOM.spdx.json') -Force
}

$manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">

  <Identity
    Name="$IdentityName"
    Publisher="$Publisher"
    Version="$Version"
    ProcessorArchitecture="x64" />

  <Properties>
    <DisplayName>$DisplayName</DisplayName>
    <PublisherDisplayName>$PublisherDisplayName</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>

  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>

  <Resources>
    <Resource Language="en-us" />
    <Resource Language="ko-kr" />
  </Resources>

  <Applications>
    <Application
      Id="AiEducationalBook"
      Executable="AiEducationalBook.exe"
      EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="$DisplayName"
        Description="AI Educational Book — EPUB, PDF &amp; interactive study reader"
        BackgroundColor="transparent"
        Square150x150Logo="Assets\Square150x150Logo.png"
        Square44x44Logo="Assets\Square44x44Logo.png">
        <uap:DefaultTile Square71x71Logo="Assets\Square71x71Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>

  <Capabilities>
    <Capability Name="internetClient" />
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@

$manifestPath = Join-Path $stageDir 'AppxManifest.xml'
[System.IO.File]::WriteAllText($manifestPath, $manifest, [System.Text.UTF8Encoding]::new($false))

$msixPath = Join-Path $outRoot "AI-Educational-Book-$Version-x64.msix"
& $makeAppx pack /d $stageDir /p $msixPath /o
if ($LASTEXITCODE -ne 0) {
    throw "makeappx pack failed with exit code $LASTEXITCODE"
}

if ($CreateMsixUpload) {
    $uploadZipTemp = Join-Path $outRoot "AI-Educational-Book-$Version-x64.msixupload.zip"
    $uploadZip = Join-Path $outRoot "AI-Educational-Book-$Version-x64.msixupload"
    if (Test-Path -LiteralPath $uploadZipTemp) { Remove-Item -LiteralPath $uploadZipTemp -Force }
    if (Test-Path -LiteralPath $uploadZip) { Remove-Item -LiteralPath $uploadZip -Force }
    Compress-Archive -LiteralPath $msixPath -DestinationPath $uploadZipTemp -CompressionLevel Optimal
    Move-Item -LiteralPath $uploadZipTemp -Destination $uploadZip -Force
}

$hash = (Get-FileHash -LiteralPath $msixPath -Algorithm SHA256).Hash
Write-Host "MSIX_BUILT=$msixPath"
Write-Host "MSIX_SHA256=$hash"
Write-Host "MSIX_SIZE=$((Get-Item -LiteralPath $msixPath).Length)"
