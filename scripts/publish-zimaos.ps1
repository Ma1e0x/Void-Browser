param(
    [string] $Site = 'Z:\Void-Browser',
    [string] $Bundle,
    [switch] $UpdateSite
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$project = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
if (-not $Bundle) {
    $distribution = Join-Path $root $project.build.directories.output
    $Bundle = Join-Path $distribution ('VoidBrowser-' + $project.version + '.voidrelease')
}
$sitePath = (Resolve-Path -LiteralPath $Site).Path
if ((Split-Path -Leaf $sitePath) -ne 'Void-Browser') { throw 'Select the dedicated Void-Browser folder.' }
$source = Join-Path $root 'website\Void-Browser'
$file = Get-Item -LiteralPath $Bundle
if ($file.Name -notmatch '^VoidBrowser-(Android-)?\d{1,5}\.\d{1,5}\.\d{1,5}\.voidrelease$') { throw 'Expected a signed release bundle.' }
$expected = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
$releases = Join-Path $sitePath 'releases'
[IO.Directory]::CreateDirectory($releases) | Out-Null
$published = Join-Path $releases $file.Name
if (Test-Path -LiteralPath $published) {
    if ((Get-FileHash -LiteralPath $published -Algorithm SHA256).Hash -ne $expected) {
        throw 'This version already exists with different contents. Build and publish a new version number.'
    }
} else {
    $staging = Join-Path $releases ('.upload-' + [Guid]::NewGuid().ToString('N') + '.partial')
    try {
        [IO.File]::Copy($file.FullName, $staging)
        if ((Get-FileHash -LiteralPath $staging -Algorithm SHA256).Hash -ne $expected) { throw 'Upload checksum mismatch.' }
        [IO.File]::Move($staging, $published)
    } finally { if (Test-Path -LiteralPath $staging) { [IO.File]::Delete($staging) } }
}
if ($UpdateSite) {
    foreach ($directory in @('.void-data','releases')) { [IO.Directory]::CreateDirectory((Join-Path $sitePath $directory)) | Out-Null }
    $paths = @(
        '.void-data\.htaccess', '.void-data\index.php', '.void-data\privacy-check.txt',
        'releases\index.php', '.htaccess', 'style.css', 'logo.svg', 'void-home.png', 'release-key.json',
        'site-host.example.php',
        $(if (Test-Path -LiteralPath (Join-Path $source 'site-host.php')) { 'site-host.php' }),
        'release-store.php', 'account-store.php', 'tab-store.php', 'release.php', 'android-release.php', 'account-api.php', 'index.php'
    )
    foreach ($relative in $paths) {
        if (-not $relative) { continue }
        $destination = Join-Path $sitePath $relative
        $pending = $destination + '.' + [Guid]::NewGuid().ToString('N') + '.partial'
        try {
            # Pending PHP files end in .php so they are not exposed as static source.
            if ($destination.EndsWith('.php')) { $pending += '.php' }
            [IO.File]::Copy((Join-Path $source $relative), $pending)
            [IO.File]::Move($pending, $destination, $true)
        } finally { if (Test-Path -LiteralPath $pending) { [IO.File]::Delete($pending) } }
    }
}
Write-Output "Published $($file.Name) under $sitePath"
