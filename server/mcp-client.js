// Kleiner MCP-Client für die Bot-Läufe: verbindet Apps (stdio oder https) und die Open-Bot-Werkzeuge,
// listet ihre Tools und ruft sie auf. Ersetzt, was die Claude-CLI sonst selbst übernimmt.
import { mcpCommand, killTree } from './platform.js';
import { spawn } from 'node:child_process';

const PROTOCOL = '2025-06-18';
const CLIENT = { name: 'open-bot', version: '1.0.0' };

class StdioClient {
  constructor(name, cfg) {
    this.name = name;
    this.cfg = cfg;
    this.next = 1;
    this.pending = new Map();
    this.buf = '';
    this.err = '';
    this.dead = false;
  }
  async start(timeoutMs = 60000) {
    const mc = mcpCommand(this.cfg.command, this.cfg.args || []);
    this.child = spawn(mc.command, mc.args, { env: { ...process.env, ...(this.cfg.env || {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (d) => {
      this.buf += d.toString();
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (!line) continue;
        try {
          const m = JSON.parse(line);
          const p = m.id !== undefined && this.pending.get(m.id);
          if (p) {
            this.pending.delete(m.id);
            m.error ? p.reject(new Error(m.error.message || 'MCP-Fehler')) : p.resolve(m.result);
          }
        } catch {
          /* keine JSON-Zeile */
        }
      }
    });
    this.child.stderr.on('data', (d) => (this.err = (this.err + d.toString()).slice(-2000)));
    const gone = (why) => {
      this.dead = true;
      for (const p of this.pending.values()) p.reject(new Error(why));
      this.pending.clear();
    };
    this.child.on('error', (e) => gone(`${this.name}: konnte nicht gestartet werden (${e.code || e.message})`));
    this.child.on('close', () => gone(`${this.name}: beendet${this.err ? ` – ${this.err.trim().split('\n').pop().slice(0, 200)}` : ''}`));
    await this.request('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: CLIENT }, timeoutMs);
    this.notify('notifications/initialized');
  }
  notify(method) {
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n');
  }
  request(method, params, timeoutMs = 120000) {
    if (this.dead) return Promise.reject(new Error(`${this.name}: nicht verbunden`));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${this.name}: keine Antwort auf ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve: (v) => (clearTimeout(t), resolve(v)), reject: (e) => (clearTimeout(t), reject(e)) });
      try {
        this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      } catch (e) {
        this.pending.delete(id);
        clearTimeout(t);
        reject(e);
      }
    });
  }
  close() {
    this.dead = true;
    try {
      killTree(this.child);
    } catch {
      /* schon beendet */
    }
  }
}

class HttpClient {
  constructor(name, cfg) {
    this.name = name;
    this.cfg = cfg;
    this.next = 1;
    this.session = '';
    this.dead = false;
  }
  async post(body, timeoutMs) {
    const res = await fetch(this.cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(this.cfg.headers || {}), ...(this.session ? { 'Mcp-Session-Id': this.session } : {}), 'MCP-Protocol-Version': PROTOCOL },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`${this.name}: ${res.status === 401 || res.status === 403 ? 'Zugriff verweigert' : 'HTTP ' + res.status}`);
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.session = sid;
    const text = await res.text();
    if (!text.trim()) return null;
    if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
      let found = null;
      for (const chunk of text.split(/\r?\n\r?\n/)) {
        const data = chunk.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
        if (!data) continue;
        try {
          const m = JSON.parse(data);
          if (m.id === body.id) found = m;
        } catch {
          /* weiter */
        }
      }
      return found;
    }
    return JSON.parse(text);
  }
  async start(timeoutMs = 60000) {
    await this.request('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: CLIENT }, timeoutMs);
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' }, timeoutMs).catch(() => {});
  }
  async request(method, params, timeoutMs = 120000) {
    const id = this.next++;
    const m = await this.post({ jsonrpc: '2.0', id, method, params }, timeoutMs);
    if (!m) throw new Error(`${this.name}: leere Antwort`);
    if (m.error) throw new Error(m.error.message || 'MCP-Fehler');
    return m.result;
  }
  close() {
    this.dead = true;
  }
}

/** Verbindet einen Server aus einer MCP-Konfiguration und liest seine Tools. */
export async function connectMcp(name, cfg, timeoutMs = 60000) {
  const c = cfg.type === 'http' || cfg.url ? new HttpClient(name, cfg) : new StdioClient(name, cfg);
  try {
    await c.start(timeoutMs);
    const tools = [];
    let cursor;
    for (let i = 0; i < 10; i++) {
      const r = await c.request('tools/list', cursor ? { cursor } : {}, timeoutMs);
      tools.push(...(r?.tools || []));
      cursor = r?.nextCursor;
      if (!cursor) break;
    }
    c.tools = tools;
    return c;
  } catch (e) {
    c.close();
    throw e;
  }
}

/** Tool aufrufen; liefert Text und ob es ein Fehler war. */
export async function callMcpTool(client, tool, args, timeoutMs = 120000) {
  const r = await client.request('tools/call', { name: tool, arguments: args || {} }, timeoutMs);
  const parts = (r?.content || []).map((p) => (p.type === 'text' ? p.text : p.type === 'image' ? '[Bild]' : p.type === 'resource' ? JSON.stringify(p.resource).slice(0, 2000) : JSON.stringify(p).slice(0, 2000)));
  let text = parts.join('\n');
  if (!text && r?.structuredContent) text = JSON.stringify(r.structuredContent);
  return { text, isError: !!r?.isError };
}

/**
 * Hält Verbindungen zu Apps offen, damit nicht jeder Bot-Zug neue Programme startet (npx, Browser …).
 * Nach 10 Minuten ohne Nutzung werden sie beendet. Der Schlüssel enthält die Konfiguration.
 */
export function createPool({ idleMs = 10 * 60e3 } = {}) {
  const entries = new Map();
  const sweep = setInterval(() => {
    for (const [k, e] of entries) {
      if (Date.now() - e.last > idleMs) {
        e.client.then((c) => c.close()).catch(() => {});
        entries.delete(k);
      }
    }
  }, 60e3);
  sweep.unref();
  return {
    async get(name, cfg, timeoutMs) {
      const key = name + '|' + JSON.stringify(cfg);
      let e = entries.get(key);
      if (e) {
        const c = await e.client.catch(() => null);
        if (c && !c.dead) {
          e.last = Date.now();
          return c;
        }
        entries.delete(key);
      }
      e = { last: Date.now(), client: connectMcp(name, cfg, timeoutMs) };
      entries.set(key, e);
      try {
        return await e.client;
      } catch (err) {
        entries.delete(key);
        throw err;
      }
    },
    closeAll() {
      for (const e of entries.values()) e.client.then((c) => c.close()).catch(() => {});
      entries.clear();
      clearInterval(sweep);
    },
  };
}
