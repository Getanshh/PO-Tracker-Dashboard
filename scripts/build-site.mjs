#!/usr/bin/env node
/**
 * Build the deployable static site.
 *
 *   site/
 *     index.html            the PO Console app
 *     app.css  main.js  lib/  generated/
 *     tokens.css            design tokens (app.css imports it)
 *     data/                 seed JSON the ingestion flow fetches
 *     design-language.html  the design language reference
 *
 * Two things need assembling rather than copying:
 *
 * 1. docs/design-language.html is authored as a FRAGMENT — it opens with
 *    <title> and <style> and has no <!doctype>, <html>, <head> or <body>,
 *    because the Artifact host injects those at publish time. A static host
 *    does not, so it is wrapped here.
 *
 * 2. app/app.css imports ../design/tokens.css, which would escape the publish
 *    directory. tokens.css is copied to the site root and the import rewritten.
 *
 *   node scripts/build-site.mjs   →   site/
 */

import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'site');

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

/* ------------------------------------------------------------- the app --- */

await cp(join(root, 'app'), OUT, { recursive: true });

// tokens.css lives outside app/, so bring it in and fix the import path.
await cp(join(root, 'design', 'tokens.css'), join(OUT, 'tokens.css'));
const cssPath = join(OUT, 'app.css');
const css = await readFile(cssPath, 'utf8');
const rewritten = css.replace('@import url("../design/tokens.css");', '@import url("./tokens.css");');
if (rewritten === css) {
  console.error('✗ Could not rewrite the tokens.css import in app/app.css — check the path.');
  process.exit(1);
}
await writeFile(cssPath, rewritten, 'utf8');

// The ingestion flow fetches this at runtime.
await mkdir(join(OUT, 'data'), { recursive: true });
await cp(join(root, 'data', 'sample_parsed_po.json'), join(OUT, 'data', 'sample_parsed_po.json'));

/* --------------------------------------------- design language reference --- */

const fragment = await readFile(join(root, 'docs', 'design-language.html'), 'utf8');

const marker = '</style>';
const idx = fragment.indexOf(marker);
if (idx === -1) {
  console.error('✗ Expected a <style> block in docs/design-language.html.');
  process.exit(1);
}
if (fragment.indexOf(marker, idx + 1) !== -1) {
  console.error('✗ More than one </style> found — the head/body split would be wrong.');
  process.exit(1);
}

const head = fragment.slice(0, idx + marker.length);
const body = fragment.slice(idx + marker.length);

/* The favicon is the Life Rail itself — a part-spent countdown. Inlined as a
   data URI so the browser's automatic /favicon.ico request costs no round trip. */
const FAVICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<rect width="32" height="32" rx="7" fill="#14161C"/>' +
  '<rect x="13" y="5" width="6" height="22" rx="3" fill="#D0D4DD"/>' +
  '<rect x="13" y="5" width="6" height="15" rx="3" fill="#B4790B"/>' +
  '</svg>';
const faviconHref = `data:image/svg+xml,${encodeURIComponent(FAVICON)}`;

const THEME_CONTROL = `
<style>
  .dl-switch {
    position: fixed; top: 14px; right: 14px; z-index: 100;
    display: flex; gap: 2px; padding: 3px;
    background: var(--surface); border: 1px solid var(--hairline);
    border-radius: var(--r-pill); box-shadow: var(--shadow-2);
  }
  .dl-switch a, .dl-switch button {
    font: inherit; font-size: 11px; font-weight: 600; letter-spacing: .04em;
    text-transform: uppercase; color: var(--ink-3); text-decoration: none;
    background: none; border: 0; cursor: pointer;
    padding: 5px 10px; border-radius: var(--r-pill);
    transition: color var(--t-fast) var(--ease), background var(--t-fast) var(--ease);
  }
  .dl-switch a:hover, .dl-switch button:hover { color: var(--ink); }
  .dl-switch button[aria-pressed="true"] { background: var(--ink); color: var(--surface); }
  .dl-switch .sep { width: 1px; background: var(--hairline); margin: 4px 2px; }
  @media print { .dl-switch { display: none; } }
  @media (max-width: 900px) { .dl-switch { top: 8px; right: 8px; } }
</style>

<div class="dl-switch">
  <a href="./index.html" title="Back to the app">← App</a>
  <span class="sep"></span>
  <button type="button" data-theme-set="system" aria-pressed="true">Sys</button>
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

const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Dock — the design language for the Charliee PO operations console.">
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

await writeFile(join(OUT, 'design-language.html'), doc, 'utf8');

/* The app shell has no favicon link of its own — give it the same one. */
const appPath = join(OUT, 'index.html');
const app = await readFile(appPath, 'utf8');
await writeFile(
  appPath,
  app.replace('<link rel="stylesheet"', `<link rel="icon" href="${faviconHref}">\n<link rel="stylesheet"`),
  'utf8'
);

console.log('✓ site/ built — app at /, design language at /design-language.html');
