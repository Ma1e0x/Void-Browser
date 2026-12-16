param(
    [Parameter(Mandatory)] [ValidatePattern('^\d{1,5}\.\d{1,5}\.\d{1,5}$')] [string] $Version,
    [switch] $Publish,
    [string] $Site = 'Z:\Void-Browser',
    [switch] $Android
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$projectFile = Join-Path $root 'package.json'
$project = Get-Content -LiteralPath $projectFile -Raw | ConvertFrom-Json
if ([version]$Version -lt [version]$project.version) { throw 'Choose the current version or increase its number.' }
Push-Location -LiteralPath $root
try {
    if ($project.version -ne $Version -or $project.build.directories.output -ne ('dist/' + $Version)) {
        $project.version = $Version
        $project.build.directories.output = 'dist/' + $Version
        $project | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $projectFile -Encoding utf8
    }
    pnpm dist
    if ($LASTEXITCODE -ne 0) { throw 'The Windows build failed.' }
    $distribution = Join-Path $root $project.build.directories.output
    $installer = Get-Item -LiteralPath (Join-Path $distribution 'VoidBrowser-Setup.exe')
    if ([version]$installer.VersionInfo.ProductVersion -ne [version]$Version) { throw 'Installer version does not match the release.' }
    $bundle = Join-Path $distribution ('VoidBrowser-' + $Version + '.voidrelease')
    node scripts/make-release.mjs $Version $installer.FullName $bundle
    if ($LASTEXITCODE -ne 0) { throw 'Release signing failed.' }
    if ($Android) {
        & (Join-Path $PSScriptRoot 'Build-Android.ps1')
        node scripts/make-release.mjs --android
        if ($LASTEXITCODE -ne 0) { throw 'Android release signing failed.' }
    }
    if ($Publish) {
        & (Join-Path $PSScriptRoot 'publish-zimaos.ps1') -Site $Site -Bundle $bundle -UpdateSite
        if ($Android) {
            $mobile = Join-Path $distribution ('VoidBrowser-Android-' + $Version + '.voidrelease')
            & (Join-Path $PSScriptRoot 'publish-zimaos.ps1') -Site $Site -Bundle $mobile
        }
    }
} finally {
    Pop-Location
}
