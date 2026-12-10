// Die Figuren von Open Bot: flache, satte Farbformen mit zwei schrägen weißen Pillen-Augen.
// Keine Kontur, kein Verlauf – die Form und Farbe sagen, wer es ist; die Augen blinzeln, wenn der Bot arbeitet.
// Eigene Figuren; sie gehören zu Open Bot und nicht zu einer anderen Marke.

export const COLORS = {
  ink: '#111111',
  green: '#19c37d',
  orange: '#ffa11a',
  red: '#ff3b4a',
  blue: '#1f7bff',
  pink: '#ff2e93',
  teal: '#55c2a8',
  coral: '#f26a2e',
  purple: '#8b5cf6',
  yellow: '#ffc933',
};
export const COLOR_NAMES = { ink: 'Tinte', green: 'Grün', orange: 'Orange', red: 'Rot', blue: 'Blau', pink: 'Pink', teal: 'Türkis', coral: 'Koralle', purple: 'Lila', yellow: 'Gelb' };
export const SHAPES = ['circle', 'cloud', 'hex', 'star', 'heart', 'squircle', 'clover', 'pebble'];
export const SHAPE_NAMES = { circle: 'Kreis', cloud: 'Wolke', hex: 'Sechseck', star: 'Stern', heart: 'Herz', squircle: 'Kachel', clover: 'Klee', pebble: 'Kiesel' };

const BODY = {
  circle: '<circle cx="50" cy="50" r="46"/>',
  cloud: '<circle cx="30" cy="58" r="22"/><circle cx="52" cy="40" r="27"/><circle cx="74" cy="58" r="22"/><rect x="30" y="52" width="44" height="30" rx="14"/>',
  hex: '<polygon points="50,10 87,30 87,70 50,90 13,70 13,30" stroke-width="14" stroke-linejoin="round" transform="rotate(14 50 50)"/>',
  star: '<path d="M50 8 Q55 45 92 50 Q55 55 50 92 Q45 55 8 50 Q45 45 50 8Z" stroke-width="13" stroke-linejoin="round"/>',
  heart: '<path d="M50 88 C12 62 8 32 30 24 C42 20 50 28 50 36 C50 28 58 20 70 24 C92 32 88 62 50 88Z" stroke-width="10" stroke-linejoin="round"/>',
  squircle: '<rect x="12" y="12" width="76" height="76" rx="30" transform="rotate(-8 50 50)"/>',
  clover: '<circle cx="35" cy="35" r="25"/><circle cx="65" cy="35" r="25"/><circle cx="35" cy="65" r="25"/><circle cx="65" cy="65" r="25"/><rect x="30" y="30" width="40" height="40"/>',
  pebble: '<path d="M18 58 C8 32 30 10 56 12 C84 14 94 42 85 68 C76 90 38 94 18 58Z" stroke-width="6" stroke-linejoin="round"/>',
};

let uidn = 0;
/** SVG-Markup einer Figur. opts: { size, working, eyes: 'open'|'sleep', star } */
export function blob(shape, color, opts = {}) {
  const size = opts.size || 40;
  const body = BODY[SHAPES.includes(shape) ? shape : 'circle'];
  const c = COLORS[color] ? color : 'blue';
  const id = 'b' + ++uidn;
  const cls = ['blob', 'c-' + c, opts.working ? 'working' : ''].filter(Boolean).join(' ');
  const eyes =
    opts.eyes === 'sleep'
      ? '<g class="eyes"><rect x="30" y="48" width="18" height="7" rx="3.5" transform="rotate(-8 39 51)"/><rect x="54" y="46" width="18" height="7" rx="3.5" transform="rotate(-8 63 49)"/></g>'
      : '<g class="eyes"><rect x="33" y="35" width="10" height="23" rx="5" transform="rotate(-18 38 46)"/><rect x="58" y="33" width="10" height="23" rx="5" transform="rotate(-18 63 44)"/></g>';
  const star = opts.star ? '<span class="blob-star" aria-hidden="true"><svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="12" cy="12" r="11" fill="#ff9f0a"/><path d="M12 6.2l1.7 3.6 3.9.5-2.9 2.7.7 3.9L12 15l-3.4 1.9.7-3.9-2.9-2.7 3.9-.5z" fill="#fff"/></svg></span>' : '';
  return `<span class="${cls}" style="--s:${size}px" aria-hidden="true"><svg viewBox="0 0 100 100" width="${size}" height="${size}" data-id="${id}"><g class="body" fill="currentColor" stroke="currentColor">${body}</g>${eyes}</svg>${star}</span>`;
}

/** Zwei bis drei überlappende Figuren für Gruppen. */
export function stack(bots, size = 44) {
  const list = bots.slice(0, 3);
  const s = Math.round(size * 0.62);
  const pos = [[0, 0], [size - s, size - s], [size - s, 0]];
  return `<span class="stack" style="--w:${size}px">${list.map((b, i) => `<span class="st" style="left:${pos[i][0]}px;top:${pos[i][1]}px">${blob(b.shape, b.color, { size: s })}</span>`).join('')}</span>`;
}

// ---------- Aktions-Bilder (Menü „Neu“ u. a.): aus denselben Figuren gebaut, jedes erzählt seine Aktion ----------
const EYES = '<rect x="33" y="35" width="10" height="23" rx="5" transform="rotate(-18 38 46)"/><rect x="58" y="33" width="10" height="23" rx="5" transform="rotate(-18 63 44)"/>';
/** Eine Figur als Teil einer größeren Zeichnung: Mitte (x, y), Maßstab s auf der 100er-Fläche. */
function mini(shape, color, x, y, s) {
  const col = COLORS[color];
  return `<g transform="translate(${x} ${y}) scale(${s}) translate(-50 -50)"><g fill="${col}" stroke="${col}">${BODY[shape]}</g><g fill="#fff">${EYES}</g></g>`;
}
const ART = {
  // Neuer Bot: eine Figur mit einem Plus-Abzeichen
  bot: () => `${mini('circle', 'blue', 45, 56, 0.82)}<circle cx="80" cy="21" r="18" fill="${COLORS.orange}"/><rect x="71" y="18" width="18" height="6.4" rx="3.2" fill="#fff"/><rect x="76.8" y="12.2" width="6.4" height="18" rx="3.2" fill="#fff"/>`,
  // Neuer Gruppenchat: drei Figuren dicht beieinander
  group: () => `${mini('circle', 'blue', 30, 42, 0.56)}${mini('heart', 'pink', 71, 38, 0.54)}${mini('squircle', 'orange', 50, 72, 0.6)}`,
  // Bot aus Vorlage: ein Raster aus vier Figuren zum Aussuchen
  template: () => `${mini('circle', 'blue', 27, 27, 0.44)}${mini('heart', 'pink', 73, 27, 0.44)}${mini('star', 'orange', 27, 73, 0.44)}${mini('hex', 'teal', 73, 73, 0.44)}`,
  // Bot importieren: eine Figur schaut aus einem Paket, Pfeil nach unten
  import: () => `${mini('circle', 'green', 50, 38, 0.52)}<rect x="12" y="52" width="76" height="40" rx="11" fill="${COLORS.coral}"/><path d="M39 66 L50 77 L61 66" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>`,
};
// Einstellungen: ein Zahnrad-Klecks mit denselben Augen; Plus: dicke Pillen-Balken wie die Augen
ART.gear = () => `<g fill="#111"><circle cx="50" cy="50" r="33"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="39" y="6" width="22" height="22" rx="8" transform="rotate(${a} 50 50)"/>`).join('')}</g><g fill="#fff">${EYES}</g>`;
ART.plus = () => `<rect x="38" y="8" width="24" height="84" rx="12" fill="#fff"/><rect x="8" y="38" width="84" height="24" rx="12" fill="#fff"/>`;
export function art(kind, size = 38) {
  return `<svg class="art" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${(ART[kind] || ART.bot)()}</svg>`;
}
