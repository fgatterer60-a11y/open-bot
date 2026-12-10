#!/usr/bin/env node
// Installiert empfohlene Apps (server/recommended.js) direkt in die Datenbank – ohne Anmeldung am Server.
// Der Open-Bot-Server muss dafür gestoppt sein (sonst überschreibt er die Änderung).
//   node scripts/install-recommended.js all
//   node scripts/install-recommended.js context7 git
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../server/store.js';
import { checkApp } from '../server/mcp-check.js';
import { RECOMMENDED, installRecommended } from '../server/recommended.js';
import { kitIdForName } from '../server/kits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.OPENBOT_DATA || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 10453);

const running = await new Promise((resolve) => {
  const req = http.get({ host: '127.0.0.1', port: PORT, path: '/login.html', timeout: 1500 }, (res) => {
    res.resume();
    resolve(true);
  });
  req.on('error', () => resolve(false));
  req.on('timeout', () => {
    req.destroy();
    resolve(false);
  });
});
if (running) {
  console.error(`Der Open-Bot-Server läuft noch auf Port ${PORT}. Bitte zuerst stoppen.`);
  process.exit(2);
}

const store = createStore(DATA);
const db = store.db;
const keys = process.argv.slice(2);
const want = keys.includes('all') || !keys.length ? RECOMMENDED.map((r) => r.key) : keys;
const verify = async (a) => {
  const r = await checkApp(a, 240000);
  if (!r.ok) throw new Error(r.error);
  a.tools = r.tools.length;
  a.toolNames = r.tools.slice(0, 200);
  a.checkedAt = Date.now();
};

let failed = 0;
for (const key of want) {
  if (db.apps[key]) {
    console.log(`= ${key}: schon vorhanden`);
    continue;
  }
  try {
    const r = await installRecommended({ db, key, lang: db.settings.language, kitIdForName, verify });
    store.save();
    const names = r.botIds.map((id) => db.bots[id]?.name).filter(Boolean);
    console.log(`✓ ${key}: ${r.app.tools} Tools geprüft · an für: ${names.join(', ') || 'noch keinen Bot'}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${key}: ${String(e.message).slice(0, 300)}`);
  }
}
store.flush();
process.exit(failed ? 1 : 0);
