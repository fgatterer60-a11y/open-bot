// Anmeldung über Supabase – gegen einen gespielten Supabase-Server (kein Netz, kein echtes Projekt).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAuth } from '../server/auth.js';
import { validUrl } from '../server/supabase.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 10471;
const B = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'open-sb-'));
const ANON = 'anon-key-test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv, fake, fakeUrl, down = false;

const USERS = { 'ich@example.com': { pw: 'richtig-1', confirmed: true }, 'neu@example.com': { pw: 'richtig-2', confirmed: false }, 'fremd@example.com': { pw: 'richtig-3', confirmed: true } };
function startFake() {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
        if (down) return send(503, {});
        if (req.headers.apikey !== ANON) return send(401, { msg: 'Invalid API key' });
        if (req.url === '/auth/v1/settings') return send(200, { external: { email: true } });
        if (req.url.startsWith('/auth/v1/token')) {
          const { email, password } = JSON.parse(b || '{}');
          const u = USERS[email];
          if (!u || u.pw !== password) return send(400, { error_description: 'Invalid login credentials' });
          if (!u.confirmed) return send(400, { error_description: 'Email not confirmed' });
          return send(200, { access_token: 'x', user: { email, email_confirmed_at: '2026-01-01T00:00:00Z' } });
        }
        send(404, {});
      });
    }).listen(0, '127.0.0.1', () => resolve(s));
  });
}
const post = async (p, body, cookie = '', method = 'POST') => {
  const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
};

test.before(async () => {
  fs.mkdirSync(path.join(tmp, 'data'));
  await createAuth(path.join(tmp, 'data')).setPassword('geraete-passwort-1');
  fake = await startFake();
  fakeUrl = `http://127.0.0.1:${fake.address().port}`;
  srv = spawn('node', ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), OPENBOT_DATA: path.join(tmp, 'data'), OPENBOT_COMPUTER: path.join(tmp, 'computer') } });
  for (let i = 0; i < 50; i++) { try { await fetch(B + '/login.html'); break; } catch { await sleep(100); } }
});
test.after(() => { srv.kill(); fake.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('Adressen: https Pflicht, lokal darf http', () => {
  assert.equal(validUrl('https://abc.supabase.co/'), 'https://abc.supabase.co');
  assert.equal(validUrl('http://127.0.0.1:5000'), 'http://127.0.0.1:5000');
  assert.equal(validUrl('http://abc.supabase.co'), '');
  assert.equal(validUrl('https://user:pw@abc.supabase.co'), '');
  assert.equal(validUrl('javascript:alert(1)'), '');
});

test('Einrichtung: Prüfung der Eingaben und Verbindung', async () => {
  const dev = (await post('/api/login', { password: 'geraete-passwort-1' })).cookie;
  assert.ok(dev);
  assert.equal((await post('/api/account', { url: fakeUrl, anonKey: ANON, emails: '' }, dev, 'PUT')).data.ok, false);
  assert.equal((await post('/api/account', { url: fakeUrl, anonKey: ANON, emails: 'kein-mail' }, dev, 'PUT')).data.ok, false);
  const bad = (await post('/api/account', { url: fakeUrl, anonKey: 'falsch', emails: 'ich@example.com' }, dev, 'PUT')).data;
  assert.equal(bad.ok, false);
  assert.match(bad.error, /abgelehnt/);
  const svc = 'x.' + Buffer.from('{"role":"service_role"}').toString('base64url') + '.y';
  assert.match((await post('/api/account', { url: fakeUrl, anonKey: svc, emails: 'ich@example.com' }, dev, 'PUT')).data.error, /Service/);
  const ok = (await post('/api/account', { url: fakeUrl, anonKey: ANON, emails: 'Ich@Example.com\nneu@example.com' }, dev, 'PUT')).data;
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.emails, ['ich@example.com', 'neu@example.com']);
  assert.equal((await post('/api/account', null, dev, 'GET')).data.hasKey, true);
  assert.ok(!JSON.stringify((await post('/api/account', null, dev, 'GET')).data).includes(ANON), 'Schlüssel wird nie zurückgegeben');
});

test('Anmeldung mit E-Mail: richtig, falsch, unbestätigt, nicht freigegeben, Supabase aus', async () => {
  assert.equal((await post('/api/auth', null, '', 'GET')).data.supabase, true);
  const good = await post('/api/login', { email: 'ich@example.com', password: 'richtig-1' });
  assert.equal(good.status, 200);
  assert.ok(good.cookie.startsWith('open_session='));
  assert.equal((await post('/api/state', null, good.cookie, 'GET')).status, 200, 'Sitzung gilt');
  assert.equal((await post('/api/login', { email: 'ich@example.com', password: 'falsch' })).data.error, 'wrong');
  assert.equal((await post('/api/login', { email: 'neu@example.com', password: 'richtig-2' })).data.error, 'unconfirmed');
  const stranger = await post('/api/login', { email: 'fremd@example.com', password: 'richtig-3' });
  assert.equal(stranger.status, 401, 'gültiges Konto, aber nicht freigegeben');
  assert.ok(!stranger.cookie);
  down = true;
  assert.equal((await post('/api/login', { email: 'ich@example.com', password: 'richtig-1' })).status, 503);
  down = false;
  // Geräte-Passwort funktioniert weiter
  assert.equal((await post('/api/login', { password: 'geraete-passwort-1' })).status, 200);
});

test('Freigabe entziehen und Ausschalten meldet E-Mail-Geräte ab', async () => {
  const dev = (await post('/api/login', { password: 'geraete-passwort-1' })).cookie;
  const mail = (await post('/api/login', { email: 'ich@example.com', password: 'richtig-1' })).cookie;
  assert.equal((await post('/api/state', null, mail, 'GET')).status, 200);
  await post('/api/account', { emails: 'neu@example.com' }, dev, 'PUT');
  assert.equal((await post('/api/state', null, mail, 'GET')).status, 401, 'Freigabe entzogen');
  assert.equal((await post('/api/state', null, dev, 'GET')).status, 200, 'Geräte-Passwort-Sitzung bleibt');
  await post('/api/account', { emails: 'ich@example.com' }, dev, 'PUT');
  const mail2 = (await post('/api/login', { email: 'ich@example.com', password: 'richtig-1' })).cookie;
  await post('/api/account', null, dev, 'DELETE');
  assert.equal((await post('/api/state', null, mail2, 'GET')).status, 401, 'ausgeschaltet');
  assert.equal((await post('/api/auth', null, '', 'GET')).data.supabase, false);
  assert.equal((await post('/api/login', { email: 'ich@example.com', password: 'richtig-1' })).status, 401);
});

test('Zu viele Fehlversuche sperren auch die E-Mail-Anmeldung', async () => {
  const dev = (await post('/api/login', { password: 'geraete-passwort-1' })).cookie;
  await post('/api/account', { url: fakeUrl, anonKey: ANON, emails: 'ich@example.com' }, dev, 'PUT');
  let last;
  for (let i = 0; i < 6; i++) last = await post('/api/login', { email: 'ich@example.com', password: 'falsch' + i });
  assert.equal(last.status, 429);
  assert.equal((await post('/api/login', { email: 'ich@example.com', password: 'richtig-1' })).status, 429);
});
