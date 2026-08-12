/** Small DOM helpers. No framework — the app is a handful of views. */

/** Escape anything interpolated into innerHTML. PO data is user-supplied. */
export const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/**
 * A severity glyph carries its own hue — `currentColor` alone made every glyph
 * render in body ink, which silently removed the colour channel from alerts.
 * The glyph shape is still the load-bearing signal; the hue is the fast path.
 */
export function glyph(band, cls = '') {
  const g = { breach: 'gl-square', act: 'gl-triangle', track: 'gl-circle', settled: 'gl-bar' }[band]
    ?? 'gl-circle';
  return `<i class="gl ${g} ${cls}" data-tone="${band}"></i>`;
}

let toastTimer;
export function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.setAttribute('data-on', 'true');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.removeAttribute('data-on'), 2600);
}

/* ------------------------------------------------------------- drawer --- */

let lastFocus = null;

export function openDrawer(html) {
  const d = $('#drawer');
  const s = $('#scrim');
  lastFocus = document.activeElement;
  $('#drawer-content').innerHTML = html;
  d.setAttribute('data-open', 'true');
  s.setAttribute('data-open', 'true');
  d.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  // Focus the panel so Escape and tabbing land somewhere sensible.
  d.querySelector('[data-autofocus], button, input, select')?.focus();
}

export function closeDrawer() {
  const d = $('#drawer');
  d.setAttribute('data-open', 'false');
  $('#scrim').setAttribute('data-open', 'false');
  d.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  lastFocus?.focus?.();
}

export const drawerOpen = () => $('#drawer')?.getAttribute('data-open') === 'true';
