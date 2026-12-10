import { LOC } from './i18n.js';
// UI-Helfer: DOM, Icons, Markdown, Sheets, Dialoge, Zeitformate.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const ic = {
  back: I('<path d="M15 5l-7 7 7 7"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  refresh: I('<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>'),
  chat: I('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  grid: I('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  more: I('<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>'),
  mic: I('<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'),
  wave: I('<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>'),
  send: I('<path d="M12 19V5M5 12l7-7 7 7"/>', 'stroke-width="2.6"'),
  stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="3"/></svg>',
  close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: I('<path d="M5 12.5l4.5 4.5L19 7"/>'),
  chev: I('<path d="M9 5l7 7-7 7"/>'),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
  trash: I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  pin: I('<path d="M12 17v5M8 3h8l-1 6 3 4H6l3-4z"/>'),
  heart: I('<path d="M12 20.5C5 15.5 3 11.5 4.5 8.2 6 5.2 9.8 5 12 8c2.2-3 6-2.8 7.5.2 1.5 3.3-.5 7.3-7.5 12.3z"/>'),
  eye: I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeoff: I('<path d="M3 3l18 18M10.6 6.1A9.7 9.7 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.7M6.6 6.7A16 16 0 002 12s4 7 10 7a9.6 9.6 0 004.3-1"/>'),
  copy: I('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h8"/>'),
  reply: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 016 6v3"/>'),
  doc: I('<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>'),
  bolt: I('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  folder: I('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'),
  clip: I('<path d="M21 11l-9 9a5 5 0 01-7-7l9-9a3.5 3.5 0 015 5l-9 9a2 2 0 01-3-3l8-8"/>'),
  image: I('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>'),
  users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6"/>'),
  share: I('<path d="M12 3v13M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6"/>'),
  star: I('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  phone: I('<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>'),
  globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  bell: I('<path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 004 0"/>'),
  shield: I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  moon: I('<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>'),
  edit: I('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  unread: I('<circle cx="12" cy="12" r="5" fill="currentColor"/>'),
  rewind: I('<path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5"/>'),
  app: I('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'),
};

// ---------- Zeit ----------
const pad = (n) => String(n).padStart(2, '0');
export function tstr(ts) {
  const d = new Date(ts);
  return `${d.getHours()}:${pad(d.getMinutes())}`;
}
export function dayLabel(ts) {
  const d = new Date(ts);
  const now = new Date();
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400e3);
  if (days === 0) return `Heute ${tstr(ts)}`;
  if (days === 1) return `Gestern ${tstr(ts)}`;
  if (days < 7) return `${d.toLocaleDateString(LOC(), { weekday: 'short' })} ${tstr(ts)}`;
  return `${d.toLocaleDateString(LOC(), { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })} ${tstr(ts)}`;
}
export function shortTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return tstr(ts);
  if (now - d < 6 * 86400e3) return d.toLocaleDateString(LOC(), { weekday: 'short' });
  return d.toLocaleDateString(LOC(), { day: 'numeric', month: 'numeric' });
}
export const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(1)} GB`);

// ---------- Markdown ----------
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (m, c) => `\u0001${codes.push(c) - 1}\u0001`);
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/\u0001(\d+)\u0001/g, (m, i) => `<code>${esc(codes[+i])}</code>`);
  return s;
}
export function md(src) {
  src = String(src || '');
  const out = [];
  const lines = src.split('\n');
  let para = [];
  let list = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.t}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const fence = /^\s*```/.exec(ln);
    if (fence) {
      flushPara();
      flushList();
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\s*$/.test(ln)) {
      flushPara();
      flushList();
      continue;
    }
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(ln))) {
      flushPara();
      flushList();
      out.push(`<h3>${inline(m[2])}</h3>`);
    } else if ((m = /^\s*[-*•]\s+(.*)$/.exec(ln))) {
      flushPara();
      if (!list || list.t !== 'ul') {
        flushList();
        list = { t: 'ul', items: [] };
      }
      list.items.push(m[1]);
    } else if ((m = /^\s*(\d+)[.)]\s+(.*)$/.exec(ln))) {
      flushPara();
      if (!list || list.t !== 'ol') {
        flushList();
        list = { t: 'ol', items: [] };
      }
      list.items.push(m[2]);
    } else if (/^\s*>\s?/.test(ln)) {
      flushPara();
      flushList();
      out.push(`<blockquote>${inline(ln.replace(/^\s*>\s?/, ''))}</blockquote>`);
    } else if (ln.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]{3,}\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      flushPara();
      flushList();
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(ln);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      i--;
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    } else {
      flushList();
      para.push(ln);
    }
  }
  flushPara();
  flushList();
  return out.join('');
}

// ---------- Toast, Sheet, Dialog ----------
export function toast(text, ms = 2600) {
  $$('.toast').forEach((t) => t.remove());
  const t = h(`<div class="toast" role="status">${esc(text)}</div>`);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
export function sheet(html, { onClose, wide } = {}) {
  const bd = h('<div class="backdrop"></div>');
  const sh = h(`<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`);
  const close = () => {
    bd.remove();
    sh.remove();
    onClose?.();
  };
  bd.addEventListener('click', close);
  document.body.append(bd, sh);
  sh.close = close;
  return sh;
}
export function menu(items, title) {
  const sh = sheet(`${title ? `<h2>${esc(title)}</h2>` : ''}${items.filter(Boolean).map((it, i) => `<button class="menu-item ${it.red ? 'red' : ''} ${it.tint ? 'tinted' : ''}" data-i="${i}"${it.tint ? ` style="--c:${it.tint}"` : ''}>${it.tint ? `<i class="mi-ico">${it.icon || ''}</i>` : it.icon || ''}<span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></button>`).join('')}`);
  const list = items.filter(Boolean);
  sh.addEventListener('click', (e) => {
    const b = e.target.closest('.menu-item');
    if (!b) return;
    sh.close();
    list[+b.dataset.i].fn?.();
  });
  return sh;
}
export function confirmDlg({ title, text, ok = 'OK', danger = false, cancel = 'Abbrechen' }) {
  return new Promise((resolve) => {
    const bd = h('<div class="backdrop" style="z-index:60"></div>');
    const d = h(`<div class="dialog" role="alertdialog"><h3>${esc(title)}</h3><p>${esc(text || '')}</p><div class="btns"><button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(ok)}</button><button class="btn sec" data-no>${esc(cancel)}</button></div></div>`);
    const done = (v) => {
      bd.remove();
      d.remove();
      resolve(v);
    };
    d.querySelector('[data-ok]').onclick = () => done(true);
    d.querySelector('[data-no]').onclick = () => done(false);
    bd.onclick = () => done(false);
    document.body.append(bd, d);
  });
}
export function promptDlg({ title, text, value = '', placeholder = '', ok = 'Sichern', multiline = false }) {
  return new Promise((resolve) => {
    const bd = h('<div class="backdrop" style="z-index:60"></div>');
    const d = h(`<div class="dialog"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${multiline ? `<textarea class="txt" rows="4" placeholder="${esc(placeholder)}">${esc(value)}</textarea>` : `<input class="field" style="height:46px" value="${esc(value)}" placeholder="${esc(placeholder)}">`}<div class="btns" style="margin-top:14px"><button class="btn" data-ok>${esc(ok)}</button><button class="btn sec" data-no>Abbrechen</button></div></div>`);
    const inp = d.querySelector('input,textarea');
    const done = (v) => {
      bd.remove();
      d.remove();
      resolve(v);
    };
    d.querySelector('[data-ok]').onclick = () => done(inp.value);
    d.querySelector('[data-no]').onclick = () => done(null);
    inp.addEventListener('keydown', (e) => e.key === 'Enter' && !multiline && done(inp.value));
    bd.onclick = () => done(null);
    document.body.append(bd, d);
    setTimeout(() => inp.focus(), 50);
  });
}

export function longPress(el, fn, ms = 480) {
  let t = null, sx = 0, sy = 0;
  el.addEventListener('touchstart', (e) => {
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    t = setTimeout(() => {
      t = null;
      fn(e);
    }, ms);
  }, { passive: true });
  const cancel = () => t && (clearTimeout(t), (t = null));
  el.addEventListener('touchend', cancel);
  el.addEventListener('touchcancel', cancel);
  el.addEventListener('touchmove', (e) => {
    if (Math.abs(e.touches[0].clientX - sx) + Math.abs(e.touches[0].clientY - sy) > 10) cancel();
  }, { passive: true });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    fn(e);
  });
}
export const copyText = async (t) => {
  try {
    await navigator.clipboard.writeText(t);
    toast('Kopiert');
  } catch {
    toast('Kopieren nicht möglich');
  }
};
