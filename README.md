# PO Tracker Dashboard

Purchase-order tracking and management for **Charliee** / Logus Sales Corporation
— an Indian FMCG snacks brand supplying Quick Commerce, Modern Trade, Government
Supply, General Trade and HoReCa across ~233 SKUs.

A PO is uploaded, read, verified, appointed, invoiced, dispatched, delivered,
receipted and paid — and the board follows it the whole way.

---

## What's here

A working PO tracking and management platform, seeded with 30 POs across five
business formats.

| Section | What it does |
|---|---|
| **Dashboard** | 18 clickable KPIs, POs by format/platform/status, PO value by month, payment and GRN breakdowns, fill-rate and on-time dials, and the alert queue. Every tile opens the matching filtered list |
| **Purchase orders** | Search, filter drawer, sort, export. Table on desktop, cards on mobile |
| **PO detail** | PO / execution / GRN / payment panels, line items, activity timeline, remarks |
| **Appointments** | Today, upcoming, missed, and POs expiring without a dock slot |
| **Deliveries** | In transit, delivered, on-time performance |
| **GRN** | Awaiting receipt, and quantity reconciliation with acceptance % |
| **Reports** | 14 reports, all sharing one filter engine, all exportable |
| **Brands & platforms** | Add, edit, archive formats, platforms, brands, distributors, locations, warehouses, transporters, logistics partners, people and payment terms |
| **Catalogue / Data health** | SKU master, rate card, code map; duplicate-barcode resolution |

### Formats and platforms are data, not code

Quick Commerce, Modern Trade, Government Supply, General Trade and HoReCa ship
as seed rows. A new platform next month is a row someone adds in **Brands &
platforms** — no deploy. Records are **archived, never deleted** once a PO
references them, so a PO raised last year still resolves the platform it came
from.

### Status is derived, never typed

A PO's status follows the evidence: record a dispatch and it becomes
*Dispatched*; record a GRN and it becomes *Delivered*; pay it in full and it
*Closes*. Past expiry without a GRN it becomes *Delayed*. Only **Cancelled**
and **On Hold** are set by hand, because nothing else can infer them. The board
can never disagree with the paperwork.

### One filter engine

The same filters, date presets and drawer serve the PO list and every report —
nine quick date ranges (today, yesterday, tomorrow, this/last week, this/last
month, next 7 days, overdue) applied to any of eight date fields, combined with
format, platform, brand, distributor, location, warehouse, status, payment
status, GRN status, delivery status, transporter, logistics partner, assigned
person, salesperson, value range, quantity and SKU. Export always mirrors what
is on screen.

| Path | What it is |
|---|---|
| [`app/lib/org.js`](app/lib/org.js) | Organisation masters and their shapes |
| [`app/lib/model.js`](app/lib/model.js) | Lifecycle, statuses, reconciliation, payments, priority |
| [`app/lib/filters.js`](app/lib/filters.js) | The filter engine and drawer |
| [`app/lib/charts.js`](app/lib/charts.js) | Chart primitives |
| [`app/views/`](app/views) | One module per section |
| [`data/`](data) | Seed CSVs — 233 SKUs, 57 rates, 40 mappings |
| [`docs/design-language.md`](docs/design-language.md) | The design specification |
| [`design/tokens.css`](design/tokens.css) | Design tokens, both themes |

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

The output is a plain static bundle — no CDN scripts, no webfonts, no remote
images, no backend. It works on any static host.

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
