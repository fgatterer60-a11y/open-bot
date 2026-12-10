import { syncLang } from './i18n.js';
import { connectWs, refresh, renderRoute, S } from './core.js';
import { buildHome, openNewBot, openNewGroup } from './home.js';
import { sheet, toast } from './ui.js';
import { chats, chatById } from './core.js';
import './chat.js';
import { shouldShowIntro, startIntro } from './intro.js';
import './views.js';

async function boot() {
  try {
    await refresh();
    if (syncLang(S.st.settings.language)) return;
  } catch (e) {
    document.body.innerHTML = `<div style="padding:48px 28px;text-align:center;font-family:system-ui;max-width:420px;margin:0 auto"><h2 style="margin:0 0 10px">Open Bot lädt nicht</h2><p style="color:#777;line-height:1.5;margin:0 0 22px">${String(e.message).replace(/[<>&]/g, '')}</p><button id="retry" style="font:inherit;padding:12px 26px;border-radius:24px;border:0;background:#111;color:#fff">Noch einmal versuchen</button></div>`;
    document.getElementById('retry').onclick = () => location.reload();
    return;
  }
  const app = document.getElementById('app');
  app.append(buildHome());
  if (S.st.recovered) toast(`Die Datendatei war beschädigt. Open Bot hat eine Sicherung angelegt (${S.st.recovered}) und neu begonnen.`, 12000);
  connectWs();
  await renderRoute();
  if (shouldShowIntro()) startIntro();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  // Vorgefüllter Text (z. B. „Routine hinzufügen“) in den Chat übernehmen
  new MutationObserver(() => {
    if (S.prefill && document.getElementById('cInput')) {
      const el = document.getElementById('cInput');
      if (location.hash.includes(S.prefill.chatId)) {
        if (!el.value) el.value = S.prefill.text;
        el.dispatchEvent(new Event('input'));
        el.focus();
        S.prefill = null;
      }
    }
  }).observe(app, { childList: true, subtree: true });
}
boot();


// Tastenkürzel (Desktop) – wie in Grok Bot; ⌘ auf dem Mac, Strg sonst.
export const SHORTCUTS = [
  ['⌘K', 'Suchen und springen'], ['⌘⇧F', 'Bots suchen'], ['⌘N', 'Neuer Bot'], ['⌘⇧N', 'Neuer Gruppenchat'],
  ['⌘/', 'Alle Tastenkürzel'], ['⌘F', 'In Chats suchen'], ['⌘I', 'Eingabefeld fokussieren'], ['⌘1 – ⌘9', 'Chat 1 bis 9 der Liste'],
  ['⌥↑ / ⌥↓', 'Voriger / nächster Chat'], ['⌘[ / ⌘]', 'Zurück / vor'], ['⌃Tab', 'Chats durchschalten'], ['⌘⇧M', 'Apps & Skills'],
  ['⌘⇧,', 'Bot-Details'], ['⌘,', 'Einstellungen'], ['⌘Enter', 'Senden'], ['⇧Enter', 'Neue Zeile'], ['⌘D', 'Diktieren'], ['Esc', 'Zurück'],
];
const order = () => chats().filter((c) => !c.hidden).sort((a, b) => (b.pinned - a.pinned) || b.lastAt - a.lastAt);
const cur = () => location.hash.match(/^#\/c\/([\w-]+)/)?.[1];
function step(d) {
  const o = order();
  if (!o.length) return;
  const i = o.findIndex((c) => c.id === cur());
  location.hash = `#/c/${o[(i + d + o.length) % o.length].id}`;
}
document.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key;
  const go = (h) => { e.preventDefault(); location.hash = h; };
  if (mod && !e.shiftKey && k.toLowerCase() === 'k') go('#/search');
  else if (mod && e.shiftKey && k.toLowerCase() === 'f') go('#/search');
  else if (mod && !e.shiftKey && k.toLowerCase() === 'f' && !document.querySelector('textarea:focus')) go('#/search');
  else if (mod && !e.shiftKey && k.toLowerCase() === 'n') { e.preventDefault(); openNewBot(); }
  else if (mod && e.shiftKey && k.toLowerCase() === 'n') { e.preventDefault(); openNewGroup(); }
  else if (mod && k === '/') {
    e.preventDefault();
    sheet(`<h2>Tastenkürzel</h2><div style="padding:0 20px 8px">${SHORTCUTS.map(([a, b]) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid var(--line)"><span>${b}</span><kbd>${a}</kbd></div>`).join('')}</div>`);
  } else if (mod && !e.shiftKey && k.toLowerCase() === 'i') { e.preventDefault(); document.getElementById('cInput')?.focus(); }
  else if (mod && /^[1-9]$/.test(k)) { const c = order()[+k - 1]; if (c) go(`#/c/${c.id}`); }
  else if (e.altKey && k === 'ArrowUp') { e.preventDefault(); step(-1); }
  else if (e.altKey && k === 'ArrowDown') { e.preventDefault(); step(1); }
  else if (mod && k === '[') { e.preventDefault(); history.back(); }
  else if (mod && k === ']') { e.preventDefault(); history.forward(); }
  else if (e.ctrlKey && k === 'Tab') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
  else if (mod && e.shiftKey && k.toLowerCase() === 'm') go('#/apps');
  else if (mod && e.shiftKey && k === ',') { const c = chatById(cur()); if (c) go(c.type === 'group' ? `#/group/${c.id}` : `#/bot/${c.botId}`); }
  else if (mod && k === ',') go('#/settings');
  else if (mod && k === 'Enter') document.getElementById('cSend')?.click();
  else if (mod && k.toLowerCase() === 'd' && document.getElementById('cInput') === document.activeElement) { e.preventDefault(); document.getElementById('cMic')?.click(); }
  else if (k === 'Escape' && !document.querySelector('.sheet, .dialog') && location.hash !== '#/' && location.hash !== '') history.length > 1 ? history.back() : (location.hash = '#/');
});
