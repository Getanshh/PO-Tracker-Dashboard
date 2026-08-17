# Dock — design language for the Charliee PO Console

**Client:** Charliee brand / Logus Sales Corporation
**Scope:** 8 marketplaces, 2 channels, 233 SKUs
**Companion files:** [`design/tokens.css`](../design/tokens.css) · [`design/tokens.json`](../design/tokens.json) · [`design/priority.ts`](../design/priority.ts)
**Visual reference:** [`docs/design-language.html`](./design-language.html) — every component below rendered live

---

## The thesis

> A purchase order is a countdown, not a record.

Every PO on this system is dying. It arrives with an expiry date, and if it is
not appointed, invoiced, delivered and receipted before that date, it becomes
worthless — a live order turns into an unserviced penalty. So the interface is
not a filing cabinet. It is a clock with a list attached.

Five decisions follow from that, and everything else in this document falls out
of them. Where a rule here conflicts with a taste preference later, the rule wins.

### P1 · The canvas is monochrome. Colour is a signal, and signals are rare.

Graphite on white carries 95% of the interface. Three semantic hues exist —
breach, act now, on track — plus one indigo accent for things you can click. A
format badge does not get a colour. A channel does not get a colour. If a colour
is not telling you to *do* something, it is noise, and it steals urgency from
the colours that are.

### P2 · Urgency and importance are two different channels, and must never share one.

- **Urgency is time.** It rides colour and the countdown rail.
- **Importance is money.** It rides type size and weight.

A ₹94K PO is physically larger on screen than an ₹8K PO. A PO expiring tomorrow
is red. A large PO expiring tomorrow is large *and* red — and reads instantly as
the thing to do first, without a legend.

### P3 · Colour never carries meaning alone.

Every severity mark ships with a glyph and a word. This is not decoration: red
and green measure a deuteranopic separation of **ΔE 5.0** against a target of 8.
For roughly 1 in 12 men they are the same colour. The square, triangle and ring
are the load-bearing channel; hue is a fast path for everyone else.

### P4 · Machine-entered data looks provisional until a human commits it.

The AI reads the PO; it does not get to be believed silently. Extracted values
wear an indigo dashed underline until someone confirms them, at which point the
marking disappears for good.

### P5 · Numbers are the interface. Everything else is scaffolding.

Every identifier is set in mono. Every quantity column is tabular. Every rupee
figure uses Indian grouping. Chrome recedes; figures do not.

---

## 1. The priority model

Every PO resolves to one of four bands, and that band determines its colour, its
glyph, its position in the list, and whether it reaches the leadership view at
all. **Nothing in the interface is sorted by date received.**

Implemented in [`design/priority.ts`](../design/priority.ts).

### 1.1 Urgency — from the clock, plus gates

| Condition | Base | Reasoning |
|---|---:|---|
| Expired, no GRN recorded | 100 | Dead order. Revenue already lost. |
| Expires today | 96 | Dispatch cut-off has almost certainly passed. |
| 1–2 days remaining | 88 | Appointment must already exist or it will not land. |
| 3–5 days remaining | 65 | Actionable window. Invoice and book the dock. |
| 6–10 days remaining | 40 | Planning horizon. |
| > 10 days remaining | 20 | Background. |

Additive gates, capped at 100:

- **+15** no appointment booked and ≤ 5 days left
- **+20** any `UNRESOLVED` line blocking invoicing
- **+10** dispatched but no GRN
- **+10** payment ageing > 45 days

### 1.2 Importance — continuous, not banded

```
importance = min(100, 100 × value / 150000 × channelWeight)

Quick Commerce  1.15      Modern Trade  1.00
```

Value saturates at ₹1.5L — above that a PO is simply "as important as it gets".

An earlier draft scored importance in three tiers and it was wrong twice over:
it discarded the difference between a ₹26K and a ₹99K PO, and on the triage
matrix it stacked every PO onto three horizontal lines so marks collided. Tiers
survive **only** to pick the type treatment, where steps must be discrete:

| Tier | PO value | Type treatment |
|---|---|---|
| **A** — Major | ≥ ₹1.00L | 17px / 700 |
| **B** — Standard | ₹25K – ₹99.9K | 15px / 600 |
| **C** — Minor | < ₹25K | 13.5px / 400, secondary ink |

### 1.3 Overrides beat the score

Some conditions are categorical failures and must not be averaged away. An
expired unserviced PO is a breach whether it was worth ₹8K or ₹8L; scoring it
would let a small one slip into amber, which is the exact failure this product
exists to prevent. **Overrides are evaluated first.**

```
if (status ∈ terminalSet)        → settled   ▬
if (pastExpiry && !grnDate)      → breach    ■   // unserviced
if (hasUnresolvedLine)           → act       ▲   // cannot invoice
if (paymentAgeingDays > 45)      → act       ▲
if (fillRate < 0.90 && !closed)  → act       ▲

// otherwise, score it
priority = 0.65 × urgency + 0.35 × importance
priority ≥ 70  → act    ▲
otherwise      → track  ○

// sort: band rank first, then score descending
```

Sorting by band rank before score means an override always outranks a raw score.
Worked example from the seed data: `ZEP-KKT-88214` scores **77.5** and
`BLK/2026/08/4471` scores **78.9**, yet the Zepto PO sorts first because it is
expired and unserviced.

Every override carries its **reason** into the chip label — "Act now · 59d
ageing" rather than a bare "Act now" — so the row explains itself without a click.

### 1.4 The four bands

| Band | Glyph | Treatment | Meaning |
|---|---|---|---|
| **Breach** | ■ square | Washed row | Expired unserviced, or blocked beyond recovery |
| **Act now** | ▲ triangle | Washed chip, row stays white | Needs action today |
| **On track** | ○ ring | Glyph + text, no fill | Healthy |
| **Settled** | ▬ bar | Glyph + text, muted | Paid or closed; drops out of triage |

Read them in greyscale, or through a red–green filter: square, triangle, ring
and bar still separate cleanly. **That is the test any new state must pass
before it is allowed a hue.**

### 1.5 The Life Rail

The signature element, and the one piece of geometry unique to this product.
Every PO row carries a 3px vertical rail. The **track** is the PO's whole life;
the **fill** is how much of that life has been spent; hue is the band.

```
consumed = (today − po_date) / (po_expiry − po_date)     // clamp 0…1

// IRA42137152 · BigBasket · 05 Aug → 20 Aug · today 12 Aug
// 7 of 15 days spent → rail 47% full, 8 days left, band "track"
```

A nearly-full rail means nearly out of time, whatever the colour. This is why
the rail earns its place over a plain severity stripe: it encodes the *rate* of
the problem, not just its current state.

### 1.6 Triage matrix

Urgency on x, importance on y, one mark per open PO, area proportional to value.
The only chart on the default dashboard. Quadrant lines sit at the model's
thresholds, not at the midpoint of today's data — urgency 65 (the actionable
window) and importance 30 (≈ ₹45K, where a miss becomes material).

Quadrants: **Chase now** · **Protect** · **Clear fast** · **Routine**.

Marks reuse the same three glyphs as every chip. Hover gives the numbers; a
table view carries the same data one click away.

---

## 2. Colour

### 2.1 Neutrals

Cool bias toward the indigo accent, so the whole surface reads as one
temperature. A pure neutral grey next to an indigo accent looks accidental.

| Role | Light | Dark |
|---|---|---|
| `--canvas` | `#F4F5F7` | `#0B0C10` |
| `--surface` | `#FFFFFF` | `#15171E` |
| `--surface-sunken` | `#EDEFF3` | `#101218` |
| `--surface-raised` | `#FFFFFF` | `#1C1F28` |
| `--hairline` | `#E3E5EB` | `#262A34` |
| `--hairline-2` | `#D0D4DD` | `#333847` |
| `--ink` | `#14161C` · 18.08:1 | `#F2F3F6` · 16.13:1 |
| `--ink-2` | `#565B6B` · 6.76:1 | `#A5AAB9` · 7.71:1 |
| `--ink-3` | `#868C9C` · 3.36:1 | `#737989` · 4.11:1 |

### 2.2 Accent — stamp-pad indigo

Indian trade paperwork is covered in blue rubber-stamp ink and blue ballpoint.
The accent borrows that: a deep, slightly violet ink rather than a bright SaaS
blue. **Two jobs only** — *this is interactive*, and *this was entered by the
machine and not yet confirmed*. Never a status, never a chart series, never
emphasis.

| Role | Light | Dark |
|---|---|---|
| `--accent` | `#2438B8` · 9.00:1 | `#8A97F5` · 6.67:1 |
| `--accent-wash` | `#EDEFFB` | `#1A1E38` |

### 2.3 Severity — three hues, two steps each

Each hue carries a **mark** step (rails, glyphs, meter fills, chart marks — must
clear 3:1) and an **ink** step (text on the wash — must clear 4.5:1 at 12px).
Never use a mark step as text.

| Role | Light mark | Light ink | Dark (both) |
|---|---|---|---|
| Breach ■ | `#C7302F` · 5.40:1 | `#C7302F` · 4.70:1 on wash | `#F4645C` · 5.82:1 |
| Act now ▲ | `#B4790B` · 3.70:1 | `#8E5C06` · 5.17:1 on wash | `#E0A32A` · 8.05:1 |
| On track ○ | `#1F8B52` · 4.31:1 | `#1B7A48` · 5.35:1 | `#35B269` · 6.58:1 |

In dark mode the split collapses — the light-on-dark steps already clear 4.5:1 —
so ink equals mark.

#### What was measured and rejected

Both of these were built and thrown away. Recording them so they are not
re-proposed:

1. **A four-step ramp** (red → orange → amber → green). Orange↔amber measured
   deutan **ΔE 3.1** and normal-vision **ΔE 9.8**, below the 15 floor at which
   two colours are reliably distinguishable at all. Two of the four steps were
   doing no work. Collapsing to three raised the worst adjacent pair to **ΔE 15.8**
   (light) / **16.4** (dark).

2. **Darkening the amber mark** to `#966107` so it could double as text. It
   cleared 4.5:1, but dropped its separation from red to **ΔE 13.5** — back below
   the floor. Amber must stay light to stay distinct from red, so text gets its
   own step instead.

#### The measured limit

Red against green measures deutan **ΔE 5.0** against a target of 8. No red/green
status pair clears this — the validated reference palette measures **4.1** on the
same pair. It is a property of human vision, not of these hexes. That is exactly
why **P3** exists.

### 2.4 The escalation ladder

Each rung costs more attention than the last. Only the top rung fills a row.

| Rung | Treatment | Used by |
|---|---|---|
| 1 | Ink only — no colour | All routine rows, all metadata, format and channel labels |
| 2 | Coloured glyph + label, transparent background | **On track**, **Settled** |
| 3 | Tinted chip with hairline border, row stays white | **Act now** |
| 4 | Entire row takes the wash and border | **Breach** only |

If more than roughly a fifth of visible rows are on rung 4, the interface has
stopped communicating. That is a signal to the business, not a reason to soften
the colour.

---

## 3. Typography

**One family for humans, one for machines.**

### 3.1 Human sans

System stack — SF Pro on Apple platforms, Segoe UI on Windows, Roboto on
Android. A deliberate choice, not a fallback: the brief asks for an Apple feel,
and SF Pro *is* that feel — optically sized, real tabular figures, zero load
cost. A webfont would be slower and less native on every platform that matters.

### 3.2 Machine mono

PO numbers, EANs, internal codes, vendor codes, format article codes, UTR
references, e-way bill numbers, LR dockets, vehicle numbers, HSN codes, GRN
numbers, tax invoice numbers.

These are read digit-by-digit and compared against a document on someone else's
screen. Mono makes `8906005670069` and `8906005670096` visibly different shapes;
proportional type hides that.

> **The rule:** if a value would be typed into a search box to find one exact
> record, it is mono. If it would be read as a sentence, it is sans. SKU
> descriptions like `SEV PURI 170 g` are sans — they are read, not matched.

### 3.3 Scale

| Step | Size / leading | Tracking | Weight |
|---|---|---|---|
| Display | 40 / 44 | −0.030em | 600 |
| Title 1 | 28 / 34 | −0.022em | 600 |
| Title 2 | 22 / 28 | −0.018em | 600 |
| Title 3 | 17 / 24 | −0.012em | 600 |
| Body | 15 / 23 | −0.004em | 400 |
| Callout | 14 / 21 | — | 400 |
| Footnote | 13 / 18 | — | 400 |
| Caption | 12 / 16 | — | 400 |
| Micro | 11 / 14 | +0.090em, uppercase | 600 |

### 3.4 Figures

- **Columns get `tabular-nums`** — table cells, axis ticks, quantities.
- **Large standalone figures do not.** At 27px+, tabular figures give `121` the
  width of `000` and it reads loose. KPI values and hero numbers use proportional.

### 3.5 Currency — Indian grouping, always

| Context | Format | Example |
|---|---|---|
| KPI tile, hero figure | Compact | `₹4.28L` · `₹1.20Cr` · `₹93.6K` |
| PO row value | Compact | `₹80.7K` |
| Line item, invoice, table cell | Full, 2 dp | `₹80,730.00` |
| Rate | Full, 2 dp | `₹42.25` |
| Quantity | Integer, grouped, unit suffixed | `1,240 pcs` |

Never mix. A tile reading `₹4.28L` beside one reading `₹428,000` makes the
reader do arithmetic to compare two numbers of the same size.

---

## 4. Space & form

**Spacing** — 4pt base, eleven steps: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80.
Nothing between them. Lay siblings out with flex/grid `gap`, never per-element
margins.

**Density** — row padding `12px 16px`, card `16px`, panel `24px`, section rhythm
`80px`. A comfortable/compact toggle changes row padding only — never type size,
which would break the importance channel.

**Radius** — encodes scale: `6px` controls · `10px` cards and rows · `14px`
panels and sheets · `999px` chips, meters, the Life Rail.

**Elevation** — four levels, and the first is *no shadow at all*. Most surfaces
are separated by a hairline. Every shadow includes a `.5px` spread ring so edges
stay crisp on dark grounds.

**Motion** — one curve, `cubic-bezier(.32,.72,0,1)`. Three durations: **120ms**
state change under the cursor, **180ms** entering/leaving, **260ms** sheets and
drawers. Motion is for orientation, never delight. Nothing pulses, nothing
bounces, nothing animates on a dashboard left open all day. All of it collapses
to 1ms under `prefers-reduced-motion`.

---

## 5. Components

| Component | Notes |
|---|---|
| **Life Rail** | Signature. 3px, `--consumed` height, hue by band. |
| **Band chip** | Glyph + word + optional reason. Never hue alone. |
| **PO row** | Rail · identifier · channel · value at tier weight · band chip. Nothing else. |
| **KPI tile** | Label · value (proportional, compact) · QC/MT split · optional delta. Breach wash only when the tile's own value is the alarm. |
| **Fill-rate meter** | Tick at the 90% penalty threshold so the reader never compares against a remembered number. |
| **Stage rail** | The eleven stages of the order flow: Received → Verified → PI → Challan → Invoice → Dispatch → Appointment → Delivered → GRN → Advice → Closed. Each segment opens the sheet that records it. Conditional stages — Correction, Validity extension — appear only once triggered, so the rail is never padded with steps that will not happen. |
| **Check point sheet** | The nine verification points as OK / Flag pairs. A flag is not a soft warning: it routes the PO back to the buyer. |
| **Working sheet** | The dispatch department's nineteen workings, each with its own check points, ticked in place. Progress is a meter, not a badge — the number that matters is what is left. |
| **Sequence list** | A numbered order the business fixed and the interface must not reorder: label print sequence, vehicle release order. Rank rides the numeral, never colour. |
| **Blocker banner** | Names every outstanding condition in the flow's own words. The primary action disables and carries the reason in its tooltip — the button never lies about being available. |
| **Alert card** | Four fixed types, counts not feeds, ordered most-costly first. Not dismissible — they clear when the condition clears. |
| **Metadata pill** | Format, channel, region, DC, vendor code. **Never coloured, never a status.** |

Eight marketplaces and not one gets a brand colour. Giving Blinkit a yellow chip
and Zepto a purple one would put ten hues on screen and destroy the severity
system in a single stroke.

**Stage colour and PO band must always agree.** A stage that has blown its own
SLA takes amber; it goes red only when the PO itself is in breach. A row reading
"On track" beside a red stage is the interface contradicting itself.

---

## 6. The three surfaces

Three people, three questions, three surfaces. A role does not get a cut-down
version of someone else's screen.

| Surface | Role | The question | Time on screen |
|---|---|---|---|
| **Command** | Leadership | Is anything on fire, and what is it costing? | 90 seconds, once or twice a day |
| **Work** | Operations | What do I do next, and how do I record that I did it? | All day |
| **Governance** | Manager / Admin | Is the data trustworthy, and are the masters current? | Weekly, plus on every alert |

**Command** — money first, then exceptions, then the matrix. No PO table at all;
leadership follows an alert into Work. Fits one screen without scrolling,
because a dashboard that scrolls is one whose second half is never read.

**Work** — filter bar, priority-sorted list, detail sheet. Filters persist per
user: someone who owns quick commerce should not re-select it every morning.

**Governance** — every issue is a specific record with a specific fix, never a
percentage score. "94% data quality" tells nobody what to do on a Tuesday morning.

---

## 7. AI & trust

### 7.1 Three levels of certainty

| State | Treatment | Meaning |
|---|---|---|
| **Committed** | Plain ink, no marking | A human confirmed it, or it came from a master table |
| **Provisional** | Indigo wash, dashed underline | The model extracted it. Editable, not yet trusted |
| **Unresolved** | Red wash, dashed underline, **blocks commit** | The model would have to guess. It refused, correctly |

Markings vanish permanently on commit. A PO reviewed last week must not look
less certain than one typed by hand — otherwise the team learns to distrust the
automation and starts re-keying everything, which is the failure mode the
product exists to prevent.

### 7.2 The review sheet

Shown once per uploaded PO, before anything is written. Header fields on top,
mapped lines below, commit disabled while any line is unresolved. The uploaded
file sits alongside — nobody should open a second window to check a number.

- **Do** show the model's reasoning when it hesitates ("rate ₹39.00 matches
  101496") so the human decides in two seconds instead of twenty.
- **Don't** show a confidence percentage. "87% confident" is unactionable.
  Either the field is resolved or a person must choose.

### 7.3 A real collision from the seed data

Line 4 of `sample_parsed_po.json` carries EAN `8906005672759`, which maps to
**two** SKUs in the master: `101537` HING JEERA CHANA 10/- and `101496` HING
JEERA CHANA 150 g. The rate `₹39.00` suggests 101496 — but suggesting is not
knowing, and a wrong mapping silently corrupts the fill rate, the rate card and
the invoice. The model stops; a human picks.

This is one of **11 duplicate barcodes across 22 SKU rows** in the seed master,
confirmed by counting the file. They split into two root causes needing two
different fixes, and the interface must not blur them:

- **9 collisions** — a ₹10 pack sharing a barcode with its 140/150 g sibling.
  A real-world packaging fact. Mark which SKU is the PO SKU per format.
- **2 collisions** — legacy `***` duplicate records (`101062`/`101215`,
  `101093`/`101216`). A data error. Retire the duplicate.

---

## 8. States

| State | Rule |
|---|---|
| **Empty, first run** | Name the action, not the absence. "Upload a PO from any of the eight formats." |
| **Empty, filtered** | Say what *is* true and offer the nearest useful view. "Nothing in breach. 9 POs need action in the next 5 days." |
| **Working** | Name the file, the detected format, and the expected duration. Say the user can leave. |
| **Error** | What went wrong and what to do. "No issuer text matched the eight known formats. The file may be a scan, or a new marketplace." |

### Status vocabulary

Twelve statuses, one per stage of the documented flow plus the exceptions. The
set is closed: a new status requires a new stage in the business process, not a
new label for an existing one. Every one of them is **derived** — only Cancelled
and On Hold are typed by a human, because nothing else can infer them.

| Status | Evidence that sets it | Band behaviour |
|---|---|---|
| Pending | Upload + commit | Scored on expiry |
| Awaiting correction | A flagged check point, sent to the buyer | **Act now** — the PO is not ours to progress |
| Verified | All nine check points read, none flagged | Scored on expiry |
| PI raised | Proforma invoice no. + date | Scored on expiry; the 20-minute clock stops |
| Ready | Delivery challan, or any ready quantity | Part-ready shows its pending quantity |
| Invoiced | Tax invoice no. + date | Starts payment ageing clock |
| Dispatched | Dispatch date · LR, vehicle, packages | Scored on expiry |
| Delivered | Customer confirmation, or a GRN | Fill rate computes; expiry stops mattering |
| Closed | Finance · payment received in full | **Settled** — drops out of triage |
| Delayed | Computed · past expiry, not yet serviced | **Breach** |
| On Hold | Typed by a human | **Act now** |
| Cancelled | Typed by a human | **Settled** |

Three conditions are severe enough to override the score rather than feed it:

| Condition | Why it cannot be averaged |
|---|---|
| Appointment falls after PO expiry | The slot cannot be honoured on the PO as it stands. **Breach** until the validity is extended. |
| Advance payment outstanding | The order is contractually stopped, not merely slow. **Act now**. |
| Response SLA missed | 5 minutes to validate, 20 to raise the PI. A miss is a fact about the desk, not a forecast. |

---

## 9. Accessibility

Checks, not aspirations. A component that fails one is not shippable.

- **A1** No state is colour-only. Every severity mark carries a glyph and a
  word. Verified by viewing any screen in greyscale. No exceptions anywhere.
- **A2** Text clears 4.5:1, marks clear 3:1. Severity *text* never uses the mark
  steps — that is what the ink steps are for.
- **A3** Both themes are designed, neither derived. Dark is not an inversion.
- **A4** Every row is reachable and operable by keyboard. PO rows are real
  buttons. Focus is a 2px accent ring at 2px offset, never removed. Tab order
  follows priority order, which is also visual order.
- **A5** Charts ship a table. Tooltips are never the only route to a value.
- **A6** Motion is optional. Nothing conveys meaning through movement alone.

---

## 10. Implementation order

Each step is usable on its own and is the foundation of the next.

| Step | Ship | Unlocks |
|---|---|---|
| 1 | Tokens, type scale, Life Rail, band chips | Everything visual |
| 2 | Priority scorer + PO row + list with filters | **The Work surface — the team can stop using the spreadsheet** |
| 3 | Lifecycle stepper + stage sheets | Status updates, turnaround metrics |
| 4 | KPI tiles, alerts, triage matrix | The Command surface |
| 5 | Review sheet, provisional marking, unresolved blocking | AI ingestion can be switched on safely |
| 6 | Data health + masters admin | The Governance surface |

> **The one thing to get right first is the priority scorer.** Every other
> decision in this document — the three hues, the type weights, the sort order,
> the shape of the row — exists to render its output. Build it, unit-test it
> against the seed POs, and the interface follows.
