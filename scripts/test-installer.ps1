$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$package = Get-Content -LiteralPath (Join-Path $workspace 'package.json') -Raw | ConvertFrom-Json
$dist = Join-Path $workspace $package.build.directories.output
$installer = Join-Path $dist 'VoidBrowser-Setup.exe'
$installParent = Join-Path $workspace '.cache'
$target = Join-Path $installParent ('installed-test-' + [Guid]::NewGuid().ToString('N'))
$report = Join-Path $dist 'smoke-installed.json'
$installReport = Join-Path $dist 'installer-test.json'
$installedExe = Join-Path $target 'VoidBrowser.exe'
$uninstaller = Join-Path $target 'Uninstall VoidBrowser.exe'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Void Browser.lnk'
$startMenu = [Environment]::GetFolderPath('Programs')

function ProductRegistration {
    Get-ChildItem -LiteralPath $registry -ErrorAction SilentlyContinue |
        ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue } |
        Where-Object { $_.DisplayName -eq 'Void Browser' -or $_.DisplayName -like 'Void Browser *' }
}

function StartMenuEntry {
    Get-ChildItem -LiteralPath $startMenu -Filter 'Void Browser.lnk' -File -Recurse -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
}

if ((ProductRegistration) -or (Test-Path -LiteralPath $desktop) -or (StartMenuEntry) -or (Get-Process -Name 'VoidBrowser' -ErrorAction SilentlyContinue)) {
    throw 'Existing Void Browser registration, shortcut or live process found. Test would affect an existing installation.'
}

New-Item -ItemType Directory -Force -Path $installParent | Out-Null
$result = [ordered]@{
    installerExit = $null
    installedExecutable = $false
    desktopShortcut = $false
    startMenuShortcut = $false
    uninstallRegistration = $false
    installedSmokeExit = $null
    uninstallExit = $null
    removedExecutable = $false
    removedDesktopShortcut = $false
    removedStartMenuShortcut = $false
    removedRegistration = $false
}
try {
    $setup = Start-Process -FilePath $installer -WindowStyle Hidden -ArgumentList @('/S', ('/D=' + $target)) -Wait -PassThru
    $result.installerExit = $setup.ExitCode
    $result.installedExecutable = Test-Path -LiteralPath $installedExe
    $result.desktopShortcut = Test-Path -LiteralPath $desktop
    $result.startMenuShortcut = [bool](StartMenuEntry)
    $result.uninstallRegistration = [bool](ProductRegistration)
    if ($setup.ExitCode -ne 0 -or -not $result.installedExecutable) {
        throw 'Installer did not produce the expected executable.'
    }
    & node (Join-Path $PSScriptRoot 'smoke-runner.mjs') $installedExe $report
    $result.installedSmokeExit = $LASTEXITCODE
}
finally {
    if ((Test-Path -LiteralPath $uninstaller) -and $target.StartsWith($installParent + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        $remove = Start-Process -FilePath $uninstaller -WindowStyle Hidden -ArgumentList @('/currentuser','/S') -Wait -PassThru
        $result.uninstallExit = $remove.ExitCode
        for ($attempt=0; $attempt -lt 50 -and ((Test-Path -LiteralPath $installedExe) -or (ProductRegistration)); $attempt++) {
            Start-Sleep -Milliseconds 200
        }
    }
    $result.removedExecutable = -not (Test-Path -LiteralPath $installedExe)
    $result.removedDesktopShortcut = -not (Test-Path -LiteralPath $desktop)
    $result.removedStartMenuShortcut = -not [bool](StartMenuEntry)
    $result.removedRegistration = -not [bool](ProductRegistration)
    $result | ConvertTo-Json | Set-Content -LiteralPath $installReport -Encoding utf8
}

Get-Content -LiteralPath $installReport
if ($result.installedSmokeExit -ne 0 -or $result.uninstallExit -ne 0 -or -not $result.desktopShortcut -or
    -not $result.startMenuShortcut -or -not $result.uninstallRegistration -or -not $result.removedExecutable -or
    -not $result.removedDesktopShortcut -or -not $result.removedStartMenuShortcut -or -not $result.removedRegistration) {
    exit 1
}
