import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuth } from '../server/auth.js';
import { startFakeLlm } from './fake-llm.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openbot-t-'));
const PORT = 20000 + Math.floor(Math.random() * 20000);
const B = `http://127.0.0.1:${PORT}`;
let srv, cookie = '', fake;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (p, o = {}) => {
  const r = await fetch(B + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: o.body ? JSON.stringify(o.body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})), headers: r.headers };
};

test.before(async () => {
  fs.mkdirSync(path.join(tmp, 'data'));
  await createAuth(path.join(tmp, 'data')).setPassword('test-passwort-123');
  fake = await startFakeLlm();
  fs.writeFileSync(path.join(tmp, 'data', 'provider.json'), JSON.stringify({ kind: 'openai', baseUrl: fake.url + '/v1', apiKey: '', models: { fast: 'fake-klein', balanced: 'fake-mittel', best: 'fake-gross' } }));
  srv = spawn('node', ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), OPENBOT_DATA: path.join(tmp, 'data'), OPENBOT_COMPUTER: path.join(tmp, 'computer') } });
  for (let i = 0; i < 50; i++) {
    try { await fetch(B + '/login.html'); break; } catch { await sleep(100); }
  }
  const r = await fetch(B + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test-passwort-123' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
test.after(() => { srv.kill(); fake.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('ohne Anmeldung kein Zugriff, interner Kanal nur lokal', async () => {
  const r = await fetch(B + '/api/state');
  assert.equal(r.status, 401);
  const i = await fetch(B + '/internal/tool', { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' }, body: '{}' });
  assert.equal(i.status, 403);
});

test('Gruppenchat: Erwähnungen verketten Bots, Hop-Deckel greift', async () => {
  const mk = async (b) => (await api('/api/bots', { method: 'POST', body: b })).data.id;
  const L = await mk({ name: 'Leitung', shape: 'circle', color: 'ink', job: 'x', primary: true });
  const R = await mk({ name: 'Recherche', shape: 'cloud', color: 'green', job: 'y' });
  const T = await mk({ name: 'Texter', shape: 'star', color: 'orange', job: 'z' });
  await sleep(2500);
  const g = (await api('/api/groups', { method: 'POST', body: { name: 'Wien', botIds: [L, R, T], leadId: L } })).data;
  await api(`/api/chats/${g.id}/messages`, { method: 'POST', body: { text: '@Leitung Steckbrief über Wien bitte' } });
  await sleep(16000);
  const msgs = (await api(`/api/chats/${g.id}/messages`)).data.messages;
  const names = msgs.filter((m) => m.kind === 'text' && m.role === 'bot').map((m) => m.botId);
  assert.ok(names.includes(R) && names.includes(T), 'Recherche und Texter haben geantwortet');
  assert.ok(msgs.some((m) => m.kind === 'system' && /Runde beendet/.test(m.text)), 'Hop-Deckel meldet sich');
});

test('Freigabe: Bash wartet auf Karte, Ablehnen wird respektiert', async () => {
  const b = (await api('/api/bots', { method: 'POST', body: { name: 'Coder', shape: 'hex', color: 'red', job: 'c' } })).data.id;
  await sleep(2500);
  const c = `c_${b}`;
  await api(`/api/chats/${c}/messages`, { method: 'POST', body: { text: 'approve-test' } });
  let ap;
  for (let i = 0; i < 30 && !ap; i++) {
    await sleep(300);
    ap = (await api(`/api/chats/${c}/messages`)).data.messages.find((m) => m.kind === 'approval' && m.status === 'pending');
  }
  assert.ok(ap, 'Freigabe-Karte erscheint');
  await api(`/api/chats/${c}/approve/${ap.id}`, { method: 'POST', body: { decision: 'deny' } });
  await sleep(1500);
  const last = (await api(`/api/chats/${c}/messages`)).data.messages.at(-1);
  assert.match(last.text, /lasse es/);
});

test('Fähigkeiten: Rollen-Set begrenzt Werkzeuge, Spezial-Funktionen und Apps; der Server lehnt Unerlaubtes ab', async () => {
  const nameOf = (r) => /Du bist „([^“]+)“/.exec(r.system)?.[1];
  const log = () => fake.requests.map((r) => ({ name: nameOf(r), tools: r.tools, sys: r.system }));
  const fc = (await api('/api/bots', { method: 'POST', body: { name: 'Prüfer', shape: 'heart', color: 'pink', job: 'prüft', kit: 'faktencheck' } })).data;
  assert.deepEqual(fc.tools, ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch']);
  assert.deepEqual(fc.toolGroups, []);
  assert.ok(fc.skills.length >= 3 && fc.skills.every((x) => x.id && x.name && x.instructions));
  const free = (await api('/api/bots', { method: 'POST', body: { name: 'Frei', shape: 'star', color: 'teal', job: 'alles' } })).data;
  assert.equal(free.tools, null);
  assert.equal(free.toolGroups, null);
  await sleep(2500);
  // Lauf des eingeschränkten Bots: nur seine Werkzeuge, kein make_page, Skills im Prompt
  await api(`/api/chats/c_${fc.id}/messages`, { method: 'POST', body: { text: 'page-test bitte' } });
  await sleep(3000);
  const mine = log().filter((x) => x.name === 'Prüfer').pop();
  const native = mine.tools.filter((t) => !t.startsWith('mcp__'));
  assert.deepEqual(native, ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch']);
  assert.ok(mine.tools.includes('mcp__openbot__handoff') && mine.tools.includes('mcp__openbot__remember'));
  assert.ok(!mine.tools.includes('mcp__openbot__make_page') && !mine.tools.includes('mcp__openbot__approve'));
  assert.ok(/Deine Skills/.test(mine.sys) && /zugeschnitten/.test(mine.sys));
  // Ruft der Bot make_page trotzdem auf, bekommt er keine Seite
  const msgs = (await api(`/api/chats/c_${fc.id}/messages`)).data.messages.filter((m) => m.role === 'bot' && m.kind === 'text');
  assert.match(msgs.pop().text, /Unbekanntes Werkzeug/);
  // Uneingeschränkter Bot: alle Werkzeuge, keine Skills
  await api(`/api/chats/c_${free.id}/messages`, { method: 'POST', body: { text: 'hallo' } });
  await sleep(3000);
  const all = log().filter((x) => x.name === 'Frei').pop();
  assert.ok(['Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Bash'].every((t) => all.tools.includes(t)));
  assert.ok(all.tools.includes('mcp__openbot__make_page'));
  assert.ok(!/Deine Skills/.test(all.sys));
  // Ändern über PATCH: ungültige Werte fliegen raus, Skills werden begrenzt
  const up = (await api(`/api/bots/${free.id}`, { method: 'PATCH', body: { tools: ['Read', 'Bash', 'Rm'], toolGroups: ['pages', 'nix'], skills: [{ name: 'Test', description: 'd', instructions: 'tu x' }, { name: '', instructions: 'leer' }] } })).data;
  assert.deepEqual(up.tools, ['Read', 'Bash']);
  assert.deepEqual(up.toolGroups, ['pages']);
  assert.equal(up.skills.length, 1);
  // Zurück auf „alles“
  const back = (await api(`/api/bots/${free.id}/kit`, { method: 'POST', body: { id: '' } })).data;
  assert.equal(back.tools, null);
  assert.equal(back.skills.length, 0);
  const kit = (await api(`/api/bots/${free.id}/kit`, { method: 'POST', body: { id: 'coder' } })).data;
  assert.ok(kit.tools.includes('Bash'));
  assert.equal((await api(`/api/bots/${free.id}/kit`, { method: 'POST', body: { id: 'gibtsnicht' } })).status, 404);
});

test('Empfohlene Apps: Liste, unbekannter Schlüssel wird abgelehnt (ohne etwas zu laden)', async () => {
  const l = await api('/api/apps/recommended');
  assert.equal(l.status, 200);
  assert.ok(l.data.length >= 6 && l.data.every((r) => r.command && r.botIds && r.installed === false));
  const bad = await api('/api/apps/recommended', { method: 'POST', body: { key: 'rm-rf' } });
  assert.equal(bad.status, 404);
});

test('Werkzeuge laufen wirklich: Write im Computer-Ordner braucht keine Freigabe und legt die Datei an', async () => {
  const b = (await api('/api/bots', { method: 'POST', body: { name: 'Schreiber', shape: 'pebble', color: 'blue', job: 's' } })).data.id;
  await sleep(2500);
  await api(`/api/chats/c_${b}/messages`, { method: 'POST', body: { text: 'tool-test notiz.txt' } });
  let f;
  for (let i = 0; i < 30 && !f; i++) {
    await sleep(300);
    const p = path.join(tmp, 'computer', 'notiz.txt');
    if (fs.existsSync(p)) f = fs.readFileSync(p, 'utf8');
  }
  assert.equal(f, 'Hallo aus dem Test');
  await sleep(1000);
  const msgs = (await api(`/api/chats/c_${b}/messages`)).data.messages;
  assert.ok(msgs.some((m) => m.kind === 'activity'), 'Aktivitätszeile');
  assert.match(msgs.filter((m) => m.kind === 'text').at(-1).text, /Ergebnis: Datei geschrieben/);
});

test('Modell-Anbieter: Schlüssel bleibt geheim, Eingaben werden geprüft, Anthropic-Format funktioniert', async () => {
  const v = (await api('/api/provider')).data;
  assert.equal(v.configured, true);
  assert.equal('apiKey' in v, false);
  assert.equal(v.hasKey, false);
  assert.equal((await api('/api/provider', { method: 'PUT', body: { baseUrl: 'ftp://x' } })).status, 400);
  assert.equal((await api('/api/provider', { method: 'PUT', body: { baseUrl: 'http://fremder-server.example.com/v1' } })).status, 400);
  const models = (await api('/api/provider/models')).data;
  assert.deepEqual(models.models, ['fake-gross', 'fake-klein']);
  assert.equal((await api('/api/provider/test', { method: 'POST', body: { slot: 'sonnet' } })).data.ok, true);
  // Auf das Anthropic-Format umstellen (der Fake kennt den Schlüssel „test-key“)
  const put = (await api('/api/provider', { method: 'PUT', body: { kind: 'anthropic', baseUrl: fake.url, apiKey: 'test-key' } })).data;
  assert.equal(put.hasKey, true);
  assert.equal('apiKey' in put, false);
  const b = (await api('/api/bots', { method: 'POST', body: { name: 'Anthro', shape: 'clover', color: 'orange', job: 'a' } })).data.id;
  await sleep(3000);
  await api(`/api/chats/c_${b}/messages`, { method: 'POST', body: { text: 'hallo anthropic' } });
  await sleep(3000);
  const last = (await api(`/api/chats/c_${b}/messages`)).data.messages.filter((m) => m.kind === 'text' && m.role === 'bot').at(-1);
  assert.match(last.text, /Fake-Antwort von Anthro/);
  const hit = fake.requests.filter((r) => r.url === '/v1/messages').pop();
  assert.equal(hit.auth, 'test-key');
  // Falscher Schlüssel: verständliche Fehlermeldung ohne den Schlüssel
  await api('/api/provider', { method: 'PUT', body: { apiKey: 'falsch-123456' } });
  const bad = (await api('/api/provider/test', { method: 'POST', body: {} })).data;
  assert.equal(bad.ok, false);
  assert.match(bad.error, /401/);
  assert.ok(!bad.error.includes('falsch-123456'));
  await api('/api/provider', { method: 'PUT', body: { kind: 'openai', baseUrl: fake.url + '/v1', clearKey: true } });
});

test('Team ist ein Chat: neue Mitglieder erscheinen nur darin, Einzelchats sind schreibgeschützt', async () => {
  const g = (await api('/api/teams/from-template', { method: 'POST', body: { id: 'bauen' } })).data;
  assert.equal(g.isTeam, true);
  assert.equal(g.botIds.length, 3);
  const state = (await api('/api/state')).data;
  const mine = state.chats.filter((c) => c.type === 'bot' && g.botIds.includes(c.botId));
  assert.equal(mine.length, 3);
  // Neu angelegte Mitglieder gehören zum Team; schon vorhandene Bots bleiben eigenständig
  const members = mine.filter((c) => c.teamId === g.id);
  assert.ok(members.length >= 1);
  const botTeam = state.bots.filter((b) => g.botIds.includes(b.id) && b.team === g.id).map((b) => b.id).sort();
  assert.deepEqual(members.map((c) => c.botId).sort(), botTeam);
  const r = await api(`/api/chats/${members[0].id}/messages`, { method: 'POST', body: { text: 'hallo einzeln' } });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /arbeitet im Team/);
  // im Team selbst darf man schreiben
  assert.equal((await api(`/api/chats/${g.id}/messages`, { method: 'POST', body: { text: 'hallo Team' } })).status, 201);
  // normale Gruppen bleiben normal
  const plain = (await api('/api/groups', { method: 'POST', body: { name: 'Normal', botIds: g.botIds.slice(0, 2), leadId: g.botIds[0] } })).data;
  assert.equal(plain.isTeam, false);
  await sleep(6000); // laufende Bot-Züge fertig werden lassen, bevor aufgeräumt wird
});

test('Routine ohne Neuigkeit bleibt still: keine Nachricht, keine Startzeile; mit Neuigkeit erscheint beides', async () => {
  const b = (await api('/api/bots', { method: 'POST', body: { name: 'Postwächter', shape: 'circle', color: 'blue', job: 'prüft Post' } })).data.id;
  await sleep(2500);
  const chat = `c_${b}`;
  const count = async () => (await api(`/api/chats/${chat}/messages`)).data.messages.filter((m) => m.role !== 'user').length;
  const base = await count();
  const quiet = (await api('/api/routines', { method: 'POST', body: { botId: b, name: 'Post prüfen', instruction: 'ruhig-test: prüfe die Post', schedule: { kind: 'interval', every_minutes: 5 } } })).data;
  await api(`/api/routines/${quiet.id}/test`, { method: 'POST' });
  await sleep(5000);
  const msgs = (await api(`/api/chats/${chat}/messages`)).data.messages;
  assert.ok(!msgs.some((m) => /Routine „Post prüfen“/.test(m.text || '')), 'Startzeile entfernt');
  assert.ok(!msgs.some((m) => /\[ruhig\]/.test(m.text || '')));
  assert.equal(await count(), base);
  const loud = (await api('/api/routines', { method: 'POST', body: { botId: b, name: 'Bericht', instruction: 'schreib einen Bericht', schedule: { kind: 'interval', every_minutes: 5 } } })).data;
  await api(`/api/routines/${loud.id}/test`, { method: 'POST' });
  await sleep(5000);
  const after = (await api(`/api/chats/${chat}/messages`)).data.messages;
  assert.ok(after.some((m) => /Routine „Bericht“/.test(m.text || '')));
  assert.ok(after.some((m) => m.role === 'bot' && /Fake-Antwort/.test(m.text || '')));
});

test('Gruppe: sofort eine Statusmeldung, abschaltbar', async () => {
  const mk = async (name) => (await api('/api/bots', { method: 'POST', body: { name, shape: 'cloud', color: 'green', job: 'testet ' + name } })).data.id;
  const a = await mk('Ackeins'), b = await mk('Ackzwei');
  await sleep(2500);
  const g = (await api('/api/groups', { method: 'POST', body: { name: 'Ackgruppe', botIds: [a, b], leadId: a } })).data;
  await api(`/api/chats/${g.id}/messages`, { method: 'POST', body: { text: '@Ackeins bitte etwas Kurzes' } });
  await sleep(2500);
  const sys = (await api(`/api/chats/${g.id}/messages`)).data.messages.filter((m) => m.kind === 'system');
  assert.ok(sys.some((m) => /Fake-Antwort/.test(m.text)), 'Statusmeldung vom schnellen Modell');
  await api('/api/settings', { method: 'PATCH', body: { groupAck: false } });
  const before = (await api(`/api/chats/${g.id}/messages`)).data.messages.filter((m) => m.kind === 'system').length;
  await api(`/api/chats/${g.id}/messages`, { method: 'POST', body: { text: '@Ackzwei und noch etwas' } });
  await sleep(3500);
  const after = (await api(`/api/chats/${g.id}/messages`)).data.messages.filter((m) => m.kind === 'system').length;
  assert.equal(after, before, 'abgeschaltet: keine weitere Statusmeldung');
  await api('/api/settings', { method: 'PATCH', body: { groupAck: true } });
});

test('Neue Nachricht während das Team arbeitet: Arbeit läuft weiter, Sprecher antwortet, Bot meldet sich', async () => {
  const bots = (await api('/api/state')).data.bots;
  const id = (n) => bots.find((b) => b.name === n).id;
  const L = id('Leitung'), R = id('Recherche'), T = id('Texter');
  const g = (await api('/api/groups', { method: 'POST', body: { name: 'Busy', botIds: [L, R, T], leadId: L } })).data;
  await api(`/api/chats/${g.id}/messages`, { method: 'POST', body: { text: '@Leitung Steckbrief über Wien bitte' } });
  let seen = false;
  for (let i = 0; i < 60 && !seen; i++) {
    await sleep(200);
    const c = (await api('/api/state')).data.chats.find((x) => x.id === g.id);
    seen = c.working.includes(R) && !c.working.includes(L);
  }
  assert.ok(seen, 'Recherche arbeitet (Übergabe)');
  await api(`/api/chats/${g.id}/messages`, { method: 'POST', body: { text: '@Leitung wie ist der Stand?' } });
  await sleep(14000);
  const msgs = (await api(`/api/chats/${g.id}/messages`)).data.messages;
  const texts = msgs.filter((m) => m.kind === 'text' && m.role === 'bot' && !m.speaker);
  assert.ok(texts.some((m) => m.botId === R && /Fakten/.test(m.text)), 'Recherche wurde nicht abgebrochen');
  assert.ok(texts.some((m) => m.botId === T && /Steckbrief/.test(m.text)), 'die offene Übergabe an Texter lief weiter');
  const sp = msgs.filter((m) => m.speaker);
  assert.equal(sp.length, 1, 'genau eine Sprecher-Antwort');
  assert.equal(sp[0].botId, L, 'die Leitung spricht');
  assert.ok(!/@/.test(sp[0].text));
  assert.ok(msgs.some((m) => m.kind === 'system' && /ist jetzt dran|is up now/.test(m.text)), 'der wartende Bot meldet sich, wenn er dran ist');
});

test('Anbieter-Fehler (Limit, Guthaben, Schlüssel) erscheinen als verständlicher Satz, der Code nur eingeklappt', async () => {
  const b = (await api('/api/bots', { method: 'POST', body: { name: 'Fehlertest', shape: 'cloud', color: 'blue', job: '' } })).data.id;
  const c = `c_${b}`;
  for (const [trigger, expect] of [['limit-test', /^Limit erreicht/], ['credits-test', /Guthaben/], ['key-test', /API-Schlüssel/]]) {
    await api(`/api/chats/${c}/messages`, { method: 'POST', body: { text: trigger } });
    let err;
    for (let i = 0; i < 40 && !err; i++) {
      await sleep(250);
      err = (await api(`/api/chats/${c}/messages`)).data.messages.filter((m) => m.kind === 'error').at(-1);
      if (err && !expect.test(err.error)) err = null;
    }
    assert.ok(err, `${trigger}: Fehlerkarte erscheint`);
    assert.ok(!/\b(429|402|401)\b/.test(err.error), 'kein Statuscode im Satz');
    assert.match(err.detail, /\b(429|402|401)\b/, 'Details enthalten die rohe Meldung');
  }
});

test('Die Anmeldeseite lädt alle ihre Skripte ohne Anmeldung (sonst wäre sie tot)', async () => {
  const seen = new Set();
  const todo = ['/login.js'];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const r = await fetch(B + f);
    assert.equal(r.status, 200, `${f} ist ohne Anmeldung erreichbar`);
    for (const m of (await r.text()).matchAll(/from '\.\/([\w.-]+\.js)'|import '\.\/([\w.-]+\.js)'/g)) todo.push('/' + (m[1] || m[2]));
  }
});

test('Einführung: merkt sich die Antworten, legt gewählte Bots an, startet die Leitung und erscheint nur einmal', async () => {
  const before = (await api('/api/state')).data;
  assert.equal(before.introDone, false);
  const r = await api('/api/intro', { method: 'POST', body: { name: 'Mia', about: 'Ich studiere Medizin.', uses: ['planning', 'unbekannt'], roles: ['student', 'quatsch'], likes: ['music'], tone: { address: 'sie', style: 'formal', length: 'long' } } });
  assert.equal(r.status, 200);
  assert.ok(r.data.chatId, 'Chat der Leitung');
  const st = (await api('/api/state')).data;
  assert.equal(st.introDone, true);
  assert.ok(st.aboutCount >= 7, 'Name, Über mich, Nutzung, Alltag, Interessen und drei Tonangaben sind gemerkt');
  assert.ok(st.bots.some((b) => /^Plan/.test(b.name)), 'gewählter Bereich hat seinen Bot');
  assert.ok(!st.bots.some((b) => /unbekannt/i.test(b.name)), 'unbekannte Auswahl wird ignoriert');
  const again = await api('/api/intro', { method: 'POST', body: { name: 'Zweitversuch' } });
  assert.equal(again.data.already, true);
  assert.equal((await api('/api/state')).data.aboutCount, st.aboutCount, 'zweiter Aufruf ändert nichts');
});

test('Einführung: gewählte Gruppenchats werden angelegt, abgewählte nicht, Wiederholen legt nichts doppelt an', async () => {
  const plan = (await api('/api/intro/plan', { method: 'POST', body: { uses: ['research', 'writing'] } })).data;
  assert.equal(plan.groups[0].id, 'kampagne');
  const groupsBefore = (await api('/api/state')).data.chats.filter((c) => c.type === 'group').length;
  await api('/api/intro', { method: 'POST', body: { again: true, uses: ['research', 'writing'], groups: [] } });
  assert.equal((await api('/api/state')).data.chats.filter((c) => c.type === 'group').length, groupsBefore, 'abgewählt: keine Gruppe');
  await api('/api/intro', { method: 'POST', body: { again: true, uses: ['research', 'writing'], groups: ['kampagne'] } });
  const g1 = (await api('/api/state')).data.chats.filter((c) => c.type === 'group');
  assert.equal(g1.length, groupsBefore + 1, 'gewählt: eine Gruppe');
  await api('/api/intro', { method: 'POST', body: { again: true, uses: ['research', 'writing'], groups: ['kampagne'] } });
  assert.equal((await api('/api/state')).data.chats.filter((c) => c.type === 'group').length, g1.length, 'Wiederholen: nicht doppelt');
});

test('Liken: Bot und Gruppe lassen sich liken und wieder entliken, die Chat-Liste zeigt es', async () => {
  const st = (await api('/api/state')).data;
  const bot = st.chats.find((c) => c.type === 'bot');
  assert.ok(bot, 'es gibt einen Bot-Chat');
  assert.equal(!!bot.liked, false);
  const r = await api(`/api/bots/${bot.botId}`, { method: 'PATCH', body: { liked: true } });
  assert.equal(r.status, 200);
  assert.equal((await api('/api/state')).data.chats.find((c) => c.id === bot.id).liked, true);
  await api(`/api/bots/${bot.botId}`, { method: 'PATCH', body: { liked: false } });
  assert.equal((await api('/api/state')).data.chats.find((c) => c.id === bot.id).liked, false);
  const bad = await api(`/api/bots/${bot.botId}`, { method: 'PATCH', body: { liked: 'ja' } });
  assert.equal((await api('/api/state')).data.chats.find((c) => c.id === bot.id).liked, false, 'kein Boolean: ignoriert');
  assert.ok(bad.status < 500);
});
