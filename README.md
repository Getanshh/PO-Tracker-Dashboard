# PO Tracker Dashboard

Purchase-order tracking and management for **Charliee** / Logus Sales Corporation
— an Indian FMCG snacks brand supplying Quick Commerce, Modern Trade, Government
Supply, General Trade and HoReCa across ~233 SKUs.

A PO is received, verified against nine check points, proforma-invoiced, made
ready, tax-invoiced, dispatched, appointed, delivered, receipted and paid — and
the board follows it the whole way.

---

## The process it implements

Two documents define how a sales order actually runs here, and the app is a
transcription of both rather than a generic PO tracker.

**`Sales_Order_Processing_Flow.pdf`** — the eleven-stage order flow:

| # | Stage | What the app does with it |
|---|---|---|
| 1 | PO received | Receipt timestamp and channel (email / WhatsApp), which start the response clock |
| 2 | PO verification | Nine check points read one by one; a flag routes the PO back to the buyer and the correction loop stays open until the reissued PO arrives |
| 3 | Proforma invoice | PI number, date, amount, signature count |
| 4 | Delivery challan / pending quantity | Ready and pending quantity per line, and the pending SKU list |
| 5 | Tax invoice + e-way bill | Invoice quantity per line; the e-way bill follows invoice confirmation |
| 6 | Material dispatch | Transporter, LR number, LR date, number of packages, vehicle, driver, licence |
| 7 | Appointment | Taken **after** dispatch, in the customer's format, and checked against PO validity |
| 8 | Validity & appointment update | The extension request, the new expiry and the new slot — recorded as one update, with history |
| 9 | GRN | PO qty → invoice qty → received → accepted → rejected → remarks |
| 10 | Payment advice | Matched against the PO and the invoice |
| 11 | Order closed | Payment in full closes it |

Stage order matters and the app follows the document, not convention: the
proforma invoice and the delivery challan come **before** the tax invoice, and
the appointment is taken **after** the material has left.

**`Dispatch_Working.xlsx`** — the dispatch department's nineteen workings, which
became the [Dispatch desk](app/views/dispatch.js). Everything on that sheet is
live: the 5-minute validation and 20-minute PI targets, General Trade going
straight to PI while Modern Trade reads the full sheet, advance payment for
parties outside Gujarat and Maharashtra, vehicle quotation → negotiation →
confirmation, FG segregation with its two signatures, the label print sequence,
the delivery-challan number coming back from sales (and the direct-invoice
distributors who never get one), QC vehicle inspection, the customer release
order for loading, PI scan → tax invoice → e-way bill, documents to the driver,
the LR request, and the customer's written delivery confirmation.

### The process lives in one file

[`app/lib/workflow.js`](app/lib/workflow.js) is the only transcription of those
two documents — the stages, the nine check points, the nineteen workings, the
two SLAs, the label sequence. The stepper, the detail panels, the dispatch desk,
the reports and the blocker messages all read from it. Nothing else restates a
stage, so the app cannot drift from the paperwork one screen at a time.

---

## What's here

A working PO tracking and management platform, seeded with 37 POs across five
business formats, exercising every state in the flow — including one PO out for
correction, one whose appointment outlives its PO, one waiting on an advance,
and one that missed the 5-minute clock.

| Section | What it does |
|---|---|
| **Dashboard** | 24 clickable KPIs, where the open POs sit across the eleven stages, POs by format/platform/status, PO value by month, payment and GRN breakdowns, fill-rate and on-time dials, and the alert queue. Every tile opens the matching filtered list |
| **Dispatch desk** | The nineteen workings as ten live queues — validate, chase a correction, raise the PI, collect the advance, segregate, finalise a vehicle, invoice, appoint, extend validity, confirm delivery. Plus the loading order, the response-time meters and the label sequence |
| **Purchase orders** | Search, filter drawer, sort (including release order), export. Table on desktop, cards on mobile |
| **PO detail** | The eleven-stage rail, verification sheet, correction rounds, PI, readiness with the pending SKU list, freight quotations, dispatch, validity-extension history, GRN, payment, and the nineteen-point working sheet |
| **Appointments** | Today, upcoming, missed, slots that fall past PO expiry, and POs dispatched without one |
| **Deliveries** | In transit with LR and box count, delivered, on-time performance |
| **GRN** | Awaiting receipt, and reconciliation across PO → invoice → received → accepted → rejected |
| **Reports** | 22 reports, all sharing one filter engine, all exportable |
| **Brands & platforms** | Add, edit, archive formats, platforms, brands, distributors, locations, warehouses, transporters, logistics partners, people, vehicle categories and payment terms — including the flags the process rules read |
| **Catalogue / Data health** | SKU master, rate card, code map; duplicate-barcode resolution |

### Formats and platforms are data, not code

Quick Commerce, Modern Trade, Government Supply, General Trade and HoReCa ship
as seed rows. A new platform next month is a row someone adds in **Brands &
platforms** — no deploy. Records are **archived, never deleted** once a PO
references them, so a PO raised last year still resolves the platform it came
from.

### Status is derived, never typed

A PO's status follows the evidence: raise a PI and it becomes *PI raised*;
record readiness and it becomes *Ready*; record a dispatch and it becomes
*Dispatched*; pay it in full and it *Closes*. Flag a check point and it becomes
*Awaiting correction* — because the PO is with the buyer, not with us. Past
expiry without a GRN it becomes *Delayed*. Only **Cancelled** and **On Hold**
are set by hand, because nothing else can infer them. The board can never
disagree with the paperwork.

### The app refuses rather than guesses

Every gate the documents impose is enforced, and every refusal names the rule
behind it: no PI before verification, no tax invoice before the advance lands
where the state is not exempt, no dispatch without an e-way bill or a finalised
vehicle, no GRN before the customer has confirmed delivery, and no appointment
past PO expiry without an extension. A blocked action is disabled and says why —
the button never claims to be available.

### The business rules are records, not code

Nothing branches on a name. Whether a state needs an advance is
`advanceExempt` on the location; whether a distributor raises a delivery challan
is `directInvoice` on the distributor; the loading order is `releasePriority` on
the platform; whether a transporter needs an LR chased in the group is
`lrOnRequest` on the transporter. All of them are edited under **Brands &
platforms**, and changing one is a row edit, not a deploy.

### One filter engine

The same filters, date presets and drawer serve the PO list and every report —
nine quick date ranges (today, yesterday, tomorrow, this/last week, this/last
month, next 7 days, overdue) applied to any of thirteen date fields — including
PI date, challan date and LR date — combined with format, platform, brand,
distributor, location, warehouse, status, payment status, GRN status, delivery
status, verification state, PI state, readiness, advance payment, vehicle,
e-way bill, PO validity, response SLA, transporter, logistics partner, assigned
person, salesperson, value range, quantity and SKU. Export always mirrors what
is on screen — all 72 columns of it.

| Path | What it is |
|---|---|
| [`app/lib/workflow.js`](app/lib/workflow.js) | The two process documents, transcribed once |
| [`app/lib/org.js`](app/lib/org.js) | Organisation masters and their shapes |
| [`app/lib/model.js`](app/lib/model.js) | Statuses, readiness, blockers, reconciliation, payments, priority |
| [`app/lib/filters.js`](app/lib/filters.js) | The filter engine and drawer |
| [`app/lib/charts.js`](app/lib/charts.js) | Chart primitives |
| [`app/views/dispatch.js`](app/views/dispatch.js) | The dispatch sheet as live queues |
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
not verified, invoiced, dispatched, appointed and receipted before its expiry
date, it becomes an unserviced penalty. The interface is a clock with a list
attached.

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
