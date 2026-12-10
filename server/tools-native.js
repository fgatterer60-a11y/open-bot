// Eingebaute Werkzeuge der Bots (Ersatz für die Werkzeuge der Claude-CLI): Dateien, Suche, Web, Terminal.
// Ob eine Aktion erlaubt ist, entscheidet nicht dieses Modul, sondern die Freigabe-Regeln der App (engine.js);
// der Runner fragt vor jedem Aufruf nach. Hier steht nur, was die Werkzeuge tun.
import { shellCommand, killTree, IS_WIN } from './platform.js';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { spawn } from 'node:child_process';

const MAX_OUT = 30000;
const clip = (s, n = MAX_OUT) => (String(s).length > n ? String(s).slice(0, n) + `\n… (gekürzt, ${String(s).length - n} Zeichen mehr)` : String(s));
const obj = (properties, required = []) => ({ type: 'object', properties, required });
const str = (description) => ({ type: 'string', description });

export const NATIVE = {
  Read: {
    description: 'Liest eine Textdatei. Gibt Zeilen mit Nummern zurück. Mit offset (ab Zeile, 1-basiert) und limit lassen sich lange Dateien stückweise lesen.',
    parameters: obj({ file_path: str('Pfad der Datei (relativ zum Computer-Ordner oder absolut)'), offset: { type: 'number' }, limit: { type: 'number' } }, ['file_path']),
  },
  Write: {
    description: 'Schreibt eine Datei (legt sie an oder ersetzt sie komplett). Legt fehlende Ordner an.',
    parameters: obj({ file_path: str('Pfad der Datei'), content: str('Vollständiger neuer Inhalt') }, ['file_path', 'content']),
  },
  Edit: {
    description: 'Ersetzt Text in einer Datei. old_string muss genau einmal vorkommen (oder replace_all setzen).',
    parameters: obj({ file_path: str('Pfad der Datei'), old_string: str('Zu ersetzender Text, exakt'), new_string: str('Neuer Text'), replace_all: { type: 'boolean' } }, ['file_path', 'old_string', 'new_string']),
  },
  Glob: {
    description: 'Findet Dateien nach Muster, z. B. "**/*.md" oder "src/**/*.{js,ts}". Neueste zuerst.',
    parameters: obj({ pattern: str('Glob-Muster'), path: str('Ordner, in dem gesucht wird (Standard: Computer-Ordner)') }, ['pattern']),
  },
  Grep: {
    description: 'Durchsucht Dateien nach einem regulären Ausdruck. output_mode "files_with_matches" (Standard) oder "content" (Zeilen mit Nummern).',
    parameters: obj({ pattern: str('Regulärer Ausdruck'), path: str('Datei oder Ordner'), glob: str('Nur Dateien, die zu diesem Muster passen, z. B. "*.js"'), output_mode: { type: 'string', enum: ['files_with_matches', 'content'] }, '-i': { type: 'boolean' }, head_limit: { type: 'number' } }, ['pattern']),
  },
  WebFetch: {
    description: 'Lädt eine Webseite und gibt ihren Text zurück (Links in Klammern). Nur http und https.',
    parameters: obj({ url: str('Vollständige Adresse'), max_chars: { type: 'number' } }, ['url']),
  },
  WebSearch: {
    description: 'Sucht im Web und gibt Titel, Adresse und Ausschnitt der besten Treffer zurück.',
    parameters: obj({ query: str('Suchanfrage') }, ['query']),
  },
  Bash: {
    description: 'Führt einen Shell-Befehl im Computer-Ordner aus und gibt die Ausgabe zurück. Jeder Befehl braucht die Freigabe des Nutzers.',
    parameters: obj({ command: str('Der Befehl'), timeout: { type: 'number', description: 'Millisekunden, höchstens 600000' } }, ['command']),
  },
};

const abs = (cwd, p) => path.resolve(cwd, String(p || '.'));

// ---------- Glob ----------
function globToRegex(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const j = pattern.indexOf('}', i);
      if (j > i) {
        re += '(?:' + pattern.slice(i + 1, j).split(',').map((x) => x.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|') + ')';
        i = j;
      } else re += '\\{';
    } else re += c.replace(/[.+^$()|[\]\\}]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}
const SKIP = new Set(['node_modules', '.git', '.DS_Store']);
async function walk(root, limit = 20000) {
  const out = [];
  const stack = [root];
  while (stack.length && out.length < limit) {
    const dir = stack.pop();
    let ents;
    try {
      ents = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      if (SKIP.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) out.push(p);
    }
  }
  return out;
}

// ---------- Web ----------
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fe80') || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('::ffff:127.') || v.startsWith('::ffff:10.') || v.startsWith('::ffff:192.168.') || v.startsWith('::ffff:169.254.');
}
/** Weist Adressen im eigenen Rechner oder Netz ab (Schutz davor, dass ein Webtext den Bot auf interne Dienste lenkt). */
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Nur http und https.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error('Adressen im eigenen Netz sind gesperrt.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('Adressen im eigenen Netz sind gesperrt.');
}
async function fetchText(url, { timeoutMs = 20000, maxBytes = 3_000_000, headers = {}, publicOnly = true } = {}) {
  let u = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    if (publicOnly) await assertPublic(u);
    const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OpenBot/1.0)', Accept: 'text/html,text/plain,application/json,*/*;q=0.5', ...headers } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      u = new URL(res.headers.get('location'), u);
      continue;
    }
    if (!res.ok) throw new Error(`Die Seite antwortet mit ${res.status}.`);
    const type = res.headers.get('content-type') || '';
    if (/^(image|video|audio)\//.test(type) || /pdf|zip|octet-stream/.test(type)) throw new Error(`Dieser Dateityp (${type.split(';')[0]}) lässt sich nicht als Text lesen.`);
    const reader = res.body.getReader();
    const chunks = [];
    let n = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > maxBytes) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    return { type, text: Buffer.concat(chunks).toString('utf8'), url: u.href };
  }
  throw new Error('Zu viele Weiterleitungen.');
}
const entities = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff)));
export function htmlToText(html) {
  let s = html.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, t) => {
    const text = t.replace(/<[^>]+>/g, '').trim();
    return text && /^https?:/.test(href) ? `${text} (${href})` : text;
  });
  s = s.replace(/<\/(p|div|section|article|li|tr|h[1-6]|br|ul|ol|table)>|<br\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, '');
  return entities(s).replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function webSearch(query, searchUrl) {
  if (searchUrl) {
    // Eigene SearXNG-Instanz (JSON-Ausgabe muss dort aktiviert sein). Darf im eigenen Netz liegen.
    const r = await fetchText(`${searchUrl}/search?format=json&q=${encodeURIComponent(query)}`, { publicOnly: false, headers: { Accept: 'application/json' } });
    const j = JSON.parse(r.text);
    const list = (j.results || []).slice(0, 8).map((x, i) => `${i + 1}. ${x.title}\n   ${x.url}\n   ${String(x.content || '').slice(0, 300)}`);
    return list.join('\n') || 'Keine Treffer.';
  }
  const r = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  let m;
  while ((m = re.exec(r.text)) && out.length < 8) {
    let href = entities(m[1]);
    const u = /[?&]uddg=([^&]+)/.exec(href);
    if (u) href = decodeURIComponent(u[1]);
    else if (href.startsWith('//')) href = 'https:' + href;
    out.push(`${out.length + 1}. ${htmlToText(m[2])}\n   ${href}\n   ${htmlToText(m[3] || '').slice(0, 300)}`);
  }
  return out.join('\n') || 'Keine Treffer gefunden (die Suchseite hat sich eventuell geändert; in den Einstellungen lässt sich eine eigene SearXNG-Adresse eintragen).';
}

// ---------- Ausführung ----------
const SECRET_ENV = /KEY|TOKEN|SECRET|PASSWORD|OPENBOT_|OPEN_API/i;
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET_ENV.test(k)));

/**
 * @returns {Promise<{content: string, isError?: boolean}>}
 */
export async function runNative(name, input, { cwd, signal, provider, onChild }) {
  try {
    switch (name) {
      case 'Read': {
        const f = abs(cwd, input.file_path);
        const st = await fsp.stat(f);
        if (st.isDirectory()) return { content: 'Das ist ein Ordner. Nutze Glob.', isError: true };
        if (st.size > 5_000_000) return { content: 'Datei zu groß (über 5 MB). Nutze Grep oder Bash.', isError: true };
        const buf = await fsp.readFile(f);
        if (buf.includes(0)) return { content: 'Das ist keine Textdatei.', isError: true };
        const lines = buf.toString('utf8').split('\n');
        const from = Math.max(1, Math.floor(input.offset) || 1);
        const lim = Math.min(2000, Math.max(1, Math.floor(input.limit) || 2000));
        const slice = lines.slice(from - 1, from - 1 + lim);
        const body = slice.map((l, i) => `${String(from + i).padStart(6)}\t${l.length > 2000 ? l.slice(0, 2000) + '…' : l}`).join('\n');
        return { content: clip(body || '(leere Datei)') + (from - 1 + lim < lines.length ? `\n… weitere Zeilen ab ${from + lim}` : '') };
      }
      case 'Write': {
        const f = abs(cwd, input.file_path);
        if (typeof input.content !== 'string') return { content: 'content fehlt.', isError: true };
        await fsp.mkdir(path.dirname(f), { recursive: true });
        await fsp.writeFile(f, input.content);
        return { content: `Datei geschrieben: ${f} (${input.content.length} Zeichen)` };
      }
      case 'Edit': {
        const f = abs(cwd, input.file_path);
        const old = String(input.old_string ?? '');
        if (!old) return { content: 'old_string fehlt.', isError: true };
        const text = await fsp.readFile(f, 'utf8');
        const n = text.split(old).length - 1;
        if (!n) return { content: 'old_string kommt in der Datei nicht vor.', isError: true };
        if (n > 1 && !input.replace_all) return { content: `old_string kommt ${n}-mal vor. Mach ihn eindeutiger oder setze replace_all.`, isError: true };
        await fsp.writeFile(f, input.replace_all ? text.split(old).join(String(input.new_string ?? '')) : text.replace(old, () => String(input.new_string ?? '')));
        return { content: `Datei geändert: ${f}${n > 1 ? ` (${n} Stellen)` : ''}` };
      }
      case 'Glob': {
        const root = abs(cwd, input.path);
        const re = globToRegex(String(input.pattern || '*'));
        const files = (await walk(root)).filter((p) => re.test(path.relative(root, p).split(path.sep).join('/')));
        const withTime = await Promise.all(files.map(async (p) => ({ p, t: (await fsp.stat(p).catch(() => ({ mtimeMs: 0 }))).mtimeMs })));
        withTime.sort((a, b) => b.t - a.t);
        return { content: withTime.slice(0, 200).map((x) => x.p).join('\n') || 'Keine Dateien gefunden.' };
      }
      case 'Grep': {
        let re;
        try {
          re = new RegExp(String(input.pattern), input['-i'] ? 'i' : '');
        } catch (e) {
          return { content: `Ungültiger Ausdruck: ${e.message}`, isError: true };
        }
        const root = abs(cwd, input.path);
        const st = await fsp.stat(root);
        const files = st.isFile() ? [root] : await walk(root);
        const gre = input.glob ? globToRegex(String(input.glob).includes('/') ? input.glob : '**/' + input.glob) : null;
        const limit = Math.min(500, Math.max(1, Math.floor(input.head_limit) || 100));
        const content = input.output_mode === 'content';
        const out = [];
        for (const f of files) {
          if (out.length >= limit) break;
          if (gre && !gre.test(path.relative(st.isFile() ? path.dirname(root) : root, f).split(path.sep).join('/'))) continue;
          let text;
          try {
            if ((await fsp.stat(f)).size > 1_000_000) continue;
            text = await fsp.readFile(f, 'utf8');
          } catch {
            continue;
          }
          if (text.includes('\0')) continue;
          const lines = text.split('\n');
          const hits = [];
          for (let i = 0; i < lines.length && hits.length < 50; i++) if (re.test(lines[i])) hits.push(`${f}:${i + 1}:${lines[i].slice(0, 300)}`);
          if (hits.length) out.push(...(content ? hits : [f]));
        }
        return { content: out.slice(0, limit).join('\n') || 'Keine Treffer.' };
      }
      case 'WebFetch': {
        const r = await fetchText(String(input.url));
        const text = /html/i.test(r.type) || /^\s*</.test(r.text) ? htmlToText(r.text) : r.text;
        return { content: clip(text, Math.min(60000, Math.max(1000, Math.floor(input.max_chars) || 30000))) || '(leere Seite)' };
      }
      case 'WebSearch':
        return { content: await webSearch(String(input.query), provider?.searchUrl || '') };
      case 'Bash': {
        const cmd = String(input.command || '');
        if (!cmd.trim()) return { content: 'command fehlt.', isError: true };
        const timeout = Math.min(600000, Math.max(1000, Math.floor(input.timeout) || 120000));
        return await new Promise((resolve) => {
          const sh = shellCommand(cmd);
          const child = spawn(sh.file, sh.args, { windowsVerbatimArguments: IS_WIN, cwd, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
          onChild?.(child);
          let out = '';
          let timedOut = false;
          const add = (d) => {
            out += d.toString();
            if (out.length > 200000) out = out.slice(-200000);
          };
          child.stdout.on('data', add);
          child.stderr.on('data', add);
          const t = setTimeout(() => {
            timedOut = true;
            killTree(child);
          }, timeout);
          const onAbort = () => killTree(child);
          signal?.addEventListener('abort', onAbort, { once: true });
          child.on('error', (e) => {
            clearTimeout(t);
            resolve({ content: `Befehl konnte nicht gestartet werden: ${e.message}`, isError: true });
          });
          child.on('close', (code) => {
            clearTimeout(t);
            signal?.removeEventListener('abort', onAbort);
            const tail = timedOut ? `\n[Zeitlimit ${timeout / 1000} s erreicht]` : code ? `\n[Beendet mit Code ${code}]` : '';
            resolve({ content: clip(out.trim() || '(keine Ausgabe)') + tail, isError: timedOut || !!code });
          });
        });
      }
      default:
        return { content: `Unbekanntes Werkzeug: ${name}`, isError: true };
    }
  } catch (e) {
    return { content: `Fehler: ${e.code === 'ENOENT' ? 'Datei oder Ordner nicht gefunden' : e.message}`, isError: true };
  }
}
