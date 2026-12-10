// Fehlerarten der Modell-Anbieter werden erkannt und in verständliche Sätze übersetzt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyError, friendlyError, LlmError } from '../server/llm.js';

test('Fehlerarten werden erkannt', () => {
  assert.equal(classifyError(429, 'Rate limit reached'), 'limit');
  assert.equal(classifyError(200, 'You have hit your usage limit'), 'limit');
  assert.equal(classifyError(429, '{"error":{"code":"insufficient_quota"}}'), 'credits');
  assert.equal(classifyError(402, 'Payment Required'), 'credits');
  assert.equal(classifyError(400, 'Your credit balance is too low'), 'credits');
  assert.equal(classifyError(401, 'Incorrect API key provided'), 'auth');
  assert.equal(classifyError(404, "model 'qwen9' not found"), 'model');
  assert.equal(classifyError(400, "This model's maximum context length is 8192 tokens"), 'context');
  assert.equal(classifyError(529, 'Overloaded'), 'overloaded');
  assert.equal(classifyError(400, 'irgendwas'), 'other');
});

test('Limit und Guthaben stoppen den Chat (limited), andere Fehler nicht', () => {
  assert.equal(new LlmError('x', { kind: 'limit' }).limited, true);
  assert.equal(new LlmError('x', { kind: 'credits' }).limited, true);
  assert.equal(new LlmError('x', { kind: 'auth' }).limited, false);
});

test('Meldungen sind Sätze ohne Statuscode', () => {
  for (const k of ['limit', 'credits', 'auth', 'model', 'context', 'overloaded', 'connection', 'other']) {
    const m = friendlyError(k);
    assert.ok(m.length > 30 && !/\b[45]\d\d\b/.test(m), k);
  }
  assert.match(friendlyError('limit', '18:30'), /wieder ab 18:30 Uhr/);
});

import { classifyThrown } from '../server/llm.js';
import { friendlyHttp, httpError, friendlySpeech, OFFLINE_TEXT } from '../public/errors.js';
import { createStore } from '../server/store.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Systemfehler (Netz, Datei, Platte, Programmfehler) bekommen eine verständliche Meldung', () => {
  const mk = (code, msg = 'x') => Object.assign(new Error(msg), { code });
  for (const e of [mk('ECONNRESET'), mk('ENOENT'), mk('EACCES'), mk('ENOSPC'), new TypeError("Cannot read properties of undefined (reading 'x')"), Object.assign(new Error('timeout'), { timedOut: true })]) {
    const kind = classifyThrown(e);
    assert.ok(kind, `Art für ${e.code || e.message}`);
    const m = friendlyError(kind);
    assert.ok(m.length > 30 && !/ENOENT|EACCES|ENOSPC|ECONNRESET|undefined/.test(m), kind);
  }
  assert.equal(classifyThrown(new Error('Open-Bot-Werkzeuge nicht erreichbar: x')) !== undefined, true);
});

test('Browser: HTTP-Status und Netzfehler als Sätze, Server-Sätze bleiben erhalten', () => {
  for (const s of [401, 403, 404, 413, 429, 502, 503, 500, 418]) assert.ok(!/\b\d{3}\b/.test(friendlyHttp(s)), String(s));
  assert.match(httpError(502, {}).message, /nicht erreichbar/);
  assert.equal(httpError(409, { error: 'Ein Bot mit diesem Namen gibt es schon' }).message, 'Ein Bot mit diesem Namen gibt es schon');
  assert.match(httpError(400, { error: 'ungueltig' }).message, /Das hat nicht geklappt/);
  assert.equal(httpError(500, { error: 'Auf dem Server ist etwas schiefgelaufen (Fehler-Nr. ab12cd).', errorId: 'ab12cd' }).errorId, 'ab12cd');
  assert.match(OFFLINE_TEXT, /Keine Verbindung/);
  assert.match(friendlySpeech('not-allowed'), /Mikrofon/);
  assert.equal(friendlySpeech('aborted'), '');
});

test('Beschädigte Datendatei wird gesichert statt überschrieben', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-store-'));
  fs.writeFileSync(path.join(d, 'db.json'), '{"v":1,"bots":{');
  const st = createStore(d);
  assert.match(st.recovered, /^db\.json\.defekt-/);
  assert.ok(fs.existsSync(path.join(d, st.recovered)), 'Sicherung liegt da');
  assert.equal(Object.keys(st.db.bots).length, 0);
  fs.rmSync(d, { recursive: true, force: true });
});
