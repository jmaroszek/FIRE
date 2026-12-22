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
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
$app = Start-Process $exe.FullName -PassThru
Push-Location $root
try {
    node scripts/smoke-app.mjs $out
    if ($LASTEXITCODE -ne 0) { throw "the app did not work" }
} catch {
    Get-Process | Where-Object { $_.Name -match "fire" } | Format-Table Id, Name | Out-Host
    throw
} finally {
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
