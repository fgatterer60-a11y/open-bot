// Einführung beim ersten Start: Modell einrichten (falls nötig), wer du bist, wofür, wie die Bots reden sollen.
// Danach legt der Server passende Bots an, und die Leitung fragt im Chat mit Auswahlkarten nach, was du genau willst.
import { $, $$, h, esc } from './ui.js';
import { S, api, go, refresh } from './core.js';
import { blob } from './chars.js';

const USES = [
  ['research', 'circle', 'blue', 'Recherche'],
  ['writing', 'clover', 'orange', 'Schreiben'],
  ['coding', 'hex', 'ink', 'Programmieren'],
  ['planning', 'squircle', 'teal', 'Planen'],
  ['learning', 'star', 'purple', 'Lernen'],
  ['review', 'heart', 'green', 'Alltag & Rückblick'],
];
const ROLES = [
  ['student', 'pebble', 'blue', 'Studium'],
  ['work', 'squircle', 'ink', 'Job'],
  ['dev', 'hex', 'teal', 'Entwicklung'],
  ['self', 'star', 'orange', 'Freiberuflich'],
  ['creative', 'clover', 'pink', 'Kreativ'],
  ['home', 'heart', 'coral', 'Zuhause'],
];
const LIKES = [
  ['sport', 'circle', 'green', 'Sport'],
  ['music', 'cloud', 'purple', 'Musik'],
  ['games', 'hex', 'red', 'Gaming'],
  ['cooking', 'pebble', 'yellow', 'Kochen'],
  ['travel', 'cloud', 'blue', 'Reisen'],
  ['reading', 'squircle', 'teal', 'Lesen'],
  ['money', 'star', 'green', 'Finanzen'],
  ['health', 'heart', 'pink', 'Gesundheit'],
  ['tech', 'circle', 'ink', 'Technik'],
  ['photo', 'clover', 'coral', 'Foto & Film'],
];
const pick = (list, set, attr) => list.map(([k, shape, color, l]) => `<button type="button" class="icard sq ${set.has(k) ? 'on' : ''}" data-${attr}="${k}" aria-pressed="${set.has(k)}">${blob(shape, color, { size: 44 })}<b>${l}</b></button>`).join('');
const PRESETS = {
  ollama: ['openai', 'http://127.0.0.1:11434/v1'],
  lmstudio: ['openai', 'http://127.0.0.1:1234/v1'],
  openai: ['openai', 'https://api.openai.com/v1'],
  openrouter: ['openai', 'https://openrouter.ai/api/v1'],
  anthropic: ['anthropic', 'https://api.anthropic.com'],
};
const PRESET_LABEL = { ollama: 'Ollama (lokal)', lmstudio: 'LM Studio (lokal)', openai: 'OpenAI', openrouter: 'OpenRouter', anthropic: 'Anthropic' };

export function shouldShowIntro() {
  const st = S.st;
  return !!st && !st.introDone && st.bots.length === 0;
}

export function startIntro() {
  const needModel = !S.st.provider?.configured;
  const de = S.st.settings.language !== 'en';
  const steps = ['welcome', ...(needModel ? ['model'] : []), 'who', 'likes', 'uses', 'tone', 'done'];
  const data = { name: '', about: '', roles: new Set(), likes: new Set(), uses: new Set(), groups: new Set(), tone: { address: 'du', style: 'casual', length: 'short' } };
  const model = { preset: '', baseUrl: '', model: '', key: '', kind: 'openai', ok: false };
  let i = 0;
  const el = h(`<div class="intro" role="dialog" aria-modal="true"><div class="intro-top"><div class="intro-dots"></div><button class="intro-skip" id="inSkip">Überspringen</button></div><div class="intro-body" id="inBody"></div><div class="intro-foot"><button class="btn sec" id="inBack">Zurück</button><button class="btn" id="inNext">Weiter</button></div></div>`);
  document.body.append(el);
  // iOS schiebt die Tastatur über die Seite, statt sie zu verkleinern: die Fußleiste mit „Weiter“ bliebe verdeckt.
  const vv = window.visualViewport;
  const fit = () => {
    if (!el.isConnected) return vv?.removeEventListener('resize', fit);
    el.style.height = `${vv.height}px`;
    el.style.bottom = 'auto';
    el.style.top = `${vv.offsetTop}px`;
  };
  if (vv) {
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
  }
  const body = $('#inBody', el);
  const next = $('#inNext', el);
  const back = $('#inBack', el);
  const seg = (key, opts, val) => `<div class="intro-seg" data-k="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${val === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;

  const views = {
    welcome: () => `<div class="intro-hero big">${blob('cloud', 'blue', { size: 110 })}</div><h1>Willkommen</h1><p class="intro-lead">In einer Minute eingerichtet, damit dein Team dich kennt.</p>`,
    model: () => `<h1>Welches Modell?</h1>
      <div class="intro-chips">${Object.keys(PRESET_LABEL).map((k) => `<button type="button" class="ichip ${model.preset === k ? 'on' : ''}" data-preset="${k}">${PRESET_LABEL[k]}</button>`).join('')}</div>
      ${model.preset ? `<label class="intro-l">Adresse</label><input class="field" id="inUrl" value="${esc(model.baseUrl)}" autocapitalize="off" autocorrect="off" spellcheck="false">
      <label class="intro-l">Modellname</label><input class="field" id="inModel" value="${esc(model.model)}" placeholder="${model.preset === 'ollama' ? 'z. B. llama3.1' : model.preset === 'anthropic' ? 'z. B. claude-sonnet-5-5' : 'z. B. gpt-4o-mini'}" autocapitalize="off" autocorrect="off" spellcheck="false">
      ${['ollama', 'lmstudio'].includes(model.preset) ? '' : '<label class="intro-l">API-Schlüssel</label><input class="field" id="inKey" type="password" value="" placeholder="sk-…" autocomplete="off">'}
      <button type="button" class="btn sec" id="inTest" style="margin-top:14px">Verbindung testen</button><div class="intro-msg" id="inMsg"></div>` : '<p class="intro-note">Später geht auch: Einstellungen › Modell-Anbieter.</p>'}`,
    who: () => `<h1>Wer bist du?</h1>
      <input class="field" id="inName" value="${esc(data.name)}" placeholder="Dein Name" autocomplete="given-name" maxlength="60" aria-label="Dein Name">
      <label class="intro-l">Was passt? Mehrere möglich</label>
      <div class="intro-cards tri">${pick(ROLES, data.roles, 'role')}</div>
      <input class="field intro-more" id="inAbout" value="${esc(data.about)}" placeholder="Noch etwas? (optional)" maxlength="400" aria-label="Noch etwas?">`,
    likes: () => `<h1>Was magst du?</h1><p class="intro-lead">Tipp an, was dich interessiert.</p>
      <div class="intro-cards tri">${pick(LIKES, data.likes, 'like')}</div>`,
    uses: () => `<h1>Wobei sollen wir helfen?</h1>
      <div class="intro-cards tri">${pick(USES, data.uses, 'use')}</div>`,
    tone: () => `<h1>Wie sollen wir reden?</h1>
      ${de ? `${seg('address', [['du', 'Du'], ['sie', 'Sie']], data.tone.address)}` : ''}
      ${seg('style', [['casual', 'Locker'], ['formal', 'Sachlich']], data.tone.style)}
      ${seg('length', [['short', 'Kurz'], ['long', 'Ausführlich']], data.tone.length)}`,
    done: () => `<h1>${data.name ? `Bereit, ${esc(data.name)}` : 'Bereit'}</h1><p class="intro-lead">Das lege ich für dich an:</p><div id="inPlan"></div><div class="intro-msg" id="inMsg"></div>`,
  };

  const draw = () => {
    const k = steps[i];
    body.innerHTML = views[k]();
    $('.intro-dots', el).innerHTML = steps.map((_, n) => `<i class="${n === i ? 'on' : n < i ? 'past' : ''}"></i>`).join('');
    back.style.display = i === 0 ? 'none' : '';
    next.textContent = k === 'welcome' ? 'Los geht’s' : k === 'done' ? 'Team anlegen' : k === 'model' && !model.preset ? 'Später' : 'Weiter';
    next.disabled = false;
    body.scrollTop = 0;
    if (k === 'done') loadPlan();
    if (k === 'who') setTimeout(() => $('#inName', el)?.focus(), 50);
  };
  let plan = null;
  const drawPlan = () => {
    const box = $('#inPlan', el);
    if (!box || !plan) return;
    box.innerHTML = `${plan.groups.length ? `<label class="intro-l">Gruppenchats</label><div class="intro-cards one">${plan.groups.map((g) => `<button type="button" class="icard ${data.groups.has(g.id) ? 'on' : ''}" data-group="${esc(g.id)}" aria-pressed="${data.groups.has(g.id)}"><b>${esc(g.name)}</b><span>${esc(g.members.join(' · '))}</span></button>`).join('')}</div>` : ''}
      <label class="intro-l">Einzelchats</label><div class="intro-chips">${plan.bots.map((b) => `<span class="ichip static">${blob(b.shape || 'circle', b.color || 'blue', { size: 22 })}${esc(b.name)}</span>`).join('')}</div>`;
  };
  const loadPlan = async () => {
    try {
      plan = await api('/api/intro/plan', { method: 'POST', body: { uses: [...data.uses] } });
      data.groups = new Set(plan.groups.map((g) => g.id));
      drawPlan();
    } catch (e) {
      msg(e.message);
    }
  };
  const msg = (t, ok) => {
    const m = $('#inMsg', el);
    if (!m) return;
    m.textContent = t || '';
    m.style.color = ok ? 'var(--green)' : '';
  };
  const readInputs = () => {
    if (steps[i] === 'who') {
      data.name = $('#inName', el).value.trim();
      data.about = $('#inAbout', el).value.trim();
    }
    if (steps[i] === 'model' && model.preset) {
      model.baseUrl = $('#inUrl', el)?.value.trim() || model.baseUrl;
      model.model = $('#inModel', el)?.value.trim() || '';
      model.key = $('#inKey', el)?.value.trim() || model.key;
    }
  };
  const saveModel = async () => {
    const m = model.model;
    const body = { kind: model.kind, baseUrl: model.baseUrl, models: { fast: m, balanced: m, best: m } };
    if (model.key) body.apiKey = model.key;
    await api('/api/provider', { method: 'PUT', body });
  };
  const finish = async () => {
    next.disabled = true;
    msg('Lege dein Team an …', true);
    try {
      const r = await api('/api/intro', { method: 'POST', body: { name: data.name, about: data.about, uses: [...data.uses], roles: [...data.roles], likes: [...data.likes], tone: data.tone, groups: [...data.groups], again: true } });
      await refresh();
      el.remove();
      go(r.chatId ? `/c/${r.chatId}` : '/');
    } catch (e) {
      msg(e.message);
      next.disabled = false;
    }
  };
  const skip = async () => {
    try {
      await api('/api/intro', { method: 'POST', body: { skip: true } });
      await refresh();
    } catch {
      /* egal: Einführung ist nur ein Angebot */
    }
    el.remove();
  };

  el.addEventListener('click', async (e) => {
    const q = (s) => e.target.closest(s);
    try {
      if (q('#inSkip')) return skip();
      if (q('#inBack')) {
        readInputs();
        i = Math.max(0, i - 1);
        return draw();
      }
      if (q('#inNext')) {
        readInputs();
        if (steps[i] === 'model' && model.preset && model.model && !model.ok) {
          // eingetragen, aber nicht getestet: trotzdem speichern, damit nichts verloren geht
          next.disabled = true;
          await saveModel();
          await refresh();
        }
        if (steps[i] === 'done') return finish();
        i = Math.min(steps.length - 1, i + 1);
        return draw();
      }
      const pr = q('[data-preset]');
      if (pr) {
        readInputs();
        const [kind, url] = PRESETS[pr.dataset.preset];
        model.preset = pr.dataset.preset;
        model.baseUrl = url;
        model.kind = kind;
        model.ok = false;
        return draw();
      }
      if (q('#inTest')) {
        readInputs();
        if (!model.model) return msg('Trag zuerst einen Modellnamen ein.');
        msg('Teste …', true);
        await saveModel();
        const r = await api('/api/provider/test', { method: 'POST', body: { slot: 'sonnet' } });
        model.ok = !!r.ok;
        msg(r.ok ? `Funktioniert – ${r.model} antwortet.` : r.friendly || r.error, r.ok);
        if (r.ok) {
          await refresh();
          next.textContent = 'Weiter';
        }
        return;
      }
      for (const [attr, set] of [['role', data.roles], ['like', data.likes]]) {
        const c = q(`[data-${attr}]`);
        if (c) {
          const k = c.dataset[attr];
          set.has(k) ? set.delete(k) : set.add(k);
          c.classList.toggle('on', set.has(k));
          c.setAttribute('aria-pressed', set.has(k));
          return;
        }
      }
      const us = q('[data-use]');
      if (us) {
        const k = us.dataset.use;
        data.uses.has(k) ? data.uses.delete(k) : data.uses.add(k);
        us.classList.toggle('on', data.uses.has(k));
        us.setAttribute('aria-pressed', data.uses.has(k));
        return;
      }
      const gr = q('[data-group]');
      if (gr) {
        const k = gr.dataset.group;
        data.groups.has(k) ? data.groups.delete(k) : data.groups.add(k);
        gr.classList.toggle('on', data.groups.has(k));
        gr.setAttribute('aria-pressed', data.groups.has(k));
        return;
      }
      const sg = q('.intro-seg button');
      if (sg) {
        const k = sg.parentElement.dataset.k;
        data.tone[k] = sg.dataset.v;
        $$('button', sg.parentElement).forEach((b) => b.classList.toggle('on', b === sg));
      }
    } catch (err) {
      msg(err.message);
      next.disabled = false;
    }
  });
  draw();
}
