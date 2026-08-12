# PO Tracker Dashboard

Purchase-order operations console for **Charliee** / Logus Sales Corporation — an
Indian FMCG snacks brand supplying 8 marketplaces across 2 channels with ~233 SKUs.

POs arrive as PDFs and Excel files in eight different layouts. They are read by
an AI extraction step, mapped to internal SKUs by EAN, reviewed by a human, and
then tracked through appointment, invoicing, dispatch, GRN and payment.

This repository currently holds the **design language**. Application code is not
built yet.

---

## What's here

| Path | What it is |
|---|---|
| [`docs/design-language.md`](docs/design-language.md) | The written specification — the source of truth |
| [`docs/design-language.html`](docs/design-language.html) | The same system rendered live, with every component at production size |
| [`design/tokens.css`](design/tokens.css) | CSS custom properties, both themes, plus the Life Rail and severity glyphs |
| [`design/tokens.json`](design/tokens.json) | The same tokens for tooling, with measured contrast values and validation results |
| [`design/priority.ts`](design/priority.ts) | The priority model — urgency, importance, overrides, sorting, and money formatting |
| [`scripts/build-site.mjs`](scripts/build-site.mjs) | Wraps the reference page into a deployable document |
| [`netlify.toml`](netlify.toml) | Netlify build config |

---

## Preview it

```bash
npm run serve      # builds, then serves on http://localhost:4321
npm run build      # just build → site/index.html
```

No dependencies are needed for either — both are plain Node.

### Why there is a build step

`docs/design-language.html` is authored as a **fragment**: it opens with
`<title>` and `<style>` and has no `<!doctype>`, `<html>`, `<head>` or `<body>`,
because the Artifact host injects those at publish time. A static host does not
— served raw it would have no charset (the `₹` and `—` glyphs mangle) and no
viewport meta (it would not be responsive on a phone).

`scripts/build-site.mjs` wraps the fragment into a complete document and adds a
theme control, so light and dark can both be checked from the page itself. One
source of truth: edit the fragment, re-run the build.

## Deploy to Netlify

The output is a **single self-contained HTML file** — no CDN scripts, no
webfonts, no remote images, no API calls. It works on any static host.

**Drag and drop** — fastest, no account setup:
run `npm run build`, then drag the `site/` folder onto
[app.netlify.com/drop](https://app.netlify.com/drop).

**From the CLI:**

```bash
npm run build
npx netlify-cli deploy --dir=site --prod
```

**Connected to this repo** — Netlify reads [`netlify.toml`](netlify.toml) and
needs no manual configuration. Build command `node scripts/build-site.mjs`,
publish directory `site`.

`site/` is gitignored: it is build output, so Netlify regenerates it on
each deploy.

## The short version

**A purchase order is a countdown, not a record.** Every PO is dying: if it is
not appointed, invoiced, delivered and receipted before its expiry date, it
becomes an unserviced penalty. The interface is a clock with a list attached.

Three rules carry the rest:

1. **The canvas is monochrome.** Three semantic hues (breach / act now / on
   track) plus one indigo accent. Marketplaces and channels get no colour at all.
2. **Urgency and importance never share a channel.** Urgency rides colour and
   the countdown rail; importance rides type size and weight.
3. **Colour never carries meaning alone.** Every severity mark ships with a
   glyph and a word — red and green measure a deuteranopic separation of ΔE 5.0,
   so hue alone is not a channel.

## Start here

Build [`design/priority.ts`](design/priority.ts) first. Every other decision in
the design language exists to render its output — the three hues, the type
weights, the sort order, the shape of a row. It typechecks under `--strict` and
is verified against the seed POs.

```bash
npx tsc --noEmit --strict --target ES2022 --lib ES2022,DOM design/priority.ts
```

## Seed data

The build brief ships four seed files that bootstrap the database directly:
`seed_sku_master.csv` (233 SKUs), `seed_format_code_map.csv` (40 mappings incl.
Swiggy), `seed_rate_card.csv` (57 per-format rates), and `sample_parsed_po.json`
(an example extraction).

Two known data-quality issues are designed for explicitly, not worked around:

- **11 duplicate barcodes across 22 SKU rows.** Nine are a ₹10 pack sharing a
  barcode with its 140/150 g sibling (a real packaging fact — mark the PO SKU
  per format); two are legacy `***` duplicate records (a data error — retire
  them).
- **Swiggy Instamart prints no EAN.** It maps by `(format + item code)` via
  `format_code_map`, and one seeded row still needs its pack size confirmed.
