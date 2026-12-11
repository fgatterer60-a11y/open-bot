// Sprache: Deutsch (Original) oder Englisch. Englisch tauscht sichtbare Texte im DOM aus –
// exakte Treffer aus dem Wörterbuch plus Regeln für zusammengesetzte Sätze.
// Nachrichten von Nutzern und Bots (.bub), Namen (.nm, .t) und Eingaben bleiben unberührt.
import { EN } from './i18n-en.js';

const stored = localStorage.getItem('openbot-lang');
export let lang = stored === 'de' ? 'de' : 'en';
export const LOC = () => (lang === 'en' ? 'en-GB' : 'de-AT');

/** Nach dem Laden der Einstellungen: bei Abweichung merken und einmal neu laden. */
export function syncLang(serverLang) {
  if (!serverLang || serverLang === lang) return false;
  localStorage.setItem('openbot-lang', serverLang);
  location.reload();
  return true;
}
export function setLang(l) {
  localStorage.setItem('openbot-lang', l);
}


const DAYS = { Sonntag: 'Sunday', Montag: 'Monday', Dienstag: 'Tuesday', Mittwoch: 'Wednesday', Donnerstag: 'Thursday', Freitag: 'Friday', Samstag: 'Saturday' };
const whenPart = (p) => {
  let m;
  if ((m = /^Täglich um (\S+) Uhr$/.exec(p))) return `Daily at ${m[1]}`;
  if ((m = /^Montag bis Freitag um (\S+) Uhr$/.exec(p))) return `Monday to Friday at ${m[1]}`;
  if ((m = /^Jeden (.+) um (\S+) Uhr$/.exec(p))) return `Every ${m[1].split(' und ').map((d) => DAYS[d] || d).join(' and ')} at ${m[2]}`;
  if ((m = /^Am (\d+)\. jedes Monats um (\S+) Uhr$/.exec(p))) return `On day ${m[1]} of every month at ${m[2]}`;
  if ((m = /^Alle (\d+) Stunden$/.exec(p))) return `Every ${m[1]} hours`;
  if ((m = /^Alle (\d+) Minuten$/.exec(p))) return `Every ${m[1]} minutes`;
  if (p === 'Wenn der Webhook aufgerufen wird') return 'When the webhook is called';
  if ((m = /^Wenn sich (.+) ändert \(alle (\d+) Min\.\)$/.exec(p))) return `When ${m[1]} changes (every ${m[2]} min.)`;
  if (p === 'Nur manuell') return 'Manual only';
  return null;
};
const whenRule = (core) => {
  const parts = core.split(' · ').map(whenPart);
  return parts.every(Boolean) ? parts.join(' · ') : undefined;
};
const act = [
  [/^liest (.+)$/, 'reading $1'],
  [/^schreibt (.+)$/, 'writing $1'],
  [/^bearbeitet (.+)$/, 'editing $1'],
  [/^sucht Dateien (.*)$/, 'finding files $1'],
  [/^durchsucht Dateien nach „(.*)“$/, 'searching files for “$1”'],
  [/^sucht im Web: (.*)$/, 'searching the web: $1'],
  [/^ruft (.+) ab$/, 'fetching $1'],
  [/^Befehl: (.*)$/, 'Command: $1'],
  [/^Seite „(.*)“$/, 'Page “$1”'],
  [/^zeigt (.+)$/, 'shows $1'],
  [/^Skill „(.*)“$/, 'Skill “$1”'],
  [/^Routine „(.*)“$/, 'Routine “$1”'],
  [/^legt Bot „(.*)“ an$/, 'creates bot “$1”'],
  [/^übergibt an (.+)$/, 'hands off to $1'],
  [/^Befehl ausführen: (.*)$/, 'Run command: $1'],
  [/^Datei schreiben: (.*)$/, 'Write file: $1'],
  [/^Datei bearbeiten: (.*)$/, 'Edit file: $1'],
  [/^Datei lesen: (.*)$/, 'Read file: $1'],
  [/^Dateien suchen in (.*)$/, 'Find files in $1'],
  [/^Dateien durchsuchen in (.*)$/, 'Search files in $1'],
  [/^Webseite abrufen: (.*)$/, 'Fetch web page: $1'],
  [/^Im Web suchen: (.*)$/, 'Search the web: $1'],
  [/^App „(.*)“ nutzen: (.*)$/, 'Use app “$1”: $2'],
];

const RULES = [
  ...act,
  [/^(Heute|Gestern|Morgen) (\d{1,2}:\d{2})$/, (m, d, t) => `${{ Heute: "Today", Gestern: "Yesterday", Morgen: "Tomorrow" }[d]} ${t}`],
  [/^(\d+) Bots$/, '$1 bots'],
  [/^Ausgeblendete Bots \((\d+)\)$/, 'Hidden bots ($1)'],
  [/^Gruppe „(.+)“ löschen\?$/, 'Delete group “$1”?'],
  [/^(.+) löschen\?$/, 'Delete $1?'],
  [/^„(.+)“ angelegt – sag ihm den neuen Aufgabenbereich$/, '“$1” created – tell it its new area'],
  [/^Open-Bot-Vorlage: (.+)$/, 'Open Bot template: $1'],
  [/^von (.+?)( · pausiert)?$/, (m, a, b) => `by ${a}${b ? ' · paused' : ''}`],
  [/^Nächster Lauf: (.*)$/, (m, a) => `Next run: ${tr(a)}`],
  [/^Gedächtnis \((\d+)\)$/, 'Memory ($1)'],
  [/^Rollen-Set „(.+)“ anwenden\?$/, 'Apply role kit “$1”?'],
  [/^„(.+)“ hinzufügen\?$/, 'Add “$1”?'],
  [/^„(.+)“ hinzugefügt$/, '“$1” added'],
  [/^Von (.+)\. Es wird das Paket „(.+)“ aus dem Internet geladen und als Programm auf deinem Mac gestartet\. Eingeschaltet für: (.+)\. Aufrufe laufen über deine Freigabe-Regeln\.$/, 'From $1. The package “$2” is downloaded from the internet and started as a program on your Mac. Switched on for: $3. Calls follow your approval rules.'],
  [/^Zuletzt geprüft: (.+)$/, 'Last checked: $1'],
  [/^Es gibt (\d+) lokal geänderte Programmdatei\(en\)\. Beim Aktualisieren würden sie überschrieben \(deine Daten bleiben\)\.$/, '$1 locally changed program file(s). Updating would overwrite them (your data stays).'],
  [/^Der Code ist aktualisiert, aber die Pakete ließen sich nicht installieren\. Prüfe die Internetverbindung und starte Open Bot dann neu\. Meldung: (.*)$/, 'The code is updated but the packages could not be installed. Check the internet connection, then restart Open Bot. Message: $1'],
  [/^Das Update hat nicht geklappt\. Meldung von Git: (.*)$/, 'The update did not work. Message from Git: $1'],
  [/^Der Code ist aktualisiert, aber die Pakete ließen sich nicht installieren: (.+)$/, 'The code is updated but the packages could not be installed: $1'],
  [/^Zu viele Versuche\. Bitte in (\d+) Minuten erneut versuchen\.$/, 'Too many attempts. Please try again in $1 minutes.'],
  [/^„(.+)“ ist keine gültige E-Mail-Adresse\.$/, '“$1” is not a valid email address.'],
  [/^Das Projekt ist nicht erreichbar: (.+)$/, 'The project is not reachable: $1'],
  [/^Der Server antwortet nicht wie ein Supabase-Projekt \(Status (\d+)\)\.$/, 'The server does not respond like a Supabase project (status $1).'],
  [/^(.+) \(Drittanbieter\)$/, '$1 (third party)'],
  [/^(.+) · für (.+)$/, (m, a, b) => `${tr(a)} · for ${b.split(', ').map((x) => tr(x)).join(', ')}`],
  [/^(.+) hat den Skill „(.+)“ gelernt\.$/, '$1 learned the skill “$2”.'],
  [/^Letzte 7 Tage · (\d+) Antworten$/, (m, n) => `Last 7 days · ${n} ${n === '1' ? 'reply' : 'replies'}`],
  [/^(\d+) Antworten$/, (m, n) => `${n} ${n === '1' ? 'reply' : 'replies'}`],
  [/^Zuletzt: (.*)$/, (m, a) => `Last seen: ${tr(a)}`],
  [/^Setzt zurück: (.*)$/, (m, a) => `Resets: ${tr(a)}`],
  [/^Routine „(.+)“ ausführen\?$/, 'Run routine “$1”?'],
  [/^Ausführen mit (.+)\? Das verbraucht Abo-Kapazität\.$/, 'Run with $1? This uses plan capacity.'],
  [/^Antwort auf dich: (.*)$/, 'Reply to you: $1'],
  [/^Antwort auf (.+?): (.*)$/, 'Reply to $1: $2'],
  [/^Fertig · (\d+) Schritte?(.*)$/, (m, n, r) => `Done · ${n} step${n === '1' ? '' : 's'}${r}`],
  [/^Arbeitet · (\d+) Schritte?(.*)$/, (m, n, r) => `Working · ${n} step${n === '1' ? '' : 's'}${r}`],
  [/^(\d+) Schritte?(.*)$/, (m, n, r) => `${n} step${n === '1' ? '' : 's'}${r}`],
  [/^(.+?) arbeitet( …)?$/, (m, a, b) => `${a} is working${b || ''}`],
  [/^arbeitet( …)?$/, (m, b) => `working${b || ''}`],
  [/^Schreib (.+) eine Nachricht\.$/, 'Message $1.'],
  [/^Nachricht an (.+)$/, 'Message $1'],
  [/^Frag (.+)$/, 'Ask $1'],
  [/^(\d+) Std\.$/, '$1 h'],
  [/^Aktuell: (Haiku|Sonnet|Opus)( \(Standard\))?$/, (m, a, b) => `Currently: ${a}${b ? ' (default)' : ''}`],
  [/^Aktuell: (.+)$/, 'Current: $1'],
  [/^(.+) braucht dein OK$/, '$1 needs your OK'],
  [/^Braucht dein OK: (.*)$/, (m, a) => `Needs your OK: ${tr(a)}`],
  [/^Routine „(.+)“ angelegt: (.+)\. Sie läuft nicht sofort, sondern zum nächsten Zeitpunkt\.$/, 'Routine “$1” created: $2. It does not run right away, but at the next scheduled time.'],
  [/^Skill „(.+)“ gespeichert\. Alle Bots können ihn mit seinem Namen nutzen\.$/, 'Skill “$1” saved. All bots can use it by its name.'],
  [/^(.+) hat den Bot „(.+)“ angelegt\.$/, '$1 created the bot “$2”.'],
  [/^(.+) wurde gelöscht und hat die Gruppe verlassen\.$/, '$1 was deleted and left the group.'],
  [/^(.+) hat die Dashboard-Kachel „(.+)“ angelegt\.$/, '$1 created the dashboard tile “$2”.'],
  [/^(.+) ist der Gruppe beigetreten\.$/, '$1 joined the group.'],
  [/^(.+) hat die Gruppe verlassen\.$/, '$1 left the group.'],
  [/^Runde beendet – nach (\d+) Übergaben warten die Bots auf dich\.$/, 'Round over – after $1 handoffs the bots wait for you.'],
  [/^Runde beendet – nach (\d+) Übergaben zwischen Bots warten sie auf dich\. Schreib weiter, wenn sie weitermachen sollen\.$/, 'Round over – after $1 handoffs between bots they are waiting for you. Keep writing if they should continue.'],
  [/^Routine „(.+)“ (läuft als Test|startet) \((.+)\)\.$/, (m, n, how, tr3) => `Routine “${n}” ${how === 'startet' ? 'starts' : 'runs as a test'} (${{ Zeitplan: 'schedule', Webhook: 'webhook', 'Seite hat sich geändert': 'page changed', test: 'test' }[tr3] || tr3}).`],
  [/^Einzelchats anzeigen \((\d+)\)$/, (m, n) => `Show individual chats (${n})`],
  [/^([\s\S]*?)\s*·?\s*(\d+) Tools geprüft$/, (m, a, n) => `${a ? a + ' · ' : ''}${n} tools checked`],
  [/^(.+) arbeitet im Team „(.+)“\. Schreib bitte dort\.$/, (m, b, t) => `${b} works in the team “${t}”. Please write there.`],
  [/^Die Datei ist zu groß \(Bilder bis (\d+) MB, Videos bis 1 GB, sonst bis 250 MB\)$/, (m, n) => `The file is too large (images up to ${n} MB, videos up to 1 GB, others up to 250 MB)`],
  [/^Server antwortet mit Fehler (.+)\.$/, (m, e) => `Server replies with error ${e}.`],
  [/^Keine Antwort nach (\d+) Sekunden\.$/, (m, n) => `No reply after ${n} seconds.`],
  [/^Höchstens (\d+) Routinen pro Bot$/, (m, n) => `At most ${n} routines per bot`],
  [/^Höchstens (\d+) überwachte Webseiten$/, (m, n) => `At most ${n} watched web pages`],
  [/^Abstand zwischen Läufen: mindestens (\d+) Minuten$/, (m, n) => `Time between runs: at least ${n} minutes`],
  [/^Limit erreicht(?: – wieder ab (.+) Uhr)?\. Dein Modell-Anbieter nimmt gerade keine weiteren Anfragen an \(Tarif oder Guthaben prüfen\)\.$/, (m, t) => `Limit reached${t ? ` – back at ${t}` : ''}. Your model provider is not accepting more requests right now (check plan or credit).`],
  [/^Alles klar, (.+)$/, 'All set, $1'],
  [/^Der Code ist aktualisiert, aber die Pakete ließen sich nicht installieren\..*Meldung:\s*(.*)$/, 'The code was updated, but the packages could not be installed. Check your internet connection, then restart Open Bot. Message: $1'],
  [/^Bereit, (.+)$/, 'Ready, $1'],
  [/^Das hat nicht geklappt: (.*)$/, (_, rest) => `That didn't work: ${tr(rest)}`],
  [/^Die Datendatei war beschädigt\. Open Bot hat eine Sicherung angelegt \((.+)\) und neu begonnen\.$/, 'The data file was damaged. Open Bot saved a backup ($1) and started fresh.'],
  [/^Auf dem Server ist etwas schiefgelaufen \(Fehler-Nr\. (\w+)\)\. Versuch es noch einmal; die Einzelheiten stehen im Server-Protokoll\.$/, 'Something went wrong on the server (error no. $1). Try again; the details are in the server log.'],
  [/^Die Datendatei war beschädigt\. Open Bot hat eine Sicherung angelegt \((.+)\) und neu begonnen\.$/, 'The data file was damaged. Open Bot saved a backup ($1) and started fresh.'],
  [/^Auf dem Server ist etwas schiefgelaufen \(Fehler-Nr\. (\w+)\)\. Versuch es noch einmal; die Einzelheiten stehen im Server-Protokoll\.$/, 'Something went wrong on the server (error no. $1). Try again; the details are in the server log.'],
  [/^Funktioniert – (.+) antwortet\.$/, 'Works – $1 replies.'],
  [/^Fehler (\d+)$/, 'Error $1'],
  [/^Höchstens (\d+) Routinen pro Bot$/, 'At most $1 routines per bot'],
  [/^Höchstens (\d+) überwachte Webseiten$/, 'At most $1 watched web pages'],
  [/^Abstand zwischen Läufen: mindestens (\d+) Minuten$/, 'Time between runs: at least $1 minutes'],
  [/^(.+) · (\d+) Tools geprüft$/, '$1 · $2 tools checked'],
  [/^Funktioniert – (\d+) Tools$/, 'Works – $1 tools'],
  [/^Fehler: (.*)$/, (m, a) => `Error: ${tr(a)}`],
  [/^Nicht angenommen: (.*)$/, (m, a) => `Not accepted: ${tr(a)}`],
  [/^Zugriff verweigert – Schlüssel prüfen\.$/, 'Access denied – check the key.'],
  [/^Adresse nicht gefunden \(404\)\.$/, 'Address not found (404).'],
  [/^Server antwortet mit Fehler (\d+)\.$/, 'Server responded with error $1.'],
  [/^Die Adresse antwortet, spricht aber kein MCP\.$/, 'The address responds but does not speak MCP.'],
  [/^Verbunden, aber der Server meldet keine Tools\.$/, 'Connected, but the server reports no tools.'],
  [/^Keine Antwort nach (\d+) Sekunden\.(.*)$/, 'No response after $1 seconds.$2'],
  [/^Befehl „(.+)“ nicht gefunden\.$/, 'Command “$1” not found.'],
  [/^Beendet sich sofort \(Code (.+?)\)\.(.*)$/, 'Exits immediately (code $1).$2'],
  [/^Beendet sich sofort\.(.*)$/, 'Exits immediately.$1'],
  [/^Der Befehl lässt sich nicht starten\. (.*)$/, 'The command cannot be started. $1'],
  [/^Keine Berechtigung, „(.+)“ auszuführen\.$/, 'No permission to run “$1”.'],
  [/^Startet nicht: (.*)$/, 'Does not start: $1'],
  [/^Nicht erreichbar: (.*)$/, 'Not reachable: $1'],
  [/^Tools lassen sich nicht abrufen\.?(.*)$/, 'Could not fetch tools.$1'],
  [/^Server lehnt die Verbindung ab: (.*)$/, 'Server refuses the connection: $1'],
  [/^Adresse muss mit https:\/\/ beginnen$/, 'Address must start with https://'],
  [/^(\d+) (Arbeiten gerade|Frei|Ungelesene Mails)$/, (m, n, l) => `${n} ${tr(l)}`],
  [/^(\d+) ungelesen$/, '$1 unread'],
  [/^Stand (\d{1,2}:\d{2})$/, 'Updated $1'],
  [/^(Arbeiten|Frei) · (\d+)$/, (m, l, n) => `${tr(l)} · ${n}`],
  [/^(.+), (frei|arbeitet)$/, (m, a, b) => `${a}, ${b === 'frei' ? 'free' : 'working'}`],
  [/^Nächster Termin: (.*) · (.+)$/, (m, a, b) => `Next event: ${a} · ${tr(b)}`],
  [/^Nicht angemeldet\.?$/, 'Not signed in'],
  [/^(\d+) von (\d+)$/, '$1 of $2'],
  [/^Fertig$/, 'Done'],
];

const cache = new Map();
const RULES2 = [
  [/^Immer erst fragen \((\d+)\/20\)$/, 'Always ask first ($1/20)'],
  [/^Automatisch erlauben \((\d+)\/20\)$/, 'Allow automatically ($1/20)'],
];
export function tr(s) {
  if (lang !== 'en' || !s) return s;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  const core = m[2];
  if (!core || core.length > 600) return s;
  if (cache.has(core)) return m[1] + cache.get(core) + m[3];
  let out = EN[core];
  if (out === undefined) out = whenRule(core);
  if (out === undefined) {
    for (const [re, rep] of [...RULES, ...RULES2]) {
      const r = re.exec(core);
      if (r) {
        out = typeof rep === 'function' ? rep(...r) : core.replace(re, rep);
        break;
      }
    }
  }
  if (out === undefined) out = core;
  if (cache.size < 4000) cache.set(core, out);
  return m[1] + out + m[3];
}

const SKIP = '.bub, .nm, .t, textarea, input, script, style, [data-nt], [contenteditable]';
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];

function fixText(n) {
  const p = n.parentElement;
  if (!p || p.closest(SKIP)) return;
  const v = tr(n.data);
  if (v !== n.data) n.data = v;
}
function fixEl(el) {
  if (el.nodeType !== 1 || el.closest?.('.bub, [data-nt]')) return;
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a);
    if (v) {
      const t = tr(v);
      if (t !== v) el.setAttribute(a, t);
    }
  }
}
function walk(root) {
  if (root.nodeType === 3) return fixText(root);
  if (root.nodeType !== 1) return;
  fixEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) (n.nodeType === 3 ? fixText(n) : fixEl(n));
}

if (lang === 'en') {
  document.documentElement.lang = 'en';
  const start = () => {
    walk(document.body);
    document.title = tr(document.title);
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixEl(m.target);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
}
