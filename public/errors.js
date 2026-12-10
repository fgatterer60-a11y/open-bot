// Verständliche Fehlertexte für die Oberfläche (keine Statuscodes, keine technischen Meldungen).
// Reine Funktionen ohne DOM, damit sie sich testen lassen.

/** Text zu einem HTTP-Status, wenn der Server selbst keinen Satz mitgeschickt hat (z. B. Fehlerseite eines Vorschalt-Servers). */
export function friendlyHttp(status) {
  if (status === 401) return 'Du wurdest abgemeldet. Bitte melde dich neu an.';
  if (status === 403) return 'Das ist nicht erlaubt. Lade die App neu; klappt es dann nicht, melde dich neu an.';
  if (status === 404) return 'Das gibt es nicht (mehr). Lade die App neu.';
  if (status === 408 || status === 504) return 'Der Server hat zu lange gebraucht. Versuch es gleich noch einmal.';
  if (status === 413) return 'Die Datei oder Nachricht ist zu groß.';
  if (status === 429) return 'Zu viele Anfragen hintereinander. Warte einen Moment und versuch es dann noch einmal.';
  if (status === 502 || status === 503) return 'Open Bot ist gerade nicht erreichbar. Der Server läuft vermutlich nicht oder startet neu. Versuch es in einer Minute noch einmal.';
  if (status >= 500) return 'Auf dem Server ist etwas schiefgelaufen. Versuch es noch einmal.';
  return 'Das hat nicht geklappt. Versuch es noch einmal.';
}

/** Text, wenn der Server gar nicht antwortet (Netz weg, Rechner aus, Funnel/Tailscale getrennt). */
export const OFFLINE_TEXT = 'Keine Verbindung zu Open Bot. Prüfe dein Netz (WLAN/Mobilfunk) – und ob der Rechner, auf dem Open Bot läuft, an ist und Tailscale verbunden hat.';

/** Fehlerobjekt für fetch-Antworten. */
export function httpError(status, data, errorId) {
  const own = data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
  // Der Server schickt fertige deutsche Sätze; Codewörter und rohe Systemtexte ersetzen wir.
  const looksTechnical = !own || /^[a-z-]+$/.test(own) || /^(Error|TypeError|undefined|\[object)/.test(own);
  const e = new Error(looksTechnical ? friendlyHttp(status) : own);
  e.status = status;
  if (errorId || data?.errorId) e.errorId = errorId || data.errorId;
  return e;
}

/** Mikrofon/Diktat: Fehlercodes der Spracherkennung als Satz. */
export function friendlySpeech(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Das Mikrofon ist nicht erlaubt. Erlaube den Zugriff in den Einstellungen deines Geräts (Safari/Websites › Mikrofon).';
    case 'no-speech':
      return 'Ich habe nichts gehört. Sprich nach dem Tippen auf das Mikrofon los.';
    case 'audio-capture':
      return 'Es wurde kein Mikrofon gefunden.';
    case 'network':
      return 'Für das Diktieren braucht dein Gerät eine Internetverbindung.';
    case 'language-not-supported':
      return 'Diese Sprache wird beim Diktieren nicht unterstützt.';
    case 'aborted':
      return '';
    default:
      return 'Das Diktieren hat nicht geklappt. Versuch es noch einmal.';
  }
}
