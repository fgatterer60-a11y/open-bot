// Chat-Ansicht: Nachrichten, Karten (Freigaben, Auswahl, Übergaben, Seiten, Dateien), Composer.
import { $, $$, h, esc, ic, md, menu, sheet, toast, confirmDlg, promptDlg, longPress, dayLabel, fmtSize, copyText } from './ui.js';
import { friendlySpeech } from './errors.js';
import { S, api, go, back, bots, botById, chatById, avatar, chatAvatar, loadMessages, onChange, routes, setViewChat, refresh, wide, modelName } from './core.js';
import { COLORS } from './chars.js';

const EMOJI = ['👍', '❤️', '😂', '🎉', '👀', '🙏'];
const extOf = (n) => (String(n).split('.').pop() || '').slice(0, 4);
const isImg = (mime) => /^image\/(png|jpe?g|gif|webp)/.test(mime || '');
const fileUrl = (p, dl) => `/api/files?path=${encodeURIComponent(p)}${dl ? '&download=1' : ''}`;
const plainTx = (s) => String(s || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();

routes.push([/^\/c\/([\w-]+)$/, (m) => buildChat(m[1])]);

export async function buildChat(chatId) {
  const chat0 = chatById(chatId);
  if (!chat0) throw new Error('Chat nicht gefunden');
  if (!S.msgs.has(chatId)) await loadMessages(chatId);
  setViewChat(chatId);
  api(`/api/chats/${chatId}/read`, { method: 'POST' }).catch(() => {});
  const isGroup = chat0.type === 'group';

  const el = h(`<div class="chat">
    <div class="topbar"><button class="circ" id="cBack" aria-label="Zurück" ${wide() ? 'style="display:none"' : ''}>${ic.back}</button>
      <div class="center"><button class="pill-title" id="cTitle"></button></div>
      <button class="circ" id="cMore" aria-label="Mehr">${ic.more}</button></div>
    <div id="cVoice"></div>
    <div class="chat-body" id="cBody"></div>
    <div class="composer" id="cComp">
      <div id="cStop" class="stopbar hidden"><button class="btn sm sec" id="cStopBtn">${ic.stop.replace('<svg', '<svg width="14" height="14"')} Stopp</button></div>
      <div id="cReply"></div><div class="attach-row" id="cAttach"></div>
      <div class="comp-row">
        <button class="plus" id="cPlus" aria-label="Anhängen">${ic.plus}</button>
        <div class="input-wrap"><textarea id="cInput" rows="1" placeholder="" enterkeyhint="send" autocapitalize="sentences"></textarea>
          <button class="mic" id="cMic" aria-label="Diktieren">${ic.mic}</button><button class="send hidden" id="cSend" aria-label="Senden">${ic.send}</button></div>
      </div>
      <input type="file" id="cFile" multiple class="hidden"><input type="file" id="cPhoto" accept="image/*" multiple class="hidden">
    </div></div>`);

  const body = $('#cBody', el);
  const input = $('#cInput', el);
  let files = []; // { name, path, size, mime }
  let uploading = 0;
  let replyTo = null;
  const expanded = new Set();
  let voice = { on: false, rec: null, speaking: false };
  const cleanups = [];

  const chat = () => chatById(chatId) || chat0;
  // Mitglied eines Teams: dieser Chat ist nur zum Ansehen, geschrieben wird im Team-Chat.
  const teamOf = () => (!isGroup && chat0.teamId ? chatById(chat0.teamId) : null);
  const members = () => (isGroup ? chat().botIds.map(botById).filter(Boolean) : [botById(chat().botId)].filter(Boolean));
  const accentVar = () => {
    const b = botById(chat().botId);
    if (isGroup || !b || S.st.settings.accent === 'black') return null;
    return b.color === 'ink' ? null : COLORS[b.color];
  };
  const applyAccent = () => {
    const a = accentVar();
    if (a) {
      el.style.setProperty('--accent', a);
      el.dataset.accent = '1';
    }
  };

  // ---------- Kopf ----------
  function drawHead() {
    const c = chat();
    const working = c.working.length > 0;
    const w = botById(c.activeBotId || c.working[0]);
    const sub = c.attention ? 'braucht dich' : working ? `${isGroup && w ? w.name + ' ' : ''}arbeitet …` : isGroup ? `${c.botIds.length} Bots` : c.label || '';
    $('#cTitle', el).innerHTML = `${isGroup ? chatAvatar(c, 28) : avatar(botById(c.botId), 28, { working })}<span style="min-width:0"><span class="nm" style="display:block">${esc(c.name)}</span>${sub ? `<span class="sub" style="display:block;margin-top:-1px">${esc(sub)}</span>` : ''}</span>${!isGroup && botById(c.botId) ? `<span class="mchip">${esc(modelName(botById(c.botId)))}</span>` : ''}`;
    $('#cStop', el).classList.toggle('hidden', !working);
    input.placeholder = isGroup ? `Nachricht an ${c.name}` : `Frag ${c.name}`;
    if (c.archived) input.placeholder = 'Gruppe ist inaktiv';
  }
  drawHead();
  applyAccent();
  if (teamOf()) {
    const t = teamOf();
    const comp = $('#cComp', el);
    [...comp.children].forEach((x) => (x.style.display = 'none'));
    comp.insertAdjacentHTML('beforeend', `<div class="ro-bar"><span>Nur zum Ansehen – dieser Bot arbeitet im Team.</span><button class="btn sm" id="cToTeam">Zum Team-Chat</button></div>`);
    $('#cToTeam', el).onclick = () => go(`/c/${t.id}`);
  }

  // ---------- Nachrichten ----------
  const msgs = () => S.msgs.get(chatId) || [];
  const near = () => body.scrollHeight - body.scrollTop - body.clientHeight < 140;
  const toBottom = () => requestAnimationFrame(() => (body.scrollTop = body.scrollHeight));

  function senderHtml(m) {
    const b = botById(m.botId);
    return b ? `<div class="who">${avatar(b, 20)}<span>${esc(b.name)}</span>${m.speaker ? '<span class="sp">Sprecher</span>' : ''}</div>` : '';
  }

  function nodeHtml(m, prev) {
    let out = '';
    if (!prev || m.at - prev.at > 3600e3 || new Date(m.at).toDateString() !== new Date(prev.at).toDateString()) out += `<div class="cap" data-cap="${m.id}">${dayLabel(m.at)}</div>`;
    const sameWho = prev && prev.botId === m.botId && prev.role === m.role && !['system', 'handoff'].includes(prev.kind) && !m.speaker && !prev.speaker && m.at - prev.at < 600e3;
    const who = isGroup && m.role === 'bot' && !sameWho && m.kind !== 'handoff' ? senderHtml(m) : '';
    return out + `<div class="node" data-id="${m.id}">${inner(m, who)}</div>`;
  }

  function react(m) {
    return m.reactions?.length ? `<div class="reacts">${m.reactions.map((e) => `<span>${esc(e)}</span>`).join('')}</div>` : '';
  }
  function quote(m) {
    if (!m.replyTo) return '';
    const q = msgs().find((x) => x.id === m.replyTo);
    if (!q) return '';
    const who = q.role === 'user' ? 'Du' : botById(q.botId)?.name || '';
    return `<div class="quote">${esc(who)}: ${esc(plainTx(q.text || q.title || q.question || '').slice(0, 90))}</div>`;
  }

  function inner(m, who) {
    switch (m.kind) {
      case 'system':
        return `<div class="sysmsg">${esc(m.text)}</div>`;
      case 'text': {
        if (m.role === 'user') {
          const fl = (m.files || []).map((f) => (isImg(f.mime) ? `<img class="thumb" data-act="view" data-path="${esc(f.path)}" src="${fileUrl(f.path)}" alt="${esc(f.name)}">` : `<span class="chip" data-act="view" data-path="${esc(f.path)}">${ic.doc.replace('<svg', '<svg width="16" height="16"')}<span>${esc(f.name)}</span></span>`)).join('');
          return `<div class="msg user" data-m="${m.id}">${quote(m)}${fl ? `<div class="files">${fl}</div>` : ''}${m.text ? `<div class="bub">${esc(m.text)}</div>` : ''}${react(m)}</div>`;
        }
        const empty = !m.text && m.streaming;
        return `<div class="msg bot" data-m="${m.id}">${who}${quote(m)}${empty ? `<div class="typing"><span class="dots-anim"><span></span><span></span><span></span></span></div>` : m.text ? `<div class="bub">${md(m.text)}</div>` : ''}${m.stopped ? '<div class="stopped-note">Gestoppt</div>' : ''}${react(m)}</div>`;
      }
      case 'error':
        return `<div class="msg bot" data-m="${m.id}">${who}<div class="err-note">${esc(m.error)}${m.detail ? `<details class="err-detail"><summary>Technische Details</summary><code>${esc(m.detail)}</code></details>` : ''}</div></div>`;
      case 'activity': {
        const n = m.items.length;
        const running = m.items.some((i) => i.status === 'running');
        const open = expanded.has(m.id);
        return `<div class="msg bot" data-m="${m.id}">${who}<div class="card act" data-act="act" data-id="${m.id}">${running ? '<span class="spin" style="display:inline-block;vertical-align:-2px;margin-right:8px"></span>' : ''}${running ? 'Arbeitet' : 'Fertig'} · ${n} ${n === 1 ? 'Schritt' : 'Schritte'} ${open ? '▾' : '▸'}${open ? `<div class="act-list">${m.items.map((i) => `<div>${i.status === 'running' ? '<span class="spin"></span>' : i.status === 'error' ? '<span class="bad-ic">✕</span>' : '<span class="ok-ic">✓</span>'}<span>${esc(i.label)}</span></div>`).join('')}</div>` : ''}</div></div>`;
      }
      case 'approval':
        return `<div class="msg bot" data-m="${m.id}">${who}${approvalHtml(m)}</div>`;
      case 'choices':
        return `<div class="msg bot" data-m="${m.id}">${who}<div class="card"><div class="ct">${esc(m.question)}</div><div style="margin-top:6px">${m.options.map((o, i) => `<button class="choice ${m.answered === i ? 'picked' : ''}" data-act="choice" data-id="${m.id}" data-i="${i}" ${m.answered !== null ? 'disabled' : ''}><span class="ltr">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span></button>`).join('')}</div></div></div>`;
      case 'handoff': {
        const f = botById(m.fromBotId), t = botById(m.toBotId);
        return `<div class="handoff" data-act="handoff" data-id="${m.id}">${avatar(f, 22)}<span>→</span>${avatar(t, 22)}<span class="tx">${esc(plainTx(m.text))}</span></div>`;
      }
      case 'page':
        return `<div class="msg bot" data-m="${m.id}">${who}<div class="card file-card" data-act="page" data-id="${m.pageId}"><span class="file-ic" style="width:44px">${ic.doc.replace('<svg', '<svg width="22" height="22"')}</span><span style="flex:1;min-width:0"><div class="ct">${esc(m.title)}</div><div class="cs">${m.superseded ? 'Aktualisiert weiter unten' : m.updated ? 'Seite aktualisiert · tippen zum Öffnen' : 'Seite · tippen zum Öffnen'}</div></span><span class="muted">${ic.chev.replace('<svg', '<svg width="18" height="18"')}</span></div></div>`;
      case 'file': {
        const img = isImg(m.mime);
        return `<div class="msg bot" data-m="${m.id}">${who}${m.caption ? `<div class="bub" style="margin-bottom:6px">${md(m.caption)}</div>` : ''}${img ? `<img class="thumb" style="width:220px" data-act="view" data-path="${esc(m.path)}" src="${fileUrl(m.path)}" alt="${esc(m.name)}">` : ''}<div class="card file-card" data-act="view" data-path="${esc(m.path)}"><span class="file-ic">${esc(extOf(m.name))}</span><span style="flex:1;min-width:0"><div class="ct" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}</div><div class="cs">${fmtSize(m.size || 0)}</div></span></div></div>`;
      }
      case 'routine-suggestion':
        return `<div class="msg bot" data-m="${m.id}">${who}<div class="card"><div class="ct">${ic.bolt.replace('<svg', '<svg width="18" height="18"')} Routine-Vorschlag</div><div style="margin-top:6px;font-weight:600">${esc(m.name)}</div><div class="cs">${esc(m.when || '')}</div><div class="cs" style="color:var(--text);margin-top:6px">${esc(m.instruction.slice(0, 220))}</div>${m.status === 'open' ? `<div class="btns"><button class="btn sm" data-act="sug" data-id="${m.id}" data-a="add">Hinzufügen</button><button class="btn sm sec" data-act="sug" data-id="${m.id}" data-a="dismiss">Verwerfen</button></div>` : `<div class="res">${m.status === 'added' ? '✓ Hinzugefügt – du findest sie im Profil des Bots.' : 'Verworfen'}</div>`}</div></div>`;
      default:
        return '';
    }
  }

  function approvalHtml(m) {
    const bname = botById(m.botId)?.name || 'Bot';
    const pending = m.status === 'pending';
    let btns = '';
    if (pending) {
      if (m.terminal || m.byRule) btns = `<button class="btn sm" data-act="ap" data-id="${m.id}" data-d="allow">Erlauben</button><button class="btn sm sec" data-act="ap" data-id="${m.id}" data-d="deny">${m.terminal ? 'Überspringen' : 'Nicht jetzt'}</button>${m.byRule ? '<button class="btn sm ghost" data-act="rules">Regel bearbeiten</button>' : '<button class="btn sm ghost" data-act="rules">Einstellungen</button>'}`;
      else btns = `<button class="btn sm" data-act="ap" data-id="${m.id}" data-d="allow">Einmal erlauben</button>${m.allowAlways ? `<button class="btn sm sec" data-act="ap" data-id="${m.id}" data-d="always">Immer erlauben</button>` : ''}<button class="btn sm ghost" data-act="ap" data-id="${m.id}" data-d="deny">Ablehnen</button>`;
    }
    const res = { allowed: `✓ Erlaubt${m.savedRule ? ' · als Regel gespeichert' : ''}`, denied: 'Abgelehnt', expired: 'Abgelaufen – der Bot hat die Aktion nicht ausgeführt.' }[m.status] || '';
    return `<div class="card"><div class="ct">${ic.shield.replace('<svg', '<svg width="18" height="18"')} ${esc(bname)} braucht dein OK</div><div class="cs" style="color:var(--text);margin-top:4px">${esc(m.summary)}</div>${m.tool === 'Bash' && m.input ? `<div class="cmd">${esc(safeParse(m.input).command || m.input)}</div>` : ''}${m.warning && pending ? `<div class="warn">${esc(m.warning)}</div>` : ''}${pending ? `<div class="btns">${btns}</div>` : `<div class="res">${res}</div>`}</div>`;
  }
  const safeParse = (s) => {
    try {
      return JSON.parse(s);
    } catch {
      return {};
    }
  };

  function renderAll() {
    const list = msgs();
    let html = '';
    list.forEach((m, i) => (html += nodeHtml(m, list[i - 1])));
    if (!list.length) html = `<div class="empty">${chat().archived ? 'Diese Gruppe hat nur noch einen Bot.' : isGroup ? 'Schreib in die Gruppe. Ohne @Erwähnung entscheidet eine kurze Verteilung, wer antwortet.' : `Schreib ${esc(chat().name)} eine Nachricht.`}</div>`;
    if (isGroup && chat().isTeam) {
      const ms = members();
      html = `<div class="team-hero"><h1 data-nt>${esc(chat().name)}</h1><div class="ts" data-nt>${ms.map((m) => esc(m.name)).join(' · ')}</div></div>` + html;
    }
    body.innerHTML = html;
    syncTyping();
    toBottom();
  }
  renderAll();

  function appendMsg(m) {
    const list = msgs();
    const i = list.findIndex((x) => x.id === m.id);
    const prev = list[i - 1];
    const stick = near();
    body.querySelector('.empty')?.remove();
    body.querySelector('#typingRow')?.remove();
    body.insertAdjacentHTML('beforeend', nodeHtml(m, prev));
    syncTyping();
    if (stick || m.role === 'user') toBottom();
  }
  // „Tippt …“-Zeile, solange ein Bot arbeitet und noch keine Antwort-Blase streamt.
  function syncTyping() {
    body.querySelector('#typingRow')?.remove();
    const c = chat();
    const last = msgs().at(-1);
    if (!c.working.length || (last && last.kind === 'text' && last.role === 'bot' && last.streaming)) return;
    const b = botById(c.activeBotId || c.working[0]);
    const stick = near();
    body.insertAdjacentHTML('beforeend', `<div id="typingRow" class="msg bot">${isGroup && b ? senderHtml({ botId: b.id }) : ''}<div class="typing"><span class="dots-anim"><span></span><span></span><span></span></span></div></div>`);
    if (stick) toBottom();
  }
  function replaceMsg(m) {
    const n = body.querySelector(`.node[data-id="${m.id}"]`);
    if (!n) return;
    const list = msgs();
    const i = list.findIndex((x) => x.id === m.id);
    const who = isGroup && m.role === 'bot' && m.kind !== 'handoff' && !(list[i - 1] && list[i - 1].botId === m.botId && list[i - 1].role === m.role && !m.speaker && !list[i - 1].speaker && m.at - list[i - 1].at < 600e3) ? senderHtml(m) : '';
    n.innerHTML = inner(m, who);
    if (m.kind === 'text' && m.role === 'bot' && !m.streaming) syncTyping();
  }

  // ---------- Live-Ereignisse ----------
  let raf = 0;
  cleanups.push(
    onChange(async (what, d) => {
      if (what === 'msg' && d.chatId === chatId) appendMsg(d.msg);
      else if (what === 'msg-update' && d.chatId === chatId) {
        replaceMsg(d.msg);
        if (voice.on && d.msg.kind === 'text' && d.msg.role === 'bot' && !d.msg.streaming && d.msg.text) speak(d.msg.text);
      } else if (what === 'delta' && d.chatId === chatId) {
        if (!raf)
          raf = requestAnimationFrame(() => {
            raf = 0;
            const n = body.querySelector(`.node[data-id="${d.msg.id}"] .bub, .node[data-id="${d.msg.id}"] .typing`);
            const stick = near();
            if (n && n.classList.contains('bub')) n.innerHTML = md(d.msg.text);
            else replaceMsg(d.msg);
            if (stick) body.scrollTop = body.scrollHeight;
          });
      } else if (what === 'msg-remove' && d.chatId === chatId) body.querySelector(`.node[data-id="${d.id}"]`)?.remove();
      else if (what === 'reset' && d.chatId === chatId) renderAll();
      else if ((what === 'chat' && d.id === chatId) || what === 'state') {
        drawHead();
        applyAccent();
        syncTyping();
      } else if (what === 'resync' && d === chatId) {
        await loadMessages(chatId);
        renderAll();
      }
    })
  );

  // Ältere Nachrichten nachladen
  body.addEventListener('scroll', async () => {
    if (body.scrollTop < 60 && S.more.get(chatId) && !body._loading) {
      body._loading = true;
      const first = msgs()[0];
      const prevH = body.scrollHeight;
      try {
        await loadMessages(chatId, first.id);
        renderAll();
        body.scrollTop = body.scrollHeight - prevH;
      } finally {
        body._loading = false;
      }
    }
  });

  // ---------- Aktionen in Nachrichten ----------
  body.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    try {
      if (act === 'act') {
        const id = t.dataset.id;
        expanded.has(id) ? expanded.delete(id) : expanded.add(id);
        replaceMsg(msgs().find((x) => x.id === id));
      } else if (act === 'ap') {
        t.closest('.btns')?.querySelectorAll('button').forEach((b) => (b.disabled = true));
        await api(`/api/chats/${chatId}/approve/${t.dataset.id}`, { method: 'POST', body: { decision: t.dataset.d } });
      } else if (act === 'rules') go('/settings/autoreview');
      else if (act === 'choice') await api(`/api/chats/${chatId}/choice/${t.dataset.id}`, { method: 'POST', body: { index: Number(t.dataset.i) } });
      else if (act === 'sug') await api(`/api/chats/${chatId}/suggestion/${t.dataset.id}`, { method: 'POST', body: { action: t.dataset.a } });
      else if (act === 'page') go(`/page/${t.dataset.id}`);
      else if (act === 'view') go(`/file?path=${encodeURIComponent(t.dataset.path)}`);
      else if (act === 'handoff') {
        const m = msgs().find((x) => x.id === t.dataset.id);
        sheet(`<h2>${esc(botById(m.fromBotId)?.name || '?')} → ${esc(botById(m.toBotId)?.name || '?')}</h2><div class="pad bub" style="background:none;padding-top:0">${md(m.text)}</div>`);
      }
    } catch (err) {
      toast(err.message);
    }
  });

  function msgMenu(m) {
    const sh = sheet(`<div class="emoji-row">${EMOJI.map((e) => `<button data-e="${e}">${e}</button>`).join('')}</div>
      <button class="menu-item" data-a="reply">${ic.reply}<span>Antworten</span></button>
      ${m.text ? `<button class="menu-item" data-a="copy">${ic.copy}<span>Kopieren</span></button>` : ''}
      ${m.role === 'bot' && m.text && !isGroup ? `<button class="menu-item" data-a="say">${ic.wave}<span>Vorlesen</span></button>` : ''}`);
    sh.addEventListener('click', async (e) => {
      const em = e.target.closest('[data-e]');
      const a = e.target.closest('[data-a]');
      if (em) {
        sh.close();
        api(`/api/chats/${chatId}/react`, { method: 'POST', body: { msgId: m.id, emoji: em.dataset.e } }).catch((x) => toast(x.message));
      } else if (a) {
        sh.close();
        if (a.dataset.a === 'reply') setReply(m);
        else if (a.dataset.a === 'copy') copyText(m.text);
        else if (a.dataset.a === 'say') speak(m.text, true);
      }
    });
  }
  longPress(body, (e) => {
    const n = e.target?.closest?.('.msg');
    const m = n && msgs().find((x) => x.id === n.dataset.m);
    if (m && (m.kind === 'text' || m.kind === 'file' || m.kind === 'page')) msgMenu(m);
  });

  function setReply(m) {
    replyTo = m;
    $('#cReply', el).innerHTML = `<div class="reply-bar"><span>Antwort auf ${m.role === 'user' ? 'dich' : esc(botById(m.botId)?.name || '')}: ${esc(plainTx(m.text || m.title || '').slice(0, 80))}</span><button aria-label="Abbrechen" id="cReplyX">${ic.close.replace('<svg', '<svg width="16" height="16"')}</button></div>`;
    $('#cReplyX', el).onclick = () => {
      replyTo = null;
      $('#cReply', el).innerHTML = '';
    };
    input.focus();
  }

  // ---------- Composer ----------
  const autosize = () => {
    input.style.height = 'auto';
    if (input.scrollHeight) input.style.height = Math.min(Math.max(input.scrollHeight, 38), 140) + 'px';
    const has = input.value.trim() || files.length;
    $('#cSend', el).classList.toggle('hidden', !has);
    $('#cMic', el).classList.toggle('hidden', !!has);
  };
  input.spellcheck = S.st.settings.spellcheck !== false;
  input.addEventListener('input', () => {
    autosize();
    mentionCheck();
  });
  input.addEventListener('keydown', (e) => {
    const pop = $('.mention-pop', el);
    if (pop && (e.key === 'Enter' || e.key === 'Tab')) {
      e.preventDefault();
      (pop.querySelector('.on') || pop.querySelector('button'))?.click();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) {
      e.preventDefault();
      send();
    }
  });
  $('#cSend', el).onclick = send;
  $('#cStopBtn', el).onclick = () => api(`/api/chats/${chatId}/stop`, { method: 'POST' }).catch((e) => toast(e.message));

  function drawAttach() {
    $('#cAttach', el).innerHTML = files.map((f, i) => `<span class="chip"><span>${esc(f.name)}</span><button data-i="${i}" aria-label="Entfernen">${ic.close.replace('<svg', '<svg width="14" height="14"')}</button></span>`).join('') + (uploading ? '<span class="chip"><span class="spin"></span><span>lädt …</span></span>' : '');
    autosize();
  }
  $('#cAttach', el).addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) {
      files.splice(+b.dataset.i, 1);
      drawAttach();
    }
  });
  async function upload(list) {
    for (const f of [...list]) {
      if (files.length >= 20) return toast('Höchstens 20 Anhänge pro Nachricht');
      uploading++;
      drawAttach();
      try {
        files.push(await api(`/api/upload?name=${encodeURIComponent(f.name)}`, { method: 'POST', raw: f }));
      } catch (e) {
        toast(`${f.name}: ${e.message}`);
      }
      uploading--;
      drawAttach();
    }
  }
  $('#cFile', el).onchange = (e) => {
    upload(e.target.files);
    e.target.value = '';
  };
  $('#cPhoto', el).onchange = (e) => {
    upload(e.target.files);
    e.target.value = '';
  };
  input.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])];
    if (f.length) {
      e.preventDefault();
      upload(f);
    }
  });
  $('#cPlus', el).onclick = () =>
    menu(
      [
        { icon: ic.image, label: 'Foto oder Bild', fn: () => $('#cPhoto', el).click() },
        { icon: ic.clip, label: 'Datei anhängen', fn: () => $('#cFile', el).click() },
        { icon: ic.users, label: isGroup ? 'Bot erwähnen (@)' : 'Anderen Bot erwähnen (@)', fn: () => {
          input.value += (input.value && !input.value.endsWith(' ') ? ' ' : '') + '@';
          input.focus();
          autosize();
          mentionCheck();
        } },
        { icon: ic.wave, label: 'Sprachchat starten', fn: startVoice },
      ]
    );

  async function send() {
    const text = input.value.trim();
    if ((!text && !files.length) || uploading) return;
    const body2 = { text, files, replyTo: replyTo?.id };
    input.value = '';
    const sent = files;
    files = [];
    replyTo = null;
    $('#cReply', el).innerHTML = '';
    drawAttach();
    closeMention();
    try {
      const m = await api(`/api/chats/${chatId}/messages`, { method: 'POST', body: body2 });
      if (!msgs().some((x) => x.id === m.id)) {
        msgs().push(m);
        appendMsg(m);
      }
    } catch (e) {
      toast(e.message);
      input.value = text;
      files = sent;
      drawAttach();
    }
  }

  // @-Erwähnungen
  function mentionCheck() {
    const pos = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, pos);
    const m = /(^|\s)@([\p{L}\p{N}_ -]{0,30})$/u.exec(before);
    if (!m) return closeMention();
    const q = m[2].toLowerCase();
    let cand = (isGroup ? members() : bots()).filter((b) => b.name.toLowerCase().includes(q)).map((b) => ({ name: b.name, html: avatar(b, 28) }));
    if (isGroup && 'alle'.startsWith(q)) cand.unshift({ name: 'alle', html: chatAvatar(chat(), 28) });
    if (!cand.length) return closeMention();
    let pop = $('.mention-pop', el);
    if (!pop) {
      pop = h('<div class="mention-pop"></div>');
      $('#cComp', el).append(pop);
    }
    pop.innerHTML = cand.slice(0, 8).map((c, i) => `<button class="${i === 0 ? 'on' : ''}" data-n="${esc(c.name)}">${c.html}<span>@${esc(c.name)}</span></button>`).join('');
    pop.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const start = before.length - m[2].length - 1;
      input.value = input.value.slice(0, start) + '@' + b.dataset.n + ' ' + input.value.slice(pos);
      closeMention();
      input.focus();
      autosize();
    };
  }
  function closeMention() {
    $('.mention-pop', el)?.remove();
  }

  // ---------- Diktat & Sprachchat ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  $('#cMic', el).onclick = () => {
    if (!SR) return toast('Diktieren wird von diesem Browser nicht unterstützt');
    if (rec) return rec.stop();
    rec = new SR();
    rec.lang = 'de-DE';
    rec.interimResults = true;
    rec.continuous = true;
    const base = input.value;
    $('#cMic', el).classList.add('on');
    rec.onresult = (e) => {
      let t = '';
      for (const r of e.results) t += r[0].transcript;
      input.value = (base ? base + ' ' : '') + t;
      autosize();
    };
    rec.onend = () => {
      rec = null;
      $('#cMic', el).classList.remove('on');
    };
    rec.onerror = (ev) => {
      const t = friendlySpeech(ev?.error);
      if (t) toast(t, 5000);
      rec?.stop();
    };
    rec.start();
  };

  function startVoice() {
    if (!SR || !('speechSynthesis' in window)) return toast('Sprachchat wird von diesem Browser nicht unterstützt');
    if (isGroup) return toast('Sprachchat geht nur mit einem einzelnen Bot');
    voice.on = true;
    $('#cVoice', el).innerHTML = `<div class="banner"><b>Sprachchat läuft</b><span id="vState">Ich höre zu …</span><button class="btn sm" id="vEnd" style="margin-left:auto">Auflegen</button></div>`;
    $('#vEnd', el).onclick = endVoice;
    listen();
  }
  function listen() {
    if (!voice.on || voice.speaking) return;
    voice.rec = new SR();
    voice.rec.lang = 'de-DE';
    voice.rec.interimResults = false;
    voice.rec.onresult = (e) => {
      const t = e.results[0][0].transcript;
      $('#vState', el) && ($('#vState', el).textContent = 'Denkt nach …');
      input.value = t;
      send();
    };
    voice.rec.onend = () => {
      if (voice.on && !voice.speaking && !chat().working.length) setTimeout(listen, 400);
    };
    try {
      voice.rec.start();
    } catch {
      /* läuft schon */
    }
  }
  function speak(text, once) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(plainTx(text).slice(0, 1500));
    u.lang = 'de-DE';
    voice.speaking = true;
    $('#vState', el) && ($('#vState', el).textContent = 'Spricht …');
    u.onend = () => {
      voice.speaking = false;
      if (voice.on && !once) {
        $('#vState', el) && ($('#vState', el).textContent = 'Ich höre zu …');
        listen();
      }
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  function endVoice() {
    voice.on = false;
    try {
      voice.rec?.stop();
    } catch {
      /* egal */
    }
    speechSynthesis?.cancel?.();
    $('#cVoice', el).innerHTML = '';
  }

  // ---------- Kopf-Aktionen ----------
  $('#cBack', el).onclick = back;
  $('#cTitle', el).onclick = () => go(isGroup ? `/group/${chatId}` : `/bot/${chat().botId}`);
  $('#cMore', el).onclick = () => {
    const c = chat();
    const patch = (d) => (isGroup ? api(`/api/groups/${chatId}`, { method: 'PATCH', body: d }) : api(`/api/bots/${c.botId}`, { method: 'PATCH', body: d })).then(refresh);
    menu(
      [
        { icon: ic.search, label: 'Suchen', fn: () => go('/search') },
        !isGroup && { icon: ic.wave, label: 'Sprachchat starten', fn: startVoice },
        { icon: ic.gear, label: isGroup ? 'Gruppen-Details' : 'Profil & Routinen', fn: () => go(isGroup ? `/group/${chatId}` : `/bot/${c.botId}`) },
        !isGroup && { icon: ic.bolt, label: 'Ablauf als Skill sichern', fn: () => { input.value = 'Speichere den Ablauf, den wir gerade zusammen durchgegangen sind, als Skill (save_skill): wann man ihn nutzt, die Schritte in Reihenfolge und was am Ende zurückkommt.'; autosize(); input.focus(); } },
        { icon: ic.folder, label: 'Computer-Ordner', fn: () => go('/computer') },
        { icon: ic.unread, label: 'Als ungelesen markieren', fn: () => api(`/api/chats/${chatId}/unread`, { method: 'POST' }).then(() => toast('Als ungelesen markiert')) },
        { icon: ic.pin, label: c.pinned ? 'Loslösen' : 'Anpinnen', fn: () => patch({ pinned: !c.pinned }) },
        { icon: ic.eyeoff, label: 'Ausblenden', fn: () => patch({ hidden: true }).then(() => go('/')) },
        { icon: ic.rewind, label: 'Konversation zurücksetzen …', red: true, fn: async () => {
          const ok = await confirmDlg({ title: 'Konversation zurücksetzen?', text: 'Der Verlauf beginnt von vorn. Gedächtnis, Dateien, Routinen und Einstellungen bleiben erhalten.', ok: 'Zurücksetzen', danger: true });
          if (ok) await api(`/api/chats/${chatId}/reset`, { method: 'POST' });
        } },
      ],
      c.name
    );
  };

  // Tastatur: Eingabe sichtbar halten
  const vv = window.visualViewport;
  // Tastatur offen (oder Eingabe fokussiert): kein Abstand für die Home-Anzeige mehr, die Eingabe sitzt direkt an der Tastatur.
  let kbNow = false;
  const typing = () => !!el.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName);
  const syncKb = (kb) => {
    if (kb !== undefined) kbNow = kb;
    el.classList.toggle('kb-open', kbNow || typing());
  };
  el.addEventListener('focusin', () => syncKb());
  el.addEventListener('focusout', () => setTimeout(() => syncKb(), 80));
  const onVv = () => {
    if (!vv) return;
    // iOS schiebt beim Öffnen der Tastatur den Layout-Viewport: Chat exakt auf den sichtbaren Bereich legen.
    const kb = window.innerHeight - vv.height - vv.offsetTop > 80;
    el.style.bottom = 'auto';
    el.style.top = vv.offsetTop + 'px';
    el.style.height = vv.height + 'px';
    if (!kb && vv.offsetTop === 0) {
      el.style.top = '';
      el.style.bottom = '';
      el.style.height = '';
    }
    syncKb(kb);
    if (near()) toBottom();
  };
  if (vv) {
    vv.addEventListener('resize', onVv);
    vv.addEventListener('scroll', onVv);
  }

  el._cleanup = () => {
    cleanups.forEach((fn) => fn());
    endVoice();
    rec?.stop();
    if (vv) {
      vv.removeEventListener('resize', onVv);
      vv.removeEventListener('scroll', onVv);
    }
    setViewChat(null);
  };
  autosize();
  requestAnimationFrame(autosize);
  return el;
}
