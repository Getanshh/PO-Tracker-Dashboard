/**
 * Domain model — priority, rates, money, fill rate.
 *
 * This is the JS runtime twin of design/priority.ts. The TS file is the
 * documented spec; this is what ships. Keep the two in step.
 */

import { SKU_BY_CODE, SKU_BY_EAN, RATE_BY_KEY, FORMAT_CODE_MAP } from '../generated/seed.js';

export const DAY = 86_400_000;

export const CHANNEL_BY_FORMAT = {
  Zepto: 'Quick Commerce',
  Blinkit: 'Quick Commerce',
  BigBasket: 'Quick Commerce',
  Flipkart: 'Quick Commerce',
  'Swiggy Instamart': 'Quick Commerce',
  DMart: 'Modern Trade',
  'Star Bazaar': 'Modern Trade',
  Reliance: 'Modern Trade',
};

export const FORMATS = Object.keys(CHANNEL_BY_FORMAT);

/** Ordered lifecycle. Index doubles as progress. */
export const STAGES = [
  'Received',
  'Confirmed',
  'Appointment booked',
  'Invoiced',
  'Dispatched',
  'Delivered / GRN',
  'Paid',
];

const TERMINAL = new Set(['Paid', 'Closed', 'Cancelled']);
export const BAND_RANK = { breach: 0, act: 1, track: 2, settled: 3 };
const CHANNEL_WEIGHT = { 'Quick Commerce': 1.15, 'Modern Trade': 1.0 };
const VALUE_SATURATION = 150_000;
export const FILL_RATE_FLOOR = 0.9;
export const AGEING_LIMIT_DAYS = 45;

export const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

export const daysBetween = (from, to) =>
  Math.round((startOfDay(to) - startOfDay(from)) / DAY);

export const parseDate = (s) => (s ? startOfDay(new Date(s + 'T00:00:00')) : null);
export const toISO = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export const fmtDate = (s) => {
  if (!s) return '—';
  const d = typeof s === 'string' ? parseDate(s) : s;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

/* ---------------------------------------------------------------- rates --- */

/** rate_override → rate_card[code|format] → sku_master.base_rate */
export function rateApplied(line, format) {
  if (line.rateOverride != null) return line.rateOverride;
  const carded = RATE_BY_KEY.get(line.code + '|' + format);
  if (carded != null) return carded;
  return SKU_BY_CODE.get(line.code)?.baseRate ?? 0;
}

export const lineValue = (line, format) =>
  Math.round(line.poQty * rateApplied(line, format) * 100) / 100;

export const poValue = (po) =>
  Math.round(
    po.lines.reduce((sum, l) => sum + (l.unresolved ? 0 : lineValue(l, po.format)), 0) * 100
  ) / 100;

/* ----------------------------------------------------------- quantities --- */

export const rejectedQty = (l) => Math.max(0, (l.receivedQty ?? 0) - (l.acceptedQty ?? 0));
export const shortQty = (l) => Math.max(0, l.poQty - (l.acceptedQty ?? 0));

export function fillRate(po) {
  if (!po.grnDate) return null;
  const totalPo = po.lines.reduce((s, l) => s + l.poQty, 0);
  if (totalPo <= 0) return null;
  const accepted = po.lines.reduce((s, l) => s + (l.acceptedQty ?? 0), 0);
  return accepted / totalPo;
}

export const paymentAgeingDays = (po, today = new Date()) => {
  if (!po.invoiceDate) return null;
  const end = po.paymentReceivedDate ? parseDate(po.paymentReceivedDate) : today;
  return daysBetween(parseDate(po.invoiceDate), end);
};

/** Turnaround: PO→Invoice and Invoice→GRN, in days. Null until both dates exist. */
export function turnaround(po) {
  const poToInvoice = po.invoiceDate ? daysBetween(parseDate(po.poDate), parseDate(po.invoiceDate)) : null;
  const invoiceToGrn =
    po.invoiceDate && po.grnDate
      ? daysBetween(parseDate(po.invoiceDate), parseDate(po.grnDate))
      : null;
  return { poToInvoice, invoiceToGrn };
}

/** Mean of the non-null values, rounded. Null when there is nothing to average. */
export function meanDays(values) {
  const xs = values.filter((v) => v != null);
  if (!xs.length) return null;
  return Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
}

/* ------------------------------------------------------------- priority --- */

export function urgencyScore(po, today = new Date()) {
  const daysLeft = daysBetween(today, parseDate(po.poExpiry));
  const serviced = Boolean(po.grnDate);

  let base;
  if (daysLeft < 0 && !serviced) base = 100;
  else if (daysLeft === 0) base = 96;
  else if (daysLeft <= 2) base = 88;
  else if (daysLeft <= 5) base = 65;
  else if (daysLeft <= 10) base = 40;
  else base = 20;

  if (!po.appointmentDate && daysLeft <= 5 && !serviced) base += 15;
  if (po.lines.some((l) => l.unresolved)) base += 20;
  if (!po.grnDate && po.status === 'Dispatched') base += 10;
  const ageing = paymentAgeingDays(po, today);
  if (ageing != null && !po.paymentReceivedDate && ageing > AGEING_LIMIT_DAYS) base += 10;

  return Math.min(100, base);
}

export function importanceScore(po) {
  const weight = CHANNEL_WEIGHT[CHANNEL_BY_FORMAT[po.format]] ?? 1;
  return Math.min(100, ((100 * poValue(po)) / VALUE_SATURATION) * weight);
}

export const valueTier = (v) => (v >= 100_000 ? 'A' : v >= 25_000 ? 'B' : 'C');

export function consumedFraction(po, today = new Date()) {
  const start = parseDate(po.poDate);
  const end = parseDate(po.poExpiry);
  const span = end - start;
  if (span <= 0) return 1;
  return Math.max(0, Math.min(1, (startOfDay(today) - start) / span));
}

/** Overrides are evaluated before the score — see design/priority.ts. */
export function computePriority(po, today = new Date()) {
  const urgency = urgencyScore(po, today);
  const importance = importanceScore(po);
  const score = 0.65 * urgency + 0.35 * importance;
  const daysLeft = daysBetween(today, parseDate(po.poExpiry));
  const value = poValue(po);
  const fr = fillRate(po);
  const ageing = paymentAgeingDays(po, today);

  const shell = {
    score,
    urgency,
    importance,
    daysLeft,
    value,
    fillRate: fr,
    ageing,
    consumed: consumedFraction(po, today),
    tier: valueTier(value),
  };

  if (TERMINAL.has(po.status)) return { ...shell, band: 'settled', reason: null };
  if (daysLeft < 0 && !po.grnDate)
    return { ...shell, band: 'breach', reason: `${Math.abs(daysLeft)}d over, no GRN` };
  if (po.lines.some((l) => l.unresolved))
    return { ...shell, band: 'act', reason: 'unresolved line' };
  if (ageing != null && !po.paymentReceivedDate && ageing > AGEING_LIMIT_DAYS)
    return { ...shell, band: 'act', reason: `${ageing}d ageing` };
  if (fr != null && fr < FILL_RATE_FLOOR)
    return { ...shell, band: 'act', reason: `${Math.round(fr * 100)}% fill` };

  return { ...shell, band: score >= 70 ? 'act' : 'track', reason: null };
}

export const byPriority = (a, b) =>
  BAND_RANK[a.p.band] - BAND_RANK[b.p.band] || b.p.score - a.p.score;

export const BAND_WORD = {
  breach: 'Breach',
  act: 'Act now',
  track: 'On track',
  settled: 'Settled',
};

export const GLYPH = {
  breach: 'gl-square',
  act: 'gl-triangle',
  track: 'gl-circle',
  settled: 'gl-bar',
};

export function bandLabel(p) {
  if (p.band === 'settled') return 'Settled';
  const word = BAND_WORD[p.band];
  if (p.reason) return `${word} · ${p.reason}`;
  return `${word} · ${p.daysLeft < 0 ? `${Math.abs(p.daysLeft)}d over` : `${p.daysLeft}d left`}`;
}

/* ---------------------------------------------------------------- money --- */

export function inrCompact(v) {
  if (v >= 10_000_000) return '₹' + (v / 10_000_000).toFixed(2) + 'Cr';
  if (v >= 100_000) return '₹' + (v / 100_000).toFixed(2) + 'L';
  if (v >= 1_000) return '₹' + (v / 1_000).toFixed(1) + 'K';
  return '₹' + Math.round(v);
}

export const inrFull = (v, dp = 2) =>
  '₹' +
  Number(v).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const qtyFmt = (n) => Number(n).toLocaleString('en-IN');

/* -------------------------------------------------------------- mapping --- */

/**
 * Map a PO line to an internal SKU.
 *   1. EAN → sku_master
 *   2. else (format + article code) → format_code_map
 *   3. else UNRESOLVED — never guess.
 * A shared barcode resolves to nothing: two candidates is not an answer.
 *
 * `resolutions` is the operator's standing decision for a shared barcode,
 * recorded once in Data health — {ean: internalCode}, optionally per format as
 * "ean|format". Once set, that barcode stops blocking every future PO, which is
 * the whole point of fixing it there rather than line by line.
 */
export function mapLine({ ean, articleCode, format }, resolutions = {}) {
  if (ean) {
    const key = String(ean);
    const hits = SKU_BY_EAN.get(key) ?? [];
    if (hits.length === 1) return { code: hits[0].code, via: 'ean' };
    if (hits.length > 1) {
      const decided = resolutions[`${key}|${format}`] ?? resolutions[key];
      if (decided && hits.some((h) => h.code === decided))
        return { code: decided, via: 'resolved-barcode' };
      return {
        code: null,
        unresolved: true,
        why: 'Ambiguous barcode',
        candidates: hits.map((h) => h.code),
        via: 'ean',
      };
    }
  }
  if (articleCode) {
    const row = FORMAT_CODE_MAP.find(
      (m) => m.format === format && m.articleCode === String(articleCode)
    );
    if (row?.code) return { code: row.code, via: 'article-code', note: row.note };
  }
  if (ean) {
    const row = FORMAT_CODE_MAP.find((m) => m.format === format && m.ean === String(ean));
    if (row?.code) return { code: row.code, via: 'code-map' };
  }
  return { code: null, unresolved: true, why: 'No match in master', candidates: [] };
}
