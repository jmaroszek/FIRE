# Install the freshly built app, open it, use it, close it, and check that nothing
# is left running. Meant for CI: it installs FIRE for the current user.
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root "smoke"
New-Item -ItemType Directory -Force $out | Out-Null

$setup = Get-ChildItem "$root/src-tauri/target/release/bundle/nsis/*-setup.exe" | Select-Object -First 1
if (-not $setup) { throw "no NSIS installer was built" }
Write-Host "Installing $($setup.Name) ($([math]::Round($setup.Length / 1MB)) MB)"
Start-Process $setup.FullName -ArgumentList "/S" -Wait

$exe = Get-ChildItem "$env:LOCALAPPDATA/FIRE" -Filter *.exe |
    Where-Object { $_.Name -notmatch "uninstall" } | Select-Object -First 1
if (-not $exe) { throw "the app was not installed" }

# A separate data folder, and a debugging port so the script can drive the window.
$env:FIRE_DATA_DIR = Join-Path $out "data"
# WebView2 reads extra arguments from the environment or, for an elevated app such as
# one started by a CI runner, from this per-app policy.
$arguments = "--remote-debugging-port=9222"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $arguments
$policy = "HKLM:/SOFTWARE/Policies/Microsoft/Edge/WebView2/AdditionalBrowserArguments"
New-Item -Path $policy -Force | Out-Null
New-ItemProperty -Path $policy -Name $exe.Name -Value $arguments -Force | Out-Null
$app = Start-Process $exe.FullName -PassThru
Push-Location $root
try {
    node scripts/smoke-app.mjs $out
    if ($LASTEXITCODE -ne 0) { throw "the app did not work" }
    Write-Host "Opening a second copy"
    $second = Start-Process $exe.FullName -PassThru
    if (-not $second.WaitForExit(20000)) { throw "a second copy of the app stayed open" }
    if ($app.HasExited) { throw "opening a second copy closed the first" }
} catch {
    # Enough to tell a broken app from a window the script could not reach.
    Get-Process | Where-Object { $_.Name -match "fire" } |
        Format-Table Id, Name, MainWindowTitle | Out-Host
    Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" |
        ForEach-Object { Write-Host $_.CommandLine }
    Get-NetTCPConnection -State Listen -LocalPort 9222 -ErrorAction SilentlyContinue |
        Format-Table LocalAddress, LocalPort, OwningProcess | Out-Host
    curl.exe -s -m 5 http://127.0.0.1:9222/json/list | Out-Host
    try {
        Add-Type -AssemblyName System.Windows.Forms, System.Drawing
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $image = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
        [System.Drawing.Graphics]::FromImage($image).CopyFromScreen(0, 0, 0, 0, $image.Size)
        $image.Save((Join-Path $out "desktop.png"))
    } catch { Write-Host "no desktop picture: $_" }
    throw
} finally {
    Remove-ItemProperty -Path $policy -Name $exe.Name
    Pop-Location
}

Write-Host "Closing the window"
$app.Refresh()
if (-not $app.CloseMainWindow()) { throw "the app has no window to close" }
if (-not $app.WaitForExit(20000)) { throw "the app did not exit" }
Start-Sleep -Seconds 3
$left = Get-Process -Name "fire-server" -ErrorAction SilentlyContinue
if ($left) { throw "$($left.Count) engine processes were left running" }
Write-Host "The app installed, worked, and shut down cleanly."
