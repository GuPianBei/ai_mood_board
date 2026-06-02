$ErrorActionPreference = "Stop"

$ProjectDir = Split-Path -Parent $PSScriptRoot
$Watchdog = Join-Path $ProjectDir "scripts\moodboard-watchdog.ps1"
$StartupDir = [Environment]::GetFolderPath("Startup")
$ShortcutPath = Join-Path $StartupDir "AI Moodboard Local Service.lnk"

if (-not (Test-Path $Watchdog)) {
  throw "Watchdog script not found: $Watchdog"
}

$Shell = New-Object -ComObject WScript.Shell
$Shortcut = $Shell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = "powershell.exe"
$Shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Watchdog`""
$Shortcut.WorkingDirectory = $ProjectDir
$Shortcut.WindowStyle = 7
$Shortcut.Description = "Keeps the local AI moodboard server available at http://localhost:5173/."
$Shortcut.Save()

Start-Process -FilePath "powershell.exe" `
  -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Watchdog`"" `
  -WorkingDirectory $ProjectDir `
  -WindowStyle Hidden

Write-Host "Installed startup shortcut: $ShortcutPath"
Write-Host "Open: http://localhost:5173/"
