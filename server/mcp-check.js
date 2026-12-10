// Prüft einen MCP-Server, bevor er in Open Bot angenommen wird: starten bzw. verbinden,
// „initialize“ aushandeln, Tools auflisten. Kein Claude-Lauf, kostet kein Kontingent.
import { mcpCommand, killTree } from './platform.js';
import { spawn } from 'node:child_process';

const PROTOCOL = '2025-06-18';
const INIT = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'openbot-check', version: '1' } } };
const INITED = { jsonrpc: '2.0', method: 'notifications/initialized' };
const LIST = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };

const fail = (error) => ({ ok: false, error });
const names = (r) => (Array.isArray(r?.tools) ? r.tools.map((t) => String(t.name)).filter(Boolean) : []);
const done = (tools) => (tools.length ? { ok: true, tools } : fail('Verbunden, aber der Server meldet keine Tools.'));

function scrub(text, app) {
  let s = String(text || '');
  const secrets = [...Object.values(app.headers || {}), ...Object.values(app.env || {})].map((v) => String(v).replace(/^Bearer\s+/i, ''));
  for (const sec of secrets) if (sec.length > 5) s = s.split(sec).join('•••');
  return s.slice(0, 300);
}

export function checkStdio(app, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let finished = false;
    let buf = '';
    let errText = '';
    let child;
    const finish = (r) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        killTree(child);
      } catch {}
      resolve(r);
    };
    const timer = setTimeout(() => finish(fail(`Keine Antwort nach ${Math.round(timeoutMs / 1000)} Sekunden.${errText ? ' ' + scrub(errText.trim().split('\n').slice(-2).join(' '), app) : ''}`)), timeoutMs);
    const env = { ...process.env, ...(app.env || {}) };
    delete env.ANTHROPIC_API_KEY;
    try {
      const mc = mcpCommand(app.command, app.args || []);
      child = spawn(mc.command, mc.args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return finish(fail(`Startet nicht: ${scrub(e.message, app)}`));
    }
    child.on('error', (e) => finish(fail(e.code === 'ENOENT' ? `Befehl „${app.command}“ nicht gefunden.` : `Startet nicht: ${scrub(e.message, app)}`)));
    child.on('exit', (code) => finish(fail(`Beendet sich sofort (Code ${code}).${errText ? ' ' + scrub(errText.trim().split('\n').slice(-2).join(' '), app) : ''}`)));
    child.stderr.on('data', (d) => (errText = (errText + d).slice(-2000)));
    child.stdin.on('error', () => {});
    const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (m.id === 1) {
          if (m.error) return finish(fail(`Server lehnt die Verbindung ab: ${scrub(m.error.message, app)}`));
          send(INITED);
          send(LIST);
        } else if (m.id === 2) {
          if (m.error) return finish(fail(`Tools lassen sich nicht abrufen: ${scrub(m.error.message, app)}`));
          finish(done(names(m.result)));
        }
      }
    });
    send(INIT);
  });
}

async function readRpc(res, id) {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();
  if (ct.includes('text/event-stream')) {
    for (const block of text.split(/\n\n+/)) {
      const data = block
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('');
      if (!data) continue;
      try {
        const m = JSON.parse(data);
        if (m.id === id) return m;
      } catch {}
    }
    return null;
  }
  try {
    const m = JSON.parse(text);
    return Array.isArray(m) ? m.find((x) => x.id === id) : m;
  } catch {
    return null;
  }
}

export async function checkHttp(app, timeoutMs = 25000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': PROTOCOL, ...(app.headers || {}) };
  const post = (body, extra = {}) => fetch(app.url, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body), signal: ac.signal, redirect: 'manual' });
  const bad = (res) => {
    if (res.status === 401 || res.status === 403) return 'Zugriff verweigert – Schlüssel prüfen.';
    if (res.status === 404) return 'Adresse nicht gefunden (404).';
    if (res.status >= 300 && res.status < 400) return `Adresse leitet weiter (${res.status}) – nutze die endgültige Adresse.`;
    return `Server antwortet mit Fehler ${res.status}.`;
  };
  try {
    const r1 = await post(INIT);
    if (!r1.ok) return fail(bad(r1));
    const init = await readRpc(r1, 1);
    if (!init) return fail('Die Adresse antwortet, spricht aber kein MCP.');
    if (init.error) return fail(`Server lehnt die Verbindung ab: ${scrub(init.error.message, app)}`);
    const sid = r1.headers.get('mcp-session-id');
    const extra = sid ? { 'mcp-session-id': sid } : {};
    await post(INITED, extra).then((r) => r.text()).catch(() => {});
    const r2 = await post(LIST, extra);
    if (!r2.ok) return fail(bad(r2));
    const list = await readRpc(r2, 2);
    if (!list) return fail('Tools lassen sich nicht abrufen.');
    if (list.error) return fail(`Tools lassen sich nicht abrufen: ${scrub(list.error.message, app)}`);
    if (sid) fetch(app.url, { method: 'DELETE', headers: { ...headers, ...extra } }).catch(() => {});
    return done(names(list.result));
  } catch (e) {
    if (e.name === 'AbortError') return fail(`Keine Antwort nach ${Math.round(timeoutMs / 1000)} Sekunden.`);
    return fail(`Nicht erreichbar: ${scrub(e.cause?.code || e.message, app)}`);
  } finally {
    clearTimeout(timer);
  }
}

export const checkApp = (app, timeoutMs) => (app.type === 'http' ? checkHttp(app, timeoutMs) : checkStdio(app, timeoutMs));

// Ruft ein Tool eines HTTP-MCP-Servers einmal auf (Handshake, Aufruf, Ende) und liefert die Text-Antwort.
export async function callHttpTool(app, toolName, args, timeoutMs = 90000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': PROTOCOL, ...(app.headers || {}) };
  const post = (body, extra = {}) => fetch(app.url, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body), signal: ac.signal, redirect: 'manual' });
  try {
    const r1 = await post(INIT);
    if (!r1.ok) throw new Error(r1.status === 401 || r1.status === 403 ? 'Zugriff verweigert – Schlüssel prüfen.' : `Server antwortet mit Fehler ${r1.status}.`);
    const init = await readRpc(r1, 1);
    if (!init || init.error) throw new Error('Server lehnt die Verbindung ab.');
    const sid = r1.headers.get('mcp-session-id');
    const extra = sid ? { 'mcp-session-id': sid } : {};
    await post(INITED, extra).then((r) => r.text()).catch(() => {});
    const r2 = await post({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: toolName, arguments: args } }, extra);
    if (!r2.ok) throw new Error(`Server antwortet mit Fehler ${r2.status}.`);
    const out = await readRpc(r2, 3);
    if (sid) fetch(app.url, { method: 'DELETE', headers: { ...headers, ...extra } }).catch(() => {});
    if (!out) throw new Error('Keine lesbare Antwort.');
    if (out.error) throw new Error(scrub(out.error.message, app));
    const text = (out.result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    if (out.result?.isError) throw new Error(scrub(text, app) || 'Aktion fehlgeschlagen.');
    return text;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Keine Antwort nach ${Math.round(timeoutMs / 1000)} Sekunden.`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Zapier hängt hinter das JSON manchmal eine Zeile („Action run ID …“): erstes vollständiges JSON-Objekt lesen.
export function parseLooseJson(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  if (start < 0) throw new Error('Antwort ohne Daten.');
  for (let end = s.lastIndexOf('}'); end > start; end = s.lastIndexOf('}', end - 1)) {
    try {
      return JSON.parse(s.slice(start, end + 1));
    } catch {}
  }
  throw new Error('Antwort nicht lesbar.');
}
