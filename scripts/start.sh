#!/bin/sh
# Startet den Open-Bot-Server (macOS und Linux) und hält den Rechner wach, solange er läuft.
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH" # auch unter launchd/systemd node finden
cd "$(dirname "$0")/.." || exit 1
[ -d node_modules ] || npm install --no-audit --no-fund
if command -v caffeinate >/dev/null 2>&1; then
  exec caffeinate -is node server/index.js # macOS: kein Ruhezustand
else
  exec node server/index.js # Linux: Ruhezustand bitte im System ausschalten (siehe docs/HOSTING.md)
fi
