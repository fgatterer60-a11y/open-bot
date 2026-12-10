import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runNative, htmlToText } from '../server/tools-native.js';
import { trimHistory } from '../server/runner.js';
import { parseArgs } from '../server/llm.js';
import { createProvider } from '../server/provider.js';
import { connectMcp } from '../server/mcp-client.js';

const FAKE_MCP = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-mcp.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'open-t-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const run = (name, input) => runNative(name, input, { cwd: tmp });

test('Dateiwerkzeuge: schreiben, lesen mit Zeilennummern, ändern, suchen', async () => {
  assert.match((await run('Write', { file_path: 'a/b.md', content: 'eins\nzwei\ndrei zwei\n' })).content, /Datei geschrieben/);
  const read = await run('Read', { file_path: 'a/b.md', offset: 2, limit: 1 });
  assert.match(read.content, /\s2\tzwei/);
  assert.ok(!read.content.includes('eins'));
  // Edit: mehrdeutig wird abgelehnt, mit replace_all geht es
  const amb = await run('Edit', { file_path: 'a/b.md', old_string: 'zwei', new_string: 'X' });
  assert.equal(amb.isError, true);
  assert.match(amb.content, /2-mal/);
  assert.match((await run('Edit', { file_path: 'a/b.md', old_string: 'zwei', new_string: 'X', replace_all: true })).content, /2 Stellen/);
  assert.equal(fs.readFileSync(path.join(tmp, 'a/b.md'), 'utf8'), 'eins\nX\ndrei X\n');
  await run('Write', { file_path: 'c.txt', content: 'x' });
  const glob = await run('Glob', { pattern: '**/*.md' });
  assert.ok(glob.content.endsWith(path.join('a', 'b.md')) && !glob.content.includes('c.txt'));
  const g2 = await run('Glob', { pattern: '*.{txt,md}' });
  assert.ok(g2.content.includes('c.txt') && !g2.content.includes('b.md'));
  assert.match((await run('Grep', { pattern: 'drei', output_mode: 'content' })).content, /b\.md:3:drei X/);
  assert.match((await run('Grep', { pattern: 'DREI', '-i': true })).content, /b\.md/);
  assert.equal((await run('Grep', { pattern: '(' })).isError, true);
  assert.equal((await run('Read', { file_path: 'gibts-nicht.txt' })).isError, true);
});

test('Terminal: Ausgabe, Fehlercode, Zeitlimit; Geheimnisse der App sind nicht in der Umgebung', async () => {
  process.env.OPEN_API_KEY = 'geheim-abc';
  process.env.OPENBOT_RUN_TOKEN = 'tok';
  const ok = await run('Bash', { command: 'echo hallo; pwd' });
  assert.match(ok.content, /hallo/);
  assert.ok(ok.content.includes(fs.realpathSync(tmp)));
  const env = await run('Bash', { command: 'env' });
  assert.ok(!/geheim-abc|OPENBOT_RUN_TOKEN/.test(env.content));
  const bad = await run('Bash', { command: 'exit 3' });
  assert.equal(bad.isError, true);
  assert.match(bad.content, /Code 3/);
  const slow = await run('Bash', { command: 'sleep 5', timeout: 1000 });
  assert.match(slow.content, /Zeitlimit/);
});

test('WebFetch: Adressen im eigenen Rechner und Netz sind gesperrt, Schemas werden geprüft', async () => {
  for (const u of ['http://127.0.0.1:8080/', 'http://localhost/', 'http://[::1]/', 'http://192.168.1.5/', 'http://10.0.0.1/', 'http://169.254.169.254/latest/meta-data/', 'http://drucker.local/']) {
    const r = await run('WebFetch', { url: u });
    assert.equal(r.isError, true, u);
    assert.match(r.content, /gesperrt/, u);
  }
  assert.equal((await run('WebFetch', { url: 'file:///etc/passwd' })).isError, true);
});

test('htmlToText: Skripte raus, Links bleiben lesbar', () => {
  const t = htmlToText('<html><head><title>x</title></head><body><script>boese()</script><h1>Titel</h1><p>Ein <a href="https://a.example/x">Link</a> &amp; mehr</p><ul><li>eins</li><li>zwei</li></ul></body></html>');
  assert.ok(!t.includes('boese'));
  assert.match(t, /Titel\nEin Link \(https:\/\/a\.example\/x\) & mehr/);
  assert.match(t, /- eins\n- zwei/);
});

test('Verlauf: wird gekürzt, beginnt immer mit einer Nutzer-Nachricht, Werkzeug-Paare bleiben heil', () => {
  const big = 'x'.repeat(5000);
  const h = [];
  for (let i = 0; i < 20; i++) {
    h.push({ role: 'user', content: 'frage ' + i });
    h.push({ role: 'assistant', content: '', tool_calls: [{ id: 'c' + i, type: 'function', function: { name: 'Read', arguments: '{}' } }] });
    h.push({ role: 'tool', tool_call_id: 'c' + i, content: big });
    h.push({ role: 'assistant', content: 'antwort ' + i });
  }
  // Erst werden alte Werkzeug-Ergebnisse gekürzt (20 000 Zeichen reichen dann), bei weniger fallen ganze Runden weg.
  const shrunk = trimHistory(h, 20000);
  assert.equal(shrunk.length, h.length);
  assert.ok(shrunk[2].content.length < 400 && shrunk.at(-2).content.length === 5000);
  const t = trimHistory(h, 3000);
  assert.equal(t[0].role, 'user');
  assert.ok(t.length < h.length);
  assert.equal(t.at(-1).content, 'antwort 19');
  // jeder tool-Eintrag hat seinen assistant-Aufruf direkt davor
  t.forEach((m, i) => m.role === 'tool' && assert.ok(t.slice(0, i).some((x) => x.tool_calls?.some((c) => c.id === m.tool_call_id))));
  assert.deepEqual(trimHistory([{ role: 'user', content: 'a' }], 100), [{ role: 'user', content: 'a' }]);
});

test('Argumente der Modelle: kaputtes JSON wird erkannt, leer ist ein leeres Objekt', () => {
  assert.deepEqual(parseArgs(''), { ok: true, value: {} });
  assert.deepEqual(parseArgs('{"a":1}'), { ok: true, value: { a: 1 } });
  assert.equal(parseArgs('{"a":').ok, false);
  assert.equal(parseArgs('[1,2]').ok, false);
});

test('Anbieter-Einstellung: Schlüssel nie in der Ansicht, Adressen und Grenzen werden geprüft, Modell-Plätze weichen aus', () => {
  const p = createProvider(path.join(tmp, 'prov'));
  assert.equal(p.configured(), false);
  p.update({ kind: 'anthropic', baseUrl: 'https://api.anthropic.com/', apiKey: ' sk-geheim ', models: { balanced: 'm1' }, contextChars: 5, maxSteps: 500 });
  const v = p.view();
  assert.equal(v.baseUrl, 'https://api.anthropic.com');
  assert.equal(v.hasKey, true);
  assert.ok(!JSON.stringify(v).includes('sk-geheim'));
  assert.equal(v.contextChars, 8000);
  assert.equal(v.maxSteps, 80);
  assert.equal(p.modelFor('haiku'), 'm1');
  assert.equal(p.modelFor('opus'), 'm1');
  p.update({ models: { fast: 'klein' } });
  assert.equal(p.modelFor('haiku'), 'klein');
  assert.throws(() => p.update({ baseUrl: 'http://example.com/v1' }), /lokal/);
  p.update({ baseUrl: 'http://127.0.0.1:11434/v1' });
  p.update({ baseUrl: 'http://192.168.1.20:1234/v1' });
  // gespeichert, nur für den Besitzer lesbar
  const f = path.join(tmp, 'prov', 'provider.json');
  assert.equal(fs.statSync(f).mode & 0o077, 0);
  assert.equal(createProvider(path.join(tmp, 'prov')).get().apiKey, 'sk-geheim');
  p.update({ clearKey: true });
  assert.equal(p.view().hasKey, false);
});

test('MCP-Client verbindet einen stdio-Server und liest die Tools', async () => {
  const c = await connectMcp('t', { command: process.execPath, args: [FAKE_MCP, 'ok'] }, 10000);
  assert.deepEqual(c.tools.map((t) => t.name), ['a', 'b']);
  c.close();
});
