// Startseite: Liste der Bots und Gruppen, Willkommen, Neuer Bot, Marktplatz, Neue Gruppe.
import { $, $$, h, esc, ic, menu, sheet, toast, promptDlg, confirmDlg, longPress, shortTime } from './ui.js';
import { S, api, go, bots, botById, chats, chatById, avatar, chatAvatar, refresh, onChange, setHome, routes, wide } from './core.js';
import { glassify } from './glass.js';
import { glassClone } from './glass-wk.js';
import { blob, SHAPES, COLORS, COLOR_NAMES, SHAPE_NAMES } from './chars.js';

let showHidden = false;
const openTeams = new Set(JSON.parse(localStorage.getItem('crew-teams-open') || '[]'));
let homeEl;
export function buildHome() {
  homeEl = h(`<div class="screen under" id="home">
    <div class="home-head"><h1>Open Bot</h1>
      <button class="circ" id="hSearch" aria-label="Suchen">${ic.search}</button>
      <button class="circ" id="hPlus" aria-label="Neu">${ic.plus}</button>
      <button class="circ" id="hGear" aria-label="Einstellungen">${ic.gear}</button></div>
    <div class="scroll" id="hScroll">
      <div id="hBanner"></div>
      <div id="hList"></div>
    </div></div>`);
  $('#hSearch', homeEl).onclick = () => go('/search');
  $('#hGear', homeEl).onclick = () => go('/settings');
  $('#hPlus', homeEl).onclick = plusMenu;
  // Glas nur auf der Funktionsebene; erst nach dem Einhängen, weil die Größe gebraucht wird.
  requestAnimationFrame(() => {
    const content = () => $('#hList', homeEl);
    const watch = [$('#hBanner', homeEl), $('#hList', homeEl)];
    $$('.home-head .circ', homeEl).forEach((b) => {
      glassify(b, { scale: -34, chroma: 3, border: 0.16, mapBlur: 5, blur: 2, saturate: 1.6, fallbackBlur: 14 });
      // Safari/Firefox können den Bibliotheksfilter nicht auf den Hintergrund anwenden: dort verzerren wir eine Kopie des Inhalts.
      if (b._glass && !b._glass.supported) b._wk = glassClone(b, { scroller: $('#hScroll', homeEl), content, watch, scale: -22, border: 0.2, mapBlur: 4, blur: 1 });
    });
  });
  setHome(homeEl);
  render();
  matchMedia('(min-width: 880px)').addEventListener('change', render);
  onChange((what) => {
    if (['state', 'chat'].includes(what)) render();
  });
  return homeEl;
}

export function plusMenu() {
  menu(
    [
      { icon: ic.plus, label: 'Neuer Bot', fn: () => openNewBot() },
      { icon: ic.users, label: 'Neuer Gruppenchat', fn: () => openNewGroup() },
      { icon: ic.app, label: 'Bot aus Vorlage …', fn: openMarketplace },
      { icon: ic.share, label: 'Bot importieren …', fn: openImport },
    ],
    'Neu'
  );
}

function rowHtml(c) {
  const isBot = c.type === 'bot';
  const b = isBot ? botById(c.botId) : null;
  const working = c.working.length > 0;
  let pv = esc(c.lastText || (isBot ? 'Noch keine Nachrichten' : `${c.botIds.length} Bots`));
  let cls = '';
  if (c.attention) {
    pv = 'Braucht dich';
    cls = 'attn';
  } else if (working) {
    const w = botById(c.activeBotId || c.working[0]);
    pv = `${isBot ? '' : esc(w?.name || '') + ' '}arbeitet <span class="dots-anim"><span></span><span></span><span></span></span>`;
    cls = 'work';
  }
  const dot = c.attention ? '<i class="dot attn"></i>' : c.unread ? '<i class="dot"></i>' : '';
  return `<button class="row" data-id="${c.id}"><span class="av">${chatAvatar(c, 52, { working })}${dot}</span>
    <span class="mid"><span class="nm"><span class="t">${esc(c.name)}</span>${c.label ? `<span class="lab">${esc(c.label)}</span>` : ''}</span>
    <span class="pv ${cls}" style="display:block">${pv}</span></span>
    <span class="rt"><span>${shortTime(c.lastAt)}</span></span></button>`;
}

// Ein Team zeigt seinen Namen groß; ein Pfeil blendet die Einzelchats der Mitglieder (nur zum Ansehen) darunter ein.
function teamRowHtml(c, members) {
  const open = openTeams.has(c.id);
  const working = c.working.length > 0;
  let pv = esc(c.lastText || `${c.botIds.length} Bots`);
  let cls = '';
  if (c.attention) {
    pv = 'Braucht dich';
    cls = 'attn';
  } else if (working) {
    const w = botById(c.activeBotId || c.working[0]);
    pv = `${esc(w?.name || '')} arbeitet <span class="dots-anim"><span></span><span></span><span></span></span>`;
    cls = 'work';
  }
  const dot = c.attention ? '<i class="dot attn"></i>' : c.unread ? '<i class="dot"></i>' : '';
  const sub = open ? members.map((m) => `<button class="row sub" data-id="${m.id}"><span class="av">${chatAvatar(m, 38, { working: m.working.length > 0 })}</span><span class="mid"><span class="nm"><span class="t">${esc(m.name)}</span>${m.label ? `<span class="lab">${esc(m.label)}</span>` : ''}</span></span></button>`).join('') : '';
  return `<div class="team"><button class="row trow" data-id="${c.id}"><span class="av">${chatAvatar(c, 56, { working })}${dot}</span>
    <span class="mid"><span class="nm"><span class="t tname">${esc(c.name)}</span></span><span class="pv ${cls}" style="display:block">${pv}</span></span>
    <span class="rt"><span>${shortTime(c.lastAt)}</span></span></button>
    <button class="tgl" data-team="${c.id}" aria-expanded="${open}"><span class="chev ${open ? 'up' : ''}">${ic.chev}</span><span>${open ? 'Einzelchats verbergen' : `Einzelchats anzeigen (${members.length})`}</span></button>${sub}</div>`;
}

// Obere Reihe: die wichtigsten Bots (primärer Bot und angepinnte) als große Avatare.
function stripHtml(list) {
  if (!list.length) return '';
  const item = (c) => {
    const working = c.working.length > 0;
    const dot = c.attention ? '<i class="dot attn"></i>' : c.unread ? '<i class="dot"></i>' : '';
    return `<button class="sitem" data-id="${c.id}" aria-label="${esc(c.name)}${working ? ', arbeitet' : ''}"><span class="av">${chatAvatar(c, 68, { working })}${dot}</span><span class="sn" data-nt>${esc(c.name)}</span></button>`;
  };
  return `<div class="strip">${list.map(item).join('')}</div>`;
}

export function render() {
  if (!homeEl || !S.st) return;
  const list = $('#hList', homeEl);
  const scroller = $('#hScroll', homeEl);
  const keep = scroller.scrollTop;
  const teamBot = (c) => c.type === 'bot' && c.teamId; // Mitglieder eines Teams erscheinen nur unter ihrem Team
  const memberChats = (t) => chats().filter((c) => c.teamId === t.id);
  const all = [...chats()].filter((c) => !(c.type === 'group' && S.st && c.botIds.length < 1) && !teamBot(c));
  const visible = all.filter((c) => showHidden || !c.hidden);
  const by = (a, b) => b.lastAt - a.lastAt;
  const primary = visible.find((c) => c.type === 'bot' && c.botId === S.st.primaryBotId);
  const rest = visible.filter((c) => c !== primary);
  const pinned = rest.filter((c) => c.pinned && !c.section).sort(by);
  const sections = S.st.sections.filter((s) => rest.some((c) => c.section === s));
  const plain = rest.filter((c) => !c.pinned && !c.section).sort(by);
  const hidden = all.filter((c) => c.hidden).length;

  const hasBots = bots().length > 0;
  if (!hasBots) {
    list.innerHTML = welcomeHtml();
    $('#wNew', list).onclick = () => openNewBot({ template: S.st.templates.bots[0], primary: true });
    $('#wTpl', list).onclick = openMarketplace;
  } else {
    const top = [primary, ...pinned].filter(Boolean);
    const rowFor = (c) => (c.isTeam ? teamRowHtml(c, memberChats(c)) : rowHtml(c));
    let html = stripHtml(top);
    for (const s of sections) {
      html += `<div class="sec-h">${esc(s)}</div>` + rest.filter((c) => c.section === s).sort((a, b) => (b.pinned - a.pinned) || by(a, b)).map(rowFor).join('');
    }
    if (plain.length) html += (sections.length ? '<div class="sec-h">Posteingang</div>' : '<div class="list-gap"></div>') + plain.map(rowFor).join('');
    if (hidden) html += `<button class="row" id="hToggle" style="color:var(--muted)"><span class="mid" style="padding:10px 0">${showHidden ? 'Ausgeblendete Bots verbergen' : `Ausgeblendete Bots (${hidden})`}</span></button>`;
    html += '<div style="height:40px"></div>';
    list.innerHTML = html;
    $('#hToggle', list)?.addEventListener('click', () => {
      showHidden = !showHidden;
      render();
    });
    $$('.row[data-id], .sitem[data-id]', list).forEach((r) => {
      r.onclick = () => go(`/c/${r.dataset.id}`);
      longPress(r, () => rowMenu(chatById(r.dataset.id)));
    });
    $$('.tgl[data-team]', list).forEach((t) => {
      t.onclick = () => {
        const id = t.dataset.team;
        openTeams.has(id) ? openTeams.delete(id) : openTeams.add(id);
        localStorage.setItem('crew-teams-open', JSON.stringify([...openTeams]));
        render();
      };
    });
  }
  scroller.scrollTop = keep;
  renderBanner();
  const cur = location.hash.match(/^#\/c\/([\w-]+)/)?.[1];
  $$('.row[data-id]', list).forEach((r) => r.classList.toggle('sel', r.dataset.id === cur));
}

function renderBanner() {
  const el = $('#hBanner', homeEl);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const dismissed = localStorage.getItem('crew-install-dismissed');
  let html = '';
  if (S.st?.provider && !S.st.provider.configured) {
    html += `<div class="banner"><span>Noch kein Modell eingerichtet – ohne antworten die Bots nicht. <b>Modell-Anbieter einrichten</b></span><button class="x" id="provGo" aria-label="Einrichten">${ic.chev}</button></div>`;
  }
  if (!(standalone || dismissed || !/iPhone|iPad/.test(navigator.userAgent))) {
    html += `<div class="banner" id="instBanner"><span>Für den Vollbildmodus: <b>Teilen</b> → <b>Zum Home-Bildschirm</b>, dann Open Bot von dort öffnen.</span><button class="x" id="instX" aria-label="Schließen">${ic.close}</button></div>`;
  }
  el.innerHTML = html;
  if ($('#provGo', el)) {
    $('#provGo', el).parentElement.style.cursor = 'pointer';
    $('#provGo', el).parentElement.onclick = () => go('/provider');
  }
  if ($('#instX', el)) $('#instX', el).onclick = () => {
    localStorage.setItem('crew-install-dismissed', '1');
    renderBanner();
  };
}

function welcomeHtml() {
  const f = (shape, color, x, y, s, r) => `<span class="fl" style="left:${x};top:${y};--r:${r}deg;animation-delay:${(Math.random() * 3).toFixed(1)}s">${blob(shape, color, { size: s })}</span>`;
  return `<div class="welcome" style="position:relative;min-height:70dvh;background:none">
    ${f('circle', 'green', '8%', '4%', 58, -10)}${f('star', 'orange', '72%', '10%', 62, 12)}${f('hex', 'red', '2%', '70%', 56, 6)}${f('cloud', 'blue', '78%', '80%', 66, -6)}${f('heart', 'pink', '40%', '86%', 60, 4)}
    <h1>Open Bot</h1><p>Dein Team aus Bots, die die Arbeit erledigen.</p>
    <div class="actions"><button class="btn" id="wNew">Ersten Bot anlegen</button><button class="btn sec" id="wTpl">Aus Vorlage starten</button></div></div>`;
}

function rowMenu(c) {
  if (!c) return;
  const isBot = c.type === 'bot';
  const patch = (d) => (isBot ? api(`/api/bots/${c.botId}`, { method: 'PATCH', body: d }) : api(`/api/groups/${c.id}`, { method: 'PATCH', body: d })).then(refresh);
  menu(
    [
      { icon: ic.pin, label: c.pinned ? 'Loslösen' : 'Anpinnen', fn: () => patch({ pinned: !c.pinned }) },
      { icon: ic.unread, label: c.unread ? 'Als gelesen markieren' : 'Als ungelesen markieren', fn: () => api(`/api/chats/${c.id}/${c.unread ? 'read' : 'unread'}`, { method: 'POST' }) },
      { icon: ic.folder, label: c.section ? 'In anderen Abschnitt verschieben …' : 'In Abschnitt verschieben …', fn: () => sectionMenu(c, patch) },
      isBot && { icon: ic.star, label: 'Als primären Bot festlegen', fn: () => api(`/api/bots/${c.botId}/primary`, { method: 'POST' }).then(refresh) },
      { icon: c.hidden ? ic.eye : ic.eyeoff, label: c.hidden ? 'Wieder anzeigen' : 'Ausblenden', fn: () => patch({ hidden: !c.hidden }) },
      isBot && { icon: ic.edit, label: 'Umbenennen …', fn: async () => {
        const n = await promptDlg({ title: 'Bot umbenennen', value: c.name });
        if (n) patch({ name: n }).catch((e) => toast(e.message));
      } },
      { icon: ic.trash, label: isBot ? 'Bot löschen …' : 'Gruppe löschen …', red: true, fn: () => deleteChat(c) },
    ],
    c.name
  );
}

async function sectionMenu(c, patch) {
  const secs = S.st.sections;
  menu(
    [
      ...secs.map((s) => ({ icon: ic.folder, label: s, fn: () => patch({ section: s }) })),
      { icon: ic.plus, label: 'Neuer Abschnitt …', fn: async () => {
        const n = await promptDlg({ title: 'Neuer Abschnitt', placeholder: 'z. B. Projekt Kampagne' });
        if (n?.trim()) patch({ section: n.trim() });
      } },
      c.section && { icon: ic.close, label: 'Aus Abschnitt entfernen', fn: () => patch({ section: '' }) },
    ],
    'Verschieben nach'
  );
}

export async function deleteChat(c) {
  const isBot = c.type === 'bot';
  const ok = await confirmDlg({
    title: isBot ? `${c.name} löschen?` : `Gruppe „${c.name}“ löschen?`,
    text: isBot ? 'Das löscht Profil, Verlauf, Gedächtnis, Routinen und Seiten dieses Bots. Das lässt sich nicht rückgängig machen. Zum Behalten lieber ausblenden.' : 'Der Verlauf der Gruppe wird gelöscht. Die Bots bleiben bestehen.',
    ok: 'Löschen',
    danger: true,
  });
  if (!ok) return;
  await api(isBot ? `/api/bots/${c.botId}` : `/api/groups/${c.id}`, { method: 'DELETE' });
  await refresh();
  go('/');
}

// ---------- Neuer Bot ----------
export function openNewBot(opts = {}) {
  const t = opts.template || {};
  let shape = t.shape || SHAPES[bots().length % SHAPES.length];
  let color = t.color || (COLORS_FREE() || 'blue');
  const needsPrimary = !S.st.primaryBotId;
  const sh = sheet(`<h2>Neuer Bot</h2><div class="pad">
    <div style="display:flex;justify-content:center;padding:8px 0 4px" id="nbPrev"></div>
    <input class="field" id="nbName" placeholder="Name" maxlength="40" value="${esc(t.name || '')}" style="margin-top:8px">
    <input class="field" id="nbLabel" placeholder="Titel (optional)" maxlength="40" value="${esc(t.label || '')}" style="margin-top:8px">
    <span class="lbl">Form</span><div class="picker" id="nbShapes" style="padding:0"></div>
    <span class="lbl">Farbe</span><div class="picker" id="nbColors" style="padding:0"></div>
    <span class="lbl">Aufgabe – was soll dieser Bot tun? (wird ihm gleich gesagt)</span>
    <textarea class="txt" id="nbJob" rows="4" placeholder="Eine klare Aufgabe, Quellen, Grenzen – z. B. „Du recherchierst im Web und belegst jede Aussage mit Link.“">${esc(t.job || '')}</textarea>
    ${needsPrimary || opts.primary ? `<label style="display:flex;gap:10px;align-items:center;margin-top:12px;font-size:15px"><input type="checkbox" id="nbPrimary" ${opts.primary || needsPrimary ? 'checked' : ''}> Als primären Bot festlegen (Hauptansprechpartner)</label>` : ''}
    <div id="nbErr" class="err" style="margin-top:6px"></div>
    <button class="btn" id="nbGo" style="margin-top:8px">Erstellen</button></div>`);
  const draw = () => {
    $('#nbPrev', sh).innerHTML = blob(shape, color, { size: 84 });
    $('#nbShapes', sh).innerHTML = SHAPES.map((s) => `<button data-s="${s}" class="${s === shape ? 'on' : ''}" aria-label="${SHAPE_NAMES[s]}">${blob(s, color, { size: 38 })}</button>`).join('');
    $('#nbColors', sh).innerHTML = Object.keys(COLORS).map((c) => `<button data-c="${c}" class="${c === color ? 'on' : ''}" aria-label="${COLOR_NAMES[c]}"><span class="swatch" style="background:${COLORS[c]}"></span></button>`).join('');
  };
  draw();
  sh.addEventListener('click', (e) => {
    const s = e.target.closest('[data-s]');
    const c = e.target.closest('[data-c]');
    if (s) shape = s.dataset.s;
    if (c) color = c.dataset.c;
    if (s || c) draw();
  });
  $('#nbGo', sh).onclick = async () => {
    const btn = $('#nbGo', sh);
    btn.disabled = true;
    try {
      const b = await api('/api/bots', { method: 'POST', body: { name: $('#nbName', sh).value, label: $('#nbLabel', sh).value, shape, color, job: $('#nbJob', sh).value, primary: !!$('#nbPrimary', sh)?.checked, kit: t.skills ? t.id : undefined } });
      sh.close();
      await refresh();
      go(`/c/c_${b.id}`);
    } catch (e) {
      $('#nbErr', sh).textContent = e.message;
      btn.disabled = false;
    }
  };
  setTimeout(() => $('#nbName', sh).focus(), 100);
}
const COLORS_FREE = () => {
  const used = new Set(bots().map((b) => b.color));
  return Object.keys(COLORS).filter((c) => c !== 'ink').find((c) => !used.has(c));
};

// ---------- Marktplatz (Vorlagen) ----------
export function openMarketplace() {
  const tpl = S.st.templates;
  const chev = '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  const item = (av, name, kw, blurb, btn) => `<div class="tpl"><button class="tpl-h" type="button">${av}<span class="mid"><span class="t">${esc(name)}</span><span class="kw">${esc(kw)}</span></span>${chev}</button>
    <div class="tpl-d"><p>${esc(blurb)}</p>${btn}</div></div>`;
  const sh = sheet(`<h2>Vorlagen</h2><div class="gh" style="margin-top:0">Bots</div>
    ${tpl.bots.map((t) => item(blob(t.shape, t.color, { size: 44 }), t.name, t.label, t.blurb, `<button class="btn" data-t="${t.id}">Hinzufügen</button>`)).join('')}
    <div class="gh">Ganze Teams</div>
    ${tpl.teams.map((t) => item(`<span class="stack">${t.bots.slice(0, 3).map((b, i) => `<span style="margin-left:${i ? -14 : 0}px">${blob(b.shape, b.color, { size: 32 })}</span>`).join('')}</span>`, t.name, t.bots.map((b) => b.name).join(' · '), t.blurb, `<button class="btn" data-team="${t.id}">Team starten</button>`)).join('')}`);
  sh.addEventListener('click', (e) => {
    const h = e.target.closest('.tpl-h');
    if (!h) return;
    const el = h.parentElement;
    const open = !el.classList.contains('open');
    sh.querySelectorAll('.tpl.open').forEach((x) => x.classList.remove('open'));
    el.classList.toggle('open', open);
  });
  sh.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-t]');
    const tm = e.target.closest('[data-team]');
    try {
      if (b) {
        const t = tpl.bots.find((x) => x.id === b.dataset.t);
        sh.close();
        openNewBot({ template: t, primary: !!t.primary && !S.st.primaryBotId });
      } else if (tm) {
        tm.disabled = true;
        tm.textContent = '…';
        const g = await api('/api/teams/from-template', { method: 'POST', body: { id: tm.dataset.team } });
        sh.close();
        await refresh();
        go(`/c/${g.id}`);
      }
    } catch (err) {
      toast(err.message);
    }
  });
}

function openImport() {
  const sh = sheet(`<h2>Bot importieren</h2><div class="pad"><p class="muted" style="margin-top:0">Füge den Vorlagen-Text ein, den dir jemand über „Als Vorlage teilen“ geschickt hat.</p><textarea class="txt" id="imp" rows="6" placeholder='{"crew":"bot-template", …}'></textarea><div id="impErr" class="err"></div><button class="btn" id="impGo" style="margin-top:8px">Importieren</button></div>`);
  $('#impGo', sh).onclick = async () => {
    try {
      const b = await api('/api/bots/import', { method: 'POST', body: JSON.parse($('#imp', sh).value) });
      sh.close();
      await refresh();
      go(`/c/c_${b.id}`);
    } catch (e) {
      $('#impErr', sh).textContent = e instanceof SyntaxError ? 'Das ist kein gültiger Vorlagen-Text' : e.message;
    }
  };
}

// ---------- Neuer Gruppenchat ----------
export function openNewGroup() {
  const sel = [];
  let lead = null;
  const list = bots();
  if (list.length < 2) return toast('Für einen Gruppenchat brauchst du mindestens zwei Bots');
  const sh = sheet(`<h2>Neuer Gruppenchat</h2><div class="pad"><span class="lbl" style="margin-top:0">An: (2 bis 6 Bots)</span></div><div id="ngList"></div><div class="pad"><input class="field" id="ngName" placeholder="Name (optional)" maxlength="60" style="margin-top:10px"><div id="ngErr" class="err"></div><button class="btn" id="ngGo" disabled>Gruppe erstellen</button></div>`);
  const draw = () => {
    $('#ngList', sh).innerHTML = list.map((b) => {
      const on = sel.includes(b.id);
      return `<button class="row" data-id="${b.id}">${avatar(b, 40)}<span class="mid"><span class="nm"><span class="t">${esc(b.name)}</span>${b.label ? `<span class="lab">${esc(b.label)}</span>` : ''}</span>${on && lead === b.id ? '<span class="pv">Leitung</span>' : ''}</span><span class="switch ${on ? 'on' : ''}"></span></button>`;
    }).join('');
    $('#ngGo', sh).disabled = sel.length < 2 || sel.length > 6;
  };
  draw();
  $('#ngList', sh).addEventListener('click', (e) => {
    const r = e.target.closest('[data-id]');
    if (!r) return;
    const id = r.dataset.id;
    if (sel.includes(id)) {
      sel.splice(sel.indexOf(id), 1);
      if (lead === id) lead = sel[0] || null;
    } else if (sel.length < 6) {
      sel.push(id);
      if (!lead || id === S.st.primaryBotId) lead = lead && lead !== S.st.primaryBotId ? lead : id;
    } else toast('Höchstens 6 Bots pro Gruppe');
    draw();
  });
  $('#ngGo', sh).onclick = async () => {
    try {
      const g = await api('/api/groups', { method: 'POST', body: { name: $('#ngName', sh).value, botIds: sel, leadId: lead } });
      sh.close();
      await refresh();
      go(`/c/${g.id}`);
    } catch (e) {
      $('#ngErr', sh).textContent = e.message;
    }
  };
}
