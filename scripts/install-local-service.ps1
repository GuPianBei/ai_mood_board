$ErrorActionPreference = "Stop"

$TaskName = "AI Moodboard Local Service"
$ProjectDir = Split-Path -Parent $PSScriptRoot
$Watchdog = Join-Path $ProjectDir "scripts\moodboard-watchdog.ps1"

if (-not (Test-Path $Watchdog)) {
  throw "Watchdog script not found: $Watchdog"
}

$Action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Watchdog`"" `
  -WorkingDirectory $ProjectDir

$Trigger = New-ScheduledTaskTrigger -AtLogOn
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Description "Keeps the local AI moodboard server available at http://localhost:5173/." `
  -Force | Out-Null

Start-ScheduledTask -TaskName $TaskName
Write-Host "Installed and started: $TaskName"
Write-Host "Open: http://localhost:5173/"
