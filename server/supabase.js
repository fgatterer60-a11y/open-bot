// Anmeldung über ein Supabase-Projekt (E-Mail + Passwort). Supabase prüft nur die Identität;
// freigegeben sind ausschließlich die E-Mail-Adressen der Liste (gleiche Daten für alle Freigegebenen).
// Der Anon-Key ist öffentlich gedacht (er steht auch in jeder Web-App); ein geheimer Service-Key wird nie gebraucht.
import fs from 'node:fs';
import path from 'node:path';

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export function validUrl(u) {
  let x;
  try {
    x = new URL(String(u || '').trim());
  } catch {
    return '';
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname);
  if (x.protocol !== 'https:' && !(x.protocol === 'http:' && local)) return '';
  if (x.username || x.password) return '';
  return x.origin + x.pathname.replace(/\/+$/, '');
}

export function createSupabase(dataDir) {
  const file = path.join(dataDir, 'supabase.json');
  let cfg = { url: '', anonKey: '', emails: [] };
  try {
    cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    /* nicht eingerichtet */
  }
  const save = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  };
  const configured = () => !!(cfg.url && cfg.anonKey && cfg.emails.length);
  const norm = (e) => String(e || '').trim().toLowerCase();

  async function call(p, { method = 'GET', body, key = cfg.anonKey, url = cfg.url } = {}) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(url + p, {
        method,
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: ctl.signal,
      });
      const data = await r.json().catch(() => ({}));
      return { status: r.status, data };
    } finally {
      clearTimeout(t);
    }
  }

  return {
    configured,
    allowed: (email) => cfg.emails.includes(norm(email)),
    view: () => ({ configured: configured(), url: cfg.url, hasKey: !!cfg.anonKey, emails: [...cfg.emails] }),

    /** Einstellungen speichern, nachdem die Verbindung geprüft wurde. */
    async update({ url, anonKey, emails }) {
      const u = validUrl(url ?? cfg.url);
      if (!u) return { ok: false, error: 'Die Projekt-Adresse muss mit https:// beginnen, z. B. https://abc.supabase.co' };
      const key = String(anonKey || cfg.anonKey || '').trim();
      if (!key || key.length > 3000 || /\s/.test(key)) return { ok: false, error: 'Bitte den „anon“-Schlüssel (public) des Projekts eintragen.' };
      if (/service_role/.test(key) || (key.split('.').length === 3 && /"role"\s*:\s*"service_role"/.test(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')))) {
        return { ok: false, error: 'Das ist der geheime Service-Schlüssel. Bitte nur den „anon public“-Schlüssel eintragen.' };
      }
      const list = [...new Set((Array.isArray(emails) ? emails : String(emails || '').split(/[\s,;]+/)).map(norm).filter(Boolean))];
      if (!list.length) return { ok: false, error: 'Trage mindestens eine freigegebene E-Mail-Adresse ein (deine eigene).' };
      if (list.length > 50) return { ok: false, error: 'Höchstens 50 Adressen.' };
      const bad = list.find((e) => !EMAIL_RE.test(e));
      if (bad) return { ok: false, error: `„${bad}“ ist keine gültige E-Mail-Adresse.` };
      try {
        const r = await call('/auth/v1/settings', { key, url: u });
        if (r.status === 401 || r.status === 403) return { ok: false, error: 'Der Server hat den Schlüssel abgelehnt.' };
        if (r.status !== 200) return { ok: false, error: `Der Server antwortet nicht wie ein Supabase-Projekt (Status ${r.status}).` };
        if (r.data?.external?.email === false) return { ok: false, error: 'Im Projekt ist die Anmeldung mit E-Mail ausgeschaltet (Authentication › Providers › Email).' };
      } catch (e) {
        return { ok: false, error: 'Das Projekt ist nicht erreichbar: ' + String(e.name === 'AbortError' ? 'Zeitüberschreitung' : e.message).slice(0, 120) };
      }
      cfg = { url: u, anonKey: key, emails: list };
      save();
      return { ok: true, ...this.view() };
    },

    clear() {
      cfg = { url: '', anonKey: '', emails: [] };
      save();
    },

    /** E-Mail + Passwort prüfen. Ergebnis: { ok, email } | { ok:false, reason } */
    async signIn(email, password) {
      if (!configured()) return { ok: false, reason: 'off' };
      const e = norm(email);
      if (!EMAIL_RE.test(e) || typeof password !== 'string' || !password || password.length > 500) return { ok: false, reason: 'wrong' };
      let r;
      try {
        r = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: e, password } });
      } catch {
        return { ok: false, reason: 'unreachable' };
      }
      if (r.status >= 500) return { ok: false, reason: 'unreachable' };
      if (r.status !== 200 || !r.data?.user) {
        return { ok: false, reason: /not confirmed/i.test(String(r.data?.msg || r.data?.error_description || '')) ? 'unconfirmed' : 'wrong' };
      }
      const got = norm(r.data.user.email);
      if (got !== e || !r.data.user.email_confirmed_at) return { ok: false, reason: 'unconfirmed' };
      if (!this.allowed(got)) return { ok: false, reason: 'notallowed', email: got };
      return { ok: true, email: got };
    },
  };
}
