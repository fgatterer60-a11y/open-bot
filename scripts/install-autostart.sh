#!/bin/sh
# Richtet Open Bot als Hintergrunddienst ein (startet beim Anmelden, startet neu bei Absturz).
#   macOS: LaunchAgent    Linux: systemd-Benutzerdienst
# Entfernen:  ./scripts/install-autostart.sh --remove
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$DIR/data"

if [ "$(uname)" = "Darwin" ]; then
  LABEL="at.openbot.server"
  PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
  if [ "$1" = "--remove" ]; then
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Autostart entfernt."
    exit 0
  fi
  mkdir -p "$HOME/Library/LaunchAgents"
  cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>$DIR/scripts/start.sh</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DIR/data/server.log</string>
  <key>StandardErrorPath</key><string>$DIR/data/server.log</string>
</dict></plist>
PL
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "Open Bot startet jetzt automatisch beim Anmelden. Log: $DIR/data/server.log"
else
  UNIT_DIR="$HOME/.config/systemd/user"
  UNIT="$UNIT_DIR/open-bot.service"
  if [ "$1" = "--remove" ]; then
    systemctl --user disable --now open-bot.service 2>/dev/null || true
    rm -f "$UNIT"
    systemctl --user daemon-reload 2>/dev/null || true
    echo "Autostart entfernt."
    exit 0
  fi
  mkdir -p "$UNIT_DIR"
  cat > "$UNIT" <<UNIT
[Unit]
Description=Open Bot
After=network-online.target

[Service]
WorkingDirectory=$DIR
ExecStart=/bin/sh $DIR/scripts/start.sh
Restart=always
RestartSec=5
StandardOutput=append:$DIR/data/server.log
StandardError=append:$DIR/data/server.log

[Install]
WantedBy=default.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now open-bot.service
  # Damit der Dienst auch ohne angemeldeten Benutzer nach einem Neustart läuft:
  loginctl enable-linger "$USER" 2>/dev/null || echo "Hinweis: für Start ohne Anmeldung einmal 'sudo loginctl enable-linger $USER' ausführen."
  echo "Open Bot läuft jetzt als Dienst (systemctl --user status open-bot). Log: $DIR/data/server.log"
fi
