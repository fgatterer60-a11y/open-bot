#!/bin/zsh
# Startet den Open-Bot-Server und hält den Mac wach, solange er läuft.
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH" # auch unter launchd node finden
cd "$(dirname "$0")/.." || exit 1
[ -d node_modules ] || npm install
exec caffeinate -is node server/index.js
