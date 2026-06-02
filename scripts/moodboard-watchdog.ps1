$ErrorActionPreference = "SilentlyContinue"

$ProjectDir = Split-Path -Parent $PSScriptRoot
$Node = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
$HealthUrl = "http://localhost:5173/api/health"
$LogDir = Join-Path $ProjectDir "logs"
$OutLog = Join-Path $LogDir "server.out.log"
$ErrLog = Join-Path $LogDir "server.err.log"

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Test-MoodboardHealth {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $HealthUrl -TimeoutSec 2
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

while ($true) {
  if (Test-MoodboardHealth) {
    Start-Sleep -Seconds 15
    continue
  }

  Add-Content -Path $OutLog -Value "[$(Get-Date -Format s)] starting moodboard server"
  $process = Start-Process -FilePath $Node `
    -ArgumentList "server.js" `
    -WorkingDirectory $ProjectDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $OutLog `
    -RedirectStandardError $ErrLog `
    -PassThru

  if ($process) {
    Wait-Process -Id $process.Id
    Add-Content -Path $OutLog -Value "[$(Get-Date -Format s)] server exited; restarting soon"
  }

  Start-Sleep -Seconds 3
}
