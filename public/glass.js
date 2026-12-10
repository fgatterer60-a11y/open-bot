// Liquid Glass für die Funktionsebene (Tab-Leiste, Kopfzeilen-Knöpfe). Nie für Inhalte.
// Echte Lichtbrechung gibt es nur in Chromium; Safari/iPhone bekommen automatisch Milchglas (Unschärfe).
const reduced = () => matchMedia('(prefers-reduced-transparency: reduce)').matches;

export function glassify(el, opts = {}) {
  if (!el || el._glass) return;
  if (!window.liquidGlass || reduced()) {
    el.classList.add('glass-off');
    return;
  }
  el.classList.add('glass');
  el._glass = window.liquidGlass(el, opts);
}
