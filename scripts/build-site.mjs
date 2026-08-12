#!/usr/bin/env node
/**
 * Build the deployable static site.
 *
 * docs/design-language.html is authored as a FRAGMENT: it opens with <title>
 * and <style> and has no <!doctype>, <html>, <head> or <body>, because the
 * Artifact host injects those at publish time.
 *
 * A static host does not. Served raw, the page would have no charset (the ₹
 * and — glyphs mangle) and no viewport meta (it would not be responsive on a
 * phone). So this script wraps the fragment into a complete document and adds
 * the one thing the Artifact host provides that a plain host does not: a theme
 * control, so both light and dark can be checked from the page itself.
 *
 * One source of truth — edit the fragment, re-run this.
 *
 *   node scripts/build-site.mjs   →   site/index.html
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'docs', 'design-language.html');
const OUT_DIR = join(root, 'site');
const OUT = join(OUT_DIR, 'index.html');

const fragment = await readFile(SRC, 'utf8');

// The fragment is <title> + <style> … </style> + markup + <script>.
// Split once on the end of the style block: head material before, body after.
const marker = '</style>';
const idx = fragment.indexOf(marker);
if (idx === -1) {
  console.error(`✗ Expected a <style> block in ${SRC}. Did the fragment change shape?`);
  process.exit(1);
}
if (fragment.indexOf(marker, idx + 1) !== -1) {
  console.error('✗ More than one </style> found — the head/body split would be wrong.');
  process.exit(1);
}

const head = fragment.slice(0, idx + marker.length);
const body = fragment.slice(idx + marker.length);

/* The tokens already respond to [data-theme] on :root. This control stamps it,
   and remembers the choice. "System" clears the stamp so prefers-color-scheme
   takes over again — the same three states the design language specifies. */
const THEME_CONTROL = `
<style>
  .theme-switch {
    position: fixed; top: 14px; right: 14px; z-index: 100;
    display: flex; gap: 2px; padding: 3px;
    background: var(--surface); border: 1px solid var(--hairline);
    border-radius: var(--r-pill); box-shadow: var(--shadow-2);
  }
  .theme-switch button {
    font: inherit; font-size: 11px; font-weight: 600; letter-spacing: .04em;
    text-transform: uppercase; color: var(--ink-3);
    background: none; border: 0; cursor: pointer;
    padding: 5px 10px; border-radius: var(--r-pill);
    transition: color var(--t-fast) var(--ease), background var(--t-fast) var(--ease);
  }
  .theme-switch button:hover { color: var(--ink); }
  .theme-switch button[aria-pressed="true"] { background: var(--ink); color: var(--surface); }
  @media print { .theme-switch { display: none; } }
  @media (max-width: 900px) { .theme-switch { top: 8px; right: 8px; } }
</style>

<div class="theme-switch" role="group" aria-label="Colour theme">
  <button type="button" data-theme-set="system" aria-pressed="true">System</button>
  <button type="button" data-theme-set="light" aria-pressed="false">Light</button>
  <button type="button" data-theme-set="dark" aria-pressed="false">Dark</button>
</div>

<script>
(function () {
  var KEY = 'dock-theme';
  var root = document.documentElement;
  var buttons = document.querySelectorAll('[data-theme-set]');

  function apply(mode) {
    if (mode === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', mode);
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.themeSet === mode));
    });
    try { localStorage.setItem(KEY, mode); } catch (e) {}
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () { apply(b.dataset.themeSet); });
  });

  var saved;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  apply(saved === 'light' || saved === 'dark' ? saved : 'system');
})();
</script>`;

/* The favicon is the Life Rail itself — a part-spent countdown. Inlined as a
   data URI so the page makes no network request at all (a browser asks for
   /favicon.ico unprompted, and a 404 in the console is noise). */
const FAVICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<rect width="32" height="32" rx="7" fill="#14161C"/>' +
  '<rect x="13" y="5" width="6" height="22" rx="3" fill="#D0D4DD"/>' +
  '<rect x="13" y="5" width="6" height="15" rx="3" fill="#B4790B"/>' +
  '</svg>';
const faviconHref = `data:image/svg+xml,${encodeURIComponent(FAVICON)}`;

const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Dock — the design language for the Charliee PO operations console. Logus Sales Corporation.">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="${faviconHref}">
${head}
<style>
  /* A fragment inherits the host's reset; a standalone document has none. */
  *, *::before, *::after { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
</style>
</head>
<body>
${THEME_CONTROL}
${body}
</body>
</html>
`;

await mkdir(OUT_DIR, { recursive: true });
await writeFile(OUT, doc, 'utf8');

const kb = (Buffer.byteLength(doc, 'utf8') / 1024).toFixed(1);
console.log(`✓ site/index.html — ${kb} KB, self-contained (no external requests)`);
