# Open Bot auf einem alten PC oder MacBook betreiben

Open Bot ist ein kleiner Server (Node.js) plus eine Web-App fürs Handy. Die Bots „wohnen“ auf dem Rechner, auf dem der Server läuft. Dieser Rechner muss deshalb **dauerhaft an und im Netz** sein. Dafür reicht ein alter Laptop oder Mini-PC, Open Bot braucht kaum Leistung. (Ein lokales Modell braucht natürlich mehr, siehe [MODELS.md](MODELS.md).)

> Alles, was hier steht, ist für den **privaten Gebrauch** gedacht. Wer die Adresse kennt und das Passwort errät, steuert Bots, die Dateien lesen und Befehle ausführen können. Nimm ein langes Passwort (mind. 10 Zeichen, besser ein Satz).

## Was du brauchst

| | |
|---|---|
| Rechner | alter Laptop/PC/MacBook/Raspberry Pi, immer an, am Netzteil, per LAN-Kabel oder stabilem WLAN |
| Betriebssystem | Windows 10/11, macOS oder Linux |
| Node.js | Version 20 oder neuer (https://nodejs.org) |
| Git | empfohlen (für Updates aus GitHub; unter Windows auch für das Bot-Terminal): https://git-scm.com |
| Modell | ein API-Schlüssel **oder** ein lokales Modell, siehe [MODELS.md](MODELS.md) |
| Tailscale | kostenloses Konto, damit dein Handy den Rechner von überall erreicht: https://tailscale.com |

## 1. Installieren

```bash
git clone https://github.com/fgatterer60-a11y/open-bot.git
cd open-bot
npm install
npm run password        # Passwort selbst setzen (mind. 10 Zeichen)
```

Ohne Git: das Repository als ZIP herunterladen, entpacken, im Ordner `npm install` ausführen.

Zum Ausprobieren: `npm start` und `http://127.0.0.1:10453` im Browser öffnen. Dann unter **Einstellungen › Modell-Anbieter** das Modell eintragen.

## 2. Dauerbetrieb einrichten

### Windows

PowerShell **als Administrator** im Ordner `open-bot`:

```powershell
npm run setup:win       # prüft Node/Git/Tailscale, schaltet Ruhezustand aus, installiert Pakete
npm run autostart:win   # startet Open Bot bei jeder Anmeldung und nach Abstürzen (Aufgabenplanung)
Start-ScheduledTask -TaskName OpenBot
```

- Der Rechner bleibt wach (kein Ruhezustand am Netzteil, Deckel zuklappen tut nichts).
- Nach einem Neustart startet Windows erst nach der **Anmeldung**. Damit das ohne Eingabe klappt: `netplwiz` öffnen, „Benutzer müssen Benutzernamen und Kennwort eingeben“ abwählen.
- Windows startet nach Updates gern von selbst neu. Mit dem Autostart läuft Open Bot danach wieder an. Stelle in den Windows-Update-Einstellungen die „aktiven Stunden“ ein, wenn dich das stört.
- Log: `data\server.log`. Ohne Autostart: `npm run start:win`.

### macOS

```bash
./scripts/install-autostart.sh      # startet bei der Anmeldung, startet neu bei Absturz (LaunchAgent)
```

- `scripts/start.sh` nutzt `caffeinate`, der Mac geht solange der Server läuft nicht in den Ruhezustand.
- Am MacBook: Netzteil anschließen. Mit zugeklapptem Deckel schläft ein MacBook ohne externen Bildschirm trotzdem ein. Lass es aufgeklappt (Bildschirmhelligkeit auf null) oder nutze einen HDMI-Dummy/Monitor.
- Systemeinstellungen › Batterie/Energie: „Ruhezustand verhindern, wenn der Bildschirm ausgeschaltet ist“ einschalten, Auto-Anmeldung einrichten.
- Entfernen: `./scripts/install-autostart.sh --remove`.

### Linux / Raspberry Pi

```bash
./scripts/install-autostart.sh      # systemd-Benutzerdienst "open-bot", startet bei Absturz neu
systemctl --user status open-bot
```

- Für Start nach einem Neustart ohne Anmeldung: `sudo loginctl enable-linger $USER`.
- Ruhezustand ausschalten: `sudo systemctl mask sleep.target suspend.target hibernate.target`. Bei Laptops zusätzlich `HandleLidSwitch=ignore` in `/etc/systemd/logind.conf`.
- Entfernen: `./scripts/install-autostart.sh --remove`.

## 3. Vom Handy erreichbar machen (Tailscale Funnel)

Tailscale verbindet deine Geräte und kann eine Adresse **mit HTTPS** nach außen freigeben („Funnel“). HTTPS ist nötig, damit die App auf dem iPhone im Vollbild läuft und Push-Nachrichten schicken darf.

1. Tailscale auf dem Rechner installieren und anmelden: https://tailscale.com/download
2. In der Tailscale-Verwaltung (https://login.tailscale.com/admin/dns) **MagicDNS** und **HTTPS-Zertifikate** aktivieren, und für den Rechner Funnel erlauben (Access controls › `funnel`). Tailscale zeigt dir Hinweise, falls etwas fehlt.
3. Funnel einschalten:

   ```bash
   tailscale funnel --bg 10453
   tailscale funnel status          # zeigt die Adresse, z. B. https://mein-rechner.tail1234.ts.net
   ```

   Funnel erlaubt die Ports 443 (Standard), 8443 und 10000. Läuft schon etwas auf 443, nimm z. B. `tailscale funnel --bg --https=8443 10453`.
4. Auf dem iPhone die Adresse in **Safari** öffnen, anmelden, **Teilen → Zum Home-Bildschirm**, und die App von dort starten.

Der Server selbst lauscht nur auf `127.0.0.1` (dem Rechner selbst). Nach außen kommt nur, was Tailscale freigibt.

### Alternativen
- **Nur im eigenen Tailnet (nicht öffentlich):** `tailscale serve --bg 10453` statt `funnel`. Das Handy braucht dann die Tailscale-App und muss angemeldet sein. Das ist die sicherere Variante.
- **Nur im Heimnetz:** `PUBLIC_URL`/Port-Freigabe sind nicht vorgesehen. Ohne HTTPS kann iOS die App nicht als Vollbild-App mit Push nutzen.
- **Cloudflare Tunnel o. ä.:** funktioniert ebenfalls, solange die Adresse HTTPS hat und auf `127.0.0.1:10453` zeigt. Setze dann `PUBLIC_URL=https://deine-adresse` in der Umgebung des Servers.

## 4. Pflege

- **Updates:** Einstellungen › Updates: GitHub-Adresse deines Repositorys eintragen. Die App meldet neue Commits und aktualisiert auf Knopfdruck. (Bei einem privaten Repository muss Git auf dem Rechner bei GitHub angemeldet sein.) Von Hand: `git pull && npm install` und Neustart.
- **Sicherung:** Alles Persönliche liegt in `data/` (Bots, Chats, Einstellungen, Passwort-Hash, Schlüssel) und `computer/` (Dateien der Bots). Diese beiden Ordner kopieren.
- **Umzug auf einen anderen Rechner:** Server auf dem alten stoppen, `data/` (und `computer/`) auf den neuen kopieren, dort installieren und starten. Danach den alten nicht mehr starten, sonst laufen zwei Server. Ändert sich der Rechnername, ändert sich die Adresse: auf dem Handy neu zum Home-Bildschirm hinzufügen und Benachrichtigungen neu erlauben.
- **Passwort ändern:** nur am Rechner selbst: `npm run password`.
- **Log:** `data/server.log` (nur bei Autostart/Start über die Skripte).

## Fehlersuche

| Problem | Lösung |
|---|---|
| Seite lädt nicht | Läuft der Server? `http://127.0.0.1:10453` am Rechner prüfen. `data/server.log` ansehen. |
| Handy erreicht die Adresse nicht | `tailscale funnel status` prüfen. Tailscale auf dem Rechner angemeldet? Funnel in der Tailscale-Verwaltung erlaubt? |
| „Port belegt“ | Anderer Port: Umgebungsvariable `PORT=10460`. Danach Funnel auf diesen Port zeigen lassen. |
| Bot antwortet nicht / Fehlermeldung | Modell und Schlüssel prüfen (Einstellungen › Modell-Anbieter › Verbindung testen). Siehe [MODELS.md](MODELS.md). |
| Terminal-Befehle der Bots schlagen unter Windows fehl | „Git für Windows“ installieren (Bots nutzen dann Git Bash). Ohne Git läuft die einfache Eingabeaufforderung. |
| Push-Nachrichten kommen nicht | App muss vom Home-Bildschirm gestartet sein; Benachrichtigungen in der App erlauben; Adresse muss HTTPS sein. |
| Nach Neustart läuft nichts | Autostart eingerichtet? Windows: automatische Anmeldung (`netplwiz`). Linux: `loginctl enable-linger`. |

## Hinweis zum Test-Stand
Die Skripte für Windows und Linux (`*.ps1`, systemd) sind geschrieben, aber nicht auf jeder Konfiguration getestet. Wenn etwas hakt, öffne ein Issue mit der Fehlermeldung.
