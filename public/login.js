import './i18n.js';
import { blob } from './chars.js';
import { friendlyHttp, OFFLINE_TEXT } from './errors.js';

const spots = [
  ['circle', 'green', '8%', '6%', 60, -10],
  ['star', 'orange', '70%', '9%', 64, 12],
  ['hex', 'red', '3%', '72%', 58, 6],
  ['cloud', 'blue', '74%', '78%', 68, -6],
  ['heart', 'pink', '42%', '88%', 56, 4],
];
document.getElementById('floats').innerHTML = spots
  .map(([s, c, x, y, z, r], i) => `<span class="fl" style="left:${x};top:${y};--r:${r}deg;animation-delay:${i * 0.7}s">${blob(s, c, { size: z })}</span>`)
  .join('');

const f = document.getElementById('f');
const emailEl = document.getElementById('em');
const swap = document.getElementById('swap');
let mode = 'password'; // 'email' = Supabase-Konto
function setMode(m) {
  mode = m;
  emailEl.hidden = m !== 'email';
  emailEl.required = m === 'email';
  document.getElementById('pw').placeholder = m === 'email' ? 'Passwort' : 'Passwort';
  document.getElementById('pw').autocomplete = 'current-password';
  swap.textContent = m === 'email' ? 'Mit Geräte-Passwort anmelden' : 'Mit E-Mail anmelden';
}
swap.addEventListener('click', () => setMode(mode === 'email' ? 'password' : 'email'));
fetch('/api/auth', { credentials: 'same-origin' })
  .then((r) => r.json())
  .then((a) => {
    if (a.supabase) {
      setMode('email');
      swap.hidden = !a.hasPassword;
    }
  })
  .catch(() => {});
const err = document.getElementById('err');
f.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  const btn = document.getElementById('go');
  btn.disabled = true;
  try {
    const r = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(mode === 'email' ? { email: emailEl.value.trim(), password: document.getElementById('pw').value } : { password: document.getElementById('pw').value }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msgs = {
        'Falsche Herkunft': 'Diese Adresse passt nicht zum Server. Öffne Open Bot über die Adresse, die dir beim Einrichten genannt wurde.',
        ungültig: 'Die Eingabe war unvollständig. Lade die Seite neu und versuch es noch einmal.',
        wrong: mode === 'email' ? 'E-Mail oder Passwort stimmt nicht – oder der Zugang ist nicht freigegeben.' : 'Falsches Passwort.',
        locked: `Zu viele Versuche. Bitte in ${d.minutes || 15} Minuten erneut versuchen.`,
        unconfirmed: 'Bitte bestätige zuerst deine E-Mail-Adresse (Link in der E-Mail von Supabase).',
        unreachable: 'Der Anmelde-Server ist gerade nicht erreichbar.',
        'no-password': 'Es ist noch kein Passwort gesetzt.',
      };
      throw new Error(msgs[d.error] || (r.status >= 500 || !d.error || /^[a-z-]+$/.test(d.error) ? friendlyHttp(r.status) : d.error));
    }
    const next = new URLSearchParams(location.search).get('next');
    location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  } catch (x) {
    err.textContent = x instanceof TypeError ? OFFLINE_TEXT : x.message;
    btn.disabled = false;
  }
});
