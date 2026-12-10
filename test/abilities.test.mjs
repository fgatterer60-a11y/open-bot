import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILTIN_TOOLS, CORE_TOOLS, TOOL_GROUPS, LIMITS, toolsOf, toolsAllowed, cleanAbilities, cleanSkills, capTag, abilitiesPrompt } from '../server/abilities.js';
import { KITS, kitFor, kitIdForName } from '../server/kits.js';
import { templates } from '../server/templates.js';
import { RECOMMENDED, recommendedView } from '../server/recommended.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('ohne Felder bleibt alles erlaubt', () => {
  assert.deepEqual(toolsOf({}), BUILTIN_TOOLS);
  assert.equal(toolsAllowed({}), null);
  assert.equal(capTag({}), '');
  assert.equal(abilitiesPrompt({}), '');
});

test('Kern-Werkzeuge enthält approve, handoff, list_bots, remember; Gruppen kommen dazu', () => {
  const a = toolsAllowed({ toolGroups: [] });
  for (const t of ['approve', 'handoff', 'list_bots', 'remember']) assert.ok(a.includes(t), t);
  assert.ok(!a.includes('make_page') && !a.includes('create_bot'));
  assert.ok(toolsAllowed({ toolGroups: ['pages'] }).includes('make_page'));
});

test('alle Open-Bot-Werkzeuge im MCP-Server sind Kern oder Gruppe (keins ist versehentlich ausgesperrt)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/openbot-mcp.js'), 'utf8');
  const names = [...src.matchAll(/^\s{2}(?:\{ )?(?:\s{2})?name: '([a-z_]+)'/gm)].map((m) => m[1]);
  const known = new Set([...CORE_TOOLS, ...Object.values(TOOL_GROUPS).flat()]);
  assert.ok(names.length >= 15);
  for (const n of names) assert.ok(known.has(n), `Werkzeug ${n} fehlt in abilities.js`);
});

test('cleanAbilities wirft Ungültiges raus und begrenzt Skills', () => {
  const c = cleanAbilities({ tools: ['Read', 'Foo'], toolGroups: ['bots', 'x'], appsOff: ['a1', 'zz'], skills: Array.from({ length: 30 }, (_, i) => ({ name: 'S' + i, instructions: 'x'.repeat(5000) })) }, ['a1']);
  assert.deepEqual(c.tools, ['Read']);
  assert.deepEqual(c.toolGroups, ['bots']);
  assert.deepEqual(c.appsOff, ['a1']);
  assert.equal(c.skills.length, LIMITS.skills);
  assert.equal(c.skills[0].instructions.length, LIMITS.instructions);
  assert.deepEqual(cleanSkills([{ name: '', instructions: 'a' }, { name: 'a', instructions: '' }]), []);
});

test('jede Bot-Vorlage hat ein Rollen-Set auf Deutsch und Englisch, und die Sets unterscheiden sich', () => {
  for (const lang of ['de', 'en']) {
    const bots = templates(lang).bots;
    assert.equal(bots.length, Object.keys(KITS).length);
    for (const b of bots) {
      assert.ok(b.tools.every((t) => BUILTIN_TOOLS.includes(t)), b.id);
      assert.ok(b.skills.length >= 3, b.id);
      for (const s of b.skills) assert.ok(s.name && s.description.length <= LIMITS.description && s.instructions.length <= LIMITS.instructions, `${b.id}/${s.name}`);
    }
  }
  const sig = Object.keys(KITS).map((id) => KITS[id].tools.join());
  assert.ok(new Set(sig).size >= 5, 'Werkzeugsätze sollten sich unterscheiden');
  // Fachlich: Prüfer schreibt nicht, Coder hat das Terminal, nur die Leitung legt Bots an
  assert.ok(!KITS.faktencheck.tools.includes('Write') && !KITS.texter.tools.includes('Bash') && KITS.coder.tools.includes('Bash'));
  assert.deepEqual(Object.keys(KITS).filter((k) => KITS[k].toolGroups.includes('bots')), ['leitung']);
  // Teams tragen die Kit-ID, damit ihre Bots beim Anlegen das Set bekommen
  for (const t of templates('de').teams) for (const m of t.bots) assert.ok(KITS[m.kit], m.name);
});

test('Prompt nennt Werkzeuge, Lücken und Skills; capTag fürs Routing', () => {
  const b = { name: 'X', ...kitFor('faktencheck', 'de') };
  const p = abilitiesPrompt(b);
  assert.match(p, /Nicht verfügbar: .*Terminal/);
  assert.match(p, /handoff/);
  assert.match(p, /Deine Skills/);
  assert.match(p, /Blocker-Liste/);
  assert.match(capTag(b), /Web · liest nur Dateien · Skills: /);
  assert.match(capTag({ ...b, tools: ['Read', 'Write', 'Bash'] }), /schreibt Dateien · Terminal/);
});

test('Namen bestehender Bots (deutsch und englisch) finden ihr Rollen-Set', () => {
  assert.equal(kitIdForName('Leitung'), 'leitung');
  assert.equal(kitIdForName('Research'), 'recherche');
  assert.equal(kitIdForName('fact-check'), 'faktencheck');
  assert.equal(kitIdForName('Wochenrückblick'), 'rueckblick');
  assert.equal(kitIdForName('Meine Oma'), null);
});

test('Empfehlungen: feste, versionierte Befehle; jede Rolle ist ein echtes Rollen-Set; jedes Set bekommt etwas', () => {
  const keys = new Set();
  for (const r of RECOMMENDED) {
    assert.ok(!keys.has(r.key), 'doppelt: ' + r.key);
    keys.add(r.key);
    assert.ok(['npx', 'uvx'].includes(r.command));
    // Version steht fest im Paketnamen (kein "latest"): …@1.2.3 oder …@2026.12.5
    assert.ok(r.args.some((a) => /(@|==)\d+\.\d+\.\d+$/.test(a)), r.key);
    assert.ok(!r.args.some((a) => /latest/.test(a)));
    assert.ok(r.roles.length && r.roles.every((x) => KITS[x]), r.key);
    assert.ok(r.de && r.en && /^https:\/\/github\.com\//.test(r.source));
  }
  for (const id of Object.keys(KITS).filter((k) => k !== 'texter' && k !== 'rueckblick')) assert.ok(RECOMMENDED.some((r) => r.roles.includes(id)), id);
});

test('Empfehlungen: Ziel-Bots nach Rollen-Set, englischer Name wird erkannt', () => {
  const db = { apps: {}, bots: { a: { id: 'a', name: 'Coder' }, b: { id: 'b', name: 'Research' }, c: { id: 'c', name: 'Meine Oma', kit: 'planer' } } };
  const v = Object.fromEntries(recommendedView(db, 'en', kitIdForName).map((r) => [r.key, r]));
  assert.deepEqual(v.context7.botIds, ['a']);
  assert.deepEqual(v.playwright.botIds.sort(), ['a', 'b']);
  assert.deepEqual(v.openmeteo.botIds, ['c']);
  assert.equal(v.fetch.installed, false);
});
