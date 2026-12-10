# Open Bot

Dein Team aus Bots – als Web-App fürs iPhone, mit einem Modell deiner Wahl: **lokal** (Ollama, LM Studio, llama.cpp …) oder über eine **API** (OpenAI, OpenRouter, Anthropic …). Einzelchats und echte Gruppenchats: jeder Bot hat seine eigene Aufgabe, eigenes Gedächtnis und eigene Werkzeuge und Skills; Bots geben sich Arbeit per @Erwähnung oder `handoff` weiter und holen dich nur für Entscheidungen dazu.

Das ist dieselbe App wie „Claude Bot“, nur mit anderem Antrieb: Statt der Claude-CLI läuft hier eine eigene Agenten-Schleife (`server/runner.js`) gegen den Modell-Anbieter. Alles andere (Oberfläche, Gruppen, Freigaben, Routinen, Seiten, Rollen-Sets, Apps/MCP) ist unverändert. Sie hat eigene Daten, einen eigenen Port (10453) und ein eigenes Cookie. „Claude Bot“ (mit Claude-Abo) gehört nicht zu diesem Repository.

## So sieht es aus

<p align="center">
  <img src="docs/screenshots/login.png" alt="Anmeldeseite" width="19%">
  <img src="docs/screenshots/home-dark.png" alt="Startseite mit allen Bots und Teams" width="19%">
  <img src="docs/screenshots/team-chat-bottom.png" alt="Team-Chat mit Sprecher-Antwort" width="19%">
  <img src="docs/screenshots/approval.png" alt="Freigabe-Karte für einen Befehl" width="19%">
  <img src="docs/screenshots/keyboard-composer.png" alt="Eingabefeld direkt an der Tastatur" width="19%">
</p>

Auch in hell:

<p align="center">
  <img src="docs/screenshots/home-light.png" alt="Startseite (hell)" width="24%">
  <img src="docs/screenshots/team-chat-light.png" alt="Team-Chat (hell)" width="24%">
  <img src="docs/screenshots/approval-light.png" alt="Freigabe-Karte (hell)" width="24%">
</p>

_Die Bilder zeigen Demo-Daten, keine echten Chats._

## Schnellstart

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer. Läuft auf **Windows, macOS und Linux**.

```bash
git clone https://github.com/fgatterer60-a11y/open-bot.git   # oder ZIP herunterladen und entpacken
cd open-bot
npm install
npm run password       # Passwort selbst setzen (mind. 10 Zeichen)
npm start              # http://127.0.0.1:10453   (macOS/Linux: ./scripts/start.sh, Windows: npm run start:win)
```

Beim ersten Öffnen führt dich eine kurze Einführung durch: Modell eintragen (falls noch keins da ist), wer du bist, wofür du Open Bot nutzen willst und wie die Bots mit dir reden sollen. Daraus legt Open Bot passende Bots an, und die Leitung fragt im Chat per Auswahlkarten nach, was du genau brauchst. Du kannst sie überspringen und später unter Einstellungen wiederholen.

## Von Claude Code einrichten lassen

Du hast [Claude Code](https://claude.com/claude-code) (oder die Claude-Desktop-App mit Code-Reiter)? Dann kopiere diesen Text dort in eine neue Sitzung. Claude richtet Open Bot auf dem Rechner ein, auf dem die Sitzung läuft:

```text
Richte Open Bot auf diesem Rechner ein und erkläre mir kurz, was du tust.

1. Hole https://github.com/fgatterer60-a11y/open-bot (git clone, sonst ZIP) in einen Ordner, den ich dir nenne, oder nach ~/open-bot.
2. Lies README.md, docs/HOSTING.md und docs/MODELS.md und folge ihnen. Prüfe zuerst Node.js (Version 20 oder neuer) und Git; fehlt etwas, schlage die Installation vor und frage mich, bevor du etwas installierst.
3. Führe im Ordner "npm install" aus. Starte den Server (Windows: npm run start:win, sonst npm start) und prüfe, dass http://127.0.0.1:10453 die Anmeldeseite zeigt.
4. Für das Passwort und den API-Schlüssel gilt: Frage mich NICHT nach dem Wert und gib sie nirgends ein. Sag mir den Befehl "npm run password" und bitte mich, ihn selbst im Terminal auszuführen; den Schlüssel trage ich selbst unter Einstellungen > Modell-Anbieter ein. Helfen darfst du beim Wählen des Anbieters (API oder lokal, z. B. Ollama) und beim Installieren eines lokalen Modells mit Tool-Unterstützung, wenn ich das will.
5. Richte nach meiner Bestätigung den Dauerbetrieb ein (Autostart, kein Ruhezustand) und den Zugriff vom Handy über Tailscale Funnel. Die Tailscale-Anmeldung mache ich selbst.
6. Prüfe am Ende: Server läuft, Autostart eingerichtet, Adresse vom Handy erreichbar. Sag mir, was noch offen ist.
```

## Anleitungen

- **[Auf einem alten PC oder MacBook dauerhaft betreiben](docs/HOSTING.md)**: Dauerbetrieb, Autostart, vom Handy erreichbar machen (Tailscale), Updates, Umzug, Fehlersuche.
- **[API-Schlüssel und lokale Modelle](docs/MODELS.md)**: OpenAI, OpenRouter, Anthropic-API, Ollama, LM Studio; Kosten, Hardware, Sicherheit des Schlüssels.

## Modell einrichten

Dann im Browser `http://127.0.0.1:10453` öffnen, anmelden und **Einstellungen › Modell-Anbieter** ausfüllen:

| Du willst … | Wähle | Adresse | Schlüssel |
|---|---|---|---|
| lokal mit Ollama | Ollama | `http://127.0.0.1:11434/v1` | keiner |
| lokal mit LM Studio | LM Studio | `http://127.0.0.1:1234/v1` | keiner |
| OpenAI | OpenAI | `https://api.openai.com/v1` | dein API-Schlüssel |
| viele Modelle über einen Zugang | OpenRouter | `https://openrouter.ai/api/v1` | dein API-Schlüssel |
| Anthropic-API | Anthropic | `https://api.anthropic.com` | dein API-Schlüssel |

Jeder Server mit OpenAI-kompatibler Schnittstelle (`/chat/completions`) geht, auch im eigenen Netz.

- **Modelle:** „Modelle vom Anbieter laden“ listet, was dein Anbieter kennt. Es gibt drei Plätze: **Schnell** (einfache Rollen, Gruppen-Verteilung), **Standard** (wird am meisten genutzt) und **Stark** (schwierige Aufgaben). Pro Bot lässt sich einer wählen (Profil › Modell). Leere Plätze weichen auf einen belegten aus – ein Modell reicht.
- **Wichtig:** Das Modell muss **Werkzeugaufrufe („Tool Calling“)** können, sonst kann ein Bot keine Dateien lesen, nichts im Web suchen und keine Apps nutzen. Bei Ollama sind das z. B. Modelle mit dem Vermerk „tools“. Kleine lokale Modelle halten sich weniger zuverlässig an lange Anweisungen als große; probiere erst einen einzelnen Bot.
- **Schlüssel:** Er liegt nur in `data/provider.json` (nur für dich lesbar), taucht nie in der Oberfläche oder in Fehlermeldungen auf und wird nie in die Werkzeug-Umgebung der Bots gegeben. Alternativ: Umgebungsvariable `OPEN_API_KEY`.
- **Kosten:** Jede Antwort ist ein oder mehrere Modell-Aufrufe (bei Werkzeugnutzung mehrere). Mit API-Anbietern zahlst du pro Token; behalte Gruppen und Routinen im Blick (Einstellungen › Bot › Übergaben begrenzen).

Autostart und Zugriff vom Handy (Funnel) stehen ausführlich in [docs/HOSTING.md](docs/HOSTING.md). Kurz:

```bash
./scripts/install-autostart.sh      # macOS (LaunchAgent) und Linux (systemd)
npm run autostart:win               # Windows (Aufgabenplanung)
tailscale funnel --bg 10453         # öffentliche HTTPS-Adresse (Ports 443, 8443 oder 10000)
```

Dann auf dem iPhone die Adresse in Safari öffnen, anmelden, **Teilen → Zum Home-Bildschirm** und die App von dort starten (nur so läuft sie im Vollbild und kann Push). Bei einem API-Anbieter geht der Schlüssel nie übers Netz zu deinem Handy; er bleibt auf dem Rechner.

## Was die Bots können

- **Werkzeuge:** Dateien lesen/schreiben/ändern/suchen im Computer-Ordner (`computer/`), Websuche (DuckDuckGo oder eigene SearXNG-Adresse), Webseiten lesen, Terminal. Seiten im eigenen Netz (localhost, 192.168.x.x …) sind für „Webseiten lesen“ gesperrt.
- **Freigaben:** Terminal, Zugriffe außerhalb des Computer-Ordners und Apps fragen auf dem Handy nach – nach deinen Regeln (Einstellungen › Auto-Review & Regeln).
- **Rollen-Sets:** Die Vorlagen (Leitung, Recherche, Texter, Faktencheck, Coder, Planer, Wochenrückblick) bringen eigene Werkzeuge, Skills und empfohlene Apps mit. Im Profil lässt sich alles ändern.
- **Apps (MCP):** Einstellungen › Apps & Skills. „Empfohlene Apps“ bietet geprüfte Server ohne Konto (Context7, Git, Browser, Fetch, Zeit, Wetter, Schrittweises Denken). `npm run install-apps` installiert sie ohne Anmeldung, wenn der Server gestoppt ist.

## Grenzen gegenüber „Claude Bot“

- Kein Abo-Limit und keine Abo-Anzeige; Grenzen setzt dein Anbieter. Erreicht er ein Limit, zeigt der Bot dessen Meldung.
- Keine Bilder als Eingabe (nur Text). Dateien, die ein Bot nicht als Text lesen kann, bleiben unlesbar.
- Der Verlauf pro Bot-Chat wird auf grob 60 000 Zeichen gekürzt (einstellbar in `data/provider.json` → `contextChars`), damit auch lokale Modelle mit kleinem Kontext funktionieren. Ältere Runden fallen dann weg; Dauerhaftes merkt sich der Bot mit `remember`.
- Die Websuche über DuckDuckGo ist ein Notbehelf und kann ausfallen; eine eigene SearXNG-Adresse ist verlässlicher.
- Nicht enthalten: Cloud-Computer mit Bildschirm, Vault/Secure Forms, Bild-/Videogenerierung, Slack/Teams/Meeting-/X-/Gmail-Trigger, Teams-/Abrechnungsfunktionen.

## Entwicklung

`npm test` startet einen Testserver gegen ein Fake-Modell (`test/fake-llm.mjs`, spricht das OpenAI- und das Anthropic-Format), ohne Schlüssel und ohne Kosten. Eigene Testinstanz: `node test/fake-llm.mjs 10460` in einem Terminal, dann `OPEN_API_KEY= OPENBOT_DATA=/pfad OPENBOT_COMPUTER=/pfad PORT=10454 node server/index.js` und das Fake-Modell unter `http://127.0.0.1:10460/v1` eintragen.

Aufbau der Neuerungen: `server/provider.js` (Einstellung), `server/llm.js` (OpenAI- und Anthropic-Anbindung mit Streaming), `server/runner.js` (Agenten-Schleife), `server/tools-native.js` (Werkzeuge), `server/mcp-client.js` (MCP-Client für Apps und Open-Bot-Werkzeuge).

## Updates aus GitHub

Einstellungen › Updates: GitHub-Adresse des eigenen Repositorys eintragen (z. B. `https://github.com/fgatterer60-a11y/open-bot`). Danach zeigt die App an, wenn es neue Commits gibt, und „Jetzt aktualisieren“ lädt sie, installiert bei Bedarf Pakete und startet den Server neu. Daten (`data/`, `computer/`) bleiben unberührt. Bei privaten Repositories muss Git auf dem Rechner bei GitHub angemeldet sein (z. B. `gh auth login`).

## Anmeldung mit E-Mail (Supabase)

Einstellungen › Konto & Login: Projekt-Adresse und „anon public“-Schlüssel eines Supabase-Projekts eintragen sowie die freigegebenen E-Mail-Adressen. Danach meldet man sich mit E-Mail und Supabase-Passwort an; das Geräte-Passwort (`npm run password`) bleibt als zweiter Weg. Konten legst du in Supabase unter Authentication › Users an. Der geheime service_role-Schlüssel wird nie gebraucht. Alle Freigegebenen teilen sich dieselben Bots, Chats und Einstellungen – es gibt keine getrennten Daten pro Nutzer.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Die Software wird ohne jede Gewähr bereitgestellt; du bist selbst für Schlüssel, Kosten und die Sicherheit deines Servers verantwortlich.
