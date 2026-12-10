# Startet Open Bot unter Windows, hält den Rechner wach und startet den Server neu, falls er endet (auch nach Updates).
# Aufruf:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

# Kein Ruhezustand, solange dieses Skript läuft (Gegenstück zu "caffeinate" am Mac).
Add-Type -Namespace Win -Name Power -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
[void][Win.Power]::SetThreadExecutionState(0x80000001) # ES_CONTINUOUS | ES_SYSTEM_REQUIRED

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Write-Error 'Node.js wurde nicht gefunden. Bitte zuerst installieren (https://nodejs.org, Version 20 oder neuer).'; exit 1 }

if (-not (Test-Path 'node_modules')) { & npm install --no-audit --no-fund }

New-Item -ItemType Directory -Force -Path 'data' | Out-Null
$log = Join-Path 'data' 'server.log'

$ErrorActionPreference = 'Continue' # Ausgaben des Servers auf stderr sind keine Fehler des Skripts
while ($true) {
  $start = Get-Date
  "[$(Get-Date -Format s)] Server startet" | Out-File -FilePath $log -Append -Encoding utf8
  & $node 'server\index.js' *>> $log
  "[$(Get-Date -Format s)] Server beendet (Code $LASTEXITCODE)" | Out-File -FilePath $log -Append -Encoding utf8
  # Bei sehr schnellen Abstürzen länger warten, damit keine Endlosschleife entsteht.
  $ran = ((Get-Date) - $start).TotalSeconds
  if ($ran -lt 20) { Start-Sleep -Seconds 30 } else { Start-Sleep -Seconds 3 }
}
