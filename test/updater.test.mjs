// Update aus GitHub – hier gegen ein lokales Git-Repository als „Remote“ (kein Netz, keine Anmeldung).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
process.env.OPEN_UPDATE_ALLOW_ANY = '1';
process.env.OPEN_UPDATE_NO_RESTART = '1';
const { createUpdater, validRepo } = await import('../server/updater.js');

const sh = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
const remote = path.join(tmp, 'remote');
const work = path.join(tmp, 'work');
const install = path.join(tmp, 'install');
fs.mkdirSync(remote);
sh(remote, 'init', '-q', '-b', 'main');
fs.writeFileSync(path.join(remote, '.gitignore'), 'data/\n');
fs.writeFileSync(path.join(remote, 'app.txt'), 'v1\n');
sh(remote, 'add', '-A');
sh(remote, 'commit', '-q', '-m', 'Version 1');
sh(remote, 'config', 'receive.denyCurrentBranch', 'ignore');

test('Adressen werden geprüft', () => {
  assert.equal(validRepo('https://github.com/felix/open-bot'), 'https://github.com/felix/open-bot');
  assert.equal(validRepo('https://github.com/felix/open-bot.git/'), 'https://github.com/felix/open-bot.git');
  assert.equal(validRepo('git@github.com:felix/open-bot.git'), 'git@github.com:felix/open-bot.git');
  assert.equal(validRepo('https://evil.example/felix/open-bot'), '');
  assert.equal(validRepo('https://github.com/a/b; rm -rf ~'), '');
  assert.equal(validRepo('--upload-pack=x'), '');
});

test('Ersteinrichtung aus einer Datei-Kopie, Update, lokale Änderungen', async () => {
  fs.mkdirSync(path.join(install, 'data'), { recursive: true });
  fs.writeFileSync(path.join(install, 'app.txt'), 'alt\n'); // „Zip“-Stand ohne Git
  fs.writeFileSync(path.join(install, 'data', 'db.json'), '{"geheim":1}');
  const up = createUpdater({ root: install, dataDir: path.join(install, 'data') });
  assert.equal((await up.status()).linked, false);

  const l = await up.link(remote, 'main');
  assert.ok(l.ok, l.error);
  assert.equal(l.available, true, 'ohne installierten Stand gilt der Remote als Update');
  const a = await up.apply();
  assert.ok(a.ok && a.updated, JSON.stringify(a));
  assert.equal(fs.readFileSync(path.join(install, 'app.txt'), 'utf8'), 'v1\n');
  assert.equal(fs.readFileSync(path.join(install, 'data', 'db.json'), 'utf8'), '{"geheim":1}', 'Daten bleiben');
  assert.equal((await up.check()).available, false);

  // neuer Commit im Remote
  fs.writeFileSync(path.join(remote, 'app.txt'), 'v2\n');
  sh(remote, 'commit', '-q', '-am', 'Version 2');
  const c = await up.check();
  assert.equal(c.available, true);
  assert.equal(c.behind, 1);
  assert.equal(c.commits[0].subject, 'Version 2');
  assert.equal(up.brief().available, true);

  // lokale Änderung blockiert, bis man bewusst überschreibt
  fs.writeFileSync(path.join(install, 'app.txt'), 'meine Änderung\n');
  const blocked = await up.apply();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.needsForce, true);
  assert.equal(fs.readFileSync(path.join(install, 'app.txt'), 'utf8'), 'meine Änderung\n');
  const forced = await up.apply({ force: true });
  assert.ok(forced.ok && forced.updated, JSON.stringify(forced));
  assert.equal(fs.readFileSync(path.join(install, 'app.txt'), 'utf8'), 'v2\n');
  assert.equal((await up.status()).current.subject, 'Version 2');
  assert.equal(up.brief().available, false);

  // sauberes Update ohne Zwang (Fast-Forward)
  fs.writeFileSync(path.join(remote, 'app.txt'), 'v3\n');
  sh(remote, 'commit', '-q', '-am', 'Version 3');
  const ff = await up.apply();
  assert.ok(ff.ok && ff.updated, JSON.stringify(ff));
  assert.equal(fs.readFileSync(path.join(install, 'app.txt'), 'utf8'), 'v3\n');
});

test('Fehlermeldungen: unbekanntes Repository', async () => {
  const dir = path.join(tmp, 'x');
  fs.mkdirSync(dir);
  const up = createUpdater({ root: dir, dataDir: path.join(dir, 'data') });
  const r = await up.link(path.join(tmp, 'gibt-es-nicht'), 'main');
  assert.equal(r.ok, false);
  assert.ok(r.error.length > 5);
  assert.equal((await up.link('https://example.com/x/y')).ok, false);
});
