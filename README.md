# PO Tracker Dashboard

Purchase-order operations console for **Charliee** / Logus Sales Corporation — an
Indian FMCG snacks brand supplying 8 marketplaces across 2 channels with ~233 SKUs.

POs arrive as PDFs and Excel files in eight different layouts. They are read by
an AI extraction step, mapped to internal SKUs by EAN, reviewed by a human, and
then tracked through appointment, invoicing, dispatch, GRN and payment.

---

## What's here

**The app** — a working console, seeded with 18 POs across all eight formats.

| Screen | What it does |
|---|---|
| **Dashboard** | KPI tiles with a Quick Commerce / Modern Trade split, flow metrics (avg PO→invoice, invoice→GRN, payment ageing), the four business alerts, and a triage matrix (urgency × importance, area ∝ value) |
| **Purchase orders** | Priority-sorted list; filter by band, channel, format, stage and expiry range; sort; search; export CSV. Open any PO for its lifecycle, line items, fill rate, remarks and activity |
| **Upload PO** | Drop a file → map lines by EAN → review sheet with provisional marking → commit |
| **Data health** | Resolve duplicate barcodes, chase unresolved lines, review flagged mappings |
| **Masters** | Browse and search the SKU master, rate card and format code map |

The team records progress by clicking a lifecycle stage — appointment, invoice,
dispatch, GRN, payment. Recording a GRN captures accepted quantities per line,
which is what produces the fill rate; drop below 90% and the PO flips to
**Act now** on its own. A stage the PO moved past without a recorded date shows
as *Not recorded* rather than claiming to be done.

State persists in `localStorage`. **Reset demo data** restores the seeded board;
**Clear board & go live** empties it but keeps masters and barcode decisions.

### Resolving a shared barcode once, not every time

11 EANs in the master are claimed by two SKUs each, so `EAN → SKU` is ambiguous
and the extractor refuses to guess. Picking the right SKU in **Data health**
records a standing decision, and that barcode stops blocking every future PO.
Nine are a ₹10 pack sharing a barcode with its 140/150 g sibling (a real
packaging fact); two are legacy `***` records (a data error).

| Path | What it is |
|---|---|
| [`app/`](app) | The application — `main.js`, `lib/model.js`, `lib/store.js`, `lib/views.js` |
| [`data/`](data) | Seed CSVs — 233 SKUs, 57 rates, 40 mappings. The source of truth |
| [`docs/design-language.md`](docs/design-language.md) | The written design specification |
| [`docs/design-language.html`](docs/design-language.html) | The same system rendered live, every component at production size |
| [`design/tokens.css`](design/tokens.css) | CSS custom properties, both themes, the Life Rail and severity glyphs |
| [`design/tokens.json`](design/tokens.json) | The same tokens for tooling, with measured contrast values |
| [`design/priority.ts`](design/priority.ts) | The priority model, typed and documented (`app/lib/model.js` is its runtime twin) |
| [`scripts/build-data.mjs`](scripts/build-data.mjs) | Compiles the seed CSVs into a JS module |
| [`scripts/build-site.mjs`](scripts/build-site.mjs) | Assembles `site/` |
| [`netlify.toml`](netlify.toml) | Netlify build config |

---

## Preview it

```bash
npm run serve      # builds, then serves on http://localhost:4321
npm run build      # just build → site/index.html
```

No dependencies are needed for either — both are plain Node.

The build does two things worth knowing about:

1. **Compiles the seed CSVs** into `app/generated/seed.js`. Editing 233 SKUs by
   hand in JS invites transcription errors — edit `data/*.csv` instead. Duplicate
   barcodes are *detected* at build time, not hardcoded.
2. **Wraps the design language fragment.** `docs/design-language.html` opens with
   `<title>` and `<style>` and has no `<!doctype>`, `<html>`, `<head>` or `<body>`,
   because the Artifact host injects those at publish time. A static host does not —
   served raw it would have no charset (the `₹` and `—` glyphs mangle) and no
   viewport meta.

## Connecting a model

Extraction is **not wired up yet**. Everything downstream of it is real — mapping
by EAN, the duplicate-barcode refusal, validation, the review sheet, the commit.

One function stands in for the AI read: `extract()` in
[`app/main.js`](app/main.js). Replace it with a call that returns the same shape
(see [`data/sample_parsed_po.json`](data/sample_parsed_po.json)) and nothing else
on that screen changes.

That call **must not run in the browser** — a static page cannot hold an API key
without publishing it to anyone who opens devtools. It belongs in a
`netlify/functions/` handler, which `netlify.toml` is already set up for.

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
