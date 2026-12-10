# Modelle: API-Schlüssel oder lokale Modelle

Open Bot benutzt **kein Claude-Abo** und keine Claude-Anmeldung. Du wählst unter **Einstellungen › Modell-Anbieter**, woher die Antworten kommen:

1. **Ein API-Anbieter** (OpenAI, OpenRouter, Anthropic, …): schnell, stark, du zahlst pro Nutzung.
2. **Ein lokales Modell** (Ollama, LM Studio, llama.cpp, …): läuft auf deinem Rechner, kostenlos, deine Daten bleiben bei dir, braucht aber Hardware.

Jeder Server mit **OpenAI-kompatibler Schnittstelle** (`/v1/chat/completions`) funktioniert, auch einer im eigenen Netz.

## Wichtig: Das Modell muss Werkzeuge aufrufen können

Bots lesen Dateien, suchen im Web, nutzen Apps und geben sich Arbeit weiter. Das geht nur mit Modellen, die **Tool Calling** („Funktionsaufrufe“) unterstützen. Ohne das antwortet ein Bot nur mit Text.

## Einrichtung

Einstellungen › Modell-Anbieter: Anbieter wählen, Adresse und Schlüssel eintragen, „Modelle vom Anbieter laden“, dann **Verbindung testen**.

| Anbieter | Adresse | Schlüssel |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | API-Schlüssel von https://platform.openai.com/api-keys |
| OpenRouter (viele Modelle, ein Zugang) | `https://openrouter.ai/api/v1` | API-Schlüssel von https://openrouter.ai/keys |
| Anthropic (Claude über die API) | `https://api.anthropic.com` | API-Schlüssel von https://console.anthropic.com |
| Ollama (lokal) | `http://127.0.0.1:11434/v1` | keiner |
| LM Studio (lokal) | `http://127.0.0.1:1234/v1` | keiner |
| anderer OpenAI-kompatibler Server | dessen Adresse inkl. `/v1` | je nach Server |

> **Anthropic-API ≠ Claude-Abo.** Ein Claude-Pro/Max-Abo gilt nicht für die API. Die API wird getrennt nach Verbrauch abgerechnet und braucht ein eigenes Guthaben in der Anthropic-Console. Wer sein Claude-Abo nutzen will, braucht eine andere App, die die Claude-Anmeldung verwendet (nicht Open Bot).

### API-Schlüssel sicher behandeln
- Schlüssel erstellst du im Konto des Anbieters, nicht in Open Bot. Lege dort ein **Ausgabenlimit** fest.
- Open Bot speichert ihn nur in `data/provider.json` (nur für dein Benutzerkonto lesbar). Er wird nie in der Oberfläche angezeigt, nie im Chat, nie an die Werkzeuge der Bots weitergegeben und verlässt den Rechner nur Richtung Anbieter.
- Alternativ per Umgebungsvariable: `OPEN_API_KEY=sk-…` (dann steht nichts in der Datei).
- Schlüssel nie in Chats, Issues oder Commits einfügen. `data/` ist in `.gitignore`.
- Wurde er irgendwo sichtbar: beim Anbieter widerrufen und einen neuen erstellen.

### Die drei Modell-Plätze
Statt für jeden Bot ein Modell zu wählen, gibt es drei Plätze:
- **Schnell**: einfache Rollen, Verteilung in Gruppen, kurze Statusantworten. Ein kleines, billiges Modell reicht.
- **Standard**: wird am meisten genutzt.
- **Stark**: schwierige Aufgaben (Coder, Planer).

Pro Bot lässt sich ein Platz wählen (Profil › Modell). Leere Plätze nehmen einen belegten. **Ein Modell für alles reicht zum Start.**

### Kosten im Griff behalten
- Jede Bot-Antwort sind ein oder mehrere Modell-Aufrufe, bei Werkzeugnutzung mehrere.
- Gruppen und Routinen vervielfachen das. Begrenze unter Einstellungen › Bot die **Übergaben pro Nachricht**.
- Fange mit einem günstigen Modell an und nimm „Stark“ nur dort, wo es nötig ist.
- Setze beim Anbieter ein Monatslimit.

## Lokale Modelle

### Mit Ollama (einfachster Weg)
1. Ollama installieren (Windows, macOS, Linux): https://ollama.com/download
2. Ein Modell mit **Tool-Unterstützung** laden. Auf https://ollama.com/search?c=tools stehen alle. Zum Beispiel:
   ```bash
   ollama pull llama3.1:8b
   # oder ein anderes Modell aus der Tools-Liste, z. B. aus den Familien Qwen oder Mistral
   ```
3. In Open Bot: Anbieter **Ollama**, Adresse `http://127.0.0.1:11434/v1`, „Modelle vom Anbieter laden“, ein Modell für „Standard“ wählen, „Verbindung testen“.

**Kontextfenster:** Ollama nutzt standardmäßig ein kleines Kontextfenster. Bots schicken Anweisungen, Werkzeugbeschreibungen und Verlauf mit, das ist schnell zu viel. Setze in der Umgebung von Ollama ein größeres Fenster (bei neueren Versionen z. B. `OLLAMA_CONTEXT_LENGTH=16384`) oder lege in einem `Modelfile` `PARAMETER num_ctx 16384` fest. Mehr Kontext braucht mehr Arbeitsspeicher.

### Mit LM Studio
1. https://lmstudio.ai installieren, ein Modell laden, im Reiter „Developer“ den lokalen Server starten.
2. In Open Bot: Anbieter **LM Studio**, Adresse `http://127.0.0.1:1234/v1`. Wähle ein Modell, das „Tool Use“ unterstützt.

### Wie groß darf das Modell sein?
Faustregel: Ein Modell braucht ungefähr so viel (V)RAM, wie die Datei groß ist, plus etwas für den Kontext.

| Rechner | realistisch |
|---|---|
| alter Laptop, 8 GB RAM, keine Grafikkarte | kleine Modelle (um 3B), langsam, einfache Aufgaben |
| 16 GB RAM / Apple-Chip | Modelle um 7–8B, brauchbar für einen einzelnen Bot |
| 32 GB+ RAM oder Grafikkarte mit 12–24 GB | größere Modelle, auch Gruppen sind machbar |

Kleine lokale Modelle halten sich weniger zuverlässig an lange Anweisungen und Werkzeug-Formate. Probiere erst **einen einzelnen Bot** im Einzelchat, bevor du eine Gruppe baust.

### Modell auf einem anderen Rechner im Heimnetz
Läuft Open Bot auf einem kleinen Rechner und das Modell auf einem stärkeren (z. B. Spiele-PC mit Grafikkarte):
1. Auf dem starken Rechner Ollama im Netz erreichbar machen: Umgebungsvariable `OLLAMA_HOST=0.0.0.0` setzen und Ollama neu starten. **Nur im vertrauten Heimnetz**, Ollama hat keine Anmeldung. Besser: beide Rechner im selben Tailnet und die Tailscale-Adresse nutzen.
2. In Open Bot als Adresse `http://<adresse-des-starken-rechners>:11434/v1` eintragen.

Aus Sicherheitsgründen sind bei „Webseiten lesen“ Adressen im eigenen Netz für die Bots gesperrt. Das betrifft nur die Werkzeuge der Bots, nicht die Verbindung zum Modell.

## Websuche

Die eingebaute Websuche (DuckDuckGo) ist ein Notbehelf und kann ausfallen. Verlässlicher ist eine eigene **SearXNG**-Instanz (Einstellungen › Modell-Anbieter › Such-Adresse).

## Fehlersuche

| Meldung / Problem | Ursache |
|---|---|
| 401 / „Unauthorized“ | Schlüssel falsch, abgelaufen oder ohne Guthaben. |
| 404 bei „Modelle laden“ | Adresse ohne `/v1` oder falscher Anbieter gewählt. |
| „Verbindung abgelehnt“ | Ollama/LM Studio läuft nicht, oder falscher Port. |
| Bot ignoriert Werkzeuge, antwortet nur Text | Das Modell kann kein Tool Calling. Anderes Modell wählen. |
| Bot vergisst Anweisungen / wirft Fehler bei langen Chats | Kontextfenster zu klein (siehe oben) oder `contextChars` in `data/provider.json` senken. |
| Sehr langsam | Modell zu groß für die Hardware. Kleineres wählen, oder API nutzen. |
