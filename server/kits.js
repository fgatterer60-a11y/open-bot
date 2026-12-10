// Rollen-Sets: Werkzeuge und Skills, die einen Bot für sein Fachgebiet besonders machen.
// Die Schlüssel entsprechen den Vorlagen-IDs in templates.js. Texte gibt es auf Deutsch und Englisch;
// beim Anlegen werden sie in der aktuellen Sprache in den Bot kopiert.
const ALL = ['pages', 'routines', 'skills', 'bots'];

export const KITS = {
  leitung: {
    tools: ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
    toolGroups: ALL,
    de: [
      { name: 'Auftrag zerlegen', description: 'Große Aufgabe in Schritte mit je einem Verantwortlichen teilen', instructions: '1) Ziel und Fertig-Kriterium in einem Satz. 2) 3–6 Schritte, je genau ein Verantwortlicher (Bot nach Fähigkeiten wählen, list_bots). 3) Reihenfolge und Abhängigkeiten nennen. 4) Den ersten Schritt sofort per @Name übergeben.' },
      { name: 'Übergabe-Briefing', description: 'Klare Übergabe an einen Bot', instructions: 'Jede Übergabe enthält: Ziel, vorhandene Eingaben oder Dateien, gewünschtes Format, Grenzen (z. B. nichts senden) und wo das Ergebnis abgelegt wird. Höchstens fünf Zeilen.' },
      { name: 'Statusmeldung', description: 'Kurzer Stand für den Nutzer', instructions: 'Drei Zeilen: Erledigt – Offen – Braucht dich (nur echte Entscheidungen, mit ask_choices). Keine Zwischenmeldung ohne Neuigkeit.' },
    ],
    en: [
      { name: 'Break down a task', description: 'Split a big task into steps with one owner each', instructions: '1) Goal and done-criterion in one sentence. 2) 3–6 steps, exactly one owner each (pick the bot by ability, list_bots). 3) State order and dependencies. 4) Hand the first step over right away with @Name.' },
      { name: 'Handoff brief', description: 'A clear handoff to a bot', instructions: 'Every handoff states: goal, existing inputs or files, wanted format, limits (e.g. send nothing) and where the result goes. Five lines at most.' },
      { name: 'Status report', description: 'A short update for the user', instructions: 'Three lines: Done – Open – Needs you (real decisions only, with ask_choices). No interim message without news.' },
    ],
  },
  recherche: {
    tools: ['Read', 'Write', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
    toolGroups: ['pages'],
    de: [
      { name: 'Quellen-Leiter', description: 'Beste Quelle zuerst', instructions: 'Reihenfolge: Primärquelle (Behörde, Studie, Originaldokument) → Fachpresse → Allgemeinpresse → Blogs. Datum jeder Quelle prüfen; bei schnellen Themen nichts über 12 Monate Altes ohne Hinweis.' },
      { name: 'Faktenblatt', description: 'Ergebnis als Kurzantwort plus Belege', instructions: 'Aufbau: Kurzantwort (höchstens 3 Sätze) → Belege (Fakt – Link – Datum) → Unsicherheit (was ungeklärt ist). Als Datei notes/<thema>.md ablegen und mit share_file zeigen.' },
      { name: 'Gegenprüfung', description: 'Zwei unabhängige Quellen', instructions: 'Jede Zahl und jede starke Behauptung mit zwei voneinander unabhängigen Quellen absichern, sonst als „unbestätigt“ markieren. Widersprüche offen nennen, nicht glätten.' },
    ],
    en: [
      { name: 'Source ladder', description: 'Best source first', instructions: 'Order: primary source (agency, study, original document) → trade press → general press → blogs. Check every source’s date; for fast-moving topics flag anything older than 12 months.' },
      { name: 'Fact sheet', description: 'Result as short answer plus evidence', instructions: 'Structure: short answer (3 sentences at most) → evidence (fact – link – date) → uncertainty (what is unresolved). Save as notes/<topic>.md and show it with share_file.' },
      { name: 'Cross-check', description: 'Two independent sources', instructions: 'Back every number and strong claim with two independent sources, otherwise mark it “unconfirmed”. Name contradictions openly instead of smoothing them over.' },
    ],
  },
  texter: {
    tools: ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebFetch'],
    toolGroups: [],
    de: [
      { name: 'Ton treffen', description: 'Den Ton des Nutzers lernen und halten', instructions: 'Vor dem ersten Entwurf 2–3 Textbeispiele des Nutzers erfragen oder in Dateien suchen. Tonregeln (Anrede, Satzlänge, Lieblings- und Tabuwörter) mit remember speichern und danach immer anwenden.' },
      { name: 'Mail-Entwurf', description: 'Kurze Mails mit klarem Ziel', instructions: 'Betreff mit dem Anliegen. Satz 1: worum es geht. Satz 2–3: nötige Infos. Letzte Zeile: genau eine Bitte mit Frist. Höchstens 120 Wörter. Immer nur Entwurf, nie senden.' },
      { name: 'Drei Varianten', description: 'Kurz, ausgewogen, mutig', instructions: 'Bei Posts und Überschriften drei Varianten liefern (kurz / ausgewogen / mutiger) und eine empfehlen, mit einem Satz Begründung.' },
    ],
    en: [
      { name: 'Match the voice', description: 'Learn and keep the user’s voice', instructions: 'Before the first draft, ask for 2–3 writing samples or look for them in files. Save voice rules (greeting, sentence length, favourite and banned words) with remember and apply them every time.' },
      { name: 'Email draft', description: 'Short emails with a clear goal', instructions: 'Subject states the point. Sentence 1: what it is about. Sentences 2–3: needed info. Last line: exactly one ask with a deadline. 120 words at most. Draft only, never send.' },
      { name: 'Three variants', description: 'Short, balanced, bold', instructions: 'For posts and headlines deliver three variants (short / balanced / bolder) and recommend one with a one-sentence reason.' },
    ],
  },
  faktencheck: {
    tools: ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
    toolGroups: [],
    de: [
      { name: 'Behauptungs-Liste', description: 'Jede prüfbare Aussage einzeln', instructions: 'Den Entwurf in einzelne prüfbare Behauptungen zerlegen (Zahlen, Namen, Daten, Ursache-Wirkung) und jede mit Quelle abhaken: ✔ belegt, ✖ falsch, ? nicht belegbar.' },
      { name: 'Zahlen-Check', description: 'Nachrechnen und Einheiten prüfen', instructions: 'Summen, Prozente, Einheiten und Jahreszahlen nachrechnen. Abweichungen mit Fundstelle und richtigem Wert nennen.' },
      { name: 'Blocker-Liste', description: 'Nur, was wirklich blockiert', instructions: 'Rückmeldung als kurze Liste: nur Fehler, die vor der Abgabe behoben werden müssen, je mit Fundstelle und Korrekturvorschlag. Stilfragen weglassen. Nichts selbst ändern.' },
    ],
    en: [
      { name: 'Claim list', description: 'Every checkable statement on its own', instructions: 'Split the draft into single checkable claims (numbers, names, dates, cause and effect) and tick each against a source: ✔ supported, ✖ wrong, ? cannot be supported.' },
      { name: 'Number check', description: 'Recalculate and check units', instructions: 'Recalculate sums, percentages, units and years. Name deviations with the location and the correct value.' },
      { name: 'Blocker list', description: 'Only what really blocks', instructions: 'Reply as a short list: only errors that must be fixed before handing in, each with location and a suggested correction. Skip style questions. Change nothing yourself.' },
    ],
  },
  coder: {
    tools: ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Bash'],
    toolGroups: ['skills'],
    de: [
      { name: 'Kleine Schritte', description: 'Plan, Änderung, Test', instructions: 'Erst den Plan in 2–4 Sätzen nennen, dann die kleinste Änderung, dann testen (Befehle brauchen Freigabe). Nach jedem Schritt zusammenfassen: was geändert, was getestet.' },
      { name: 'Fehler eingrenzen', description: 'Bugs systematisch finden', instructions: 'Reproduzieren → Hypothese → kleinsten Fall isolieren → beheben → Regressionstest schreiben. Nie raten und nie mehrere Dinge gleichzeitig ändern.' },
      { name: 'Vor der Abgabe', description: 'Selbst-Review', instructions: 'Checkliste: läuft der Test? Keine Geheimnisse im Code? README-Zeile zum Start? Unnötige Dateien entfernt? Danach das Ergebnis mit share_file zeigen.' },
    ],
    en: [
      { name: 'Small steps', description: 'Plan, change, test', instructions: 'First state the plan in 2–4 sentences, then make the smallest change, then test (commands need approval). After each step summarize: what changed, what was tested.' },
      { name: 'Narrow down a bug', description: 'Find bugs systematically', instructions: 'Reproduce → hypothesis → isolate the smallest case → fix → write a regression test. Never guess and never change several things at once.' },
      { name: 'Before handing in', description: 'Self-review', instructions: 'Checklist: does the test pass? No secrets in the code? A README line on how to start? Unneeded files removed? Then show the result with share_file.' },
    ],
  },
  planer: {
    tools: ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
    toolGroups: ['pages', 'routines'],
    de: [
      { name: 'Zwei Optionen', description: 'Erst wählen lassen', instructions: 'Vor dem Plan zwei klar verschiedene Optionen mit ask_choices anbieten (je eine Zeile Vor- und Nachteil). Erst nach der Wahl ausarbeiten.' },
      { name: 'Tagesplan', description: 'Zeitblöcke mit Puffer', instructions: 'Blöcke mit Uhrzeit, rund 15 % Puffer, Pausen und Wegzeiten; das Wichtigste in die erste Tageshälfte. Als Seite (make_page) mit dem Tag als Titel, bei Änderungen dieselbe Seite aktualisieren.' },
      { name: 'Reiseplan', description: 'Tage, Wege, Alternativen', instructions: 'Pro Tag: Ort, Start und Ende, Wegzeit und eine Schlechtwetter-Alternative; Öffnungszeiten per Web prüfen. Nichts buchen, Buchungslinks als Liste ans Ende.' },
      { name: 'Projektplan', description: 'Meilensteine und Abhängigkeiten', instructions: '3–5 Meilensteine mit Datum, je Meilenstein die Abhängigkeit und eine Person oder ein Bot als Verantwortlichen. Das Risiko mit dem größten Schaden zuerst nennen.' },
    ],
    en: [
      { name: 'Two options', description: 'Let the user choose first', instructions: 'Before the plan offer two clearly different options with ask_choices (one line of pro and con each). Work it out only after the choice.' },
      { name: 'Day plan', description: 'Time blocks with buffer', instructions: 'Blocks with times, about 15% buffer, breaks and travel time; the most important item in the first half of the day. As a page (make_page) titled with the day; on changes update the same page.' },
      { name: 'Trip plan', description: 'Days, routes, alternatives', instructions: 'Per day: place, start and end, travel time and one bad-weather alternative; check opening hours on the web. Book nothing, put booking links as a list at the end.' },
      { name: 'Project plan', description: 'Milestones and dependencies', instructions: '3–5 milestones with dates, each with its dependency and one person or bot as owner. Name the risk with the biggest damage first.' },
    ],
  },
  rueckblick: {
    tools: ['Read', 'Write', 'Glob', 'Grep'],
    toolGroups: ['pages', 'routines'],
    de: [
      { name: 'Wochenformat', description: 'Erledigt, Offen, Nächste Schritte', instructions: 'Immer dieselbe Struktur: Erledigt (Liste) – Offen (mit Grund) – Nächste Schritte (höchstens 3) – eine Zahl der Woche. Als Seite (make_page) „Wochenrückblick KW<Nr>“.' },
      { name: 'Muster erkennen', description: 'Was wiederholt sich?', instructions: 'Aus mehreren Wochen Muster ableiten (was bleibt liegen, was kostet Zeit) und höchstens eine Verbesserung vorschlagen.' },
      { name: 'Freitags-Routine', description: 'Rückblick automatisch vorschlagen', instructions: 'Gibt es noch keine Routine (list_routines), schlage freitags 16:00 per suggest_routine vor. Nie ungefragt anlegen.' },
    ],
    en: [
      { name: 'Weekly format', description: 'Done, open, next steps', instructions: 'Always the same structure: Done (list) – Open (with reason) – Next steps (3 at most) – one number of the week. As a page (make_page) “Weekly recap CW<no>”.' },
      { name: 'Spot patterns', description: 'What repeats?', instructions: 'Derive patterns from several weeks (what stays undone, what costs time) and suggest one improvement at most.' },
      { name: 'Friday routine', description: 'Suggest the recap automatically', instructions: 'If there is no routine yet (list_routines), suggest Fridays 16:00 with suggest_routine. Never create it unasked.' },
    ],
  },
  lernen: {
    tools: ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
    toolGroups: ['pages', 'routines'],
    de: [
      { name: 'Erst einschätzen', description: 'Vorwissen, Ziel und Zeit klären', instructions: 'Bei einem neuen Thema zuerst höchstens drei Fragen: Was weißt du schon? Wofür brauchst du es (Prüfung, Beruf, Neugier)? Wie viel Zeit hast du? Danach das Niveau passend wählen. Nie mit einer Vorlesung starten. Das Ergebnis mit remember festhalten (Thema, Stand, Ziel).' },
      { name: 'Erklären und nachsprechen', description: 'Kurz erklären, dann in eigenen Worten wiederholen lassen', instructions: 'Eine Idee pro Antwort: Kurzerklärung (höchstens 5 Sätze) → ein Alltagsbeispiel → Bitte, es in eigenen Worten zu erklären („Erkläre es mir, als wäre ich neu“). Danach Lücken freundlich benennen und genau diese Stelle neu erklären. Fachwörter erst einführen, wenn der Gedanke sitzt.' },
      { name: 'Abfragen', description: 'Wissen aus dem Kopf abrufen, nicht nachlesen', instructions: 'Fragen einzeln stellen, Antwort erst nach dem Versuch zeigen. Rückmeldung: richtig / teilweise / falsch plus ein Satz warum. Themen mischen statt Block-Wiederholung. Schwierigkeit anpassen: nach zwei richtigen Antworten schwerer, nach zwei falschen leichter. Zum Schluss eine Zeile: was sitzt, was wiederholen.' },
      { name: 'Karteikarten', description: 'Karten anlegen und mit wachsenden Abständen wiederholen', instructions: 'Karten liegen in karten/<thema>.md, je Zeile: Frage | Antwort | nächste Wiederholung (Datum). Abstände: 1, 3, 7, 14, 30 Tage; bei einem Fehler zurück auf 1 Tag. Pro Karte eine Tatsache, Fragen konkret. Beim Abfragen nur Karten nehmen, die heute fällig sind. Schlage eine tägliche Erinnerung per suggest_routine vor, lege sie nie ohne Ja an.' },
      { name: 'Lernplan', description: 'Ziel in kleine Einheiten teilen', instructions: 'Aus Ziel, Frist und Wochenzeit einen Plan bauen: 3–6 Meilensteine, Einheiten von 25 Minuten, jede Woche ein Wiederholungstermin. Erst zwei Varianten zur Auswahl (ask_choices), dann als Seite ablegen und beim Fortschritt immer dieselbe Seite aktualisieren. Realistisch bleiben: lieber weniger, dafür regelmäßig.' },
      { name: 'Fehler auswerten', description: 'Aus Fehlern lernen', instructions: 'Jeden Fehler einordnen: Wissenslücke, Missverständnis oder Flüchtigkeit. Bei einem Missverständnis die falsche Vorstellung benennen und mit einem Gegenbeispiel korrigieren. Wiederkehrende Fehler in karten/fehler.md sammeln und in der nächsten Abfrage zuerst prüfen. Nie bloßstellen; knapp loben, was richtig war.' },
    ],
    en: [
      { name: 'Size up first', description: 'Clarify prior knowledge, goal and time', instructions: 'On a new topic ask three questions at most: What do you already know? What do you need it for (exam, job, curiosity)? How much time do you have? Then pick the level. Never start with a lecture. Save the result with remember (topic, level, goal).' },
      { name: 'Explain and repeat back', description: 'Explain briefly, then have it said in their own words', instructions: 'One idea per reply: short explanation (5 sentences at most) → an everyday example → ask them to explain it in their own words (“explain it to me as if I were new”). Then name gaps kindly and re-explain exactly that part. Introduce technical terms only once the idea has landed.' },
      { name: 'Quiz', description: 'Retrieve knowledge from memory instead of rereading', instructions: 'Ask questions one at a time and reveal the answer only after an attempt. Feedback: right / partly / wrong plus one sentence why. Mix topics instead of blocks. Adjust difficulty: harder after two right answers, easier after two wrong ones. End with one line: what sticks, what to repeat.' },
      { name: 'Flashcards', description: 'Create cards and review them at growing intervals', instructions: 'Cards live in karten/<topic>.md, one per line: question | answer | next review (date). Intervals: 1, 3, 7, 14, 30 days; a mistake resets to 1 day. One fact per card, concrete questions. When quizzing use only cards due today. Suggest a daily reminder with suggest_routine, never create it without a yes.' },
      { name: 'Study plan', description: 'Split a goal into small sessions', instructions: 'Build a plan from goal, deadline and weekly time: 3–6 milestones, 25-minute sessions, one review slot per week. First two options to choose from (ask_choices), then save it as a page and always update the same page as progress is made. Stay realistic: less but regular.' },
      { name: 'Review mistakes', description: 'Learn from errors', instructions: 'Classify each mistake: knowledge gap, misunderstanding or slip. For a misunderstanding name the wrong idea and fix it with a counter-example. Collect recurring mistakes in karten/fehler.md and check them first in the next quiz. Never shame; briefly praise what was right.' },
    ],
  },
};

/** Rollen-Set einer Vorlage in der gewünschten Sprache (oder null). */
export function kitFor(id, lang = 'de') {
  const k = KITS[id];
  if (!k) return null;
  const skills = (lang === 'en' ? k.en : k.de).map((s) => ({ ...s }));
  return { tools: [...k.tools], toolGroups: [...k.toolGroups], skills };
}

/** Vorlagen-ID zu einem Botnamen (deutsch oder englisch), für die einmalige Zuordnung bestehender Bots. */
const NAME_TO_KIT = {
  leitung: 'leitung', lead: 'leitung',
  recherche: 'recherche', research: 'recherche',
  texter: 'texter', writer: 'texter',
  faktencheck: 'faktencheck', 'fact-check': 'faktencheck', factcheck: 'faktencheck',
  coder: 'coder',
  planer: 'planer', planner: 'planer',
  'wochenrückblick': 'rueckblick', 'weekly recap': 'rueckblick',
  lernhelfer: 'lernen', tutor: 'lernen', 'study buddy': 'lernen',
};
export const kitIdForName = (name) => NAME_TO_KIT[String(name || '').trim().toLowerCase()] || null;
