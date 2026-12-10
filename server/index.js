// Open-Bot-Server: statische App, REST-API, WebSocket, Bot-Engine.
// Lauscht nur auf 127.0.0.1 – nach außen (öffentliches HTTPS) gibt ihn `tailscale funnel` frei.
// Alles außer Login-Seite, Webhook-Aufrufen (eigener Schlüssel) und öffentlich geteilten Seiten verlangt Anmeldung.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { TAILSCALE_PATHS } from './platform.js';
import { WebSocketServer } from 'ws';
import { createPush } from './push.js';
import { createAuth } from './auth.js';
import { createStore, uid, COLORS, SHAPES } from './store.js';
import { createEngine } from './engine.js';
import { createProvider } from './provider.js';
import { configureRunner, closeRunner } from './runner.js';
import { pingModel, listModels, LlmError, friendlyError, classifyThrown } from './llm.js';
import { createRoutines } from './routines.js';
import { createTools, mimeOf } from './tools.js';
import { templates as localTemplates } from './templates.js';
import { kitFor, kitIdForName } from './kits.js';
import { INTRO_USES, introPlan, introFacts } from './intro-plan.js';
import { cleanAbilities, applyAbilities } from './abilities.js';
import { recommendedView, installRecommended } from './recommended.js';
import { checkApp } from './mcp-check.js';
import { createUpdater } from './updater.js';
import { createSupabase } from './supabase.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.OPENBOT_DATA ? path.resolve(process.env.OPENBOT_DATA) : path.join(ROOT, 'data');
const COMPUTER_DIR = process.env.OPENBOT_COMPUTER ? path.resolve(process.env.OPENBOT_COMPUTER) : path.join(ROOT, 'computer');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 10453);

const store = createStore(DATA_DIR);
const db = store.db;
const push = createPush(DATA_DIR);
const updater = createUpdater({ root: ROOT, dataDir: DATA_DIR, onRestart: () => { closeRunner(); store.flush(); setTimeout(() => process.exit(0), 300); } });
const sb = createSupabase(DATA_DIR);
const auth = createAuth(DATA_DIR, { external: (email) => (email === undefined ? sb.configured() : sb.configured() && sb.allowed(email)) });

// ---------- WebSocket-Verteiler ----------
const clients = new Set(); // { ws, visible, chat }
function broadcast(obj) {
  const s = JSON.stringify(obj);
  for (const c of clients) if (c.ws.readyState === 1) c.ws.send(s);
}

const provider = createProvider(DATA_DIR);
configureRunner({ provider });
const engine = createEngine({ store, push, root: ROOT, dataDir: DATA_DIR, computerDir: COMPUTER_DIR, port: PORT, broadcast });
engine.presence.viewing = (chatId) => [...clients].some((c) => c.visible && c.chat === chatId);
engine.presence.anyone = () => [...clients].some((c) => c.visible);

let publicUrl = process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : null;
const routines = createRoutines({ store, engine, broadcast, getPublicUrl: () => publicUrl });
const handleTool = createTools({ store, engine, routines, push, broadcast });

function detectPublicUrl() {
  if (process.env.PUBLIC_URL) return Promise.resolve(publicUrl);
  const candidates = TAILSCALE_PATHS;
  return new Promise((resolve) => {
    const tryNext = (i) => {
      if (i >= candidates.length) return resolve(publicUrl);
      execFile(candidates[i], ['status', '--json'], { timeout: 4000 }, (err, stdout) => {
        if (err) return tryNext(i + 1);
        try {
          const name = JSON.parse(stdout)?.Self?.DNSName?.replace(/\.$/, '');
          if (name) {
            const fp = Number(process.env.FUNNEL_PORT || 443); // Funnel erlaubt nur 443, 8443 und 10000
            publicUrl = fp === 443 ? `https://${name}` : `https://${name}:${fp}`;
          }
        } catch {
          /* ignorieren */
        }
        resolve(publicUrl);
      });
    };
    tryNext(0);
  });
}

// ---------- Hilfen ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon',
};
function sendJson(res, status, body) {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(s);
}
async function readBody(req, max = 1_000_000) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > max) throw Object.assign(new Error('Die Anfrage ist zu groß. Nimm weniger oder kleinere Anhänge.'), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}
const readJson = async (req, max) => {
  const t = await readBody(req, max);
  if (!t) return {};
  try {
    return JSON.parse(t);
  } catch {
    throw Object.assign(new Error('Die Anfrage war unvollständig. Lade die App neu und versuch es noch einmal.'), { status: 400 });
  }
};
function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || '?';
}
const isLocalHost = (h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h || '');
const isLoopback = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'];

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const allowed = [req.headers.host, req.headers['x-forwarded-host'], publicUrl && new URL(publicUrl).host].filter(Boolean);
  return allowed.includes(host);
}

const OPEN_PATHS = new Set(['/login.html', '/login.js', '/style.css', '/chars.js', '/i18n.js', '/i18n-en.js', '/errors.js', '/manifest.webmanifest', '/sw.js', '/api/login', '/api/auth', '/favicon.ico']);
const isOpen = (p) => OPEN_PATHS.has(p) || /^\/icons\/[\w.-]+\.png$/.test(p);

// ---------- Rollen-Sets für bestehende Bots (einmalig) ----------
const kitMigration = [];
if (!db.settings.kitsMigrated) {
  for (const b of Object.values(db.bots)) {
    const id = kitIdForName(b.name);
    const k = id && !b.tools && !b.skills && kitFor(id, db.settings.language);
    if (!k) continue;
    applyAbilities(b, cleanAbilities(k, []));
    b.kit = id;
    kitMigration.push(`${b.name} → ${id}`);
  }
  db.settings.kitsMigrated = true;
  store.save();
  if (kitMigration.length) console.log('Rollen-Sets zugeordnet:', kitMigration.join(', '));
}

// ---------- Anzeige-Formen ----------
const botView = (b) => ({
  id: b.id, name: b.name, label: b.label, shape: b.shape, color: b.color, job: b.job, section: b.section || '', pinned: !!b.pinned, liked: !!b.liked, hidden: !!b.hidden,
  team: b.team && db.chats[b.team]?.team ? b.team : null, notifications: b.notifications !== false, model: b.model || '', createdAt: b.createdAt, memoryCount: b.memory.length, primary: db.primaryBotId === b.id,
  tools: Array.isArray(b.tools) ? b.tools : null, toolGroups: Array.isArray(b.toolGroups) ? b.toolGroups : null, appsOff: b.appsOff || [], skills: b.skills || [], kit: b.kit || kitIdForName(b.name) || '',
});
function stateView() {
  return {
    recovered: store.recovered || null,
    settings: db.settings,
    bots: Object.values(db.bots).map(botView),
    chats: Object.values(db.chats).map((c) => engine.chatSummary(c)),
    sections: db.sections,
    primaryBotId: db.primaryBotId,
    limits: null,
    provider: { configured: provider.configured(), local: provider.view().local },
    update: updater.brief(),
    account: { configured: sb.configured() },
    aboutCount: db.about.length,
    introDone: !!db.introDone,
    publicUrl,
    pushKey: push.publicKey,
    computer: engine.COMPUTER,
    templates: localTemplates(db.settings.language),
    timezone: engine.tz(),
  };
}

function libraryFor(b) {
  const items = [];
  const chat = db.chats[engine.botChatId(b.id)];
  const pinned = new Set(b.libPins || []);
  for (const p of Object.values(db.pages)) if (p.botId === b.id) items.push({ key: 'page:' + p.id, type: 'page', title: p.title, at: p.updatedAt || p.createdAt, share: p.share ? 'link' : 'private', pageId: p.id });
  const seen = new Set();
  const addFile = (rel, at, name) => {
    if (seen.has(rel)) return;
    const abs = path.join(engine.COMPUTER, rel);
    if (!fs.existsSync(abs)) return;
    seen.add(rel);
    const mime = mimeOf(rel);
    const media = /^(image|video|audio)\//.test(mime);
    items.push({ key: 'file:' + rel, type: media ? 'media' : 'file', title: name || path.basename(rel), path: rel, mime, at, size: fs.statSync(abs).size });
  };
  for (const f of b.files || []) addFile(f.path, f.at);
  const links = new Map();
  if (chat) {
    for (const m of store.messages(chat.id)) {
      if (m.kind === 'file' && m.botId === b.id) addFile(m.path, m.at, m.name);
      if (m.role === 'bot' && m.botId === b.id && m.text) for (const u of m.text.match(/https?:\/\/[^\s)>\]"']+/g) || []) links.set(u.replace(/[.,;:]+$/, ''), m.at);
    }
  }
  for (const [u, at] of links) items.push({ key: 'link:' + u, type: 'link', title: u, url: u, at });
  for (const it of items) it.pinned = pinned.has(it.key);
  return items.sort((a, b2) => b2.at - a.at);
}

function search(q) {
  q = q.toLowerCase().trim();
  const out = { messages: [], bots: [], groups: [], files: [], routines: [] };
  if (!q) return out;
  for (const b of Object.values(db.bots)) if (b.name.toLowerCase().includes(q) || (b.label || '').toLowerCase().includes(q)) out.bots.push(botView(b));
  for (const c of Object.values(db.chats)) {
    if (c.type === 'group' && c.name.toLowerCase().includes(q)) out.groups.push(engine.chatSummary(c));
    for (const m of store.messages(c.id).slice(-2000)) {
      if (out.messages.length >= 40) break;
      const t = String(m.text || m.title || m.summary || '');
      const i = t.toLowerCase().indexOf(q);
      if (i >= 0 && (m.kind === 'text' || m.kind === 'page' || m.kind === 'file')) out.messages.push({ chatId: c.id, msgId: m.id, at: m.at, botId: m.botId || null, who: m.role === 'user' ? 'Du' : db.bots[m.botId]?.name || '', snippet: t.slice(Math.max(0, i - 40), i + 80) });
    }
  }
  for (const b of Object.values(db.bots)) for (const it of libraryFor(b)) if ((it.type === 'file' || it.type === 'media') && it.title.toLowerCase().includes(q)) out.files.push({ ...it, botId: b.id });
  for (const r of Object.values(db.routines)) if (r.name.toLowerCase().includes(q) || r.instruction.toLowerCase().includes(q)) out.routines.push(routines.view(r));
  out.messages.sort((a, b) => b.at - a.at);
  return out;
}

function usageView() {
  const weekAgo = Date.now() - 7 * 86400e3;
  const rows = db.usage.filter((u) => u.at >= weekAgo);
  const by = (key) => {
    const m = new Map();
    for (const u of rows) {
      const k = u[key] || '–';
      const e = m.get(k) || { key: k, runs: 0, tokens: 0, cost: 0 };
      e.runs++;
      e.tokens += (u.inTok || 0) + (u.outTok || 0);
      e.cost += u.cost || 0;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.runs - a.runs);
  };
  return {
    limits: null,
    week: { runs: rows.length, tokens: rows.reduce((n, u) => n + (u.inTok || 0) + (u.outTok || 0), 0) },
    byBot: by('botId').map((e) => ({ ...e, name: db.bots[e.key]?.name || (e.key === '–' ? 'Verteilung' : '?') })),
    bySource: by('source'),
    daily: Array.from({ length: 7 }, (_, i) => {
      const d0 = new Date();
      d0.setHours(0, 0, 0, 0);
      const from = d0.getTime() - (6 - i) * 86400e3;
      return { day: from, runs: db.usage.filter((u) => u.at >= from && u.at < from + 86400e3).length };
    }),
  };
}

// ---------- Skills (echte Claude-Skills im Computer-Ordner) ----------
const SKILLS_DIR = path.join(engine.COMPUTER, '.claude', 'skills');
function listSkills() {
  const out = [];
  for (const d of fs.existsSync(SKILLS_DIR) ? fs.readdirSync(SKILLS_DIR) : []) {
    const f = path.join(SKILLS_DIR, d, 'SKILL.md');
    if (!fs.existsSync(f)) continue;
    const t = fs.readFileSync(f, 'utf8');
    const desc = /description:\s*(.+)/.exec(t)?.[1] || '';
    out.push({ name: d, description: desc, body: t.replace(/^---[\s\S]*?---\s*/, ''), at: fs.statSync(f).mtimeMs });
  }
  return out.sort((a, b) => b.at - a.at);
}

// ---------- Dateien ----------
const UP_LIMITS = { image: 25 * 1024 * 1024, video: 1024 ** 3, other: 250 * 1024 * 1024 };
async function saveUpload(req, name) {
  name = path.basename(String(name || 'datei')).replace(/[^\w.\- äöüÄÖÜß()]/g, '_').slice(0, 120) || 'datei';
  const mime = mimeOf(name);
  const limit = mime.startsWith('image/') ? UP_LIMITS.image : mime.startsWith('video/') ? UP_LIMITS.video : UP_LIMITS.other;
  const day = new Date().toISOString().slice(0, 10);
  const dir = path.join(engine.COMPUTER, 'uploads', day);
  await fsp.mkdir(dir, { recursive: true });
  let target = path.join(dir, name);
  for (let i = 1; fs.existsSync(target); i++) target = path.join(dir, name.replace(/(\.[^.]*)?$/, `-${i}$1`));
  let n = 0;
  const out = fs.createWriteStream(target);
  req.on('data', (c) => {
    n += c.length;
    if (n > limit) req.destroy(new Error('zu groß'));
  });
  try {
    await pipeline(req, out);
  } catch {
    await fsp.rm(target, { force: true });
    throw Object.assign(new Error(`Die Datei ist zu groß (Bilder bis ${UP_LIMITS.image / 1048576} MB, Videos bis 1 GB, sonst bis 250 MB)`), { status: 413 });
  }
  return { name: path.basename(target), path: path.relative(engine.COMPUTER, target), size: n, mime };
}
const safeComputerPath = (rel) => {
  const abs = path.resolve(engine.COMPUTER, String(rel || ''));
  return abs === engine.COMPUTER || abs.startsWith(engine.COMPUTER + path.sep) ? abs : null;
};
function serveFile(req, res, abs, { download = false, name } = {}) {
  let st;
  try {
    st = fs.statSync(abs);
  } catch {
    return sendJson(res, 404, { error: 'nicht gefunden' });
  }
  if (!st.isFile()) return sendJson(res, 404, { error: 'keine Datei' });
  const mime = mimeOf(abs);
  const risky = /html|svg|xml|javascript/.test(mime) || /\.(html?|svg|xml|js)$/i.test(abs);
  const headers = { 'Content-Type': risky ? 'text/plain; charset=utf-8' : mime, 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=60' };
  if (risky || download) {
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name || path.basename(abs))}`;
    headers['Content-Security-Policy'] = 'sandbox';
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(abs).pipe(res);
}
function servePage(res, id) {
  const f = store.pageFile(id);
  if (!fs.existsSync(f)) return sendJson(res, 404, { error: 'Seite nicht gefunden' });
  res.removeHeader('X-Frame-Options'); // Einbetten regelt frame-ancestors unten
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox allow-scripts; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; connect-src 'none'; frame-ancestors 'self'",
  });
  fs.createReadStream(f).pipe(res);
}

// ---------- Routen ----------
const routesList = [];
const route = (method, pattern, handler) => routesList.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });

const needBot = (id) => {
  const b = db.bots[id];
  if (!b) throw Object.assign(new Error('Bot nicht gefunden'), { status: 404 });
  return b;
};
const needChat = (id) => {
  const c = db.chats[id];
  if (!c) throw Object.assign(new Error('Chat nicht gefunden'), { status: 404 });
  return c;
};

route('GET', '/api/state', async (req, res) => sendJson(res, 200, stateView()));

// Bots
route('POST', '/api/bots', async (req, res) => {
  const b = await readJson(req);
  const bot = engine.createBot({ name: b.name, label: b.label, shape: b.shape, color: b.color, job: b.job, primary: !!b.primary, kit: b.kit, tools: b.tools, toolGroups: b.toolGroups, skills: b.skills, appsOff: b.appsOff });
  if (bot.job) {
    const c = engine.ensureBotChat(bot.id);
    engine.enqueue({ chatId: c.id, botId: bot.id, source: 'user', hops: 0, prompt: `Das ist deine Aufgabe: ${bot.job}\n\nMerke sie dir mit dem Tool remember und stell dich mir in ein bis zwei Sätzen vor. Frag nach, was du für den Start noch brauchst.` });
  }
  sendJson(res, 201, botView(bot));
});
route('PATCH', '/api/bots/:id', async (req, res, p) => {
  const b = needBot(p.id);
  const d = await readJson(req);
  if (d.name !== undefined) {
    const n = String(d.name).trim().slice(0, 40);
    if (!n) throw Object.assign(new Error('Name fehlt'), { status: 400 });
    if (Object.values(db.bots).some((x) => x.id !== b.id && x.name.toLowerCase() === n.toLowerCase())) throw Object.assign(new Error('Ein Bot mit diesem Namen gibt es schon'), { status: 409 });
    b.name = n;
  }
  if (d.label !== undefined) b.label = String(d.label).slice(0, 40);
  if (d.job !== undefined) b.job = String(d.job).slice(0, 2000);
  if (SHAPES.includes(d.shape)) b.shape = d.shape;
  if (COLORS.includes(d.color)) b.color = d.color;
  if (typeof d.pinned === 'boolean') b.pinned = d.pinned;
  if (typeof d.liked === 'boolean') b.liked = d.liked;
  if (typeof d.hidden === 'boolean') b.hidden = d.hidden;
  if (typeof d.notifications === 'boolean') b.notifications = d.notifications;
  if (d.model !== undefined) b.model = ['', 'sonnet', 'haiku', 'opus'].includes(d.model) ? d.model : b.model;
  applyAbilities(b, cleanAbilities(d, Object.keys(db.apps)));
  if (d.section !== undefined) {
    b.section = String(d.section).slice(0, 40);
    if (b.section && !db.sections.includes(b.section)) db.sections.push(b.section);
  }
  store.save();
  broadcast({ type: 'changed', what: 'bots' });
  broadcast({ type: 'chat', chat: engine.chatSummary(engine.ensureBotChat(b.id)) });
  sendJson(res, 200, botView(b));
});
route('DELETE', '/api/bots/:id', async (req, res, p) => {
  needBot(p.id);
  engine.deleteBot(p.id);
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/bots/:id/primary', async (req, res, p) => {
  needBot(p.id);
  db.primaryBotId = p.id;
  store.save();
  broadcast({ type: 'changed', what: 'bots' });
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/bots/:id/kit', async (req, res, p) => {
  const b = needBot(p.id);
  const { id } = await readJson(req);
  if (!id) {
    applyAbilities(b, { tools: null, toolGroups: null, skills: [] });
    delete b.kit;
  } else {
    const k = kitFor(String(id), db.settings.language);
    if (!k) throw Object.assign(new Error('Rollen-Set nicht gefunden'), { status: 404 });
    applyAbilities(b, cleanAbilities(k, []));
    b.kit = String(id);
  }
  store.save();
  broadcast({ type: 'changed', what: 'bots' });
  sendJson(res, 200, botView(b));
});
route('POST', '/api/bots/:id/duplicate', async (req, res, p) => {
  const b = needBot(p.id);
  let name = b.name + ' Kopie';
  for (let i = 2; Object.values(db.bots).some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `${b.name} Kopie ${i}`;
  const nb = engine.createBot({ name, label: b.label, shape: b.shape, color: b.color, job: b.job, tools: b.tools, toolGroups: b.toolGroups, skills: b.skills, appsOff: b.appsOff });
  // Kopie trägt Profil, Einstellungen, Routinen – aber nicht Verlauf und gelerntes Gedächtnis.
  nb.model = b.model;
  if (b.kit) nb.kit = b.kit;
  for (const r of Object.values(db.routines)) if (r.botId === b.id) {
    const nr = { ...JSON.parse(JSON.stringify(r)), id: uid(4), botId: nb.id, runs: [], paused: true };
    if (nr.webhook) nr.webhook = { key: crypto.randomBytes(24).toString('base64url') };
    db.routines[nr.id] = nr;
  }
  store.save();
  broadcast({ type: 'changed', what: 'all' });
  sendJson(res, 201, botView(nb));
});
route('GET', '/api/bots/:id/details', async (req, res, p) => {
  const b = needBot(p.id);
  sendJson(res, 200, { bot: botView(b), memory: b.memory, routines: Object.values(db.routines).filter((r) => r.botId === b.id).map(routines.view), library: libraryFor(b) });
});
route('DELETE', '/api/bots/:id/memory/:mid', async (req, res, p) => {
  const b = needBot(p.id);
  b.memory = b.memory.filter((m) => m.id !== p.mid);
  store.save();
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/bots/:id/library/pin', async (req, res, p) => {
  const b = needBot(p.id);
  const { key } = await readJson(req);
  b.libPins = b.libPins || [];
  b.libPins = b.libPins.includes(key) ? b.libPins.filter((k) => k !== key) : [...b.libPins, key];
  store.save();
  sendJson(res, 200, { ok: true });
});
route('GET', '/api/bots/:id/template', async (req, res, p) => {
  const b = needBot(p.id);
  const t = { openbot: 'bot-template', v: 1, name: b.name, label: b.label, shape: b.shape, color: b.color, job: b.job, model: b.model };
  if (b.tools) t.tools = b.tools;
  if (b.toolGroups) t.toolGroups = b.toolGroups;
  if (b.skills?.length) t.skills = b.skills.map(({ name, description, instructions }) => ({ name, description, instructions }));
  t.routines = Object.values(db.routines).filter((r) => r.botId === b.id).map((r) => ({ name: r.name, instruction: r.instruction, schedule: r.schedule }));
  sendJson(res, 200, t);
});
route('POST', '/api/bots/import', async (req, res) => {
  const t = await readJson(req);
  if ((t.openbot ?? t.crew) !== 'bot-template') throw Object.assign(new Error('Das ist keine Open-Bot-Vorlage'), { status: 400 });
  let name = String(t.name || 'Bot').slice(0, 40);
  for (let i = 2; Object.values(db.bots).some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `${t.name} ${i}`;
  const nb = engine.createBot({ name, label: t.label, shape: t.shape, color: t.color, job: t.job, model: t.model, tools: t.tools, toolGroups: t.toolGroups ?? t.crewGroups, skills: t.skills });
  for (const r of t.routines || []) {
    try {
      const nr = routines.create({ botId: nb.id, name: r.name, instruction: r.instruction, schedule: r.schedule });
      nr.paused = true;
    } catch {
      /* ungültige Routine überspringen */
    }
  }
  store.save();
  sendJson(res, 201, botView(nb));
});
route('POST', '/api/teams/from-template', async (req, res) => {
  const { id } = await readJson(req);
  const tpl = localTemplates(db.settings.language).teams.find((t) => t.id === id);
  if (!tpl) throw Object.assign(new Error('Vorlage nicht gefunden'), { status: 404 });
  const ids = [];
  const fresh = [];
  for (const m of tpl.bots) {
    let name = m.name;
    const existing = Object.values(db.bots).find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (existing) ids.push(existing.id);
    else {
      const nb = engine.createBot({ ...m });
      ids.push(nb.id);
      fresh.push(nb.id);
      const c = engine.ensureBotChat(nb.id);
      engine.enqueue({ chatId: c.id, botId: nb.id, source: 'user', hops: 0, prompt: `Das ist deine Aufgabe: ${nb.job}\n\nMerke sie dir mit remember. Antworte nur mit einem Satz.` });
    }
  }
  const g = engine.createGroup({ name: tpl.name, botIds: ids, leadId: ids[tpl.lead || 0] });
  // Ein Team ist ein einziger Chat: seine neuen Bots arbeiten nur dort (Einzelchats sind nur zum Ansehen).
  g.team = true;
  for (const id of fresh) db.bots[id].team = g.id;
  store.save();
  sendJson(res, 201, engine.chatSummary(g));
});

// Einführung beim ersten Start: wer bist du, wofür, wie sollen die Bots reden. Legt passende Bots an,
// merkt sich die Antworten für alle Bots und lässt die Leitung danach mit Auswahlfragen nachhaken.
route('POST', '/api/intro/plan', async (req, res) => {
  const d = await readJson(req);
  sendJson(res, 200, introPlan(d.uses, localTemplates(db.settings.language), db.settings.language));
});
route('POST', '/api/intro', async (req, res) => {
  const d = await readJson(req);
  if (db.introDone && !d.again) return sendJson(res, 200, { ok: true, already: true });
  if (d.skip) {
    db.introDone = true;
    store.save();
    broadcast({ type: 'changed', what: 'settings' });
    return sendJson(res, 200, { ok: true });
  }
  const en = db.settings.language === 'en';
  const clipT = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const name = clipT(d.name, 60);
  const about = clipT(d.about, 400);
  const uses = [...new Set((Array.isArray(d.uses) ? d.uses : []).filter((u) => INTRO_USES[u]))];
  const tone = d.tone && typeof d.tone === 'object' ? d.tone : {};
  const facts = [];
  if (name) facts.push(en ? `The user's name is ${name}.` : `Der Nutzer heißt ${name}.`);
  if (about) facts.push(en ? `About the user: ${about}` : `Über den Nutzer: ${about}`);
  if (uses.length) facts.push(en ? `The user mainly wants to use Open Bot for: ${uses.join(', ')}.` : `Der Nutzer will Open Bot vor allem nutzen für: ${uses.map((u) => ({ research: 'Recherche', writing: 'Schreiben', coding: 'Programmieren', planning: 'Planen', learning: 'Lernen', review: 'Rückblick und Alltag' })[u]).join(', ')}.`);
  if (tone.address === 'du' || tone.address === 'sie') facts.push(en ? (tone.address === 'sie' ? 'Address the user formally.' : 'Address the user informally.') : tone.address === 'sie' ? 'Sprich den Nutzer mit „Sie“ an.' : 'Sprich den Nutzer mit „du“ an.');
  if (tone.style === 'casual' || tone.style === 'formal') facts.push(en ? (tone.style === 'casual' ? 'Tone: relaxed and friendly.' : 'Tone: factual and neutral.') : tone.style === 'casual' ? 'Tonfall: locker und freundlich.' : 'Tonfall: sachlich und nüchtern.');
  if (tone.length === 'short' || tone.length === 'long') facts.push(en ? (tone.length === 'short' ? 'Keep answers short.' : 'Answers may be detailed.') : tone.length === 'short' ? 'Antworten kurz halten.' : 'Antworten dürfen ausführlich sein.');
  facts.push(...introFacts(d, db.settings.language));
  for (const text of facts) if (!db.about.some((m) => m.text === text)) db.about.push({ id: uid(3), text, at: Date.now() });
  db.about = db.about.slice(-60);
  // Bots und Gruppenchats nach dem Vorschlag (die Auswahl des Nutzers: d.groups = Kennungen der gewünschten Gruppen)
  const tpls = localTemplates(db.settings.language);
  const plan = introPlan(uses, tpls, db.settings.language);
  const idOf = new Map();
  let leader = null;
  for (const pb of plan.bots) {
    const t = tpls.bots.find((x) => x.id === pb.id);
    const existing = Object.values(db.bots).find((b) => b.name.toLowerCase() === t.name.toLowerCase());
    const bot = existing || engine.createBot({ name: t.name, label: t.label, shape: t.shape, color: t.color, job: t.job, primary: t.id === 'leitung', kit: t.id });
    idOf.set(t.id, bot.id);
    if (t.id === 'leitung') leader = bot;
  }
  const wantGroups = new Set(Array.isArray(d.groups) ? d.groups : []);
  for (const g of plan.groups) {
    if (!wantGroups.has(g.id)) continue;
    const members = g.botIds.map((i) => idOf.get(i)).filter(Boolean);
    if (members.length >= 2 && !Object.values(db.chats).some((c) => c.type === 'group' && c.name === g.name)) engine.createGroup({ name: g.name, botIds: members, leadId: idOf.get('leitung') || members[0] });
  }
  db.introDone = true;
  store.save();
  let chatId = null;
  if (leader) {
    chatId = engine.ensureBotChat(leader.id).id;
    const who = [name && (en ? `name: ${name}` : `Name: ${name}`), about && (en ? `about: ${about}` : `über sich: ${about}`)].filter(Boolean).join('; ');
    const prompt = en
      ? `The user has just set up Open Bot${who ? ` (${who})` : ''}. You are their main contact. Greet them in one short sentence${name ? ` by name` : ''}. Then find out exactly what they want: ask ONE question at a time with ask_choices (3–4 options that fit what you know about them), and wait for the answer. Start with what they want to get done first. After their answer ask at most two more questions, then suggest a concrete first step and start on it. Save anything new about them with remember (scope about_user). Only offer routines via suggest_routine.`
      : `Der Nutzer hat gerade Open Bot eingerichtet${who ? ` (${who})` : ''}. Du bist sein Hauptansprechpartner. Begrüße ihn in einem kurzen Satz${name ? ' mit Namen' : ''}. Finde dann heraus, was er genau haben will: Stell immer EINE Frage mit ask_choices (3–4 Optionen, die zu dem passen, was du über ihn weißt) und warte auf die Antwort. Beginne damit, was er als Erstes erledigt haben will. Nach seiner Antwort höchstens zwei weitere Fragen, dann schlag einen konkreten ersten Schritt vor und leg los. Neues über ihn speicherst du mit remember (scope about_user). Routinen bietest du nur mit suggest_routine an.`;
    engine.enqueue({ chatId, botId: leader.id, source: 'user', hops: 0, prompt });
  }
  broadcast({ type: 'changed', what: 'settings' });
  sendJson(res, 200, { ok: true, chatId });
});

// Gruppen
route('POST', '/api/groups', async (req, res) => {
  const d = await readJson(req);
  const g = engine.createGroup({ name: d.name, botIds: d.botIds, leadId: d.leadId });
  sendJson(res, 201, engine.chatSummary(g));
});
route('PATCH', '/api/groups/:id', async (req, res, p) => {
  const c = needChat(p.id);
  if (c.type !== 'group') throw Object.assign(new Error('Keine Gruppe'), { status: 400 });
  const d = await readJson(req);
  if (d.name !== undefined) c.name = String(d.name).trim().slice(0, 60) || c.name;
  if (Array.isArray(d.botIds)) {
    const ids = [...new Set(d.botIds)].filter((i) => db.bots[i]);
    if (ids.length < 2 || ids.length > 6) throw Object.assign(new Error('Ein Gruppenchat braucht 2 bis 6 Bots'), { status: 400 });
    const added = ids.filter((i) => !c.botIds.includes(i));
    const removed = c.botIds.filter((i) => !ids.includes(i));
    c.botIds = ids;
    c.archived = false;
    for (const i of added) engine.post(c.id, { role: 'system', kind: 'system', text: `${db.bots[i].name} ist der Gruppe beigetreten.` });
    for (const i of removed) engine.post(c.id, { role: 'system', kind: 'system', text: `${db.bots[i].name} hat die Gruppe verlassen.` });
    if (!ids.includes(c.leadId)) c.leadId = ids[0];
  }
  if (d.leadId && c.botIds.includes(d.leadId)) c.leadId = d.leadId;
  for (const k of ['pinned', 'liked', 'hidden']) if (typeof d[k] === 'boolean') c[k] = d[k];
  if (d.section !== undefined) {
    c.section = String(d.section).slice(0, 40);
    if (c.section && !db.sections.includes(c.section)) db.sections.push(c.section);
  }
  store.save();
  engine.emitChat(c);
  sendJson(res, 200, engine.chatSummary(c));
});
route('DELETE', '/api/groups/:id', async (req, res, p) => {
  const c = needChat(p.id);
  if (c.type !== 'group') throw Object.assign(new Error('Keine Gruppe'), { status: 400 });
  engine.deleteGroup(p.id);
  sendJson(res, 200, { ok: true });
});

// Chats
route('GET', '/api/chats/:id/messages', async (req, res, p, url) => {
  const c = needChat(p.id);
  const all = store.messages(c.id);
  const before = url.searchParams.get('before');
  let end = all.length;
  if (before) {
    const i = all.findIndex((m) => m.id === before);
    if (i >= 0) end = i;
  }
  const limit = Math.min(300, Number(url.searchParams.get('limit')) || 80);
  const slice = all.slice(Math.max(0, end - limit), end);
  sendJson(res, 200, { chat: engine.chatSummary(c), messages: slice, more: end - slice.length > 0 });
});
route('POST', '/api/chats/:id/messages', async (req, res, p) => {
  const chat0 = needChat(p.id);
  const tb = chat0.type === 'bot' ? db.bots[chat0.botId] : null;
  if (tb?.team && db.chats[tb.team]?.team) throw Object.assign(new Error(`${tb.name} arbeitet im Team „${db.chats[tb.team].name}“. Schreib bitte dort.`), { status: 409 });
  const d = await readJson(req, 200_000);
  if (d.files?.length > 20) throw Object.assign(new Error('Höchstens 20 Anhänge pro Nachricht'), { status: 400 });
  const files = (d.files || []).map((f) => ({ name: String(f.name).slice(0, 120), path: String(f.path), mime: f.mime, size: f.size })).filter((f) => safeComputerPath(f.path));
  const msg = await engine.submitUser(p.id, { text: d.text, replyTo: d.replyTo, files });
  sendJson(res, 201, msg);
});
route('POST', '/api/chats/:id/read', async (req, res, p) => {
  const c = needChat(p.id);
  c.unread = 0;
  c.attention = [...engine.approvals.values()].some((a) => a.chatId === c.id);
  store.save();
  engine.emitChat(c);
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/chats/:id/unread', async (req, res, p) => {
  const c = needChat(p.id);
  c.unread = Math.max(1, c.unread || 0);
  store.save();
  engine.emitChat(c);
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/chats/:id/stop', async (req, res, p) => {
  needChat(p.id);
  engine.stopChat(p.id);
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/chats/:id/reset', async (req, res, p) => {
  const c = needChat(p.id);
  engine.stopChat(c.id);
  store.messages(c.id).length = 0;
  store.saveMessages(c.id);
  c.sessions = {};
  c.started = {};
  c.cursors = {};
  c.lastText = '';
  c.unread = 0;
  store.save();
  broadcast({ type: 'reset', chatId: c.id });
  engine.emitChat(c);
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/chats/:id/react', async (req, res, p) => {
  const c = needChat(p.id);
  const { msgId, emoji } = await readJson(req);
  const m = store.findMessage(c.id, msgId);
  if (!m) throw Object.assign(new Error('Nachricht nicht gefunden'), { status: 404 });
  const list = new Set(m.reactions || []);
  if (list.has(emoji)) list.delete(emoji);
  else if (typeof emoji === 'string' && emoji.length <= 8) list.add(emoji);
  engine.updateMsg(c.id, m, { reactions: [...list] });
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/chats/:id/approve/:mid', async (req, res, p) => {
  needChat(p.id);
  const { decision } = await readJson(req);
  if (!['allow', 'always', 'deny'].includes(decision)) throw Object.assign(new Error('Ungültig'), { status: 400 });
  const done = engine.settleApproval(p.id, p.mid, decision);
  sendJson(res, done ? 200 : 410, { ok: done, error: done ? undefined : 'Diese Karte ist nicht mehr offen' });
});
route('POST', '/api/chats/:id/choice/:mid', async (req, res, p) => {
  const c = needChat(p.id);
  const { index } = await readJson(req);
  const m = store.findMessage(c.id, p.mid);
  if (!m || m.kind !== 'choices' || m.answered !== null) throw Object.assign(new Error('Nicht mehr offen'), { status: 410 });
  const text = m.options[Number(index)];
  if (!text) throw Object.assign(new Error('Ungültig'), { status: 400 });
  engine.updateMsg(c.id, m, { answered: Number(index) });
  const msg = await engine.submitUser(c.id, { text, replyTo: m.id });
  sendJson(res, 200, msg);
});
route('POST', '/api/chats/:id/suggestion/:mid', async (req, res, p) => {
  const c = needChat(p.id);
  const { action } = await readJson(req);
  const m = store.findMessage(c.id, p.mid);
  if (!m || m.kind !== 'routine-suggestion' || m.status !== 'open') throw Object.assign(new Error('Nicht mehr offen'), { status: 410 });
  if (action === 'add') {
    const r = routines.create({ botId: m.botId, name: m.name, instruction: m.instruction, schedule: m.schedule });
    engine.updateMsg(c.id, m, { status: 'added', routineId: r.id });
  } else engine.updateMsg(c.id, m, { status: 'dismissed' });
  sendJson(res, 200, { ok: true });
});

// Dateien
route('POST', '/api/upload', async (req, res, p, url) => sendJson(res, 201, await saveUpload(req, url.searchParams.get('name'))));
route('GET', '/api/files', async (req, res, p, url) => {
  const abs = safeComputerPath(url.searchParams.get('path'));
  if (!abs) return sendJson(res, 400, { error: 'ungültiger Pfad' });
  serveFile(req, res, abs, { download: url.searchParams.get('download') === '1' });
});
route('GET', '/api/computer/list', async (req, res, p, url) => {
  const abs = safeComputerPath(url.searchParams.get('dir') || '');
  if (!abs || !fs.existsSync(abs)) return sendJson(res, 404, { error: 'nicht gefunden' });
  const entries = fs.readdirSync(abs, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).map((e) => {
    const st = fs.statSync(path.join(abs, e.name));
    return { name: e.name, dir: e.isDirectory(), size: st.size, at: st.mtimeMs, path: path.relative(engine.COMPUTER, path.join(abs, e.name)), mime: e.isDirectory() ? '' : mimeOf(e.name) };
  });
  entries.sort((a, b) => Number(b.dir) - Number(a.dir) || b.at - a.at);
  sendJson(res, 200, { dir: path.relative(engine.COMPUTER, abs), entries });
});
route('DELETE', '/api/computer/file', async (req, res, p, url) => {
  const abs = safeComputerPath(url.searchParams.get('path'));
  if (!abs || abs === engine.COMPUTER) return sendJson(res, 400, { error: 'ungültiger Pfad' });
  await fsp.rm(abs, { recursive: true, force: true });
  sendJson(res, 200, { ok: true });
});

// Routinen
route('GET', '/api/routines', async (req, res, p, url) => {
  const botId = url.searchParams.get('botId');
  sendJson(res, 200, Object.values(db.routines).filter((r) => !botId || r.botId === botId).map(routines.view));
});
route('POST', '/api/routines', async (req, res) => {
  const d = await readJson(req);
  const r = routines.create(d);
  sendJson(res, 201, routines.view(r));
});
route('PATCH', '/api/routines/:id', async (req, res, p) => {
  const r = routines.update(p.id, await readJson(req));
  sendJson(res, 200, routines.view(r));
});
route('DELETE', '/api/routines/:id', async (req, res, p) => {
  routines.update(p.id, { delete: true });
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/routines/:id/test', async (req, res, p) => {
  const r = routines.find(p.id);
  if (!r) throw Object.assign(new Error('Routine nicht gefunden'), { status: 404 });
  const out = routines.fire(r, { test: true });
  sendJson(res, out.ok ? 200 : 429, out);
});

// Seiten
route('GET', '/api/pages/:id', async (req, res, p) => {
  const pg = db.pages[p.id];
  if (!pg) throw Object.assign(new Error('Seite nicht gefunden'), { status: 404 });
  sendJson(res, 200, { id: pg.id, title: pg.title, botId: pg.botId, updatedAt: pg.updatedAt, shared: !!pg.share, shareUrl: pg.share ? `${publicUrl || ''}/s/${pg.share}` : null });
});
route('GET', '/api/pages/:id/raw', async (req, res, p) => {
  if (!db.pages[p.id]) throw Object.assign(new Error('Seite nicht gefunden'), { status: 404 });
  servePage(res, p.id);
});
route('PATCH', '/api/pages/:id', async (req, res, p) => {
  const pg = db.pages[p.id];
  if (!pg) throw Object.assign(new Error('Seite nicht gefunden'), { status: 404 });
  const d = await readJson(req);
  if (d.title) pg.title = String(d.title).slice(0, 100);
  if (d.share === 'link' && !pg.share) pg.share = crypto.randomBytes(18).toString('base64url');
  if (d.share === 'private') pg.share = null;
  store.save();
  sendJson(res, 200, { id: pg.id, title: pg.title, shared: !!pg.share, shareUrl: pg.share ? `${publicUrl || ''}/s/${pg.share}` : null });
});
route('DELETE', '/api/pages/:id', async (req, res, p) => {
  if (!db.pages[p.id]) throw Object.assign(new Error('Seite nicht gefunden'), { status: 404 });
  fs.rmSync(store.pageFile(p.id), { force: true });
  delete db.pages[p.id];
  store.save();
  broadcast({ type: 'changed', what: 'pages' });
  sendJson(res, 200, { ok: true });
});

// Apps (MCP-Server) und Skills
const appView = (a) => ({ id: a.id, name: a.name, type: a.type, command: a.command, args: a.args, url: a.url, enabled: a.enabled, tools: a.tools || 0, checkedAt: a.checkedAt || null });
async function verifyApp(a) {
  const r = await checkApp(a);
  if (!r.ok) throw Object.assign(new Error(`Nicht angenommen: ${r.error}`), { status: 422 });
  a.tools = r.tools.length;
  a.toolNames = r.tools.slice(0, 200);
  a.checkedAt = Date.now();
  return r.tools;
}
route('GET', '/api/apps', async (req, res) => sendJson(res, 200, Object.values(db.apps).map(appView)));
// Empfohlene Apps pro Fachgebiet: Befehl und Version stehen fest im Server (recommended.js); der Client schickt nur den Schlüssel.
route('GET', '/api/apps/recommended', async (req, res) => sendJson(res, 200, recommendedView(db, db.settings.language, kitIdForName)));
route('POST', '/api/apps/recommended', async (req, res) => {
  const d = await readJson(req);
  const r = await installRecommended({ db, key: String(d.key || ''), botIds: Array.isArray(d.botIds) ? d.botIds : undefined, lang: db.settings.language, kitIdForName, verify: verifyApp });
  store.save();
  broadcast({ type: 'changed', what: 'apps' });
  broadcast({ type: 'changed', what: 'bots' });
  sendJson(res, 201, { app: appView(r.app), botIds: r.botIds });
});
route('POST', '/api/apps', async (req, res) => {
  const d = await readJson(req);
  const name = String(d.name || '').trim().slice(0, 40);
  if (!name) throw Object.assign(new Error('Name fehlt'), { status: 400 });
  const a = { id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || uid(3), name, enabled: true, type: d.type === 'http' ? 'http' : 'stdio' };
  if (db.apps[a.id]) throw Object.assign(new Error('Diese App gibt es schon'), { status: 409 });
  if (a.type === 'http') {
    if (!/^https:\/\/[^\s]+$/.test(String(d.url || ''))) throw Object.assign(new Error('Adresse muss mit https:// beginnen'), { status: 400 });
    a.url = d.url;
    if (d.token) a.headers = { Authorization: `Bearer ${d.token}` };
  } else {
    if (!d.command) throw Object.assign(new Error('Befehl fehlt'), { status: 400 });
    a.command = String(d.command);
    a.args = Array.isArray(d.args) ? d.args.map(String) : String(d.args || '').split(/\s+/).filter(Boolean);
    if (d.env && typeof d.env === 'object') a.env = d.env;
  }
  await verifyApp(a); // erst testen, dann annehmen
  db.apps[a.id] = a;
  store.save();
  broadcast({ type: 'changed', what: 'apps' });
  sendJson(res, 201, appView(a));
});
route('PATCH', '/api/apps/:id', async (req, res, p) => {
  const a = db.apps[p.id];
  if (!a) throw Object.assign(new Error('App nicht gefunden'), { status: 404 });
  const d = await readJson(req);
  if (typeof d.enabled === 'boolean') {
    if (d.enabled && !a.enabled) await verifyApp(a); // beim Einschalten erneut prüfen
    a.enabled = d.enabled;
  }
  store.save();
  sendJson(res, 200, appView(a));
});
route('POST', '/api/apps/:id/test', async (req, res, p) => {
  const a = db.apps[p.id];
  if (!a) throw Object.assign(new Error('App nicht gefunden'), { status: 404 });
  const r = await checkApp(a);
  if (r.ok) {
    a.tools = r.tools.length;
    a.toolNames = r.tools.slice(0, 200);
    a.checkedAt = Date.now();
    store.save();
  }
  sendJson(res, 200, { ok: r.ok, error: r.error || null, tools: r.ok ? r.tools.length : 0 });
});
route('DELETE', '/api/apps/:id', async (req, res, p) => {
  delete db.apps[p.id];
  store.save();
  sendJson(res, 200, { ok: true });
});
// Konto & Login über Supabase (Einstellungen › Konto & Login)
route('GET', '/api/account', async (req, res) => sendJson(res, 200, { ...sb.view(), passwordLogin: auth.hasPassword() }));
route('PUT', '/api/account', async (req, res) => {
  const out = await sb.update(await readJson(req));
  sendJson(res, 200, { ...out, passwordLogin: auth.hasPassword() });
});
route('DELETE', '/api/account', async (req, res) => {
  sb.clear();
  sendJson(res, 200, { ...sb.view(), passwordLogin: auth.hasPassword() });
});
// Updates aus GitHub (Einstellungen › Updates). Nutzt das Git dieses Rechners und seine GitHub-Anmeldung.
route('GET', '/api/update', async (req, res) => sendJson(res, 200, await updater.status()));
route('PUT', '/api/update', async (req, res) => {
  const d = await readJson(req);
  sendJson(res, 200, await updater.link(d.repo, d.branch));
  broadcast({ type: 'changed', what: 'settings' });
});
route('POST', '/api/update/check', async (req, res) => {
  sendJson(res, 200, await updater.check());
  broadcast({ type: 'changed', what: 'settings' });
});
route('POST', '/api/update/apply', async (req, res) => {
  const d = await readJson(req);
  sendJson(res, 200, await updater.apply({ force: d.force === true }));
});
// Modell-Anbieter (Einstellungen › Modell-Anbieter). Der Schlüssel verlässt den Server nie.
/** Fehler beim Test der Anbieter-Verbindung: verständlicher Satz für die Anzeige (error bleibt die rohe Meldung). */
function providerProblem(e) {
  const kind = e instanceof LlmError ? e.kind : classifyThrown(e);
  return kind ? { kind, friendly: friendlyError(kind) } : {};
}
route('GET', '/api/provider', async (req, res) => sendJson(res, 200, provider.view()));
route('PUT', '/api/provider', async (req, res) => {
  provider.update(await readJson(req));
  broadcast({ type: 'changed', what: 'settings' });
  sendJson(res, 200, provider.view());
});
route('POST', '/api/provider/test', async (req, res) => {
  const d = await readJson(req);
  const slot = ['haiku', 'sonnet', 'opus'].includes(d.slot) ? d.slot : 'sonnet';
  const model = provider.modelFor(slot);
  if (!model) return sendJson(res, 200, { ok: false, error: 'Trage zuerst ein Modell ein.' });
  try {
    const r = await pingModel(provider.get(), model);
    sendJson(res, 200, { ok: true, model, reply: r.text });
  } catch (e) {
    sendJson(res, 200, { ok: false, error: String(e.message).slice(0, 300), ...providerProblem(e) });
  }
});
route('GET', '/api/provider/models', async (req, res) => {
  try {
    sendJson(res, 200, { ok: true, models: await listModels(provider.get()) });
  } catch (e) {
    sendJson(res, 200, { ok: false, error: String(e.message).slice(0, 300), ...providerProblem(e), models: [] });
  }
});
// Abo-Limit auffrischen (Einstellungen › Nutzung)
route('POST', '/api/limits/refresh', async (req, res) => sendJson(res, 200, { limits: await engine.refreshLimits() }));
route('GET', '/api/skills', async (req, res) => sendJson(res, 200, listSkills()));
route('DELETE', '/api/skills/:name', async (req, res, p) => {
  const name = p.name.replace(/[^\w-]/g, '');
  fs.rmSync(path.join(SKILLS_DIR, name), { recursive: true, force: true });
  broadcast({ type: 'changed', what: 'skills' });
  sendJson(res, 200, { ok: true });
});

// Einstellungen
route('PATCH', '/api/settings', async (req, res) => {
  const d = await readJson(req);
  const s = db.settings;
  if (['system', 'light', 'dark'].includes(d.appearance)) s.appearance = d.appearance;
  if (['bot', 'black'].includes(d.accent)) s.accent = d.accent;
  if (typeof d.autoReview === 'boolean') s.autoReview = d.autoReview;
  if (['review', 'auto', 'all'].includes(d.approvalMode)) {
    s.approvalMode = d.approvalMode;
    s.autoReview = d.approvalMode !== 'all';
  }
  if (typeof d.spellcheck === 'boolean') s.spellcheck = d.spellcheck;
  if (typeof d.groupAck === 'boolean') s.groupAck = d.groupAck;
  if (typeof d.checkins === 'boolean') s.checkins = d.checkins;
  if (Number.isFinite(d.checkinHours)) s.checkinHours = Math.min(48, Math.max(1, Math.round(d.checkinHours)));
  if (Number.isFinite(d.maxHops)) s.maxHops = Math.min(12, Math.max(0, Math.round(d.maxHops)));
  if (['sonnet', 'haiku', 'opus'].includes(d.defaultModel)) s.defaultModel = d.defaultModel;
  if (['de', 'en'].includes(d.language)) s.language = d.language;
  if (typeof d.timezone === 'string') {
    if (d.timezone === 'auto') s.timezone = 'auto';
    else {
      try {
        new Intl.DateTimeFormat('de', { timeZone: d.timezone });
        s.timezone = d.timezone;
      } catch {
        throw Object.assign(new Error('Unbekannte Zeitzone'), { status: 400 });
      }
    }
    for (const r of Object.values(db.routines)) if (r.schedule && !r.paused) r.nextRun = routines.nextRun(r.schedule);
  }
  store.save();
  broadcast({ type: 'changed', what: 'settings' });
  sendJson(res, 200, s);
});
route('POST', '/api/settings/rules', async (req, res) => {
  const d = await readJson(req);
  const text = String(d.text || '').trim().slice(0, 1000);
  const mode = d.mode === 'allow' ? 'allow' : 'ask';
  if (!text) throw Object.assign(new Error('Beschreibe die Aktion'), { status: 400 });
  if (db.settings.rules.filter((r) => r.mode === mode).length >= 20) throw Object.assign(new Error('Höchstens 20 Regeln pro Art'), { status: 400 });
  db.settings.rules.push({ id: uid(3), text, mode });
  store.save();
  sendJson(res, 201, db.settings.rules);
});
route('PATCH', '/api/settings/rules/:id', async (req, res, p) => {
  const r = db.settings.rules.find((x) => x.id === p.id);
  if (!r) throw Object.assign(new Error('Regel nicht gefunden'), { status: 404 });
  const d = await readJson(req);
  if (d.text) r.text = String(d.text).trim().slice(0, 1000);
  if (d.mode === 'ask' || d.mode === 'allow') r.mode = d.mode;
  store.save();
  sendJson(res, 200, db.settings.rules);
});
route('DELETE', '/api/settings/rules/:id', async (req, res, p) => {
  db.settings.rules = db.settings.rules.filter((x) => x.id !== p.id);
  store.save();
  sendJson(res, 200, db.settings.rules);
});
route('POST', '/api/import-memory', async (req, res) => {
  const { text } = await readJson(req, 200_000);
  if (!String(text || '').trim()) throw Object.assign(new Error('Nichts zum Importieren'), { status: 400 });
  const id = db.primaryBotId;
  if (!id) throw Object.assign(new Error('Lege zuerst einen primären Bot an'), { status: 400 });
  const c = engine.ensureBotChat(id);
  await engine.submitUser(c.id, { text: `Importiere diese Erinnerungen aus einem anderen KI-Assistenten in dein Gedächtnis (Tool remember; Fakten über mich mit scope about_user, alles Übrige für dich). Keine Geheimnisse speichern. Fasse am Ende kurz zusammen, was du gespeichert hast.\n\n${String(text).slice(0, 60000)}` });
  sendJson(res, 200, { ok: true, chatId: c.id });
});
route('GET', '/api/usage', async (req, res) => sendJson(res, 200, usageView()));
route('GET', '/api/search', async (req, res, p, url) => sendJson(res, 200, search(url.searchParams.get('q') || '')));

// Geräte, Push
route('GET', '/api/devices', async (req, res) => sendJson(res, 200, auth.listSessions(req)));
route('PATCH', '/api/devices/:id', async (req, res, p) => {
  const { name } = await readJson(req);
  sendJson(res, 200, { ok: auth.renameSession(p.id, name) });
});
route('DELETE', '/api/devices/:id', async (req, res, p) => sendJson(res, 200, { ok: auth.removeSession(p.id) }));
route('GET', '/api/config', async (req, res) => sendJson(res, 200, { pushKey: push.publicKey, publicUrl }));
route('POST', '/api/push/subscribe', async (req, res) => {
  push.subscribe(await readJson(req));
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/push/unsubscribe', async (req, res) => {
  push.unsubscribe((await readJson(req)).endpoint);
  sendJson(res, 200, { ok: true });
});
route('POST', '/api/push/test', async (req, res) => sendJson(res, 200, await push.send({ title: 'Open Bot', body: db.settings.language === 'en' ? 'Notifications are working.' : 'Benachrichtigungen funktionieren.', url: '/', tag: 'test' })));

// ---------- HTTP ----------
const server = http.createServer(async (req, res) => {
  let p = '';
  try {
    const url = new URL(req.url, 'http://localhost');
    p = decodeURIComponent(url.pathname);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');

    // Interner Kanal für die Open-Bot-MCP-Werkzeuge (nur lokal, mit Lauf-Token)
    if (p === '/internal/tool' && req.method === 'POST') {
      if (!isLoopback(req)) return sendJson(res, 403, { error: 'nur lokal' });
      const token = String(req.headers['x-openbot-token'] || '');
      const { tool, args } = await readJson(req, 3_000_000);
      return sendJson(res, 200, await handleTool(token, tool, args));
    }

    // Webhook-Trigger einer Routine (eigener Schlüssel statt Anmeldung)
    const hook = /^\/hook\/(\w+)$/.exec(p);
    if (hook && req.method === 'POST') {
      const r = db.routines[hook[1]];
      const given = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '';
      const want = r?.webhook?.key || '';
      const a = Buffer.from(given), b = Buffer.from(want);
      if (!r || !want || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return sendJson(res, 401, { error: 'Schlüssel falsch' });
      if (r.paused) return sendJson(res, 409, { error: 'Routine ist pausiert' });
      let body = null;
      try {
        body = (await readBody(req, 100_000)) || null;
      } catch {
        return sendJson(res, 413, { error: 'zu groß' });
      }
      const out = routines.fire(r, { why: 'webhook', payload: body });
      return sendJson(res, out.ok ? 200 : 429, out.ok ? { ok: true } : { error: out.reason });
    }

    // Öffentlich geteilte Seite
    const shared = /^\/s\/([\w-]{20,})$/.exec(p);
    if (shared && req.method === 'GET') {
      const pg = Object.values(db.pages).find((x) => x.share && x.share === shared[1]);
      if (!pg) return sendJson(res, 404, { error: 'nicht gefunden' });
      return servePage(res, pg.id);
    }

    // Anmeldung
    if (p === '/api/auth' && req.method === 'GET') return sendJson(res, 200, { hasPassword: auth.hasPassword(), supabase: sb.configured(), loggedIn: auth.check(req) });
    if (p === '/api/login' && req.method === 'POST') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Falsche Herkunft' });
      let pw = '';
      let email = '';
      try {
        const b = JSON.parse(await readBody(req, 4096));
        pw = b.password;
        email = typeof b.email === 'string' ? b.email : '';
      } catch {
        return sendJson(res, 400, { error: 'ungültig' });
      }
      const ip = clientIp(req);
      if (email) {
        // Anmeldung mit E-Mail über Supabase
        const wait = auth.lockedFor(ip);
        if (wait) return sendJson(res, 429, { error: 'locked', minutes: Math.ceil(wait / 60000) });
        const r = await sb.signIn(email, pw);
        if (r.reason === 'unreachable') return sendJson(res, 503, { error: 'unreachable' });
        if (!r.ok) {
          auth.recordFail(ip);
          console.warn(`[login] E-Mail-Anmeldung abgelehnt (${r.reason}) von ${ip}`);
          return sendJson(res, r.reason === 'unconfirmed' ? 403 : 401, { error: r.reason === 'unconfirmed' ? 'unconfirmed' : 'wrong' });
        }
        auth.clearFails(ip);
        res.setHeader('Set-Cookie', auth.cookie(auth.createSession(req, r.email), !isLocalHost(req.headers.host)));
        console.log(`[login] ${r.email} angemeldet (${ip})`);
        return sendJson(res, 200, { ok: true });
      }
      if (!auth.hasPassword()) return sendJson(res, 503, { error: 'no-password' });
      const r = await auth.login(pw, ip);
      if (r.locked) return sendJson(res, 429, { error: 'locked', minutes: Math.ceil(r.locked / 60000) });
      if (!r.ok) {
        console.warn(`[login] falsches Passwort von ${ip}`);
        return sendJson(res, 401, { error: 'wrong' });
      }
      res.setHeader('Set-Cookie', auth.cookie(auth.createSession(req), !isLocalHost(req.headers.host)));
      console.log(`[login] neues Gerät angemeldet (${ip})`);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Falsche Herkunft' });
      auth.logout(req);
      res.setHeader('Set-Cookie', auth.cookie('', !isLocalHost(req.headers.host)));
      return sendJson(res, 200, { ok: true });
    }

    if (!isOpen(p) && !auth.check(req)) {
      if (req.method === 'GET' && (p === '/' || p === '/prompt' || p.endsWith('.html'))) {
        res.writeHead(302, { Location: '/login.html?next=' + encodeURIComponent(p + url.search), 'Cache-Control': 'no-store' });
        return res.end();
      }
      return sendJson(res, 401, { error: 'Nicht angemeldet' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) return sendJson(res, 403, { error: 'Falsche Herkunft' });

    // Deep Link: /prompt?id=<bot-id>&text=<nachricht> öffnet den Chat mit vorgefülltem Text (wird nicht gesendet)
    if (p === '/prompt' && req.method === 'GET') {
      res.writeHead(302, { Location: '/#/prompt' + url.search, 'Cache-Control': 'no-store' });
      return res.end();
    }

    // API
    if (p.startsWith('/api/')) {
      for (const r of routesList) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(p);
        if (m) return await r.handler(req, res, m.groups || {}, url);
      }
      return sendJson(res, 404, { error: 'unbekannt' });
    }

    // Statische Dateien
    let rel = p === '/' ? '/index.html' : p;
    const abs = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!abs.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('nicht gefunden');
    }
    const ext = path.extname(abs);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': /\.(png)$/.test(ext) ? 'public, max-age=3600' : 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs).pipe(res);
  } catch (err) {
    if (res.headersSent) return res.end();
    const status = err.status || 500;
    if (status === 500) {
      const errorId = crypto.randomBytes(3).toString('hex');
      console.error(`[http] Fehler ${errorId}:`, req.method, p, err);
      const kind = classifyThrown(err);
      const text = kind && kind !== 'internal' ? friendlyError(kind) : `Auf dem Server ist etwas schiefgelaufen (Fehler-Nr. ${errorId}). Versuch es noch einmal; die Einzelheiten stehen im Server-Protokoll.`;
      return sendJson(res, 500, { error: text, errorId });
    }
    sendJson(res, status, { error: err.message });
  }
});

// ---------- WebSocket ----------
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws' || !auth.check(req) || !sameOrigin(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const c = { ws, visible: true, chat: null };
    clients.add(c);
    ws.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (m.type === 'view') {
        c.chat = typeof m.chatId === 'string' ? m.chatId : null;
        c.visible = m.visible !== false;
        if (c.chat && c.visible && db.chats[c.chat]?.unread) {
          db.chats[c.chat].unread = 0;
          store.save();
          engine.emitChat(db.chats[c.chat]);
        }
      }
    });
    ws.on('close', () => clients.delete(c));
    ws.on('error', () => clients.delete(c));
    ws.send(JSON.stringify({ type: 'hello' }));
  });
});
setInterval(() => {
  for (const c of clients) if (c.ws.readyState === 1) c.ws.ping();
}, 30000).unref();

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n✖ Port ${PORT} ist schon belegt. Läuft Open Bot (oder ein anderes Programm) schon?\n  Beende das andere Programm oder starte mit einem anderen Port, z. B.  PORT=${PORT + 1} npm start  (Windows: $env:PORT=${PORT + 1}; npm start)\n`);
  } else if (e.code === 'EACCES') {
    console.error(`\n✖ Open Bot darf Port ${PORT} nicht öffnen. Nimm einen Port über 1024 (PORT=10453).\n`);
  } else if (e.code === 'EADDRNOTAVAIL') {
    console.error(`\n✖ Die Adresse ${HOST} gibt es auf diesem Rechner nicht. Prüfe die Einstellung HOST.\n`);
  } else {
    console.error('\n✖ Open Bot kann nicht starten:', e.message, '\n');
  }
  process.exit(1);
});
process.on('unhandledRejection', (e) => console.error('[unerwartet] Ein Hintergrund-Vorgang ist fehlgeschlagen:', e));

server.listen(PORT, HOST, async () => {
  await detectPublicUrl();
  console.log(`\nOpen Bot läuft auf http://${HOST}:${PORT}`);
  console.log(publicUrl ? `Öffentliche Adresse: ${publicUrl}` : 'Keine öffentliche Adresse gefunden (Tailscale Funnel einrichten, siehe README).');
  if (!auth.hasPassword()) console.log('\n⚠️  Noch kein Passwort. Bitte im Terminal:  npm run password\n');
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    closeRunner();
    store.flush();
    process.exit(0);
  });
}
