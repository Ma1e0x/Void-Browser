param(
    [string] $Sdk = $env:ANDROID_HOME,
    [string] $Jdk = $env:JAVA_HOME,
    [string] $Platform = 'android-35',
    [string] $BuildTools = '36.0.0'
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$project = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$version = $project.version
if ($version -notmatch '^(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})$') { throw 'Android version must be x.y.z with components from 0 to 999.' }
$code = 1000000 * [int]$Matches[1] + 1000 * [int]$Matches[2] + [int]$Matches[3]
if (-not $Sdk) { $Sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not $Jdk) {
    $standard = Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'
    if (Test-Path -LiteralPath (Join-Path $standard 'bin\javac.exe')) { $Jdk = $standard }
    else {
        $compiler = Get-Command javac -ErrorAction SilentlyContinue
        if (-not $compiler) { throw 'Set JAVA_HOME or pass -Jdk to select an installed JDK.' }
        $Jdk = Split-Path -Parent (Split-Path -Parent $compiler.Source)
    }
}
$Sdk = (Resolve-Path -LiteralPath $Sdk).Path
$Jdk = (Resolve-Path -LiteralPath $Jdk).Path
$env:JAVA_HOME = $Jdk
$tools = Join-Path $Sdk "build-tools\$BuildTools"
$platformJar = Join-Path $Sdk "platforms\$Platform\android.jar"
$source = Join-Path $root 'android'
$dist = Join-Path $root $project.build.directories.output
$local = Join-Path $root '.cache\android-signing'
$work = Join-Path $root ('.cache\android-build-' + [Guid]::NewGuid().ToString('N'))
foreach ($directory in @($dist, $local, $work, (Join-Path $work 'classes'), (Join-Path $work 'dex'))) {
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
}
$key = if ($env:VOID_ANDROID_KEYSTORE) { $env:VOID_ANDROID_KEYSTORE } else { Join-Path $local 'void-android.p12' }
$passwordFile = Join-Path $local 'keystore-pass.txt'
$newKey = -not (Test-Path -LiteralPath $key)
if ($newKey -and ($env:VOID_ANDROID_KEYSTORE -or (Test-Path -LiteralPath $passwordFile))) {
    throw 'The Android release key is missing. Restore the original key before building an update.'
}
if (-not $env:VOID_ANDROID_KS_PASS) {
    if (-not (Test-Path -LiteralPath $passwordFile) -and -not (Test-Path -LiteralPath $key)) {
        $bytes = [byte[]]::new(32)
        [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
        [IO.File]::WriteAllText($passwordFile, [Convert]::ToBase64String($bytes))
    }
    if (-not (Test-Path -LiteralPath $passwordFile)) { throw 'Set VOID_ANDROID_KS_PASS using your backed up signing password.' }
    $env:VOID_ANDROID_KS_PASS = [IO.File]::ReadAllText($passwordFile).Trim()
}
function Run-Tool {
    param([string] $File, [string[]] $ArgList)
    & $File @ArgList
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path -Leaf $File) exited with code $LASTEXITCODE" }
}
try {
    if (-not (Test-Path -LiteralPath $key)) {
        Run-Tool (Join-Path $Jdk 'bin\keytool.exe') @('-genkeypair','-storetype','PKCS12','-keystore',$key,
            '-storepass:env','VOID_ANDROID_KS_PASS','-alias','void-android','-keyalg','RSA','-keysize','3072',
            '-validity','10000','-dname','CN=Void Browser')
    }
    $resources=Join-Path $work 'resources.zip'
    $unsigned=Join-Path $work 'unsigned.apk'
    $aligned=Join-Path $work 'aligned.apk'
    $finished=Join-Path $work 'signed.apk'
    $generated=Join-Path $work 'generated'
    New-Item -ItemType Directory -Path $generated | Out-Null
    Run-Tool (Join-Path $tools 'aapt2.exe') @('compile','--dir',(Join-Path $source 'res'),'-o',$resources)
    Run-Tool (Join-Path $tools 'aapt2.exe') @('link','-o',$unsigned,'-I',$platformJar,'--manifest',
        (Join-Path $source 'AndroidManifest.xml'),'--version-code',"$code",'--version-name',$version,'--java',$generated,$resources)
    $java = @(Get-ChildItem -LiteralPath (Join-Path $source 'src'),$generated -Recurse -File -Filter '*.java' | ForEach-Object {$_.FullName})
    Run-Tool (Join-Path $Jdk 'bin\javac.exe') (@('-encoding','UTF-8','--release','8','-Xlint:-options',
        '-classpath',$platformJar,'-d',(Join-Path $work 'classes')) + $java)
    $classes = @(Get-ChildItem -LiteralPath (Join-Path $work 'classes') -Recurse -File -Filter '*.class' | ForEach-Object {$_.FullName})
    Run-Tool (Join-Path $tools 'd8.bat') (@('--lib',$platformJar,'--min-api','28','--output',(Join-Path $work 'dex')) + $classes)
    Run-Tool (Join-Path $Jdk 'bin\jar.exe') @('uf',$unsigned,'-C',(Join-Path $work 'dex'),'classes.dex')
    Run-Tool (Join-Path $tools 'zipalign.exe') @('-f','4',$unsigned,$aligned)
    Run-Tool (Join-Path $tools 'apksigner.bat') @('sign','--ks',$key,'--ks-key-alias','void-android',
        '--ks-pass','env:VOID_ANDROID_KS_PASS','--out',$finished,$aligned)
    Run-Tool (Join-Path $tools 'apksigner.bat') @('verify','--verbose',$finished)
    $apk=Join-Path $dist 'VoidBrowser-Android.apk'
    [IO.File]::Move($finished,$apk,$true)
    Write-Output $apk
} finally {
    $cache=(Resolve-Path -LiteralPath (Join-Path $root '.cache')).Path
    $exact=(Resolve-Path -LiteralPath $work).Path
    if ($exact.StartsWith($cache + [IO.Path]::DirectorySeparatorChar + 'android-build-', [StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $exact -Recurse -Force
    }
}
