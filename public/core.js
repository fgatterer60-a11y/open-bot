// Kern: Zustand, API, WebSocket, Router, Thema.
import { $, h, toast } from './ui.js';
import { OFFLINE_TEXT, httpError, friendlyHttp } from './errors.js';
import { blob, stack, COLORS } from './chars.js';

export const S = {
  st: null, // Zustand vom Server
  msgs: new Map(), // chatId -> Nachrichten
  more: new Map(),
  chatEl: null, // aktuelle Chat-Ansicht (Hooks)
  viewChat: null,
  ws: null,
  online: false,
  listeners: new Set(),
};
export const routes = [];
export const onChange = (fn) => (S.listeners.add(fn), () => S.listeners.delete(fn));
const emit = (what, data) => S.listeners.forEach((fn) => fn(what, data));
export { emit };

export async function api(path, { method = 'GET', body, raw } = {}) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (raw) {
    opt.body = raw;
  } else if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  let r;
  try {
    r = await fetch(path, opt);
  } catch {
    // Netz weg, Rechner aus oder Funnel getrennt
    const e = new Error(OFFLINE_TEXT);
    e.offline = true;
    throw e;
  }
  if (r.status === 401) {
    location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.hash);
    throw httpError(401);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw httpError(r.status, data);
  return data;
}

// ---------- Zugriff ----------
export const bots = () => S.st?.bots || [];
export const botById = (id) => bots().find((b) => b.id === id);
export const chats = () => S.st?.chats || [];
export const chatById = (id) => chats().find((c) => c.id === id);
export const primaryBot = () => botById(S.st?.primaryBotId);
export const avatar = (b, size = 40, o = {}) => (b ? blob(b.shape, b.color, { size, star: o.star && b.primary, working: o.working }) : blob('circle', 'ink', { size }));
export function chatAvatar(c, size = 48, o = {}) {
  if (c.type === 'bot') return avatar(botById(c.botId), size, { star: true, working: o.working });
  return stack(c.botIds.map(botById).filter(Boolean), size);
}

export async function refresh() {
  S.st = await api('/api/state');
  applyTheme();
  emit('state');
}
let refTimer = null;
export const refreshSoon = () => {
  clearTimeout(refTimer);
  refTimer = setTimeout(() => refresh().catch(() => {}), 150);
};

export function applyTheme() {
  const a = S.st?.settings?.appearance || 'system';
  const root = document.documentElement;
  if (a === 'system') delete root.dataset.theme;
  else root.dataset.theme = a;
  try { localStorage.setItem('appearance', a); } catch { /* privater Modus */ }
  const dark = a === 'dark' || (a === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => { m.removeAttribute('media'); m.setAttribute('content', dark ? '#0b0b0c' : '#ffffff'); });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ---------- Nachrichten ----------
export async function loadMessages(chatId, before) {
  const q = before ? `?before=${before}` : '';
  const r = await api(`/api/chats/${chatId}/messages${q}`);
  const cur = S.msgs.get(chatId) || [];
  S.msgs.set(chatId, before ? [...r.messages, ...cur] : r.messages);
  S.more.set(chatId, r.more);
  return r;
}

// ---------- WebSocket ----------
// Leiste „Keine Verbindung“: erscheint erst nach ein paar Sekunden (kurze Abbrüche beim Neuladen bleiben unsichtbar)
let offTimer = null;
function showOffline() {
  if (offTimer) return; // läuft schon: jeder neue Verbindungsversuch würde sonst die Wartezeit neu starten
  offTimer = setTimeout(() => {
    offTimer = null;
    if (S.online || document.getElementById('offlineBar')) return;
    const bar = document.createElement('div');
    bar.id = 'offlineBar';
    bar.className = 'offline-bar';
    bar.setAttribute('role', 'status');
    bar.textContent = 'Keine Verbindung – ich verbinde neu …';
    document.body.append(bar);
  }, 3000);
}
function hideOffline() {
  clearTimeout(offTimer);
  offTimer = null;
  document.getElementById('offlineBar')?.remove();
}

export function connectWs() {
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  const ws = new WebSocket(url);
  S.ws = ws;
  ws.onopen = async () => {
    S.online = true;
    hideOffline();
    sendView();
    await refresh().catch(() => {});
    if (S.viewChat) emit('resync', S.viewChat);
  };
  ws.onclose = () => {
    S.online = false;
    emit('offline');
    showOffline();
    setTimeout(connectWs, 1500);
  };
  ws.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    handleWs(m);
  };
}
export function sendView() {
  if (S.ws?.readyState === 1) S.ws.send(JSON.stringify({ type: 'view', chatId: S.viewChat, visible: document.visibilityState === 'visible' }));
}
document.addEventListener('visibilitychange', () => {
  sendView();
  if (document.visibilityState === 'visible' && !S.online) connectWs();
});
export function setViewChat(id) {
  S.viewChat = id;
  sendView();
}

function handleWs(m) {
  switch (m.type) {
    case 'chat': {
      if (!S.st) return;
      const i = S.st.chats.findIndex((c) => c.id === m.chat.id);
      if (i >= 0) S.st.chats[i] = m.chat;
      else S.st.chats.push(m.chat);
      emit('chat', m.chat);
      break;
    }
    case 'msg': {
      const arr = S.msgs.get(m.chatId);
      if (arr && !arr.some((x) => x.id === m.msg.id)) arr.push(m.msg);
      emit('msg', m);
      break;
    }
    case 'msg-update': {
      const arr = S.msgs.get(m.chatId);
      if (arr) {
        const i = arr.findIndex((x) => x.id === m.msg.id);
        if (i >= 0) arr[i] = m.msg;
      }
      emit('msg-update', m);
      break;
    }
    case 'delta': {
      const arr = S.msgs.get(m.chatId);
      const msg = arr?.find((x) => x.id === m.id);
      if (msg) {
        msg.text = (msg.text || '') + m.text;
        emit('delta', { ...m, msg });
      }
      break;
    }
    case 'msg-remove': {
      const arr = S.msgs.get(m.chatId);
      if (arr) {
        const i = arr.findIndex((x) => x.id === m.id);
        if (i >= 0) arr.splice(i, 1);
      }
      emit('msg-remove', m);
      break;
    }
    case 'reset':
      S.msgs.set(m.chatId, []);
      emit('reset', m);
      break;
    case 'changed':
      refreshSoon();
      emit('changed', m);
      break;
  }
}

// ---------- Router ----------
const app = () => $('#app');
let homeEl = null;
let topEl = null;
let renderSeq = 0;
export const wide = () => matchMedia('(min-width: 880px)').matches;
export const go = (path) => {
  if (location.hash.slice(1) === path) return renderRoute();
  location.hash = path;
};
export const back = () => {
  if (history.length > 1 && S.navDepth > 0) {
    S.navDepth--;
    history.back();
  } else location.hash = '#/';
};
S.navDepth = 0;
window.addEventListener('hashchange', () => {
  S.navDepth++;
  renderRoute();
});

export function setHome(el) {
  homeEl = el;
}

export async function renderRoute() {
  const seq = ++renderSeq;
  const path = location.hash.slice(1) || '/';
  const root = app();
  if (!homeEl) return;
  if (!homeEl.isConnected) root.prepend(homeEl);
  homeEl.classList.toggle('list-pane', wide());
  const cleanup = () => {
    if (topEl) {
      topEl._cleanup?.();
      topEl.remove();
      topEl = null;
    }
  };
  if (path === '/') {
    cleanup();
    setViewChat(null);
    if (wide()) {
      topEl = h('<div class="screen main-pane"><div class="no-chat"><div style="opacity:.9">' + blob('cloud', 'blue', { size: 84 }) + '</div><div>Wähle einen Chat</div></div></div>');
      root.append(topEl);
    }
    return;
  }
  const [pathname, qs] = path.split('?');
  for (const [re, fn] of routes) {
    const m = re.exec(pathname);
    if (!m) continue;
    let el;
    try {
      el = await fn(m, new URLSearchParams(qs || ''));
    } catch (e) {
      console.error(e);
      // Rohe Browser-Fehler (z. B. „Load failed“ bei Netzausfall) nie anzeigen
      toast(e instanceof TypeError ? OFFLINE_TEXT : e.message || friendlyHttp(0));
      location.hash = '#/';
      return;
    }
    if (seq !== renderSeq) {
      el?._cleanup?.();
      return;
    }
    cleanup();
    if (!el) return;
    el.classList.add('screen');
    if (wide()) el.classList.add('main-pane');
    topEl = el;
    root.append(el);
    return;
  }
  location.hash = '#/';
}
window.addEventListener('resize', () => homeEl && homeEl.classList.toggle('list-pane', wide()));

export function modelName(b) {
  const m = (b && b.model) || S.st?.settings?.defaultModel || 'sonnet';
  return { haiku: 'Schnell', sonnet: 'Standard', opus: 'Stark' }[m] || m;
}
