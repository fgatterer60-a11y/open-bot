// Einführung: aus der Auswahl („wofür willst du Open Bot nutzen?“) einen Vorschlag für Einzelchats und Gruppenchats ableiten.
export const INTRO_USES = {
  research: ['recherche', 'faktencheck'],
  writing: ['texter'],
  coding: ['coder'],
  planning: ['planer'],
  learning: ['lernen'],
  review: ['rueckblick'],
};

/**
 * @param {string[]} uses   Auswahl aus INTRO_USES
 * @param {{bots: any[], teams: any[]}} tpls  Vorlagen in der Sprache des Nutzers (templates.js)
 * @param {string} lang
 * @returns {{bots: {id,name,label}[], groups: {id,name,blurb,members: string[], botIds: string[]}[]}}
 */
export function introPlan(uses, tpls, lang = 'de') {
  const picked = [...new Set((uses || []).filter((u) => INTRO_USES[u]))];
  const single = ['leitung', ...picked.flatMap((u) => INTRO_USES[u])];
  const has = (u) => picked.includes(u);
  const groups = [];
  const team = (id) => {
    const t = tpls.teams.find((x) => x.id === id);
    if (!t) return;
    groups.push({ id, name: t.name, blurb: t.blurb, botIds: t.bots.map((m) => m.kit) });
  };
  if (has('research') && has('writing')) team('kampagne');
  if (has('coding') && has('planning')) team('bauen');
  if (!groups.length) {
    const chosen = [...new Set(single.filter((id) => id !== 'leitung'))].slice(0, 4);
    if (chosen.length >= 2) {
      groups.push({ id: 'custom', name: lang === 'en' ? 'My team' : 'Mein Team', blurb: lang === 'en' ? 'Everyone you picked in one chat, the Lead coordinates.' : 'Alle, die du gewählt hast, in einem Chat – die Leitung koordiniert.', botIds: ['leitung', ...chosen] });
    }
  }
  // Mitglieder einer Gruppe bekommen auch ihren Einzelchat
  const ids = [...new Set([...single, ...groups.flatMap((g) => g.botIds)])];
  const info = (id) => tpls.bots.find((b) => b.id === id);
  const bots = ids.map(info).filter(Boolean).map((b) => ({ id: b.id, name: b.name, label: b.label }));
  for (const g of groups) g.members = g.botIds.map((id) => info(id)?.name).filter(Boolean);
  return { bots, groups };
}
