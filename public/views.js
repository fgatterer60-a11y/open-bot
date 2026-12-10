// Weitere Ansichten: Profil, Gruppe, Routine, Seite, Datei, Computer, Suche, Einstellungen, Apps, Nutzung.
import { $, $$, h, esc, ic, md, menu, sheet, toast, confirmDlg, promptDlg, longPress, dayLabel, shortTime, fmtSize, copyText } from './ui.js';
import { LOC, setLang } from './i18n.js';
import { S, api, go, back, bots, botById, chatById, avatar, chatAvatar, refresh, onChange, routes, wide, modelName } from './core.js';
import { blob, stack, SHAPES, COLORS, COLOR_NAMES, SHAPE_NAMES } from './chars.js';
import { deleteChat, openMarketplace } from './home.js';

const R = (re, fn) => routes.push([re, fn]);
const chev = ic.chev.replace('<svg', '<svg width="16" height="16"');

export function page(title, content, { right = '', noScroll = false } = {}) {
  const el = h(`<div><div class="topbar"><button class="circ" id="pBack" aria-label="Zurück">${ic.back}</button><h1>${esc(title)}</h1>${right || '<span style="width:40px"></span>'}</div>${noScroll ? '' : `<div class="scroll" id="pBody">${content}</div>`}</div>`);
  $('#pBack', el).onclick = back;
  return el;
}
const row = (label, { value = '', sub = '', cls = '', id = '', arrow = true, right = '' } = {}) => `<button class="gr ${cls}" ${id ? `data-id="${id}"` : ''}><span class="l">${label}${sub ? `<small>${sub}</small>` : ''}</span>${value ? `<span class="v">${value}</span>` : ''}${right}${arrow && !right ? `<span class="chev">${chev}</span>` : ''}</button>`;
const sw = (on) => `<span class="switch ${on ? 'on' : ''}"></span>`;
const patchBot = (id, d) => api(`/api/bots/${id}`, { method: 'PATCH', body: d }).then(refresh);
const prefill = (chatId, text) => {
  S.prefill = { chatId, text };
  go(`/c/${chatId}`);
};

// =============== Deep Link ===============
// /#/prompt?id=<bot-id>&text=<nachricht>  (oder https://…/prompt?…): öffnet den Chat, füllt den Text vor, sendet nicht.
R(/^\/prompt$/, async (m, qs) => {
  const id = qs.get('id') || S.st.primaryBotId;
  if (!id || !botById(id)) {
    toast(qs.get('id') ? 'Diesen Bot gibt es nicht' : 'Lege zuerst einen primären Bot fest');
    location.replace('#/');
    return null;
  }
  S.prefill = { chatId: `c_${id}`, text: (qs.get('text') || '').slice(0, 1000) };
  location.replace(`#/c/c_${id}`);
  return null;
});

// =============== Fähigkeiten eines Bots ===============
// Werkzeuge, Spezial-Funktionen, Apps und Skills, die einen Bot für sein Fachgebiet besonders machen.
const TOOL_GROUPS = [
  { k: 'search', label: 'Websuche', sub: 'Sucht im Internet nach Quellen und Antworten', tools: ['WebSearch'] },
  { k: 'fetch', label: 'Webseiten lesen', sub: 'Öffnet Links und liest die Seiten', tools: ['WebFetch'] },
  { k: 'read', label: 'Dateien lesen', sub: 'Liest und durchsucht Dateien im Computer-Ordner', tools: ['Read', 'Glob', 'Grep'] },
  { k: 'write', label: 'Dateien schreiben', sub: 'Legt Dateien an und ändert sie', tools: ['Write', 'Edit'] },
  { k: 'bash', label: 'Terminal', sub: 'Führt Befehle aus – jeder Befehl braucht deine Freigabe', tools: ['Bash'] },
];
const TOOL_GROUP_UI = [
  { k: 'pages', label: 'Seiten bauen', sub: 'Berichte, Pläne und Tracker als Seite' },
  { k: 'routines', label: 'Routinen einrichten', sub: 'Wiederkehrende Aufgaben vorschlagen und anlegen' },
  { k: 'skills', label: 'Skills lernen', sub: 'Eigene Arbeitsweisen dauerhaft speichern' },
  { k: 'bots', label: 'Bots anlegen', sub: 'Neue Teamkollegen erstellen' },
];
const ALL_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);
const toolsOn = (b) => (Array.isArray(b.tools) ? b.tools : ALL_TOOLS);
const toolGroupOn = (b, g) => g.tools.every((t) => toolsOn(b).includes(t));
const groupOn = (b, k) => !Array.isArray(b.toolGroups) || b.toolGroups.includes(k);

function skillSheet(sk) {
  return new Promise((resolve) => {
    let result = null;
    const sh = sheet(`<h2>${sk ? 'Skill bearbeiten' : 'Neuer Skill'}</h2><div class="pad">
      <input class="field" id="skName" maxlength="40" placeholder="Name, z. B. Mail-Entwurf" value="${esc(sk?.name || '')}">
      <input class="field" id="skDesc" maxlength="160" placeholder="Wann nutzt der Bot ihn? (eine Zeile)" value="${esc(sk?.description || '')}" style="margin-top:8px">
      <span class="lbl">Wie geht der Bot vor?</span>
      <textarea class="txt" id="skText" rows="7" maxlength="1200" placeholder="Schritte, Format, Grenzen – kurz und konkret.">${esc(sk?.instructions || '')}</textarea>
      <div id="skErr" class="err" style="margin-top:6px"></div>
      <button class="btn" id="skGo" style="margin-top:8px">Sichern</button>
      ${sk ? '<button class="btn ghost" id="skDel" style="margin-top:8px">Skill löschen</button>' : ''}</div>`, { onClose: () => resolve(result) });
    $('#skGo', sh).onclick = () => {
      const name = $('#skName', sh).value.trim();
      const instructions = $('#skText', sh).value.trim();
      if (!name || !instructions) {
        $('#skErr', sh).textContent = 'Name und Anleitung dürfen nicht leer sein.';
        return;
      }
      result = { id: sk?.id, name, description: $('#skDesc', sh).value.trim(), instructions };
      sh.close();
    };
    if (sk) $('#skDel', sh).onclick = () => {
      result = { remove: true };
      sh.close();
    };
    setTimeout(() => $('#skName', sh).focus(), 100);
  });
}

// Empfohlene Apps (MCP-Server) fürs Fachgebiet. Hinzufügen lädt ein Paket aus dem Internet: darum erst nach Bestätigung.
async function openRecommended({ kit = '' } = {}) {
  const sh = sheet('<h2>Empfohlene Apps</h2><div class="pad" id="recBody"></div>');
  const roleName = (id) => S.st.templates.bots.find((t) => t.id === id)?.name || id;
  async function draw() {
    const all = await api('/api/apps/recommended');
    const list = all.filter((r) => !kit || r.roles.includes(kit));
    $('#recBody', sh).innerHTML = `<p class="muted" style="margin-top:0">Ohne Konto und ohne API-Schlüssel. Jede App wird nur für die Bots dieses Fachgebiets eingeschaltet; ändern kannst du das im Bot-Profil.</p>
      <div class="group">${list.map((r) => `<button class="gr" data-rec="${r.key}" ${r.installed ? 'disabled' : ''}><span class="l"><span data-nt>${esc(r.name)}</span><small>${esc(r.what)}</small><small style="opacity:.7">${esc(r.publisher)} · für ${r.roles.map(roleName).map(esc).join(', ')}</small></span><span class="v">${r.installed ? 'Hinzugefügt' : 'Hinzufügen'}</span></button>`).join('') || '<div class="gr"><span class="l muted">Keine Empfehlungen.</span></div>'}</div>`;
    return all;
  }
  let all = await draw();
  sh.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-rec]')?.dataset.rec;
    if (!k) return;
    const r = all.find((x) => x.key === k);
    const names = r.botIds.map((id) => botById(id)?.name).filter(Boolean);
    const ok = await confirmDlg({
      title: `„${r.name}“ hinzufügen?`,
      text: `Von ${r.publisher}. Es wird das Paket „${r.command}“ aus dem Internet geladen und als Programm auf deinem Mac gestartet. Eingeschaltet für: ${names.length ? names.join(', ') : 'noch keinen Bot (neue Bots dieses Fachgebiets bekommen sie automatisch)'}. Aufrufe laufen über deine Freigabe-Regeln.`,
      ok: 'Hinzufügen',
    });
    if (!ok) return;
    toast('Lade und prüfe … das kann eine Minute dauern');
    try {
      await api('/api/apps/recommended', { method: 'POST', body: { key: k } });
      await refresh();
      toast(`„${r.name}“ hinzugefügt`);
      all = await draw();
    } catch (err) {
      toast(err.message);
    }
  });
}

// =============== Bot-Profil ===============
R(/^\/bot\/(\w+)$/, async (m) => {
  const id = m[1];
  let tab = 'details';
  let filter = 'all';
  let data = await api(`/api/bots/${id}/details`);
  let apps = await api('/api/apps').catch(() => []);
  const el = page('', '', { noScroll: true });
  el.querySelector('h1').remove();
  el.querySelector('.topbar').insertAdjacentHTML('beforeend', `<span class="spacer"></span><button class="circ" id="bMore" aria-label="Mehr">${ic.more}</button>`);
  const scroll = h('<div class="scroll" id="pBody"></div>');
  el.append(scroll);
  const bot = () => botById(id);

  async function reload() {
    data = await api(`/api/bots/${id}/details`);
    apps = await api('/api/apps').catch(() => apps);
    draw();
  }

  function draw() {
    const b = bot();
    if (!b) return go('/');
    const chat = chatById(`c_${id}`);
    let html = `<div class="hero"><button id="bAv" aria-label="Aussehen ändern">${avatar(b, 96, { star: true })}</button><button class="nm" id="bName">${esc(b.name)}</button><button class="lb" id="bLabel">${b.label ? esc(b.label) : 'Titel hinzufügen'}</button>${b.primary ? '<div class="muted" style="font-size:13px">★ Primärer Bot – dein Hauptansprechpartner</div>' : ''}</div>
      <div class="tabs"><button class="tab ${tab === 'details' ? 'on' : ''}" data-tab="details">Details</button><button class="tab ${tab === 'library' ? 'on' : ''}" data-tab="library">Bibliothek</button></div>`;
    if (tab === 'details') {
      html += `<div class="group"><button class="gr" id="bNotif"><span class="l">Benachrichtigungen<small>Bescheid, wenn der Bot fertig ist oder auf dich wartet</small></span>${sw(b.notifications)}</button></div>
      <div class="gh">Aufgabe</div><div class="group"><button class="gr" id="bJob"><span class="l" style="white-space:pre-wrap">${b.job ? esc(b.job) : '<span class="muted">Keine Aufgabe festgelegt. Tippen zum Festlegen.</span>'}</span></button></div>
      <div class="gf">Die Aufgabe kennt der Bot bei jedem Zug. Dauerhafte Regeln kannst du ihm auch im Chat sagen („Merk dir: …“).</div>
      <div class="gh">Routinen</div><div class="group">${data.routines.length ? data.routines.map((r) => `<button class="gr" data-r="${r.id}"><span class="l">${esc(r.name)}<small>${esc(r.paused ? 'Pausiert' : r.when)}</small></span><span class="sw" data-sw="${r.id}">${sw(!r.paused)}</span></button>`).join('') : `<div class="gr"><span class="l muted">Noch keine Routinen. Bitte den Bot im Chat darum.</span></div>`}<button class="gr" id="bAddR"><span class="l link">Routine hinzufügen</span></button></div>
      <div class="gh">Gedächtnis (${data.memory.length})</div><div class="group">${data.memory.length ? data.memory.slice().reverse().slice(0, 40).map((x) => `<div class="gr"><span class="l" style="font-size:15px">${esc(x.text)}</span><button data-mem="${x.id}" aria-label="Vergessen" class="muted">${ic.close.replace('<svg', '<svg width="18" height="18"')}</button></div>`).join('') : '<div class="gr"><span class="l muted">Noch nichts gemerkt. Der Bot entscheidet selbst, was es wert ist – oder sag: „Merk dir …“.</span></div>'}</div>
      <div class="gh">Werkzeuge</div><div class="group">${TOOL_GROUPS.map((g) => `<button class="gr" data-tg="${g.k}"><span class="l">${g.label}<small>${g.sub}</small></span>${sw(toolGroupOn(b, g))}</button>`).join('')}</div>
      <div class="gf">${Array.isArray(b.tools) ? 'Auf das Fachgebiet zugeschnitten: Was hier aus ist, kann der Bot nicht – fehlt ihm etwas, gibt er die Aufgabe an einen Kollegen weiter.' : 'Dieser Bot darf alles. Schalte aus, was er für sein Fachgebiet nicht braucht – das macht ihn gezielter.'}</div>
      <div class="gh">Besondere Funktionen</div><div class="group">${TOOL_GROUP_UI.map((g) => `<button class="gr" data-cg="${g.k}"><span class="l">${g.label}<small>${g.sub}</small></span>${sw(groupOn(b, g.k))}</button>`).join('')}</div>
      ${`<div class="gh">Apps</div><div class="group">${apps.map((a) => `<button class="gr" data-app="${esc(a.id)}"><span class="l"><span data-nt>${esc(a.name)}</span><small>${a.enabled ? 'Für diesen Bot nutzbar' : 'Ist in den Einstellungen aus'}</small></span>${sw(a.enabled && !(b.appsOff || []).includes(a.id))}</button>`).join('')}${row('Empfohlene Apps …', { id: 'rec', sub: 'Passende Zusatz-Werkzeuge für dieses Fachgebiet' })}</div>`}
      <div class="gh">Skills (${(b.skills || []).length})</div><div class="group">${(b.skills || []).map((k) => `<button class="gr" data-sk="${esc(k.id)}"><span class="l"><span data-nt>${esc(k.name)}</span>${k.description ? `<small data-nt>${esc(k.description)}</small>` : ''}</span><span class="chev">${chev}</span></button>`).join('')}${row('Skill hinzufügen', { id: 'skAdd' })}${row('Rollen-Set anwenden …', { id: 'kit', sub: 'Werkzeuge und Skills einer Vorlage übernehmen' })}</div>
      <div class="gf">Skills sind feste Arbeitsweisen deines Fachgebiets. Der Bot kennt sie bei jedem Zug und wendet sie an, wenn die Aufgabe passt. Er kann auch selbst neue lernen.</div>
      <div class="gh">Modell</div><div class="group"><div class="gr"><span class="l">Für diesen Bot<small>Aktuell: ${modelName(b)}${b.model ? '' : ' (Standard)'}</small></span><span class="seg" id="bModel">${[['', 'Auto'], ['haiku', 'Schnell'], ['sonnet', 'Standard'], ['opus', 'Stark']].map(([v, l]) => `<button data-v="${v}" class="${b.model === v ? 'on' : ''}">${l}</button>`).join('')}</span></div></div>
      <div class="gf">Schnell, Standard und Stark sind drei Modell-Plätze, die du unter Einstellungen › Modell-Anbieter belegst. Schnell passt für einfache Rollen, Stark für schwierige. „Auto“ nimmt den Standard aus den Einstellungen.</div>
      <div class="group" style="margin-top:20px">${!b.primary ? row('Als primären Bot festlegen', { id: 'primary' }) : ''}${row('Duplizieren', { id: 'dup' })}${row('Link kopieren', { id: 'link' })}${row('Als Vorlage teilen', { id: 'share' })}${row(b.pinned ? 'Loslösen' : 'Anpinnen', { id: 'pin' })}${row(b.hidden ? 'Wieder anzeigen' : 'Ausblenden', { id: 'hide' })}${row('Bot löschen …', { id: 'del', cls: 'red', arrow: false })}</div><div style="height:40px"></div>`;
    } else {
      const items = data.library.filter((i) => filter === 'all' || (filter === 'pinned' ? i.pinned : filter === i.type));
      const chips = [['all', 'Alle'], ['page', 'Seiten'], ['media', 'Medien'], ['link', 'Links'], ['file', 'Dateien'], ['pinned', 'Angepinnt']];
      html += `<div class="tabs" style="flex-wrap:wrap">${chips.map(([k, l]) => `<button class="tab ${filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>`;
      if (!items.length) html += '<div class="empty">Hier erscheinen Seiten, Dateien, Bilder und Links, die der Bot gemacht oder geschickt hat.</div>';
      const grp = (it) => (it.pinned ? 'Angepinnt' : Date.now() - it.at < 86400e3 ? 'Heute' : Date.now() - it.at < 7 * 86400e3 ? 'Diese Woche' : 'Älter');
      let last = '';
      for (const it of [...items].sort((a, b2) => (b2.pinned - a.pinned) || b2.at - a.at)) {
        const g = grp(it);
        if (g !== last) html += `<div class="lib-grp">${g}</div>`;
        last = g;
        const icn = it.type === 'page' ? ic.doc : it.type === 'link' ? ic.globe : it.type === 'media' ? ic.image : ic.clip;
        html += `<button class="row" data-lib="${esc(it.key)}"><span class="file-ic" style="width:38px;height:38px">${icn.replace('<svg', '<svg width="18" height="18"')}</span><span class="mid"><span class="nm"><span class="t">${esc(it.title)}</span></span><span class="pv">${it.type === 'page' ? (it.share === 'link' ? 'Seite · geteilt' : 'Seite · privat') : it.type === 'link' ? 'Link' : fmtSize(it.size || 0)} · ${shortTime(it.at)}</span></span>${it.pinned ? ic.pin.replace('<svg', '<svg width="16" height="16"') : ''}</button>`;
      }
    }
    const top = scroll.scrollTop;
    scroll.innerHTML = html;
    scroll.scrollTop = top;
    void chat;
  }
  draw();

  scroll.addEventListener('click', async (e) => {
    const b = bot();
    const t = e.target;
    const q = (s) => t.closest(s);
    try {
      if (q('[data-tab]')) {
        tab = q('[data-tab]').dataset.tab;
        draw();
      } else if (q('[data-f]')) {
        filter = q('[data-f]').dataset.f;
        draw();
      } else if (q('#bAv')) avatarSheet(b, reload);
      else if (q('#bName')) {
        const n = await promptDlg({ title: 'Bot umbenennen', value: b.name });
        if (n) await patchBot(id, { name: n }).then(reload);
      } else if (q('#bLabel')) {
        const n = await promptDlg({ title: 'Titel', placeholder: 'z. B. Recherche & Quellen', value: b.label });
        if (n !== null) await patchBot(id, { label: n }).then(reload);
      } else if (q('#bNotif')) await patchBot(id, { notifications: !b.notifications }).then(draw);
      else if (q('#bJob')) {
        const n = await promptDlg({ title: 'Aufgabe', text: 'Was ist die eine Hauptaufgabe dieses Bots?', value: b.job, multiline: true });
        if (n !== null) await patchBot(id, { job: n }).then(reload);
      } else if (q('[data-sw]')) {
        e.stopPropagation();
        const r = data.routines.find((x) => x.id === q('[data-sw]').dataset.sw);
        await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { paused: !r.paused } });
        reload();
      } else if (q('[data-r]')) go(`/routine/${q('[data-r]').dataset.r}`);
      else if (q('#bAddR')) prefill(`c_${id}`, 'Richte eine Routine ein: ');
      else if (q('[data-mem]')) {
        await api(`/api/bots/${id}/memory/${q('[data-mem]').dataset.mem}`, { method: 'DELETE' });
        reload();
      } else if (q('[data-tg]')) {
        const g = TOOL_GROUPS.find((x) => x.k === q('[data-tg]').dataset.tg);
        const cur = new Set(toolsOn(b));
        const on = toolGroupOn(b, g);
        for (const t of g.tools) on ? cur.delete(t) : cur.add(t);
        await patchBot(id, { tools: ALL_TOOLS.filter((t) => cur.has(t)) }).then(draw);
      } else if (q('[data-cg]')) {
        const k = q('[data-cg]').dataset.cg;
        const cur = new Set(Array.isArray(b.toolGroups) ? b.toolGroups : TOOL_GROUP_UI.map((x) => x.k));
        cur.has(k) ? cur.delete(k) : cur.add(k);
        await patchBot(id, { toolGroups: TOOL_GROUP_UI.map((x) => x.k).filter((x) => cur.has(x)) }).then(draw);
      } else if (q('[data-app]')) {
        const a = q('[data-app]').dataset.app;
        const off = new Set(b.appsOff || []);
        off.has(a) ? off.delete(a) : off.add(a);
        await patchBot(id, { appsOff: [...off] }).then(draw);
      } else if (q('[data-sk]') || q('[data-id="skAdd"]')) {
        const old = q('[data-sk]') ? (b.skills || []).find((k) => k.id === q('[data-sk]').dataset.sk) : null;
        const r = await skillSheet(old);
        if (r) {
          const rest = (b.skills || []).filter((k) => k.id !== old?.id);
          await patchBot(id, { skills: r.remove ? rest : old ? (b.skills || []).map((k) => (k.id === old.id ? { ...k, ...r } : k)) : [...rest, r] }).then(draw);
        }
      } else if (q('[data-id="rec"]')) await openRecommended({ kit: b.kit || '' });
      else if (q('[data-id="kit"]')) {
        const kits = S.st.templates.bots.filter((t) => t.skills);
        menu([
          ...kits.map((t) => ({ icon: blob(t.shape, t.color, { size: 24 }), label: t.name, fn: async () => {
            const ok = await confirmDlg({ title: `Rollen-Set „${t.name}“ anwenden?`, text: 'Werkzeuge, Funktionen und Skills dieses Bots werden durch das Set ersetzt. Aufgabe und Gedächtnis bleiben.', ok: 'Anwenden' });
            if (ok) await api(`/api/bots/${id}/kit`, { method: 'POST', body: { id: t.id } }).then(refresh).then(draw);
          } })),
          { label: 'Alles erlauben, keine Skills', fn: async () => {
            const ok = await confirmDlg({ title: 'Zurücksetzen?', text: 'Der Bot bekommt wieder alle Werkzeuge. Seine Skills werden gelöscht.', ok: 'Zurücksetzen', danger: true });
            if (ok) await api(`/api/bots/${id}/kit`, { method: 'POST', body: { id: '' } }).then(refresh).then(draw);
          } },
        ], 'Rollen-Set');
      } else if (q('#bModel button')) await patchBot(id, { model: q('#bModel button').dataset.v }).then(draw);
      else if (q('[data-id="primary"]')) await api(`/api/bots/${id}/primary`, { method: 'POST' }).then(refresh).then(draw);
      else if (q('[data-id="dup"]')) {
        const nb = await api(`/api/bots/${id}/duplicate`, { method: 'POST' });
        await refresh();
        toast(`„${nb.name}“ angelegt – sag ihm den neuen Aufgabenbereich`);
        go(`/bot/${nb.id}`);
      } else if (q('[data-id="link"]')) {
        copyText(`${location.origin}/prompt?id=${id}`);
      } else if (q('[data-id="share"]')) {
        const tpl = await api(`/api/bots/${id}/template`);
        const text = JSON.stringify(tpl);
        if (navigator.share) navigator.share({ title: `Open-Bot-Vorlage: ${b.name}`, text }).catch(() => {});
        else copyText(text);
        toast('Vorlage kopiert. Sie enthält Namen, Aussehen, Aufgabe und Routinen – keine Verläufe, kein Gedächtnis.');
      } else if (q('[data-id="pin"]')) await patchBot(id, { pinned: !b.pinned }).then(draw);
      else if (q('[data-id="hide"]')) await patchBot(id, { hidden: !b.hidden }).then(draw);
      else if (q('[data-id="del"]')) deleteChat(chatById(`c_${id}`));
      else if (q('[data-lib]')) {
        const it = data.library.find((x) => x.key === q('[data-lib]').dataset.lib);
        libItem(it);
      } else if (q('[data-mem]')) return;
    } catch (err) {
      toast(err.message);
    }
  });
  function libItem(it) {
    menu(
      [
        { icon: ic.eye, label: it.type === 'link' ? 'Link öffnen' : 'Öffnen', fn: () => (it.type === 'page' ? go(`/page/${it.pageId}`) : it.type === 'link' ? window.open(it.url, '_blank', 'noopener') : go(`/file?path=${encodeURIComponent(it.path)}`)) },
        { icon: ic.pin, label: it.pinned ? 'Loslösen' : 'Anpinnen', fn: async () => { await api(`/api/bots/${id}/library/pin`, { method: 'POST', body: { key: it.key } }); reload(); } },
        it.type === 'link' && { icon: ic.copy, label: 'Link kopieren', fn: () => copyText(it.url) },
      ],
      it.title
    );
  }
  $('#bMore', el).onclick = () => menu([{ icon: ic.edit, label: 'Zum Chat', fn: () => go(`/c/c_${id}`) }, { icon: ic.folder, label: 'Computer-Ordner', fn: () => go('/computer') }], bot()?.name);
  const un = onChange((w) => (w === 'state' || w === 'changed') && draw());
  el._cleanup = un;
  return el;
});

function avatarSheet(b, done) {
  let shape = b.shape, color = b.color;
  const sh = sheet(`<h2>Aussehen</h2><div style="display:flex;justify-content:center;padding:6px" id="avPrev"></div><span class="lbl" style="margin-left:20px">Form</span><div class="picker" id="avS"></div><span class="lbl" style="margin-left:20px">Farbe</span><div class="picker" id="avC"></div><div class="pad"><button class="btn" id="avOk">Fertig</button></div>`);
  const draw = () => {
    $('#avPrev', sh).innerHTML = blob(shape, color, { size: 90 });
    $('#avS', sh).innerHTML = SHAPES.map((s) => `<button data-s="${s}" class="${s === shape ? 'on' : ''}">${blob(s, color, { size: 38 })}</button>`).join('');
    $('#avC', sh).innerHTML = Object.keys(COLORS).map((c) => `<button data-c="${c}" class="${c === color ? 'on' : ''}"><span class="swatch" style="background:${COLORS[c]}"></span></button>`).join('');
  };
  draw();
  sh.addEventListener('click', (e) => {
    if (e.target.closest('[data-s]')) shape = e.target.closest('[data-s]').dataset.s;
    if (e.target.closest('[data-c]')) color = e.target.closest('[data-c]').dataset.c;
    draw();
  });
  $('#avOk', sh).onclick = async () => {
    await patchBot(b.id, { shape, color });
    sh.close();
    done?.();
  };
}

// =============== Gruppen-Details ===============
R(/^\/group\/([\w-]+)$/, async (m) => {
  const id = m[1];
  const el = page('Gruppe', '');
  const scroll = $('#pBody', el);
  const c = () => chatById(id);
  function draw() {
    const g = c();
    if (!g) return go('/');
    const mem = g.botIds.map(botById).filter(Boolean);
    scroll.innerHTML = `<div class="hero">${chatAvatar(g, 96)}<button class="nm" id="gName">${esc(g.name)}</button><div class="lb">${mem.length} Bots</div></div>
      <div class="gh">Mitglieder</div><div class="group">${mem.map((b) => `<div class="gr" data-b="${b.id}">${avatar(b, 36)}<span class="l">${esc(b.name)}<small>${[b.label, modelName(b)].filter(Boolean).map(esc).join(' · ')}</small></span><button class="btn sm ${g.leadId === b.id ? '' : 'sec'}" data-lead="${b.id}">${g.leadId === b.id ? '★ Leitung' : 'Zur Leitung'}</button><button data-rm="${b.id}" class="muted" aria-label="Entfernen">${ic.close.replace('<svg', '<svg width="18" height="18"')}</button></div>`).join('')}${mem.length < 6 ? '<button class="gr" id="gAdd"><span class="l link">Bot hinzufügen</span></button>' : ''}</div>
      <div class="gf">Ohne @Erwähnung entscheidet eine kurze Verteilung, wer antwortet – im Zweifel die Leitung. Mit <b>@Name</b> sprichst du einen Bot direkt an, mit <b>@alle</b> alle.</div>
      <div class="gh">Bot-zu-Bot</div><div class="group">${row('Übergaben pro Nachricht', { value: `max. ${S.st.settings.maxHops}`, id: 'hops' })}</div>
      <div class="gf">So viele Übergaben zwischen Bots darf eine Nachricht von dir auslösen, bevor sie auf dich warten. Jede Antwort ist ein Modell-Aufruf.</div>
      <div class="group" style="margin-top:20px">${row('Gruppe ausblenden', { id: 'hide' })}${row('Konversation zurücksetzen …', { id: 'reset' })}${row('Gruppe löschen …', { id: 'del', cls: 'red', arrow: false })}</div><div style="height:40px"></div>`;
  }
  draw();
  scroll.addEventListener('click', async (e) => {
    const q = (s) => e.target.closest(s);
    const g = c();
    try {
      if (q('#gName')) {
        const n = await promptDlg({ title: 'Gruppe umbenennen', value: g.name });
        if (n) await api(`/api/groups/${id}`, { method: 'PATCH', body: { name: n } }).then(refresh);
      } else if (q('[data-lead]')) await api(`/api/groups/${id}`, { method: 'PATCH', body: { leadId: q('[data-lead]').dataset.lead } }).then(refresh);
      else if (q('[data-rm]')) {
        if (g.botIds.length <= 2) return toast('Eine Gruppe braucht mindestens 2 Bots');
        await api(`/api/groups/${id}`, { method: 'PATCH', body: { botIds: g.botIds.filter((b) => b !== q('[data-rm]').dataset.rm) } }).then(refresh);
      } else if (q('#gAdd')) {
        const rest = bots().filter((b) => !g.botIds.includes(b.id));
        if (!rest.length) return toast('Alle deine Bots sind schon dabei');
        menu(rest.map((b) => ({ icon: avatar(b, 24), label: b.name, fn: () => api(`/api/groups/${id}`, { method: 'PATCH', body: { botIds: [...g.botIds, b.id] } }).then(refresh) })), 'Bot hinzufügen');
      } else if (q('[data-id="hops"]')) go('/settings/bot');
      else if (q('[data-id="hide"]')) await api(`/api/groups/${id}`, { method: 'PATCH', body: { hidden: true } }).then(refresh).then(() => go('/'));
      else if (q('[data-id="reset"]')) {
        if (await confirmDlg({ title: 'Konversation zurücksetzen?', text: 'Der Gruppenverlauf beginnt von vorn. Das Gedächtnis der Bots bleibt.', ok: 'Zurücksetzen', danger: true })) {
          await api(`/api/chats/${id}/reset`, { method: 'POST' });
          toast('Zurückgesetzt');
        }
      } else if (q('[data-id="del"]')) deleteChat(g);
    } catch (err) {
      toast(err.message);
    }
  });
  el._cleanup = onChange((w) => (w === 'state' || w === 'chat') && draw());
  return el;
});

// =============== Routine ===============
R(/^\/routine\/(\w+)$/, async (m) => {
  const id = m[1];
  const el = page('Routine', '');
  const scroll = $('#pBody', el);
  const st = { running: 'Läuft …', succeeded: 'Erfolgreich', failed: 'Fehlgeschlagen' };
  async function draw() {
    const rs = await api('/api/routines');
    const r = rs.find((x) => x.id === id);
    if (!r) return go('/');
    const b = botById(r.botId);
    const stColor = { running: 'var(--muted)', succeeded: 'var(--green)', failed: 'var(--red)' };
    scroll.innerHTML = `<div class="hero">${avatar(b, 56)}<div class="nm" style="font-size:20px">${esc(r.name)}</div><div class="lb">von ${esc(b?.name || '?')}${r.paused ? ' · pausiert' : ''}</div></div>
      <div class="gh">Anweisung</div><div class="group"><div class="gr"><span class="l" style="white-space:pre-wrap;font-size:15px">${esc(r.instruction)}</span></div></div>
      <div class="gh">Wann</div><div class="group"><div class="gr"><span class="l">${esc(r.when)}${r.nextRun && !r.paused ? `<small>Nächster Lauf: ${esc(dayLabel(r.nextRun))} (${esc(r.timezone)})</small>` : ''}</span></div></div>
      ${r.webhook ? `<div class="gh">Webhook</div><div class="group"><button class="gr" data-copy="${esc(r.webhook.url)}"><span class="l">POST an<small style="word-break:break-all">${esc(r.webhook.url)}</small></span>${ic.copy.replace('<svg', '<svg width="18" height="18"')}</button><button class="gr" data-copy="${esc(r.webhook.key)}"><span class="l">Schlüssel<small>antippen zum Kopieren</small></span>${ic.copy.replace('<svg', '<svg width="18" height="18"')}</button><button class="gr" data-copy="Authorization: Bearer ${esc(r.webhook.key)}"><span class="l">Header<small>Authorization: Bearer …</small></span>${ic.copy.replace('<svg', '<svg width="18" height="18"')}</button></div><div class="gf">Ein HTTP-POST mit diesem Header startet die Routine; ein optionaler JSON-Body geht mit. 200 heißt: angenommen, nicht: fertig.</div>` : ''}
      <div class="gh">Läufe</div><div class="group">${r.runs.length ? r.runs.map((u) => `<div class="gr"><span class="l"><span style="color:${stColor[u.status]};font-weight:600">${st[u.status] || u.status}</span><small>${esc(dayLabel(u.at))}${u.trigger === 'test' ? ' · Test' : ''}${u.reason ? ' · ' + esc(u.reason) : ''}</small></span></div>`).join('') : '<div class="gr"><span class="l muted">Noch kein Lauf.</span></div>'}</div>
      <div class="group" style="margin-top:20px"><button class="gr" data-a="pause"><span class="l">${r.paused ? 'Fortsetzen' : 'Pausieren'}</span></button><button class="gr" data-a="test"><span class="l">Test ausführen<small>Führt die echte Arbeit aus und verbraucht Abo-Kapazität.</small></span></button><button class="gr" data-a="edit"><span class="l">Im Chat bearbeiten</span></button><button class="gr red" data-a="del"><span class="l">Routine löschen …</span></button></div><div style="height:40px"></div>`;
    scroll._r = r;
  }
  await draw();
  scroll.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) return copyText(c.dataset.copy);
    const a = e.target.closest('[data-a]')?.dataset.a;
    const r = scroll._r;
    try {
      if (a === 'pause') {
        await api(`/api/routines/${id}`, { method: 'PATCH', body: { paused: !r.paused } });
        draw();
      } else if (a === 'test') {
        await api(`/api/routines/${id}/test`, { method: 'POST' });
        toast('Test gestartet – das Ergebnis kommt im Chat des Bots');
        draw();
      } else if (a === 'edit') prefill(`c_${r.botId}`, `Bearbeite deine Routine „${r.name}“: `);
      else if (a === 'del') {
        if (await confirmDlg({ title: 'Routine löschen?', text: 'Künftige Läufe entfallen. Das lässt sich nicht rückgängig machen.', ok: 'Löschen', danger: true })) {
          await api(`/api/routines/${id}`, { method: 'DELETE' });
          back();
        }
      }
    } catch (err) {
      toast(err.message);
    }
  });
  el._cleanup = onChange((w) => w === 'changed' && draw());
  return el;
});

// =============== Seite ===============
R(/^\/page\/(\w+)$/, async (m) => {
  const id = m[1];
  const info = await api(`/api/pages/${id}`);
  const el = page(info.title, '', { right: `<button class="circ" id="pgShare" aria-label="Teilen">${ic.share}</button>`, noScroll: true });
  const frame = h(`<iframe class="page" sandbox="allow-scripts" src="/api/pages/${id}/raw" title="${esc(info.title)}"></iframe>`);
  el.append(frame);
  const onMsg = async (e) => {
    if (e.source !== frame.contentWindow || (e.data?.openbot ?? e.data?.crew) !== 'runRoutine') return;
    const rs = await api('/api/routines');
    const r = rs.find((x) => x.id === e.data.id);
    if (!r) return toast('Diese Routine gibt es nicht (mehr)');
    if (await confirmDlg({ title: `Routine „${r.name}“ ausführen?`, text: `Ausführen mit ${botById(r.botId)?.name || 'dem Bot'}? Das verbraucht Abo-Kapazität.`, ok: 'Ausführen' })) {
      api(`/api/routines/${r.id}/test`, { method: 'POST' }).then(() => toast('Gestartet')).catch((x) => toast(x.message));
    }
  };
  window.addEventListener('message', onMsg);
  $('#pgShare', el).onclick = async () => {
    const cur = await api(`/api/pages/${id}`);
    const sh = sheet(`<h2>Seite teilen</h2><div class="group" style="margin-top:0"><button class="gr" data-s="private"><span class="l">Nur für dich</span>${!cur.shared ? ic.check : ''}</button><button class="gr" data-s="link"><span class="l">Jeder mit dem Link<small>Ohne Anmeldung lesbar. Nur wählen, wenn nichts Privates drinsteht.</small></span>${cur.shared ? ic.check : ''}</button></div>${cur.shared ? `<div class="pad"><button class="btn" id="cpL">Link kopieren</button></div>` : ''}<div class="group"><button class="gr" id="rn"><span class="l">Umbenennen</span></button><button class="gr" id="op"><span class="l">In neuem Tab öffnen (zum Drucken / als PDF)</span></button><button class="gr red" id="dl"><span class="l">Seite löschen …</span></button></div>`);
    sh.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-s]');
      try {
        if (s) {
          await api(`/api/pages/${id}`, { method: 'PATCH', body: { share: s.dataset.s } });
          sh.close();
          toast(s.dataset.s === 'link' ? 'Link-Freigabe an' : 'Nur für dich');
        } else if (e.target.closest('#cpL')) copyText(cur.shareUrl);
        else if (e.target.closest('#rn')) {
          sh.close();
          const n = await promptDlg({ title: 'Seite umbenennen', value: cur.title });
          if (n) {
            await api(`/api/pages/${id}`, { method: 'PATCH', body: { title: n } });
            el.querySelector('h1').textContent = n;
          }
        } else if (e.target.closest('#op')) window.open(`/api/pages/${id}/raw`, '_blank', 'noopener');
        else if (e.target.closest('#dl')) {
          sh.close();
          if (await confirmDlg({ title: 'Seite löschen?', text: 'Sie wird für alle gelöscht, geteilte Links funktionieren nicht mehr.', ok: 'Löschen', danger: true })) {
            await api(`/api/pages/${id}`, { method: 'DELETE' });
            back();
          }
        }
      } catch (err) {
        toast(err.message);
      }
    });
  };
  el._cleanup = () => window.removeEventListener('message', onMsg);
  return el;
});

// =============== Datei ===============
R(/^\/file$/, async (m, qs) => {
  const p = qs.get('path') || '';
  const name = p.split('/').pop();
  const url = `/api/files?path=${encodeURIComponent(p)}`;
  const head = await fetch(url, { method: 'HEAD' });
  if (!head.ok) throw new Error('Datei nicht gefunden');
  const type = head.headers.get('content-type') || '';
  const size = Number(head.headers.get('content-length') || 0);
  const el = page(name, '', { right: `<a class="circ" href="${url}&download=1" aria-label="Laden" download>${ic.share}</a>` });
  const body = $('#pBody', el);
  const ext = name.split('.').pop().toLowerCase();
  const textual = type.startsWith('text/') || /^(json|md|csv|txt|log|yml|yaml|xml|js|ts|py|html|css|svg|sh)$/.test(ext);
  if (/^image\/(png|jpe?g|gif|webp)/.test(type) || /^(png|jpe?g|gif|webp)$/.test(ext)) body.innerHTML = `<img class="viewer-img" src="${url}" alt="${esc(name)}" style="min-height:60%">`;
  else if (ext === 'pdf') body.innerHTML = `<iframe class="page" src="${url}" style="height:80dvh"></iframe>`;
  else if (/^(mp4|mov|webm)$/.test(ext)) body.innerHTML = `<video controls playsinline src="${url}" style="width:100%"></video>`;
  else if (/^(mp3|wav|m4a)$/.test(ext)) body.innerHTML = `<div class="pad" style="padding:20px"><audio controls src="${url}" style="width:100%"></audio></div>`;
  else if (textual && size < 400_000) {
    const t = await (await fetch(url)).text();
    body.innerHTML = ext === 'md' ? `<div class="bub" style="margin:14px;background:none">${md(t)}</div>` : `<div class="pre">${esc(t)}</div>`;
  } else body.innerHTML = `<div class="empty">${fmtSize(size)}<br><br><a class="btn" href="${url}&download=1" download>Herunterladen</a></div>`;
  return el;
});

// =============== Computer-Ordner ===============
R(/^\/computer$/, async (m, qs) => {
  const dir = qs.get('dir') || '';
  const data = await api(`/api/computer/list?dir=${encodeURIComponent(dir)}`);
  const el = page(dir ? dir.split('/').pop() : 'Computer', '');
  const body = $('#pBody', el);
  body.innerHTML = `<div class="hint">Alle deine Bots teilen sich diesen Ordner auf deinem Mac: <b>${esc(S.st.computer)}</b>. Sie lesen und schreiben hier Dateien. Befehle im Terminal laufen nur mit deiner Freigabe.</div>
    ${dir ? `<button class="row" data-up="1"><span class="file-ic">${ic.back.replace('<svg', '<svg width="18" height="18"')}</span><span class="mid"><span class="nm"><span class="t">..</span></span></span></button>` : ''}
    ${data.entries.length ? data.entries.map((e) => `<button class="row" data-p="${esc(e.path)}" data-d="${e.dir ? 1 : ''}"><span class="file-ic">${e.dir ? ic.folder.replace('<svg', '<svg width="20" height="20"') : esc(e.name.split('.').pop().slice(0, 4))}</span><span class="mid"><span class="nm"><span class="t">${esc(e.name)}</span></span><span class="pv">${e.dir ? 'Ordner' : fmtSize(e.size)} · ${shortTime(e.at)}</span></span></button>`).join('') : '<div class="empty">Noch leer.</div>'}`;
  body.addEventListener('click', (e) => {
    if (e.target.closest('[data-up]')) return go(`/computer?dir=${encodeURIComponent(dir.split('/').slice(0, -1).join('/'))}`);
    const r = e.target.closest('[data-p]');
    if (r) go(r.dataset.d ? `/computer?dir=${encodeURIComponent(r.dataset.p)}` : `/file?path=${encodeURIComponent(r.dataset.p)}`);
  });
  body.querySelectorAll('[data-p]').forEach((r) =>
    longPress(r, () => menu([{ icon: ic.trash, label: 'Löschen …', red: true, fn: async () => {
      if (await confirmDlg({ title: `${r.dataset.p.split('/').pop()} löschen?`, text: 'Das lässt sich nicht rückgängig machen.', ok: 'Löschen', danger: true })) {
        await api(`/api/computer/file?path=${encodeURIComponent(r.dataset.p)}`, { method: 'DELETE' });
        r.remove();
      }
    } }]))
  );
  return el;
});

// =============== Suche ===============
R(/^\/search$/, async () => {
  const el = h(`<div><div class="topbar"><button class="circ" id="sBack">${ic.back}</button><input class="field" id="sQ" placeholder="Nachrichten, Bots, Dateien, Routinen suchen" style="height:42px"></div><div class="scroll" id="sRes"><div class="empty">Tippe, um zu suchen.</div></div></div>`);
  $('#sBack', el).onclick = back;
  const q = $('#sQ', el);
  let t;
  q.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const text = q.value.trim();
      if (!text) return ($('#sRes', el).innerHTML = '<div class="empty">Tippe, um zu suchen.</div>');
      const r = await api(`/api/search?q=${encodeURIComponent(text)}`);
      let html = '';
      if (r.bots.length) html += `<div class="sec-h">Bots</div>` + r.bots.map((b) => `<button class="row" data-go="/c/c_${b.id}">${avatar(b, 40)}<span class="mid"><span class="nm"><span class="t">${esc(b.name)}</span></span><span class="pv">${esc(b.label || '')}</span></span></button>`).join('');
      if (r.groups.length) html += `<div class="sec-h">Gruppenchats</div>` + r.groups.map((c) => `<button class="row" data-go="/c/${c.id}">${chatAvatar(c, 40)}<span class="mid"><span class="nm"><span class="t">${esc(c.name)}</span></span></span></button>`).join('');
      if (r.messages.length) html += `<div class="sec-h">Nachrichten</div>` + r.messages.map((m) => `<button class="row" data-go="/c/${m.chatId}"><span class="mid"><span class="nm"><span class="t">${esc(m.who)}</span><span class="lab">${esc(chatById(m.chatId)?.name || '')} · ${shortTime(m.at)}</span></span><span class="pv">${esc(m.snippet)}</span></span></button>`).join('');
      if (r.files.length) html += `<div class="sec-h">Dateien</div>` + r.files.map((f) => `<button class="row" data-go="/file?path=${encodeURIComponent(f.path)}"><span class="file-ic">${esc(f.title.split('.').pop().slice(0, 4))}</span><span class="mid"><span class="nm"><span class="t">${esc(f.title)}</span></span></span></button>`).join('');
      if (r.routines.length) html += `<div class="sec-h">Routinen</div>` + r.routines.map((x) => `<button class="row" data-go="/routine/${x.id}"><span class="file-ic">${ic.bolt.replace('<svg', '<svg width="18" height="18"')}</span><span class="mid"><span class="nm"><span class="t">${esc(x.name)}</span></span><span class="pv">${esc(x.when)}</span></span></button>`).join('');
      $('#sRes', el).innerHTML = html || '<div class="empty">Nichts gefunden.</div>';
    }, 250);
  });
  $('#sRes', el).addEventListener('click', (e) => {
    const r = e.target.closest('[data-go]');
    if (r) go(r.dataset.go);
  });
  setTimeout(() => q.focus(), 80);
  return el;
});

// =============== Einstellungen ===============
const approvalMode = (st) => st.approvalMode || (st.autoReview === false ? 'all' : 'review');
const saveSettings = (d) => api('/api/settings', { method: 'PATCH', body: d }).then(refresh);

// Einstellungen: oben nur wenige Ordner, jeder öffnet eine eigene Seite mit den passenden Einträgen.
const settingsRows = () => {
  const s = S.st.settings;
  return {
    appearance: row('Erscheinungsbild', { value: { system: 'System', light: 'Hell', dark: 'Dunkel' }[s.appearance], id: 'appearance' }),
    shortcuts: row('Tastenkürzel', { id: 'shortcuts' }),
    provider: row('Modell-Anbieter', { value: S.st.provider?.configured ? 'Eingerichtet' : 'Nicht eingerichtet', id: 'provider-go' }),
    bot: row('Bot', { value: 'Zeitzone, Modell', id: 'bot' }),
    autoreview: row('Auto-Review & Regeln', { value: { review: 'Nachfragen', auto: 'Automatisch', all: 'Alle erlauben' }[approvalMode(s)], id: 'autoreview' }),
    tpl: row('Vorlagen', { id: 'tpl' }),
    apps: row('Apps & Skills', { id: 'apps-go' }),
    computer: row('Computer-Ordner', { id: 'computer-go' }),
    notifications: row('Benachrichtigungen', { id: 'notifications' }),
    devices: row('Geräte', { id: 'devices' }),
    account: row('Konto & Login', { value: S.st.account?.configured ? 'Supabase' : 'Nur Passwort', id: 'account-go' }),
    usage: row('Nutzung', { id: 'usage' }),
    import: row('Gedächtnis importieren', { id: 'import' }),
    intro: row('Einführung wiederholen', { id: 'intro-go' }),
    updates: row('Updates', { value: S.st.update?.available ? 'Verfügbar' : S.st.update?.configured ? 'Aktuell' : 'Nicht eingerichtet', id: 'updates-go' }),
    about: row('Über Open Bot', { id: 'about' }),
  };
};
const SETTINGS_FOLDERS = [
  { id: 'look', icon: ['pebble', 'pink'], title: 'Darstellung', sub: () => ({ system: 'System', light: 'Hell', dark: 'Dunkel' }[S.st.settings.appearance]), items: ['appearance', 'shortcuts'] },
  { id: 'bots', icon: ['circle', 'blue'], title: 'Bots & Modell', sub: () => (S.st.provider?.configured ? 'Modell eingerichtet' : 'Modell fehlt noch'), items: ['provider', 'bot', 'autoreview', 'tpl'] },
  { id: 'skills', icon: ['clover', 'green'], title: 'Fähigkeiten', sub: () => 'Apps, Skills, Ordner', items: ['apps', 'computer'] },
  { id: 'notify', icon: ['star', 'orange'], title: 'Mitteilungen & Geräte', sub: () => 'Push, angemeldete Geräte', items: ['notifications', 'devices'] },
  { id: 'account', icon: ['squircle', 'teal'], title: 'Konto & Anmeldung', sub: () => (S.st.account?.configured ? 'Supabase' : 'Nur Passwort'), items: ['account'] },
  { id: 'more', icon: ['hex', 'purple'], title: 'Mehr', sub: () => 'Nutzung, Updates, Info', items: ['usage', 'import', 'intro', 'updates', 'about'] },
];
const settingsGo = (id) => {
  if (id === 'intro-go') import('./intro.js').then((m) => m.startIntro());
  else if (id === 'provider-go') go('/provider');
  else if (id === 'updates-go') go('/updates');
  else if (id === 'account-go') go('/account');
  else if (id === 'apps-go') go('/apps');
  else if (id === 'computer-go') go('/computer');
  else if (id === 'tpl') openMarketplace();
  else go(`/settings/${id}`);
};

R(/^\/settings$/, async () => {
  const el = page('Einstellungen', '');
  $('#pBody', el).innerHTML = `<div class="group">${SETTINGS_FOLDERS.map((f) => `<button class="gr folder" data-folder="${f.id}"><span class="fico" style="--c:${COLORS[f.icon[1]] || '#2f80ff'}">${blob(f.icon[0], f.icon[1], { size: 30 })}</span><span class="l">${f.title}<small>${f.sub()}</small></span><span class="chev">›</span></button>`).join('')}</div><div style="height:40px"></div>`;
  $('#pBody', el).addEventListener('click', (e) => {
    const f = e.target.closest('[data-folder]');
    if (f) go(`/settings/f/${f.dataset.folder}`);
  });
  return el;
});

R(/^\/settings\/f\/(\w+)$/, async (m) => {
  const f = SETTINGS_FOLDERS.find((x) => x.id === m[1]);
  const el = page(f ? f.title : 'Einstellungen', '');
  if (!f) return el;
  const rows = settingsRows();
  $('#pBody', el).innerHTML = `<div class="group">${f.items.map((k) => rows[k]).join('')}</div><div style="height:40px"></div>`;
  $('#pBody', el).addEventListener('click', (e) => {
    const r = e.target.closest('[data-id]');
    if (r) settingsGo(r.dataset.id);
  });
  return el;
});

R(/^\/settings\/(\w+)$/, async (m) => {
  const pane = m[1];
  const el = page('', '');
  const body = $('#pBody', el);
  const titles = { shortcuts: 'Tastenkürzel', appearance: 'Erscheinungsbild', bot: 'Bot', autoreview: 'Auto-Review & Regeln', usage: 'Nutzung', notifications: 'Benachrichtigungen', devices: 'Geräte', import: 'Gedächtnis importieren', about: 'Über Open Bot' };
  el.querySelector('h1').textContent = titles[pane] || 'Einstellungen';
  const s = () => S.st.settings;
  const draw = async () => {
    const top = body.scrollTop;
    body.innerHTML = await panes[pane]();
    body.scrollTop = top;
  };
  const panes = {
    async appearance() {
      return `<div class="group"><div class="gr"><span class="l">Thema</span><span class="seg" data-set="appearance">${[['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([v, l]) => `<button data-v="${v}" class="${s().appearance === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>
        <div class="gr"><span class="l">Akzent<small>Färbt deine Nachrichten im Einzelchat in der Farbe des Bots</small></span><span class="seg" data-set="accent">${[['bot', 'Bot-Farbe'], ['black', 'Schwarz']].map(([v, l]) => `<button data-v="${v}" class="${s().accent === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>
        <button class="gr" data-toggle="spellcheck"><span class="l">Rechtschreibung beim Tippen prüfen</span>${sw(s().spellcheck)}</button></div>
        <div class="gh">Sprache</div><div class="group"><div class="gr"><span class="l">Sprache<small>Sprache der Oberfläche und Standardsprache der Bots</small></span><span class="seg" data-set="language">${[['de', 'Deutsch'], ['en', 'English']].map(([v, l]) => `<button data-v="${v}" class="${s().language === v ? 'on' : ''}" data-nt>${l}</button>`).join('')}</span></div></div>`;
    },
    async bot() {
      return `<div class="gh">Zeitzone</div><div class="group"><div class="gr"><span class="l">Routinen laufen nach dieser Zeit<small>Aktuell: ${esc(S.st.timezone)}</small></span><span class="seg" data-set="timezone">${[['auto', 'Automatisch'], ['Europe/Vienna', 'Wien'], ['UTC', 'UTC']].map(([v, l]) => `<button data-v="${v}" class="${s().timezone === v ? 'on' : ''}">${l}</button>`).join('')}</span></div><button class="gr" data-tz="1"><span class="l">Andere Zeitzone …</span></button></div>
        <div class="gh">Modell für neue Antworten</div><div class="group"><div class="gr"><span class="l">Standard<small>Pro Bot überschreibbar. Schnell ist günstiger.</small></span><span class="seg" data-set="defaultModel">${['haiku', 'sonnet', 'opus'].map((v) => `<button data-v="${v}" class="${s().defaultModel === v ? 'on' : ''}">${{ haiku: 'Schnell', sonnet: 'Standard', opus: 'Stark' }[v]}</button>`).join('')}</span></div></div>
        <div class="gh">Gruppenchats</div><div class="group"><div class="gr"><span class="l">Übergaben zwischen Bots pro Nachricht<small>Danach warten die Bots auf dich</small></span><span class="seg" data-hops="1"><button data-d="-1">−</button><button class="on" style="min-width:40px;cursor:default">${s().maxHops}</button><button data-d="1">+</button></span></div><button class="gr" data-toggle="groupAck"><span class="l">Sofort-Statusmeldung<small>Sobald du in einer Gruppe schreibst, meldet ein schnelles Modell kurz, dass das Team jetzt arbeitet und du nichts tun musst. Schreibst du, während das Team arbeitet, antwortet ein Sprecher sofort mit dem Stand – ohne die Arbeit zu unterbrechen. Kostet einen winzigen Haiku-Lauf.</small></span>${sw(s().groupAck !== false)}</button></div>
        <div class="gh">Initiative</div><div class="group"><button class="gr" data-toggle="checkins"><span class="l">Check-ins<small>Dein primärer Bot schaut von selbst nach, ob er dir etwas anbieten sollte (z. B. eine Routine). Er meldet sich nur, wenn es sich lohnt. Jeder Check-in verbraucht Abo-Kapazität.</small></span>${sw(s().checkins)}</button>${s().checkins ? `<div class="gr"><span class="l">Alle</span><span class="seg" data-hours="1"><button data-d="-1">−</button><button class="on" style="min-width:60px;cursor:default">${s().checkinHours} Std.</button><button data-d="1">+</button></span></div>` : ''}</div>`;
    },
    async autoreview() {
      const rules = s().rules;
      const rr = (mode) => rules.filter((r) => r.mode === mode).map((r) => `<button class="gr" data-rule="${r.id}"><span class="l" style="font-size:15px">${esc(r.text)}</span></button>`).join('') || '<div class="gr"><span class="l muted">Keine</span></div>';
      const mode = approvalMode(s());
      return `<div class="gh">Freigaben</div><div class="group"><div class="gr" style="display:block"><span class="seg" data-set="approvalMode" style="display:flex">${[['review', 'Nachfragen'], ['auto', 'Automatisch'], ['all', 'Alle erlauben']].map(([v, l]) => `<button data-v="${v}" class="${mode === v ? 'on' : ''}" style="flex:1">${l}</button>`).join('')}</span><div class="muted" style="font-size:13px;margin-top:10px;line-height:1.4">${{ review: 'Dateien im Computer-Ordner und Websuche laufen von selbst. Terminal, Apps und alles außerhalb fragen bei dir nach.', auto: 'Fast alles läuft ohne Rückfrage. Nur Heikles kommt als Karte: Löschen, Daten senden, Sicherheitseinstellungen, Dateien außerhalb und Schreib-Aktionen von Apps (z. B. Mails senden).', all: 'Bots führen alles ohne Rückfrage aus, auch Terminal-Befehle und Mails senden. Nur für Bots, denen du voll vertraust.' }[mode]}</div></div></div>
        ${mode !== 'all' ? `<div class="gh">Immer erst fragen (${rules.filter((r) => r.mode === 'ask').length}/20)</div><div class="group">${rr('ask')}</div><div class="gh">Automatisch erlauben (${rules.filter((r) => r.mode === 'allow').length}/20)</div><div class="group">${rr('allow')}</div>
        <div class="gh">Neue Regel</div><div class="pad" style="padding:0 20px"><span class="lbl" style="margin-top:0">Wenn ein Bot …</span><input class="field" id="ruleText" placeholder="z. B. Mails senden, git push ausführen" maxlength="1000"><div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" data-addrule="ask">Erst fragen</button><button class="btn sm sec" data-addrule="allow">Automatisch erlauben</button></div></div>
        <div class="gf">„Erst fragen“ gewinnt immer. Regeln gleichen den Text mit der geplanten Aktion ab. Schreib eine kurze, enge Regel pro Aktion. Zusätzlich gilt immer: Befehle im Terminal, Zugriffe außerhalb des Computer-Ordners und Apps brauchen deine Freigabe, außer eine Erlauben-Regel passt.</div>` : '<div class="gf">Im Modus „Alle erlauben“ führen Bots alles ohne Rückfrage aus. Deine Regeln bleiben gespeichert.</div>'}`;
    },
    async usage() {
      const u = await api('/api/usage');
      const pv = await api('/api/provider');
      const slot = (label, m) => (m ? `<div class="gr"><span class="l">${label}</span><span class="v" data-nt>${esc(m)}</span></div>` : '');
      const max = Math.max(1, ...u.daily.map((d) => d.runs));
      return `<div class="gh">Modell-Anbieter</div><div class="group"><div class="gr"><span class="l">${pv.kind === 'anthropic' ? 'Anthropic' : 'OpenAI-kompatibel'}<small data-nt style="word-break:break-all">${esc(pv.baseUrl)}</small></span><span class="v">${pv.local ? 'Lokal' : 'Online'}</span></div>${slot('Schnell', pv.models.fast)}${slot('Standard', pv.models.balanced)}${slot('Stark', pv.models.best)}</div>
        <div class="gf">Kosten und Limits legt dein Anbieter fest; lokale Modelle kosten nur Strom. Tritt ein Limit auf, zeigen die Bots die Meldung des Anbieters.</div>
        <div class="gh">Letzte 7 Tage · ${u.week.runs} Antworten</div><div class="group"><div class="gr" style="display:block"><div class="bars">${u.daily.map((d) => `<div style="height:${Math.max(4, (d.runs / max) * 100)}%" title="${d.runs}"></div>`).join('')}</div><div class="bars-l">${u.daily.map((d) => `<span>${new Date(d.day).toLocaleDateString(LOC(), { weekday: 'short' })}</span>`).join('')}</div></div></div>
        <div class="gh">Nach Bot</div><div class="group">${u.byBot.map((b) => `<div class="gr"><span class="l">${esc(b.name)}</span><span class="v">${b.runs} Antworten</span></div>`).join('') || '<div class="gr"><span class="l muted">–</span></div>'}</div>
        <div class="gh">Nach Quelle</div><div class="group">${u.bySource.map((b) => `<div class="gr"><span class="l">${esc({ user: 'Deine Nachrichten', handoff: 'Übergaben', routine: 'Routinen', checkin: 'Check-ins', router: 'Verteilung in Gruppen', ack: 'Statusmeldungen' }[b.key] || b.key)}</span><span class="v">${b.runs}</span></div>`).join('') || '<div class="gr"><span class="l muted">–</span></div>'}</div>`;
    },
    async notifications() {
      const supported = 'serviceWorker' in navigator && 'PushManager' in window;
      const perm = supported ? Notification.permission : 'unsupported';
      const reg = supported ? await navigator.serviceWorker.getRegistration() : null;
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
      return `<div class="group"><div class="gr"><span class="l">Status<small>${!supported ? 'Dieser Browser kann keine Push-Nachrichten. Auf dem iPhone: Open Bot zum Home-Bildschirm hinzufügen und von dort öffnen.' : perm === 'denied' ? 'Blockiert – in den iOS-Einstellungen unter Open Bot erlauben.' : sub ? 'Aktiv auf diesem Gerät' : 'Aus'}</small></span></div></div>
        ${supported && perm !== 'denied' ? `<div class="pad" style="padding:0 20px"><button class="btn" data-push="${sub ? 'off' : 'on'}">${sub ? 'Auf diesem Gerät ausschalten' : 'Benachrichtigungen aktivieren'}</button>${sub ? '<button class="btn sec" data-push="test" style="margin-top:8px">Test senden</button>' : ''}</div>` : ''}
        ${!standalone && /iPhone|iPad/.test(navigator.userAgent) ? '<div class="hint">iOS erlaubt Push nur für Web-Apps vom Home-Bildschirm: Teilen → Zum Home-Bildschirm, dann Open Bot von dort öffnen und hier aktivieren.</div>' : ''}
        <div class="gf">Pro Bot kannst du Benachrichtigungen in seinem Profil an- und ausschalten. Du bekommst Bescheid, wenn ein Bot fertig ist, auf dich wartet oder eine Freigabe braucht.</div>`;
    },
    async devices() {
      const d = await api('/api/devices');
      return `<div class="group">${d.map((x) => `<button class="gr" data-dev="${x.id}"><span class="l">${esc(x.name || deviceName(x.ua))}${x.current ? ' <span class="muted">(dieses Gerät)</span>' : ''}<small>Zuletzt: ${esc(dayLabel(x.seen))}</small></span></button>`).join('')}</div><div class="gf">Tippen zum Umbenennen oder Abmelden. Wer sich mit dem Passwort anmeldet, taucht hier auf. Das Passwort änderst du im Terminal mit <kbd>npm run password</kbd> – dann sind alle Geräte abgemeldet.</div>`;
    },
    async import() {
      return `<div class="pad" style="padding:0 20px"><ol style="padding-left:20px;line-height:1.6"><li>Kopiere diese Bitte und füge sie in einem Chat mit deinem anderen KI-Assistenten ein.<br><button class="btn sm sec" data-copyprompt="1" style="margin:6px 0">Bitte kopieren</button></li><li>Füge seine Antwort hier ein:</li></ol><textarea class="txt" id="impText" rows="7" placeholder="Antwort hier einfügen"></textarea><button class="btn" data-import="1" style="margin-top:12px">Ins Gedächtnis übernehmen</button></div><div class="gf">Die Antwort geht an deinen primären Bot, der sie sortiert und mit remember speichert. Geheimnisse speichert er nicht.</div>`;
    },
    async shortcuts() {
      const { SHORTCUTS } = await import('./app.js');
      return `<div class="group">${SHORTCUTS.map(([a, b]) => `<div class="gr"><span class="l">${b}</span><kbd>${a}</kbd></div>`).join('')}</div><div class="gf">Gelten am Desktop (⌘ auf dem Mac, Strg sonst). Mit ⌘/ siehst du sie überall.</div>`;
    },
    async about() {
      return `<div class="hero">${blob('cloud', 'blue', { size: 84 })}<div class="nm">Open Bot</div><div class="lb">Dein Team aus Bots – läuft mit einer API oder mit lokalen Modellen.</div></div>
        <div class="group"><div class="gr"><span class="l">Adresse<small style="word-break:break-all">${esc(S.st.publicUrl || location.origin)}</small></span></div><button class="gr" data-copy="${esc(S.st.publicUrl || location.origin)}"><span class="l link">Adresse kopieren</span></button><div class="gr"><span class="l">Computer-Ordner<small style="word-break:break-all">${esc(S.st.computer)}</small></span></div></div>
        <div class="group"><button class="gr red" data-logout="1"><span class="l">Auf diesem Gerät abmelden</span></button></div><div style="height:40px"></div>`;
    },
  };
  await draw();

  body.addEventListener('click', async (e) => {
    const q = (s) => e.target.closest(s);
    try {
      const setEl = q('[data-set] button');
      if (setEl) {
        await saveSettings({ [setEl.parentElement.dataset.set]: setEl.dataset.v });
        if (setEl.parentElement.dataset.set === 'language') {
          setLang(setEl.dataset.v);
          return location.reload();
        }
        return draw();
      }
      const tg = q('[data-toggle]');
      if (tg) {
        const k = tg.dataset.toggle;
        await saveSettings({ [k]: k === 'groupAck' ? s().groupAck === false : !s()[k] });
        return draw();
      }
      const hp = q('[data-hops] button, [data-hours] button');
      if (hp && hp.dataset.d) {
        const hours = !!hp.parentElement.dataset.hours;
        await saveSettings(hours ? { checkinHours: s().checkinHours + Number(hp.dataset.d) } : { maxHops: s().maxHops + Number(hp.dataset.d) });
        return draw();
      }
      if (q('[data-tz]')) {
        const z = await promptDlg({ title: 'Zeitzone', text: 'z. B. Europe/Berlin, America/New_York', placeholder: 'Region/Stadt' });
        if (z) {
          await saveSettings({ timezone: z.trim() });
          draw();
        }
      } else if (q('[data-addrule]')) {
        const text = $('#ruleText', body).value.trim();
        if (!text) return toast('Beschreibe die Aktion');
        await api('/api/settings/rules', { method: 'POST', body: { text, mode: q('[data-addrule]').dataset.addrule } });
        await refresh();
        draw();
      } else if (q('[data-rule]')) {
        const r = s().rules.find((x) => x.id === q('[data-rule]').dataset.rule);
        menu([
          { icon: ic.edit, label: 'Bearbeiten …', fn: async () => {
            const t = await promptDlg({ title: 'Regel', value: r.text, multiline: true });
            if (t) { await api(`/api/settings/rules/${r.id}`, { method: 'PATCH', body: { text: t } }); await refresh(); draw(); }
          } },
          { icon: ic.shield, label: r.mode === 'ask' ? 'Auf „Automatisch erlauben“ stellen' : 'Auf „Erst fragen“ stellen', fn: async () => { await api(`/api/settings/rules/${r.id}`, { method: 'PATCH', body: { mode: r.mode === 'ask' ? 'allow' : 'ask' } }); await refresh(); draw(); } },
          { icon: ic.trash, label: 'Regel löschen', red: true, fn: async () => { await api(`/api/settings/rules/${r.id}`, { method: 'DELETE' }); await refresh(); draw(); } },
        ], r.text.slice(0, 60));
      } else if (q('[data-push]')) await pushAction(q('[data-push]').dataset.push, draw);
      else if (q('[data-dev]')) {
        const id = q('[data-dev]').dataset.dev;
        menu([
          { icon: ic.edit, label: 'Umbenennen …', fn: async () => { const n = await promptDlg({ title: 'Gerät benennen' }); if (n !== null) { await api(`/api/devices/${id}`, { method: 'PATCH', body: { name: n } }); draw(); } } },
          { icon: ic.trash, label: 'Abmelden', red: true, fn: async () => { await api(`/api/devices/${id}`, { method: 'DELETE' }); draw(); } },
        ]);
      } else if (q('[data-copyprompt]')) copyText('Schreibe alles auf, was du über mich weißt: Vorlieben, Regeln, die ich dir gegeben habe, Fakten über mich und meine Arbeit. Eine Zeile pro Eintrag, ohne Einleitung. Keine Passwörter, Kartennummern oder Schlüssel.');
      else if (q('[data-import]')) {
        const text = $('#impText', body).value;
        const r = await api('/api/import-memory', { method: 'POST', body: { text } });
        go(`/c/${r.chatId}`);
      } else if (q('[data-copy]')) copyText(q('[data-copy]').dataset.copy);
      else if (q('[data-logout]')) {
        await api('/api/logout', { method: 'POST' });
        location.href = '/login.html';
      }
    } catch (err) {
      toast(err.message);
    }
  });
  el._cleanup = onChange((w) => w === 'state' && pane !== 'import' && draw());
  return el;
});

const deviceName = (ua) => (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Mac/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : 'Gerät');

async function pushAction(a, redraw) {
  const reg = await navigator.serviceWorker.getRegistration() || (await navigator.serviceWorker.register('/sw.js'));
  if (a === 'on') {
    if (typeof Notification === 'undefined') return toast('Benachrichtigungen gehen auf dem iPhone nur, wenn Open Bot als App auf dem Home-Bildschirm liegt (Teilen › Zum Home-Bildschirm).', 6000);
    if (Notification.permission === 'denied') return toast('Benachrichtigungen sind für Open Bot blockiert. Erlaube sie in den Einstellungen deines Geräts unter Mitteilungen.', 6000);
    if ((await Notification.requestPermission()) !== 'granted') return toast('Ohne deine Erlaubnis gibt es keine Benachrichtigungen.');
    const { pushKey } = await api('/api/config');
    const raw = atob(pushKey.replace(/-/g, '+').replace(/_/g, '/'));
    const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api('/api/push/subscribe', { method: 'POST', body: sub.toJSON() });
    toast('Benachrichtigungen sind an');
  } else if (a === 'off') {
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
      await sub.unsubscribe();
    }
  } else if (a === 'test') {
    const r = await api('/api/push/test', { method: 'POST' });
    toast(r.delivered ? 'Test gesendet' : 'Nicht zugestellt – ist dieses Gerät angemeldet?');
  }
  redraw();
}

// =============== Modell-Anbieter ===============
// =============== Konto & Login (Supabase) ===============
R(/^\/account$/, async () => {
  const el = page('Konto & Login', '');
  const body = $('#pBody', el);
  let a = await api('/api/account');
  function draw() {
    body.innerHTML = `<div class="hint">Verbinde Open Bot mit einem Supabase-Projekt. Dann melden sich Leute mit ihrer E-Mail und ihrem Supabase-Passwort an. Freigegeben sind nur die E-Mail-Adressen unten – sie sehen alle dieselben Bots, Chats und Einstellungen.</div>
      <div class="pad" style="padding:0 20px">
        <span class="lbl">Projekt-Adresse</span><input class="field" id="sbUrl" value="${esc(a.url || '')}" placeholder="https://abc.supabase.co" autocapitalize="off" autocorrect="off" spellcheck="false">
        <span class="lbl">Anon-Schlüssel (public)${a.hasKey ? ' – gespeichert, leer lassen zum Behalten' : ''}</span><input class="field" id="sbKey" type="password" autocomplete="off" placeholder="${a.hasKey ? '••••••••' : 'eyJ…'}" autocapitalize="off" spellcheck="false">
        <span class="lbl">Freigegebene E-Mail-Adressen (eine pro Zeile, die erste ist deine)</span><textarea class="field" id="sbMails" rows="4" autocapitalize="off" spellcheck="false" placeholder="du@example.com">${esc((a.emails || []).join('\n'))}</textarea>
        <div id="sbMsg" class="err" style="margin-top:10px"></div>
        <button class="btn" id="sbSave" style="margin-top:8px">${a.configured ? 'Sichern' : 'Verbinden und einschalten'}</button>
        ${a.configured ? '<button class="btn ghost" id="sbOff" style="margin-top:8px">E-Mail-Anmeldung ausschalten</button>' : ''}
      </div>
      <div class="gf">So geht es: In Supabase ein Projekt anlegen, unter Authentication › Users die Konten erstellen (oder einladen), unter Project Settings › API den Schlüssel „anon public“ kopieren. Der geheime „service_role“-Schlüssel wird nie gebraucht. ${a.passwordLogin ? 'Das Geräte-Passwort bleibt als zweiter Weg zum Anmelden erhalten.' : 'Es ist kein Geräte-Passwort gesetzt – wenn Supabase nicht erreichbar ist, kommst du nur über „npm run password“ wieder hinein.'}</div>`;
  }
  draw();
  const msg = (t, ok) => {
    const m = $('#sbMsg', body);
    if (!m) return;
    m.textContent = t;
    m.style.color = ok ? 'var(--green)' : '';
  };
  body.addEventListener('click', async (e) => {
    const q = (x) => e.target.closest(x);
    try {
      if (q('#sbSave')) {
        msg('Prüfe die Verbindung …', true);
        const r = await api('/api/account', { method: 'PUT', body: { url: $('#sbUrl', body).value.trim(), anonKey: $('#sbKey', body).value.trim(), emails: $('#sbMails', body).value } });
        if (!r.ok) return msg(r.error);
        a = r;
        await refresh();
        draw();
        msg('Verbunden. Ab jetzt gilt die Anmeldung mit E-Mail.', true);
      } else if (q('#sbOff')) {
        if (!(await confirmDlg({ title: 'E-Mail-Anmeldung ausschalten?', text: a.passwordLogin ? 'Danach melden sich alle nur noch mit dem Geräte-Passwort an. Angemeldete E-Mail-Geräte werden abgemeldet.' : 'Es ist kein Geräte-Passwort gesetzt. Danach kommst du nur über „npm run password“ wieder hinein.', ok: 'Ausschalten', danger: true }))) return;
        a = await api('/api/account', { method: 'DELETE' });
        await refresh();
        draw();
      }
    } catch (err) {
      msg(String(err.message || err));
    }
  });
  return el;
});

// =============== Updates aus GitHub ===============
R(/^\/updates$/, async () => {
  const el = page('Updates', '');
  const body = $('#pBody', el);
  let u = await api('/api/update');
  let found = null;
  const when = (t) => (t ? new Date(t).toLocaleString(LOC(), { dateStyle: 'medium', timeStyle: 'short' }) : '–');
  const ver = (v) => (v ? `<span data-nt>${esc(v.sha)} · ${esc(v.subject)}</span>` : 'Noch nichts installiert');
  function draw() {
    if (!u.repo) {
      body.innerHTML = `<div class="hint">Hier holst du neue Versionen von Open Bot direkt aus deinem GitHub-Repository – ohne neue Datei zu laden. Das Update läuft über das Git dieses Rechners und seine GitHub-Anmeldung; in der App wird kein Zugangsschlüssel gespeichert.</div>
        <div class="pad" style="padding:0 20px"><span class="lbl">GitHub-Adresse</span><input class="field" id="upUrl" placeholder="https://github.com/name/open-bot" autocapitalize="off" autocorrect="off" spellcheck="false">
        <div id="upMsg" class="err" style="margin-top:10px"></div><button class="btn" id="upLink" style="margin-top:8px">Mit GitHub verbinden</button></div>
        <div class="gf">Bei einem privaten Repository muss Git auf diesem Rechner bei GitHub angemeldet sein. Deine Daten (Chats, Einstellungen, Schlüssel) bleiben bei jedem Update unberührt.</div>`;
      return;
    }
    const avail = u.available;
    body.innerHTML = `<div class="gh">Installiert</div><div class="group"><div class="gr"><span class="l">${ver(u.current)}<small>${u.current ? esc(when(u.current.date)) : ''}</small></span></div></div>
      <div class="gh">GitHub</div><div class="group"><div class="gr"><span class="l"><span data-nt>${esc(u.repo.replace(/^https:\/\/github\.com\//, ''))}</span><small>Zuletzt geprüft: ${esc(when(u.lastCheck))}</small></span></div></div>
      ${avail ? `<div class="gh">Update verfügbar</div><div class="group"><div class="gr"><span class="l">${ver(u.latest)}<small>${u.latest ? esc(when(u.latest.date)) : ''}</small></span></div>${(found?.commits || []).map((c) => `<div class="gr"><span class="l" data-nt style="font-size:14px">${esc(c.subject)}</span></div>`).join('')}</div>
        <div class="pad" style="padding:0 20px"><button class="btn" id="upGo" style="margin-top:8px">Jetzt aktualisieren</button></div>` : `<div class="hint" style="margin-top:12px">Du hast den neuesten Stand.</div>`}
      <div class="pad" style="padding:0 20px"><div id="upMsg" class="err" style="margin-top:10px"></div><button class="btn sec" id="upCheck" style="margin-top:8px">Nach Updates suchen</button><button class="btn ghost" id="upChange" style="margin-top:8px">Repository ändern</button></div>
      <div class="gf">Beim Aktualisieren startet der Server kurz neu, laufende Antworten brechen ab. Chats, Einstellungen und Schlüssel bleiben erhalten.</div>`;
  }
  draw();
  const msg = (t, ok) => {
    const m = $('#upMsg', body);
    if (!m) return;
    m.textContent = t;
    m.style.color = ok ? 'var(--green)' : '';
  };
  const waitBack = async () => {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const r = await fetch('/api/update', { credentials: 'same-origin' });
        if (r.ok) return location.reload();
      } catch {
        /* Server startet noch */
      }
    }
    msg('Der Server antwortet noch nicht. Öffne die App in einer Minute neu.');
  };
  async function runCheck() {
    msg('Suche …', true);
    const r = await api('/api/update/check', { method: 'POST', body: {} });
    if (!r.ok) return msg(r.error);
    u = r;
    found = r;
    await refresh();
    draw();
    if (!r.available) msg('Alles aktuell.', true);
  }
  body.addEventListener('click', async (e) => {
    const q = (x) => e.target.closest(x);
    try {
      if (q('#upLink')) {
        msg('Verbinde …', true);
        const r = await api('/api/update', { method: 'PUT', body: { repo: $('#upUrl', body).value.trim() } });
        if (!r.ok) return msg(r.error);
        u = r;
        found = r;
        await refresh();
        draw();
      } else if (q('#upCheck')) await runCheck();
      else if (q('#upChange')) {
        u = { ...u, repo: '' };
        draw();
      } else if (q('#upGo')) {
        if (!(await confirmDlg({ title: 'Jetzt aktualisieren?', text: 'Open Bot lädt die neue Version, startet kurz neu und lädt sich neu. Laufende Antworten brechen ab.', ok: 'Aktualisieren' }))) return;
        msg('Lade das Update …', true);
        let r = await api('/api/update/apply', { method: 'POST', body: {} });
        if (r.needsForce) {
          if (!(await confirmDlg({ title: 'Lokale Änderungen überschreiben?', text: r.error, ok: 'Überschreiben', danger: true }))) return msg('');
          r = await api('/api/update/apply', { method: 'POST', body: { force: true } });
        }
        if (!r.ok) return msg(r.error);
        if (r.restarting) {
          msg('Aktualisiert. Starte neu …', true);
          waitBack();
        } else {
          u = r;
          await refresh();
          draw();
          msg('Aktualisiert. Bitte den Server neu starten.', true);
        }
      }
    } catch (err) {
      msg(String(err.message || err));
    }
  });
  return el;
});

R(/^\/provider$/, async () => {
  const el = page('Modell-Anbieter', '');
  const body = $('#pBody', el);
  let p = await api('/api/provider');
  let kind = p.kind;
  const LABEL = { ollama: 'Ollama', lmstudio: 'LM Studio', openai: 'OpenAI', openrouter: 'OpenRouter', anthropic: 'Anthropic' };
  const val = (id) => $(id, body).value.trim();
  function draw() {
    body.innerHTML = `<div class="hint">Hier legst du fest, welches Modell die Bots antworten lässt: ein lokales (Ollama, LM Studio) oder eins über eine API. Das Modell muss Werkzeugaufrufe („Tool Calling“) unterstützen, sonst können die Bots keine Dateien oder Apps nutzen.</div>
      <div class="gh">Schnell einrichten</div><div class="tabs" style="flex-wrap:wrap">${Object.keys(p.presets).map((k) => `<button class="tab" data-preset="${k}">${LABEL[k]}</button>`).join('')}</div>
      <div class="pad" style="padding:0 20px">
        <span class="lbl">Art</span><span class="seg" id="pvKind" style="display:flex">${[['openai', 'OpenAI-kompatibel'], ['anthropic', 'Anthropic']].map(([v, l]) => `<button data-v="${v}" class="${kind === v ? 'on' : ''}" style="flex:1">${l}</button>`).join('')}</span>
        <span class="lbl">Adresse</span><input class="field" id="pvUrl" value="${esc(p.baseUrl)}" placeholder="http://127.0.0.1:11434/v1" autocapitalize="off" autocorrect="off" spellcheck="false">
        <span class="lbl">API-Schlüssel${p.hasKey ? ' (gesetzt – leer lassen, um ihn zu behalten)' : ' (bei lokalen Modellen leer lassen)'}</span><input class="field" id="pvKey" type="password" autocomplete="off" placeholder="${p.hasKey ? '••••••••' : ''}">
        ${p.hasKey ? '<button class="btn sm sec" id="pvClear" style="margin-top:8px">Schlüssel entfernen</button>' : ''}
        <span class="lbl">Modelle</span>
        <input class="field" id="pvFast" list="pvModels" value="${esc(p.models.fast)}" placeholder="Schnell (einfache Rollen, Router)" autocapitalize="off" spellcheck="false">
        <input class="field" id="pvBal" list="pvModels" value="${esc(p.models.balanced)}" placeholder="Standard (wird am meisten genutzt)" style="margin-top:8px" autocapitalize="off" spellcheck="false">
        <input class="field" id="pvBest" list="pvModels" value="${esc(p.models.best)}" placeholder="Stark (schwierige Aufgaben)" style="margin-top:8px" autocapitalize="off" spellcheck="false">
        <datalist id="pvModels"></datalist>
        <button class="btn sm sec" id="pvLoad" style="margin-top:8px">Modelle vom Anbieter laden</button>
        <span class="lbl">Eigene Websuche (optional, SearXNG-Adresse)</span><input class="field" id="pvSearch" value="${esc(p.searchUrl)}" placeholder="https://suche.example.org" autocapitalize="off" spellcheck="false">
        <div id="pvMsg" class="err" style="margin-top:10px"></div>
        <button class="btn" id="pvSave" style="margin-top:8px">Sichern</button>
        <button class="btn sec" id="pvTest" style="margin-top:8px">Sichern und Verbindung testen</button>
      </div>
      <div class="gf">Der Schlüssel wird nur auf diesem Rechner gespeichert (Datei data/provider.json) und nie wieder angezeigt. Ohne https:// ist eine Adresse nur für diesen Rechner oder das lokale Netz erlaubt. Ohne eigene Such-Adresse nutzt die Websuche DuckDuckGo.</div><div style="height:40px"></div>`;
  }
  draw();
  const msg = (t, ok) => {
    const m = $('#pvMsg', body);
    m.textContent = t;
    m.style.color = ok ? 'var(--green)' : '';
  };
  async function save() {
    const d = { kind, baseUrl: val('#pvUrl'), models: { fast: val('#pvFast'), balanced: val('#pvBal'), best: val('#pvBest') }, searchUrl: val('#pvSearch') };
    if ($('#pvKey', body).value.trim()) d.apiKey = $('#pvKey', body).value.trim();
    p = await api('/api/provider', { method: 'PUT', body: d });
    await refresh();
  }
  body.addEventListener('click', async (e) => {
    const q = (x) => e.target.closest(x);
    try {
      if (q('[data-preset]')) {
        const pr = p.presets[q('[data-preset]').dataset.preset];
        kind = pr.kind;
        $('#pvUrl', body).value = pr.baseUrl;
        $$('#pvKind button', body).forEach((b) => b.classList.toggle('on', b.dataset.v === kind));
        msg(pr.needsKey ? 'Trage jetzt deinen API-Schlüssel und die Modelle ein.' : 'Lokal – kein Schlüssel nötig. Lade die Modelle oder trage sie ein.', true);
      } else if (q('#pvKind button')) {
        kind = q('#pvKind button').dataset.v;
        $$('#pvKind button', body).forEach((b) => b.classList.toggle('on', b.dataset.v === kind));
      } else if (q('#pvClear')) {
        p = await api('/api/provider', { method: 'PUT', body: { clearKey: true } });
        await refresh();
        draw();
        msg('Schlüssel entfernt.', true);
      } else if (q('#pvLoad')) {
        msg('Frage den Anbieter …', true);
        await save();
        const r = await api('/api/provider/models');
        if (!r.ok) return msg(r.friendly || r.error);
        $('#pvModels', body).innerHTML = r.models.map((m) => `<option value="${esc(m)}">`).join('');
        msg(`${r.models.length} Modelle gefunden – tippe in ein Feld, um eins zu wählen.`, true);
      } else if (q('#pvSave') || q('#pvTest')) {
        const test = !!q('#pvTest');
        await save();
        if (!test) {
          toast('Gespeichert');
          return msg('');
        }
        msg('Teste …', true);
        const r = await api('/api/provider/test', { method: 'POST', body: { slot: 'sonnet' } });
        msg(r.ok ? `Funktioniert – ${r.model} antwortet.` : r.friendly || r.error, r.ok);
      }
    } catch (err) {
      msg(err.message);
    }
  });
  return el;
});

// =============== Apps & Skills ===============
R(/^\/apps$/, async () => {
  let tab = 'apps';
  const el = page('Apps & Skills', '');
  const body = $('#pBody', el);
  async function draw() {
    let html = `<div class="tabs"><button class="tab ${tab === 'apps' ? 'on' : ''}" data-tab="apps">Apps</button><button class="tab ${tab === 'skills' ? 'on' : ''}" data-tab="skills">Skills</button></div>`;
    if (tab === 'apps') {
      const apps = await api('/api/apps');
      html += `<div class="hint">Apps sind MCP-Server: Dienste, die deine Bots nutzen können (Kalender, Notion, GitHub …). Jede App fragt beim ersten Einsatz um Erlaubnis. Zugangsdaten werden nur auf diesem Mac gespeichert.</div><div class="group">${apps.length ? apps.map((a) => `<button class="gr" data-app="${a.id}"><span class="l">${esc(a.name)}<small>${a.type === 'http' ? esc(a.url) : esc(`${a.command} ${(a.args || []).join(' ')}`)}${a.tools ? ` · ${a.tools} Tools geprüft` : ''}</small></span>${sw(a.enabled)}</button>`).join('') : '<div class="gr"><span class="l muted">Noch keine Apps verbunden.</span></div>'}<button class="gr" id="addApp"><span class="l link">App hinzufügen</span></button></div><div class="group" style="margin-top:12px"><button class="gr" id="recApps"><span class="l">Empfohlene Apps<small>Passende Zusatz-Werkzeuge pro Fachgebiet, ohne Konto und Schlüssel</small></span><span class="chev">${chev}</span></button></div>`;
    } else {
      const sk = await api('/api/skills');
      html += `<div class="hint">Skills sind gespeicherte Abläufe: wann, womit, in welcher Reihenfolge, was zurückkommt. Alle Bots teilen sie. Sag einem Bot nach einer gelungenen Aufgabe: „Speichere den Ablauf als Skill“.</div><div class="group">${sk.length ? sk.map((x) => `<button class="gr" data-skill="${esc(x.name)}"><span class="l">${esc(x.name)}<small>${esc(x.description)}</small></span><span class="chev">${chev}</span></button>`).join('') : '<div class="gr"><span class="l muted">Noch keine Skills.</span></div>'}</div>`;
    }
    body.innerHTML = html;
  }
  await draw();
  body.addEventListener('click', async (e) => {
    const q = (s) => e.target.closest(s);
    try {
      if (q('[data-tab]')) {
        tab = q('[data-tab]').dataset.tab;
        draw();
      } else if (q('[data-app]')) {
        const id = q('[data-app]').dataset.app;
        menu([
          { icon: ic.app, label: 'An/Aus', fn: async () => { const apps = await api('/api/apps'); await api(`/api/apps/${id}`, { method: 'PATCH', body: { enabled: !apps.find((a) => a.id === id).enabled } }); draw(); } },
          { icon: ic.app, label: 'Verbindung testen', fn: async () => { toast('Prüfe …'); const r = await api(`/api/apps/${id}/test`, { method: 'POST' }); toast(r.ok ? `Funktioniert – ${r.tools} Tools` : `Fehler: ${r.error}`); draw(); } },
          { icon: ic.trash, label: 'Entfernen', red: true, fn: async () => { await api(`/api/apps/${id}`, { method: 'DELETE' }); draw(); } },
        ]);
      } else if (q('#recApps')) openRecommended().then(draw);
      else if (q('#addApp')) addApp(draw);
      else if (q('[data-skill]')) {
        const sk = (await api('/api/skills')).find((x) => x.name === q('[data-skill]').dataset.skill);
        const sh = sheet(`<h2>${esc(sk.name)}</h2><div class="pad"><p class="muted" style="margin-top:0">${esc(sk.description)}</p><div class="bub" style="background:var(--fill)">${md(sk.body)}</div><button class="btn danger" id="skDel" style="margin-top:14px">Skill löschen</button></div>`);
        $('#skDel', sh).onclick = async () => {
          await api(`/api/skills/${encodeURIComponent(sk.name)}`, { method: 'DELETE' });
          sh.close();
          draw();
        };
      }
    } catch (err) {
      toast(err.message);
    }
  });
  return el;
});

function addApp(done) {
  let type = 'stdio';
  const sh = sheet(`<h2>App hinzufügen</h2><div class="pad"><input class="field" id="apName" placeholder="Name, z. B. Notion"><div style="margin:12px 0"><span class="seg" id="apType"><button data-v="stdio" class="on">Lokaler Befehl</button><button data-v="http">Web-Adresse</button></span></div>
    <div id="apStdio"><input class="field" id="apCmd" placeholder="Befehl, z. B. npx"><input class="field" id="apArgs" placeholder="Argumente, z. B. -y @notionhq/notion-mcp-server" style="margin-top:8px"></div>
    <div id="apHttp" class="hidden"><input class="field" id="apUrl" placeholder="https://…/mcp"><input class="field" id="apTok" placeholder="Zugriffsschlüssel (optional)" style="margin-top:8px"></div>
    <div class="err" id="apErr"></div><button class="btn" id="apOk" style="margin-top:8px">Hinzufügen</button></div>`);
  $('#apType', sh).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    type = b.dataset.v;
    $$('#apType button', sh).forEach((x) => x.classList.toggle('on', x === b));
    $('#apStdio', sh).classList.toggle('hidden', type !== 'stdio');
    $('#apHttp', sh).classList.toggle('hidden', type !== 'http');
  };
  $('#apOk', sh).onclick = async () => {
    const btn = $('#apOk', sh);
    $('#apErr', sh).textContent = '';
    btn.disabled = true;
    btn.textContent = 'Prüfe Verbindung …';
    try {
      await api('/api/apps', { method: 'POST', body: { name: $('#apName', sh).value, type, command: $('#apCmd', sh).value, args: $('#apArgs', sh).value, url: $('#apUrl', sh).value, token: $('#apTok', sh).value } });
      sh.close();
      toast('Verbindung geprüft – App angenommen');
      done();
    } catch (e) {
      $('#apErr', sh).textContent = e.message;
      btn.disabled = false;
      btn.textContent = 'Hinzufügen';
    }
  };
}
