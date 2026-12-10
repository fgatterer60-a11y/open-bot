# Richtet in der Windows-Aufgabenplanung ein, dass Open Bot bei der Anmeldung automatisch startet
# und bei einem Absturz neu gestartet wird. Aufruf (normales PowerShell reicht):
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1
# Entfernen:  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1 -Remove
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$name = 'OpenBot'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Autostart '$name' entfernt."
  exit 0
}

$script = Join-Path $PSScriptRoot 'start.ps1'
$root = Split-Path $PSScriptRoot -Parent
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "Autostart '$name' ist eingerichtet. Er startet bei jeder Anmeldung von $env:USERNAME."
Write-Host 'Tipp: Damit das nach einem Neustart ohne Eingabe klappt, am Rechner die automatische Anmeldung einschalten (netplwiz).'
Write-Host "Jetzt sofort starten:  Start-ScheduledTask -TaskName $name"
