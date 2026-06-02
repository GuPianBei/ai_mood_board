$ErrorActionPreference = "SilentlyContinue"

$TaskName = "AI Moodboard Local Service"
$StartupDir = [Environment]::GetFolderPath("Startup")
$ShortcutPath = Join-Path $StartupDir "AI Moodboard Local Service.lnk"
Stop-ScheduledTask -TaskName $TaskName
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
Remove-Item -LiteralPath $ShortcutPath -Force
Write-Host "Uninstalled: $TaskName"
