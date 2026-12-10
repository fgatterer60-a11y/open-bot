// Zugangsschutz: ein Passwort (scrypt-Hash in data/auth.json) und langlebige Sitzungen pro Gerät.
// Das Sitzungs-Token liegt nur im Cookie des Geräts; gespeichert wird nur sein SHA-256-Hash.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'open_session';
const SESSION_MS = 365 * 86400e3;
const MAX_SESSIONS = 50;
const LOCK_MS = 15 * 60e3;
const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_TOTAL = 20;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function createAuth(dataDir, { external = () => false } = {}) {
  const file = path.join(dataDir, 'auth.json');
  let state = { password: null, sessions: {} };
  let mtime = 0;

  function load() {
    try {
      const st = fs.statSync(file);
      if (st.mtimeMs === mtime) return;
      mtime = st.mtimeMs;
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      state = { password: parsed.password || null, sessions: parsed.sessions || {} };
    } catch {
      /* noch keine Datei → kein Passwort */
    }
  }
  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600 });
    mtime = fs.statSync(file).mtimeMs;
  }
  load();

  async function hashPassword(pw, salt) {
    return (await scrypt(pw, Buffer.from(salt, 'hex'), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex');
  }

  // ---- Fehlversuche begrenzen (pro Absender und insgesamt) ----
  const fails = new Map(); // ip -> { n, until }
  let total = { n: 0, since: Date.now(), until: 0 };
  function lockedFor(ip) {
    const now = Date.now();
    if (total.until > now) return total.until - now;
    const f = fails.get(ip);
    return f && f.until > now ? f.until - now : 0;
  }
  function recordFail(ip) {
    const now = Date.now();
    const f = fails.get(ip) || { n: 0, until: 0 };
    f.n++;
    if (f.n >= MAX_FAILS_PER_IP) {
      f.until = now + LOCK_MS;
      f.n = 0;
    }
    fails.set(ip, f);
    if (now - total.since > LOCK_MS) total = { n: 0, since: now, until: 0 };
    if (++total.n >= MAX_FAILS_TOTAL) total.until = now + LOCK_MS;
  }

  function tokenFrom(req) {
    const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,100})`).exec(req.headers.cookie || '');
    return m ? m[1] : null;
  }

  return {
    /** Fehlversuch-Sperre auch für den Login über Supabase nutzen. */
    lockedFor,
    recordFail,
    clearFails: (ip) => fails.delete(ip),

    hasPassword() {
      load();
      return !!state.password;
    },

    async setPassword(pw) {
      const salt = crypto.randomBytes(16).toString('hex');
      state = { password: { salt, hash: await hashPassword(pw, salt) }, sessions: {} }; // alle Geräte abmelden
      save();
    },

    /** Prüft das Passwort. Gibt { ok } oder { locked: ms } zurück. */
    async login(pw, ip) {
      load();
      const wait = lockedFor(ip);
      if (wait) return { locked: wait };
      if (!state.password || typeof pw !== 'string' || pw.length > 1000) {
        recordFail(ip);
        return { ok: false };
      }
      const got = Buffer.from(await hashPassword(pw, state.password.salt), 'hex');
      const want = Buffer.from(state.password.hash, 'hex');
      if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
        recordFail(ip);
        return { ok: false };
      }
      fails.delete(ip);
      return { ok: true };
    },

    createSession(req, email) {
      load();
      const token = crypto.randomBytes(32).toString('base64url');
      const now = Date.now();
      state.sessions[sha256(token)] = { created: now, seen: now, ua: String(req.headers['user-agent'] || '').slice(0, 160), ...(email ? { email } : {}) };
      // Älteste Sitzungen verwerfen, wenn es zu viele werden.
      const keys = Object.keys(state.sessions).sort((a, b) => state.sessions[a].seen - state.sessions[b].seen);
      while (keys.length > MAX_SESSIONS) delete state.sessions[keys.shift()];
      save();
      return token;
    },

    /** true, wenn die Anfrage eine gültige Sitzung mitbringt. */
    check(req) {
      load();
      const token = tokenFrom(req);
      if (!token || (!state.password && !external())) return false;
      const key = sha256(token);
      const s = state.sessions[key];
      if (!s) return false;
      if (s.email && !external(s.email)) return false; // Freigabe entzogen oder Anmeldung ausgeschaltet
      const now = Date.now();
      if (now - s.seen > SESSION_MS) {
        delete state.sessions[key];
        save();
        return false;
      }
      if (now - s.seen > 86400e3) {
        s.seen = now; // höchstens einmal am Tag schreiben
        save();
      }
      return true;
    },

    /** Angemeldete Geräte (ohne Token). */
    listSessions(req) {
      load();
      const cur = tokenFrom(req) ? sha256(tokenFrom(req)).slice(0, 12) : null;
      return Object.entries(state.sessions)
        .map(([k, s]) => ({ id: k.slice(0, 12), name: s.name || '', email: s.email || '', ua: s.ua, created: s.created, seen: s.seen, current: k.slice(0, 12) === cur }))
        .sort((a, b) => b.seen - a.seen);
    },
    renameSession(id, name) {
      load();
      const k = Object.keys(state.sessions).find((x) => x.slice(0, 12) === id);
      if (!k) return false;
      state.sessions[k].name = String(name || '').slice(0, 60);
      save();
      return true;
    },
    removeSession(id) {
      load();
      const k = Object.keys(state.sessions).find((x) => x.slice(0, 12) === id);
      if (!k) return false;
      delete state.sessions[k];
      save();
      return true;
    },

    logout(req) {
      load();
      const token = tokenFrom(req);
      if (token && state.sessions[sha256(token)]) {
        delete state.sessions[sha256(token)];
        save();
      }
    },

    cookie(token, secure) {
      const parts = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${token ? SESSION_MS / 1000 : 0}`];
      if (secure) parts.push('Secure');
      return parts.join('; ');
    },
  };
}
