# Einmalige Einrichtung für den Dauerbetrieb unter Windows: prüft Voraussetzungen, stellt Energiesparen aus,
# installiert die Pakete. Als Administrator ausführen (Rechtsklick auf PowerShell > "Als Administrator ausführen"):
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
$ErrorActionPreference = 'Continue'
Set-Location (Join-Path $PSScriptRoot '..')

function Ok($t) { Write-Host "[ok]    $t" -ForegroundColor Green }
function Warn($t) { Write-Host "[fehlt] $t" -ForegroundColor Yellow }

# 1) Voraussetzungen
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  $v = [int](& node -p "process.versions.node.split('.')[0]")
  if ($v -ge 20) { Ok "Node.js $(& node -v)" } else { Warn "Node.js ist zu alt ($(& node -v)); bitte Version 20 oder neuer installieren." }
} else { Warn 'Node.js fehlt (https://nodejs.org, Version 20 oder neuer).' }
if (Get-Command git -ErrorAction SilentlyContinue) { Ok 'Git (für Updates und das Terminal der Bots)' } else { Warn 'Git für Windows fehlt (https://git-scm.com). Ohne Git gibt es keine Updates aus GitHub, und das Terminal der Bots nutzt die einfache Windows-Eingabeaufforderung.' }
if (Get-Command tailscale -ErrorAction SilentlyContinue) { Ok 'Tailscale' } else { Warn 'Tailscale fehlt (https://tailscale.com/download/windows) – ohne es gibt es keine Adresse von außen.' }

# 2) Immer an: kein Ruhezustand, Deckel zu = nichts tun (nur am Netzteil)
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null
powercfg /change disk-timeout-ac 0 | Out-Null
powercfg /change monitor-timeout-ac 10 | Out-Null
powercfg /hibernate off | Out-Null
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0 | Out-Null
powercfg /setactive SCHEME_CURRENT | Out-Null
Ok 'Energieoptionen: kein Ruhezustand am Netzteil, Deckel zuklappen tut nichts, Bildschirm aus nach 10 Minuten.'

# 3) Pakete
if ($node) {
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -eq 0) { Ok 'Pakete installiert.' } else { Warn 'npm install ist fehlgeschlagen.' }
}

Write-Host ''
Write-Host 'Weiter:' -ForegroundColor Cyan
Write-Host '  1. Passwort setzen:      npm run password'
Write-Host '  2. Funnel einschalten:   tailscale funnel --bg 10453'
Write-Host '  3. Autostart einrichten: npm run autostart:win'
Write-Host '  4. Testen:               npm run start:win   (dann http://127.0.0.1:10453 öffnen)'
