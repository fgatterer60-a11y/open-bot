// Fähigkeiten pro Bot: welche Werkzeuge er hat, welche Spezial-Funktionen, welche Apps und welche Skills.
// Alle Felder sind optional. Fehlt ein Feld, verhält sich der Bot wie früher (alles erlaubt).
//
//   bot.tools      Liste der eingebauten Werkzeuge (Read, Write, Edit, Glob, Grep, WebSearch, WebFetch, Bash)
//   bot.toolGroups Spezial-Funktionen über den Kern hinaus: pages, routines, skills, bots
//   bot.appsOff    Apps (IDs), die dieser Bot NICHT nutzen darf; später hinzugefügte Apps sind für ihn an
//   bot.skills     feste Arbeitsweisen { id, name, description, instructions }, stehen im Prompt des Bots

export const BUILTIN_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Bash'];
// Ohne diese Werkzeuge laufen weder der CLI-Lauf (approve) noch Gruppenarbeit (handoff, list_bots, remember).
export const CORE_TOOLS = ['approve', 'remember', 'forget', 'handoff', 'list_bots', 'notify', 'ask_choices', 'share_file'];
export const TOOL_GROUPS = {
  pages: ['make_page'],
  routines: ['create_routine', 'suggest_routine', 'list_routines', 'update_routine'],
  skills: ['save_skill'],
  bots: ['create_bot'],
};
export const LIMITS = { skills: 12, name: 40, description: 160, instructions: 1200 };

const clip = (s, n) => String(s ?? '').trim().slice(0, n);

/** Erlaubte eingebaute Werkzeuge des Bots (ohne Angabe: alle). */
export const toolsOf = (b) => (Array.isArray(b?.tools) ? BUILTIN_TOOLS.filter((t) => b.tools.includes(t)) : BUILTIN_TOOLS);

/** Erlaubte Open-Bot-Werkzeuge (Namen) oder null = alle. */
export function toolsAllowed(b) {
  if (!Array.isArray(b?.toolGroups)) return null;
  return [...CORE_TOOLS, ...b.toolGroups.flatMap((g) => TOOL_GROUPS[g] || [])];
}

export function cleanSkills(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    const name = clip(s?.name, LIMITS.name);
    const instructions = clip(s?.instructions, LIMITS.instructions);
    if (!name || !instructions) continue;
    out.push({
      id: /^[\w-]{3,24}$/.test(s.id || '') ? s.id : Math.random().toString(36).slice(2, 10),
      name,
      description: clip(s.description, LIMITS.description),
      instructions,
    });
    if (out.length >= LIMITS.skills) break;
  }
  return out;
}

/** Prüft die Fähigkeiten-Felder einer Anfrage und gibt nur gültige Felder zurück. appIds = vorhandene App-IDs. */
export function cleanAbilities(d, appIds = []) {
  const out = {};
  if (Array.isArray(d.tools)) out.tools = BUILTIN_TOOLS.filter((t) => d.tools.includes(t));
  else if (d.tools === null) out.tools = null;
  if (Array.isArray(d.toolGroups)) out.toolGroups = Object.keys(TOOL_GROUPS).filter((g) => d.toolGroups.includes(g));
  else if (d.toolGroups === null) out.toolGroups = null;
  if (Array.isArray(d.appsOff)) out.appsOff = d.appsOff.filter((a) => appIds.includes(a));
  if (Array.isArray(d.skills)) out.skills = cleanSkills(d.skills);
  return out;
}

/** Wendet gültige Fähigkeiten auf einen Bot an (null = zurück auf „alles“). */
export function applyAbilities(b, a) {
  for (const k of ['tools', 'toolGroups']) {
    if (a[k] === undefined) continue;
    if (a[k] === null) delete b[k];
    else b[k] = a[k];
  }
  if (a.appsOff !== undefined) {
    if (a.appsOff.length) b.appsOff = a.appsOff;
    else delete b.appsOff;
  }
  if (a.skills !== undefined) {
    if (a.skills.length) b.skills = a.skills;
    else delete b.skills;
  }
}

const TOOL_GROUP_LABEL = { pages: 'Seiten (make_page)', routines: 'Routinen anlegen', skills: 'Skills speichern (save_skill)', bots: 'Bots anlegen (create_bot)' };
const TOOL_LABEL = {
  Read: 'Dateien lesen',
  Write: 'Dateien anlegen',
  Edit: 'Dateien ändern',
  Glob: 'Dateien suchen',
  Grep: 'Inhalte durchsuchen',
  WebSearch: 'Websuche',
  WebFetch: 'Webseiten lesen',
  Bash: 'Terminal',
};

/** Kurzbeschreibung für Teilnehmerlisten und list_bots, damit die Leitung nach Fähigkeit verteilt. */
export function capTag(b) {
  const parts = [];
  if (Array.isArray(b?.tools)) {
    const t = toolsOf(b);
    if (t.includes('WebSearch') || t.includes('WebFetch')) parts.push('Web');
    if (t.includes('Write') || t.includes('Edit')) parts.push('schreibt Dateien');
    else if (t.some((x) => ['Read', 'Glob', 'Grep'].includes(x))) parts.push('liest nur Dateien');
    else parts.push('keine Dateien');
    if (t.includes('Bash')) parts.push('Terminal');
  }
  const sk = (b?.skills || []).map((s) => s.name);
  if (sk.length) parts.push('Skills: ' + sk.join(', '));
  return parts.join(' · ');
}

/** Prompt-Baustein: Werkzeuge und Skills des Bots. Leer, wenn er weder eingeschränkt ist noch Skills hat. */
export function abilitiesPrompt(b) {
  const lines = [];
  if (Array.isArray(b?.tools) || Array.isArray(b?.toolGroups)) {
    const has = toolsOf(b);
    const missing = BUILTIN_TOOLS.filter((t) => !has.includes(t));
    let s = `Deine Werkzeuge sind auf dein Fachgebiet zugeschnitten. Du kannst: ${has.map((t) => TOOL_LABEL[t]).join(', ') || 'keine Dateien oder Web-Werkzeuge nutzen'}.`;
    if (missing.length) s += ` Nicht verfügbar: ${missing.map((t) => TOOL_LABEL[t]).join(', ')}.`;
    if (Array.isArray(b.toolGroups)) {
      const off = Object.keys(TOOL_GROUPS).filter((g) => !b.toolGroups.includes(g));
      if (off.length) s += ` Auch nicht verfügbar: ${off.map((g) => TOOL_GROUP_LABEL[g]).join(', ')}.`;
    }
    s += ' Fehlt dir etwas für die Aufgabe, gib sie per handoff an den Bot weiter, der es kann (list_bots zeigt, wer was kann), statt es zu umgehen.';
    lines.push(s);
  }
  if (b?.skills?.length) {
    lines.push(
      'Deine Skills (feste Arbeitsweisen deines Fachgebiets; wende sie an, wenn die Aufgabe passt, und nenne den Skill nicht ungefragt):\n' +
        b.skills.map((s) => `- ${s.name}${s.description ? ` – ${s.description}` : ''}\n  ${s.instructions.replace(/\n+/g, '\n  ')}`).join('\n'),
    );
  }
  return lines.join('\n\n');
}
