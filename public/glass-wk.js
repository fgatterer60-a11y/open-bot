// Liquid-Glass-Ersatz für Browser, in denen backdrop-filter: url(#filter) nichts tut (iOS-Safari, Firefox).
// Statt den Hintergrund zu filtern, legen wir eine Kopie des Inhalts unter das Glas und verzerren diese mit einem
// gewöhnlichen filter: url(#…). Verzerrungskarte und Filteraufbau folgen liquid-glass.js
// (https://github.com/deepika-builds/liquid-glass, MIT, Lizenz in vendor/).
const NS = 'http://www.w3.org/2000/svg';
let uid = 0;
let defs = null;

const svg = (name, attrs) => {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
};

function ensureDefs() {
  if (defs) return defs;
  const s = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
  s.style.position = 'absolute';
  defs = svg('defs', {});
  s.appendChild(defs);
  document.body.appendChild(s);
  return defs;
}

// Verzerrungskarte (wie makeMap in liquid-glass.js)
function makeMap(w, h, radius, border, mapBlur) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  const gx = x.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgb(0,0,0)');
  gx.addColorStop(1, 'rgb(255,0,0)');
  x.fillStyle = gx;
  x.fillRect(0, 0, w, h);
  const gy = x.createLinearGradient(0, 0, 0, h);
  gy.addColorStop(0, 'rgb(0,0,0)');
  gy.addColorStop(1, 'rgb(0,0,255)');
  x.globalCompositeOperation = 'difference';
  x.fillStyle = gy;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'source-over';
  const inset = border * Math.min(w, h);
  x.filter = `blur(${mapBlur}px)`;
  x.fillStyle = 'rgba(128,128,128,0.93)';
  x.beginPath();
  x.roundRect(inset, inset, w - inset * 2, h - inset * 2, Math.max(radius - inset, 2));
  x.fill();
  x.filter = 'none';
  return c.toDataURL();
}

function buildFilter(id, scales) {
  const f = svg('filter', { id, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
  const img = svg('feImage', { x: 0, y: 0, result: 'map', preserveAspectRatio: 'none' });
  f.appendChild(img);
  const keep = ['1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'];
  for (let i = 0; i < 3; i++) {
    f.appendChild(svg('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: scales[i], xChannelSelector: 'R', yChannelSelector: 'B', result: 'd' + i }));
    f.appendChild(svg('feColorMatrix', { in: 'd' + i, type: 'matrix', values: keep[i], result: 'c' + i }));
  }
  f.appendChild(svg('feBlend', { in: 'c0', in2: 'c1', mode: 'screen', result: 'c01' }));
  f.appendChild(svg('feBlend', { in: 'c01', in2: 'c2', mode: 'screen' }));
  ensureDefs().appendChild(f);
  return { f, img };
}

/**
 * @param {HTMLElement} pill   das Glas-Element (position: absolute/fixed, overflow: hidden)
 * @param {object} o
 * @param {HTMLElement} o.scroller  scrollender Inhalt unter dem Glas
 * @param {() => HTMLElement|null} o.content  liefert den sichtbaren Inhalt, der kopiert werden soll
 * @param {HTMLElement} o.watch  Elemente, deren Änderungen die Kopie auffrischen
 */
export function glassClone(pill, o) {
  if (!CSS.supports('filter', 'url(#x)')) return null;
  const opt = { scale: -34, chroma: 3, border: 0.14, mapBlur: 6, blur: 1.5, saturate: 1.6, ...o };
  const id = 'lgwk-' + ++uid;
  const { f, img } = buildFilter(id, [opt.scale, opt.scale + opt.chroma, opt.scale + 2 * opt.chroma]);

  const clip = document.createElement('div');
  clip.className = 'gclone';
  clip.setAttribute('aria-hidden', 'true');
  clip.inert = true;
  const page = document.createElement('div');
  page.className = 'gpage';
  clip.appendChild(page);
  const tint = document.createElement('div');
  tint.className = 'gtint';
  tint.setAttribute('aria-hidden', 'true');
  pill.prepend(tint);
  pill.prepend(clip);
  pill.classList.add('gwk');
  clip.style.filter = `url(#${id}) blur(${opt.blur}px) saturate(${opt.saturate})`;

  const radius = () => {
    const r = getComputedStyle(pill).borderTopLeftRadius;
    const v = parseFloat(r) || 0;
    return r.includes('%') ? (Math.min(pill.offsetWidth, pill.offsetHeight) * v) / 100 : v;
  };
  let w = 0;
  let h = 0;
  const makeMapNow = () => {
    w = Math.round(pill.offsetWidth);
    h = Math.round(pill.offsetHeight);
    if (!w || !h) return;
    img.setAttribute('href', makeMap(w, h, radius(), opt.border, opt.mapBlur));
    img.setAttribute('width', w);
    img.setAttribute('height', h);
  };

  // Kopie des sichtbaren Inhalts, ohne ids (keine Doppelungen im Dokument)
  const rebuild = () => {
    const src = opt.content();
    page.replaceChildren();
    if (!src) return;
    // Abstand des Originals zum Anfang des scrollbaren Inhalts (Padding, Banner usw. davor)
    const top = src.getBoundingClientRect().top - opt.scroller.getBoundingClientRect().top + opt.scroller.scrollTop;
    page.style.width = opt.scroller.clientWidth + 'px';
    page.style.paddingTop = Math.round(top) + 'px';
    const copy = src.cloneNode(true);
    // ids in der Kopie umbenennen (SVG-Avatare verweisen per url(#id) auf Masken und Verläufe), damit nichts doppelt ist
    const sfx = '-wk' + uid;
    const ids = new Set();
    [copy, ...copy.querySelectorAll('[id]')].forEach((n) => {
      if (n.id) {
        ids.add(n.id);
        n.id += sfx;
      }
    });
    if (ids.size) {
      const fix = (v) => v.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (m, q, id) => (ids.has(id) ? `url(${q}#${id}${sfx}${q})` : m));
      [copy, ...copy.querySelectorAll('*')].forEach((n) => {
        for (const a of n.getAttributeNames()) {
          const v = n.getAttribute(a);
          if (!v) continue;
          if ((a === 'href' || a === 'xlink:href') && v[0] === '#' && ids.has(v.slice(1))) n.setAttribute(a, v + sfx);
          else if (v.includes('url(')) n.setAttribute(a, fix(v));
        }
      });
    }
    copy.querySelectorAll('[autofocus]').forEach((n) => n.removeAttribute('autofocus'));
    page.appendChild(copy);
    place();
  };
  // Kopie so verschieben, dass sie genau über dem Original liegt
  const place = () => {
    const a = pill.getBoundingClientRect();
    const b = opt.scroller.getBoundingClientRect();
    const bw = parseFloat(getComputedStyle(pill).borderTopWidth) || 0;
    const x = a.left + bw - b.left;
    const y = a.top + bw - b.top + opt.scroller.scrollTop;
    page.style.transform = `translate(${-x}px, ${-y}px)`;
  };

  let raf = 0;
  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(() => ((raf = 0), place()));
  };
  opt.scroller.addEventListener('scroll', onScroll, { passive: true });
  let timer = 0;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 250);
  };
  const onResize = () => later(); // Breite des Inhalts ändert sich (Drehen, Fenstergröße)
  window.addEventListener('resize', onResize);
  const mo = new MutationObserver(later);
  (Array.isArray(opt.watch) ? opt.watch : [opt.watch]).forEach((n) => n && mo.observe(n, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] }));
  const ro = new ResizeObserver(() => {
    makeMapNow();
    rebuild();
  });
  ro.observe(pill);
  makeMapNow();
  rebuild();

  return {
    refresh: rebuild,
    destroy() {
      mo.disconnect();
      ro.disconnect();
      opt.scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      clearTimeout(timer);
      clip.remove();
      tint.remove();
      f.remove();
      pill.classList.remove('gwk');
    },
  };
}
