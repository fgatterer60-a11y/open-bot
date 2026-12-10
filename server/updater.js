// Updates aus GitHub: holt neuen Code mit dem Git des Rechners (deine eigene GitHub-Anmeldung, kein Token in der App).
// Daten (data/, computer/) liegen in .gitignore und werden nie angefasst.
import { IS_WIN } from './platform.js';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

const URL_RE = /^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+?(\.git)?\/?|git@github\.com:[\w.-]+\/[\w.-]+?(\.git)?)$/;
const BRANCH_RE = /^[\w][\w./-]{0,60}$/;

export function validRepo(u) {
  const s = String(u || '').trim();
  if (URL_RE.test(s)) return s.replace(/\/$/, '');
  // Nur für Tests: lokale Pfade erlauben
  if (process.env.OPEN_UPDATE_ALLOW_ANY === '1' && s.startsWith('/')) return s;
  return '';
}

export function createUpdater({ root, dataDir, onRestart }) {
  const file = path.join(dataDir, 'update.json');
  let cfg = { repo: '', branch: 'main', lastCheck: 0, behind: 0, latest: null };
  try {
    cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    /* noch nichts eingerichtet */
  }
  const save = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  };

  const git = (args, { timeout = 60000 } = {}) =>
    new Promise((resolve) => {
      execFile('git', args, { cwd: root, timeout, maxBuffer: 4e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo', LC_ALL: 'C' } }, (err, stdout, stderr) => {
        resolve({ ok: !err, out: String(stdout || '').trim(), err: String(stderr || err?.message || '').trim() });
      });
    });
  const isRepo = () => fs.existsSync(path.join(root, '.git'));
  const friendly = (e) => {
    e = String(e || '');
    if (/ENOENT|spawn git|git: command not found|not recognized as an internal or external command/i.test(e)) return 'Git ist auf diesem Rechner nicht installiert. Installiere Git (git-scm.com) und starte Open Bot neu.';
    if (/could not read Username|Authentication failed|Permission denied|publickey|terminal prompts disabled|Repository not found|not found/i.test(e))
      return 'Kein Zugriff auf das Repository. Ist es privat? Dann muss Git auf diesem Rechner bei GitHub angemeldet sein (z. B. mit „gh auth login“ oder dem GitHub-Schlüsselbund-Eintrag).';
    if (/Could not resolve host|unable to access|Network is unreachable|timed out|Connection (refused|reset)|early EOF|RPC failed/i.test(e)) return 'GitHub ist gerade nicht erreichbar. Prüfe die Internetverbindung dieses Rechners und versuch es später noch einmal.';
    if (/dubious ownership|safe\.directory/i.test(e)) return 'Git vertraut dem Open-Bot-Ordner nicht (anderer Besitzer). Führe im Terminal einmal „git config --global --add safe.directory <Ordner>“ aus.';
    if (/No space left|ENOSPC|disk quota/i.test(e)) return 'Auf dem Rechner ist kein Speicherplatz mehr frei. Mach Platz frei und versuch das Update noch einmal.';
    if (/Your local changes|would be overwritten|CONFLICT|not possible to fast-forward|diverged|unmerged/i.test(e)) return 'Die Dateien auf diesem Rechner passen nicht zum Stand auf GitHub (lokale Änderungen). Beim Aktualisieren mit „Überschreiben“ gehen die Änderungen an den Programmdateien verloren; deine Daten bleiben.';
    if (/not a git repository/i.test(e)) return 'Dieser Ordner ist keine Git-Kopie. Richte Open Bot über „git clone“ ein, dann funktionieren Updates.';
    if (/index\.lock|Unable to create .*lock/i.test(e)) return 'Git ist gerade mit etwas anderem beschäftigt. Warte einen Moment und versuch es noch einmal.';
    return 'Das Update hat nicht geklappt. Meldung von Git: ' + (e.split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 240) || 'keine');
  };

  async function head() {
    const r = await git(['log', '-1', '--format=%h|%s|%cI']);
    if (!r.ok || !r.out) return null;
    const [sha, subject, date] = r.out.split('|');
    return { sha, subject, date };
  }
  async function dirty() {
    const r = await git(['status', '--porcelain', '--untracked-files=no']);
    return r.ok ? r.out.split('\n').filter(Boolean).length : 0;
  }

  async function status() {
    const cur = isRepo() ? await head() : null;
    return {
      repo: cfg.repo,
      branch: cfg.branch,
      linked: !!cfg.repo && isRepo(),
      current: cur,
      lastCheck: cfg.lastCheck,
      behind: cfg.behind,
      latest: cfg.latest,
      available: cfg.behind > 0 || (!!cfg.latest && !cur),
      localChanges: cfg.repo && isRepo() && cur ? await dirty() : 0,
    };
  }
  const brief = () => ({ configured: !!cfg.repo, available: cfg.behind > 0 || (!!cfg.latest && !isRepo()), behind: cfg.behind });

  /** Repository festlegen (und beim ersten Mal im Programmordner mit Git verbinden). */
  async function link(repo, branch) {
    const url = validRepo(repo);
    if (!url) return { ok: false, error: 'Bitte die GitHub-Adresse so angeben: https://github.com/name/repo' };
    const br = BRANCH_RE.test(String(branch || 'main')) ? String(branch || 'main') : 'main';
    if (!isRepo()) {
      const i = await git(['init', '-q', '-b', br]);
      if (!i.ok) return { ok: false, error: friendly(i.err) };
    }
    const has = await git(['remote', 'get-url', 'origin']);
    const set = await git(has.ok ? ['remote', 'set-url', 'origin', url] : ['remote', 'add', 'origin', url]);
    if (!set.ok) return { ok: false, error: friendly(set.err) };
    cfg = { ...cfg, repo: url, branch: br, behind: 0, latest: null, lastCheck: 0 };
    save();
    return check();
  }

  /** Nachsehen, ob es Neues gibt (lädt nur die Verlaufsdaten, ändert keine Dateien). */
  async function check() {
    if (!cfg.repo) return { ok: false, error: 'Noch kein Repository festgelegt.' };
    const f = await git(['fetch', '-q', 'origin', cfg.branch], { timeout: 90000 });
    if (!f.ok) return { ok: false, error: friendly(f.err) };
    const hasHead = !!(await head());
    const latest = await git(['log', '-1', '--format=%h|%s|%cI', 'FETCH_HEAD']);
    const [sha, subject, date] = (latest.out || '').split('|');
    cfg.latest = sha ? { sha, subject, date } : null;
    if (hasHead) {
      const c = await git(['rev-list', '--count', 'HEAD..FETCH_HEAD']);
      cfg.behind = c.ok ? Number(c.out) || 0 : 0;
    } else cfg.behind = cfg.latest ? 1 : 0;
    cfg.lastCheck = Date.now();
    save();
    const log = hasHead && cfg.behind ? await git(['log', '-10', '--format=%h|%s|%cI', 'HEAD..FETCH_HEAD']) : { out: '' };
    const commits = log.out.split('\n').filter(Boolean).map((l) => {
      const [h, s, d] = l.split('|');
      return { sha: h, subject: s, date: d };
    });
    return { ok: true, ...(await status()), commits };
  }

  /** Neuen Stand übernehmen. force: lokale Änderungen an Programmdateien überschreiben. */
  async function apply({ force = false } = {}) {
    if (!cfg.repo) return { ok: false, error: 'Noch kein Repository festgelegt.' };
    const c = await check();
    if (!c.ok) return c;
    if (!c.available) return { ok: true, updated: false, ...c };
    const before = await git(['rev-parse', '--verify', '-q', 'HEAD']);
    const lockBefore = before.ok ? (await git(['rev-parse', 'HEAD:package-lock.json'])).out : '';
    let r;
    if (before.ok && !c.localChanges) r = await git(['merge', '--ff-only', '-q', 'FETCH_HEAD']);
    else if (!before.ok || force) r = await git(['checkout', '-q', '-f', '-B', cfg.branch, 'FETCH_HEAD']);
    else return { ok: false, needsForce: true, error: `Es gibt ${c.localChanges} lokal geänderte Programmdatei(en). Beim Aktualisieren würden sie überschrieben (deine Daten bleiben).` };
    if (!r.ok) {
      if (before.ok && !force) return { ok: false, needsForce: true, error: 'Der Verlauf passt nicht zusammen (lokale Änderungen). Beim Aktualisieren würden sie überschrieben – deine Daten bleiben.' };
      return { ok: false, error: friendly(r.err) };
    }
    const lockAfter = (await git(['rev-parse', 'HEAD:package-lock.json'])).out;
    let npm = null;
    if (lockAfter && lockAfter !== lockBefore) {
      npm = await new Promise((resolve) =>
        execFile(IS_WIN ? 'npm.cmd' : 'npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: root, timeout: 240000, env: process.env, shell: IS_WIN }, (err, so, se) => resolve({ ok: !err, err: String(se || err?.message || '').slice(-300) })),
      );
      if (!npm.ok) return { ok: false, error: 'Der Code ist aktualisiert, aber die Pakete ließen sich nicht installieren. Prüfe die Internetverbindung und starte Open Bot dann neu. Meldung: ' + String(npm.err || '').split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 200) };
    }
    cfg.behind = 0;
    cfg.lastCheck = Date.now();
    save();
    const st = await status();
    if (process.env.OPEN_UPDATE_NO_RESTART !== '1') setTimeout(() => restart(), 1200);
    return { ok: true, updated: true, restarting: process.env.OPEN_UPDATE_NO_RESTART !== '1', npm: !!npm, ...st };
  }

  function restart() {
    try {
      // Unter Windows startet scripts\start.ps1 den Server nach dem Beenden von selbst neu.
      if (IS_WIN) return onRestart?.();
      const caff = fs.existsSync('/usr/bin/caffeinate') ? ['/usr/bin/caffeinate', '-is'] : [];
      const cmd = [...caff, process.execPath, ...process.argv.slice(1)];
      spawn('/bin/sh', ['-c', 'sleep 2; exec "$@"', 'sh', ...cmd], { cwd: root, detached: true, stdio: 'ignore', env: process.env }).unref();
    } catch {
      /* dann muss man von Hand neu starten */
    }
    onRestart?.();
  }

  // Alle 6 Stunden still nachsehen (nur wenn ein Repository eingerichtet ist).
  const timer = setInterval(() => {
    if (cfg.repo && isRepo()) check().catch(() => {});
  }, 6 * 3600e3);
  timer.unref();
  if (cfg.repo && isRepo()) setTimeout(() => check().catch(() => {}), 20000).unref();

  return { status, check, link, apply, brief };
}
