import './i18n.js';
import { blob } from './chars.js';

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
      body: JSON.stringify({ password: document.getElementById('pw').value }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Anmeldung fehlgeschlagen');
    const next = new URLSearchParams(location.search).get('next');
    location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  } catch (x) {
    err.textContent = x.message;
    btn.disabled = false;
  }
});
