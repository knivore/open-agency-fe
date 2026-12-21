param(
    [ValidateSet('start', 'stop', 'install', 'status')]
    [string]$Action = 'start',
    [string]$Address,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$state = Join-Path $env:LOCALAPPDATA 'OpenAgency\workspace-wifi'
$toolchain = Join-Path $env:LOCALAPPDATA 'OpenAgency\android-toolchain'
$pairFile = Join-Path $state 'phone.pem'
$pidFile = Join-Path $state 'gateway.pid'
$entry = Join-Path $PSScriptRoot 'gateway.mjs'

function Assert-CommandSucceeded([string]$Step) {
    if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit $LASTEXITCODE)." }
}

# A stale PID must never cause an unrelated program to be stopped.
function Get-WorkspaceGateway {
    if (!(Test-Path -LiteralPath $pidFile)) { return }
    $processId = [int](Get-Content -LiteralPath $pidFile -First 1)
    $candidate = Get-CimInstance Win32_Process -Filter "ProcessId=$processId"
    # Git Bash and CMD can spell the same checkout with different casing.
    $gatewayArgs = '\s"?' + [regex]::Escape($entry) + '"?\s+serve\s+[0-9.]+$'
    # Windows PowerShell 5.1 can leave a trailing space after the last argument.
    if ($candidate -and $candidate.Name -eq 'node.exe' -and $candidate.CommandLine -and $candidate.CommandLine.TrimEnd() -match $gatewayArgs) {
        return $candidate
    }
}

$running = Get-WorkspaceGateway
if ($Action -eq 'status') {
    # Redirected stdout can be empty after the launching shell exits. The
    # validated server command line already identifies the bound address.
    if ($running) {
        $runningAddress = ($running.CommandLine.TrimEnd() -split '\s+')[-1]
        Write-Output "Paired Workspace listening at https://${runningAddress}:3443"
    }
    else { Write-Output 'Workspace Wi-Fi is stopped.' }
    return
}
if ($Action -eq 'stop') {
    if ($running) { Stop-Process -Id $running.ProcessId -ErrorAction Stop }
    Write-Output 'Workspace Wi-Fi is stopped.'
    return
}

if (!$Address) {
    $addresses = @(Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -AddressState Preferred)
    if ($addresses.Count -ne 1) { throw 'Supply the Wi-Fi IPv4 address with -Address.' }
    $Address = $addresses[0].IPAddress
}
if ($Action -eq 'start' -and !(Test-Path -LiteralPath $pairFile)) {
    throw 'Connect one Android phone by USB and run the install command first.'
}
if ($running -and $Action -eq 'start' -and $running.CommandLine.TrimEnd().EndsWith(" serve $Address")) {
    Write-Output "Already listening at https://${Address}:3443"
    return
}

$node = (Get-Command node.exe).Source
& $node $entry prepare $Address
Assert-CommandSucceeded 'Preparing Wi-Fi TLS'
if ($Action -eq 'install') {
    # Reuse the Windows companion toolchain when present. Other installations use PATH.
    if (Test-Path "$toolchain\sdk\platform-tools\adb.exe") {
        $env:JAVA_HOME = (Get-ChildItem $toolchain -Directory -Filter 'jdk-17*' | Select-Object -First 1).FullName
        $env:ANDROID_HOME = Join-Path $toolchain 'sdk'
        $env:GRADLE_USER_HOME = Join-Path $toolchain 'gradle-cache'
        $env:PATH = "$env:JAVA_HOME\bin;$toolchain\gradle-8.10.2\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
    }
    & adb.exe get-state
    Assert-CommandSucceeded 'Selecting one authorized Android device'
    $env:AGENCY_ANDROID_RES = Join-Path $state 'res'
    # Build outside Documents so Gradle can write its own intermediates on protected Windows hosts.
    $project = Join-Path $state ('build-' + [guid]::NewGuid().ToString('N'))
    New-Item -Path "$project\app" -ItemType Directory -Force | Out-Null
    Copy-Item -LiteralPath "$PSScriptRoot\android\settings.gradle" -Destination $project
    Copy-Item -LiteralPath "$PSScriptRoot\android\app\build.gradle" -Destination "$project\app"
    Copy-Item -LiteralPath "$PSScriptRoot\android\app\src" -Destination "$project\app" -Recurse
    # Package the same local variable fonts and licenses as the web app for offline screens.
    $main = "$project\app\src\main"
    $fonts = "$PSScriptRoot\..\app\fonts"
    New-Item -ItemType Directory -Force -Path "$main\res\font", "$main\assets" | Out-Null
    Copy-Item -LiteralPath "$fonts\Manrope.ttf" -Destination "$main\res\font\manrope.ttf"
    Copy-Item -LiteralPath "$fonts\PublicSans.ttf" -Destination "$main\res\font\public_sans.ttf"
    Copy-Item -LiteralPath "$fonts\Manrope-OFL.txt", "$fonts\PublicSans-OFL.txt" -Destination "$main\assets"
    $options = @('-p', $project, ':app:assembleDebug', ':app:lintDebug')
    if ($Offline) { $options += '--offline' }
    & gradle.bat @options
    Assert-CommandSucceeded 'Building and linting the app'
    $apk = Join-Path $project 'app\build\outputs\apk\debug\app-debug.apk'
    & "$env:ANDROID_HOME\build-tools\35.0.0\apksigner.bat" verify $apk
    Assert-CommandSucceeded 'Checking the APK signature'
    & adb.exe install -r $apk
    Assert-CommandSucceeded 'Installing Open Agency'
    & $node "$PSScriptRoot\pair.mjs"
    Assert-CommandSucceeded 'Pairing the phone'
    Copy-Item -LiteralPath $apk -Destination "$state\Open-Agency.apk" -Force
}

if ($running) { Stop-Process -Id $running.ProcessId -ErrorAction Stop }
$gateway = Start-Process -FilePath $node -ArgumentList @(('"' + $entry + '"'),'serve',$Address) -PassThru -WindowStyle Hidden -RedirectStandardOutput "$state\gateway.log" -RedirectStandardError "$state\gateway-error.log"
Start-Sleep -Milliseconds 750
if ($gateway.HasExited) { throw (Get-Content "$state\gateway-error.log" -Raw) }
$gateway.Id | Set-Content -LiteralPath $pidFile
Get-Content "$state\gateway.log" -First 1
if ($Action -eq 'install') {
    & adb.exe shell am start -W -n org.openagency.workspace/.WorkspaceActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER
    Assert-CommandSucceeded 'Launching Open Agency'
}
