/**
 * Domain model — lifecycle, statuses, reconciliation, payments, priority.
 *
 * Status is DERIVED from what has actually been recorded, never typed in. The
 * only manual statuses are the two that cannot be inferred from activity:
 * Cancelled and On Hold. Everything else follows the evidence, so the board
 * can never disagree with the paperwork.
 */

import { SKU_BY_CODE, SKU_BY_EAN, RATE_BY_KEY, FORMAT_CODE_MAP } from '../generated/seed.js';

export const DAY = 86_400_000;

/* --------------------------------------------------------------- dates --- */

export const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const parseDate = (s) => (s ? startOfDay(new Date(s + 'T00:00:00')) : null);
export const toISO = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const daysBetween = (from, to) =>
  from && to ? Math.round((startOfDay(to) - startOfDay(from)) / DAY) : null;
export const addDays = (iso, n) => toISO(new Date(parseDate(iso).getTime() + n * DAY));

export const fmtDate = (s) =>
  !s ? '—' : parseDate(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
export const fmtDateShort = (s) =>
  !s ? '—' : parseDate(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

/* ------------------------------------------------------------ statuses --- */

export const STATUS = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  READY: 'Ready',
  DISPATCHED: 'Dispatched',
  DELIVERED: 'Delivered',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
  ON_HOLD: 'On Hold',
  DELAYED: 'Delayed',
};

/** Display order — pipeline first, then the exceptions. */
export const STATUSES = [
  STATUS.PENDING, STATUS.CONFIRMED, STATUS.PROCESSING, STATUS.READY,
  STATUS.DISPATCHED, STATUS.DELIVERED, STATUS.CLOSED,
  STATUS.DELAYED, STATUS.ON_HOLD, STATUS.CANCELLED,
];

/** Statuses a user sets by hand; everything else is derived from activity. */
export const MANUAL_STATUSES = [STATUS.CANCELLED, STATUS.ON_HOLD];
export const TERMINAL_STATUSES = new Set([STATUS.CLOSED, STATUS.CANCELLED]);

/** The lifecycle a PO walks, in order. Drives the timeline and the stepper. */
export const LIFECYCLE = [
  { key: 'created', label: 'PO created', dateOf: (po) => po.poDate },
  { key: 'verified', label: 'Verified', dateOf: (po) => po.verifiedDate },
  { key: 'appointment', label: 'Appointment', dateOf: (po) => po.appointmentDate },
  { key: 'invoice', label: 'Invoice', dateOf: (po) => po.invoiceDate },
  { key: 'dispatch', label: 'Dispatch', dateOf: (po) => po.dispatchDate },
  { key: 'delivery', label: 'Delivery', dateOf: (po) => po.deliveryDate },
  { key: 'grn', label: 'GRN', dateOf: (po) => po.grnDate },
  { key: 'payment', label: 'Payment', dateOf: (po) => po.paymentReceivedDate },
];

/**
 * Derive status from recorded evidence.
 * Manual holds win; then the pipeline, latest evidence first; then Delayed.
 */
export function deriveStatus(po, today = new Date()) {
  if (po.manualStatus === STATUS.CANCELLED) return STATUS.CANCELLED;
  if (po.manualStatus === STATUS.ON_HOLD) return STATUS.ON_HOLD;

  const outstanding = outstandingAmount(po);
  if (po.grnDate && po.paymentReceivedDate && outstanding <= 0) return STATUS.CLOSED;

  const overdue = po.poExpiry && daysBetween(today, parseDate(po.poExpiry)) < 0;

  if (po.grnDate) return STATUS.DELIVERED;
  if (po.deliveryDate) return STATUS.DELIVERED;
  if (po.dispatchDate) return overdue ? STATUS.DELAYED : STATUS.DISPATCHED;
  if (po.invoiceNo || po.invoiceDate) return overdue ? STATUS.DELAYED : STATUS.READY;
  if (po.appointmentDate) return overdue ? STATUS.DELAYED : STATUS.PROCESSING;
  if (po.verifiedDate) return overdue ? STATUS.DELAYED : STATUS.CONFIRMED;
  return overdue ? STATUS.DELAYED : STATUS.PENDING;
}

/** Which lifecycle step comes next, or null when the PO is finished. */
export function nextStep(po) {
  const st = deriveStatus(po);
  if (TERMINAL_STATUSES.has(st) || st === STATUS.ON_HOLD) return null;
  if (!po.verifiedDate) return 'verify';
  if (!po.appointmentDate) return 'appointment';
  if (!po.invoiceNo) return 'invoice';
  if (!po.dispatchDate) return 'dispatch';
  if (!po.deliveryDate) return 'delivery';
  if (!po.grnDate) return 'grn';
  if (!po.paymentReceivedDate) return 'payment';
  return null;
}

export const STEP_LABEL = {
  verify: 'Verify PO',
  appointment: 'Book appointment',
  invoice: 'Add invoice',
  dispatch: 'Assign logistics & dispatch',
  delivery: 'Mark delivered',
  grn: 'Add GRN',
  payment: 'Record payment',
};

/* ------------------------------------------------------------- amounts --- */

export function rateApplied(line, platformName) {
  if (line.rateOverride != null) return line.rateOverride;
  const carded = RATE_BY_KEY.get(line.code + '|' + platformName);
  if (carded != null) return carded;
  return SKU_BY_CODE.get(line.code)?.baseRate ?? 0;
}

export const lineValue = (line, platformName) =>
  Math.round(line.poQty * rateApplied(line, platformName) * 100) / 100;

export function poValue(po, platformName = po.platformName) {
  if (po.poValueOverride != null) return po.poValueOverride;
  return Math.round(
    po.lines.reduce((s, l) => s + (l.unresolved ? 0 : lineValue(l, platformName)), 0) * 100
  ) / 100;
}

export const poQty = (po) => po.lines.reduce((s, l) => s + (l.poQty || 0), 0);

/* ------------------------------------------------- quantity reconciliation */

/**
 * PO → dispatched → received → accepted, and the gaps between them.
 * Each gap has a different owner: short dispatch is ours, rejection is theirs.
 */
export function reconcile(po) {
  const ordered = poQty(po);
  const dispatched = po.lines.reduce((s, l) => s + (l.dispatchedQty ?? 0), 0);
  const received = po.lines.reduce((s, l) => s + (l.receivedQty ?? 0), 0);
  const accepted = po.lines.reduce((s, l) => s + (l.acceptedQty ?? 0), 0);
  const rejected = Math.max(0, received - accepted);
  const short = Math.max(0, ordered - accepted);
  const pending = po.grnDate ? 0 : Math.max(0, ordered - dispatched);
  return {
    ordered, dispatched, received, accepted, rejected, short, pending,
    acceptancePct: ordered ? (accepted / ordered) * 100 : null,
    hasGrn: Boolean(po.grnDate),
  };
}

export const fillRate = (po) => {
  if (!po.grnDate) return null;
  const r = reconcile(po);
  return r.ordered ? r.accepted / r.ordered : null;
};

export const FILL_RATE_FLOOR = 0.9;

/* ------------------------------------------------------------ payments --- */

export const PAYMENT_STATUS = {
  NOT_DUE: 'Not due',
  DUE: 'Due',
  PARTIAL: 'Partially paid',
  OVERDUE: 'Overdue',
  RECEIVED: 'Received',
};

/** Invoice date + agreed terms. Null until an invoice exists. */
export const expectedPaymentDate = (po) =>
  po.invoiceDate && po.paymentTermDays ? addDays(po.invoiceDate, po.paymentTermDays) : null;

export const invoiceAmount = (po) => po.invoiceAmount ?? poValue(po);

export const outstandingAmount = (po) => {
  if (!po.invoiceDate) return 0;
  return Math.max(0, Math.round((invoiceAmount(po) - (po.amountReceived ?? 0)) * 100) / 100);
};

export function paymentStatus(po, today = new Date()) {
  if (!po.invoiceDate) return PAYMENT_STATUS.NOT_DUE;
  const outstanding = outstandingAmount(po);
  if (outstanding <= 0) return PAYMENT_STATUS.RECEIVED;

  const due = expectedPaymentDate(po);
  const daysToDue = due ? daysBetween(today, parseDate(due)) : null;
  if ((po.amountReceived ?? 0) > 0) return PAYMENT_STATUS.PARTIAL;
  if (daysToDue != null && daysToDue < 0) return PAYMENT_STATUS.OVERDUE;
  return daysToDue != null && daysToDue <= 7 ? PAYMENT_STATUS.DUE : PAYMENT_STATUS.NOT_DUE;
}

export const paymentAgeingDays = (po, today = new Date()) =>
  !po.invoiceDate ? null
    : daysBetween(parseDate(po.invoiceDate), po.paymentReceivedDate ? parseDate(po.paymentReceivedDate) : today);

/* ------------------------------------------------------------ turnaround --*/

export function turnaround(po) {
  return {
    poToInvoice: daysBetween(parseDate(po.poDate), parseDate(po.invoiceDate)),
    invoiceToDispatch: daysBetween(parseDate(po.invoiceDate), parseDate(po.dispatchDate)),
    dispatchToDelivery: daysBetween(parseDate(po.dispatchDate), parseDate(po.deliveryDate)),
    deliveryToGrn: daysBetween(parseDate(po.deliveryDate), parseDate(po.grnDate)),
    invoiceToGrn: daysBetween(parseDate(po.invoiceDate), parseDate(po.grnDate)),
  };
}

export function meanDays(values) {
  const xs = values.filter((v) => v != null && Number.isFinite(v));
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

/* ------------------------------------------------------------- priority --- */

export const BAND_RANK = { breach: 0, act: 1, track: 2, settled: 3 };
export const BAND_WORD = { breach: 'Breach', act: 'Act now', track: 'On track', settled: 'Settled' };
export const GLYPH = { breach: 'gl-square', act: 'gl-triangle', track: 'gl-circle', settled: 'gl-bar' };

const VALUE_SATURATION = 150_000;
export const AGEING_LIMIT_DAYS = 45;

export function urgencyScore(po, today = new Date()) {
  const daysLeft = daysBetween(today, parseDate(po.poExpiry));
  const serviced = Boolean(po.grnDate);
  let base;
  if (daysLeft == null) base = 20;
  else if (daysLeft < 0 && !serviced) base = 100;
  else if (daysLeft === 0) base = 96;
  else if (daysLeft <= 2) base = 88;
  else if (daysLeft <= 5) base = 65;
  else if (daysLeft <= 10) base = 40;
  else base = 20;

  if (!po.appointmentDate && daysLeft != null && daysLeft <= 5 && !serviced) base += 15;
  if (po.lines.some((l) => l.unresolved)) base += 20;
  if (po.dispatchDate && !po.grnDate) base += 10;
  if (paymentStatus(po, today) === PAYMENT_STATUS.OVERDUE) base += 10;
  return Math.min(100, base);
}

export function importanceScore(po, weight = 1) {
  return Math.min(100, ((100 * poValue(po)) / VALUE_SATURATION) * weight);
}

export const valueTier = (v) => (v >= 100_000 ? 'A' : v >= 25_000 ? 'B' : 'C');

export function consumedFraction(po, today = new Date()) {
  const start = parseDate(po.poDate);
  const end = parseDate(po.poExpiry);
  if (!start || !end) return 0;
  const span = end - start;
  if (span <= 0) return 1;
  return Math.max(0, Math.min(1, (startOfDay(today) - start) / span));
}

/** Overrides beat the score — a categorical failure must not be averaged away. */
export function computePriority(po, opts = {}, today = new Date()) {
  const urgency = urgencyScore(po, today);
  const importance = importanceScore(po, opts.channelWeight ?? 1);
  const score = 0.65 * urgency + 0.35 * importance;
  const daysLeft = daysBetween(today, parseDate(po.poExpiry));
  const value = poValue(po);
  const fr = fillRate(po);
  const status = deriveStatus(po, today);
  const pay = paymentStatus(po, today);

  const shell = {
    score, urgency, importance, daysLeft, value, fillRate: fr, status,
    paymentStatus: pay,
    ageing: paymentAgeingDays(po, today),
    consumed: consumedFraction(po, today),
    tier: valueTier(value),
    recon: reconcile(po),
  };

  if (TERMINAL_STATUSES.has(status)) return { ...shell, band: 'settled', reason: null };
  if (status === STATUS.ON_HOLD) return { ...shell, band: 'act', reason: 'on hold' };
  if (daysLeft != null && daysLeft < 0 && !po.grnDate)
    return { ...shell, band: 'breach', reason: `${Math.abs(daysLeft)}d over, no GRN` };
  if (po.lines.some((l) => l.unresolved)) return { ...shell, band: 'act', reason: 'unresolved line' };
  if (pay === PAYMENT_STATUS.OVERDUE) return { ...shell, band: 'act', reason: 'payment overdue' };
  if (fr != null && fr < FILL_RATE_FLOOR)
    return { ...shell, band: 'act', reason: `${Math.round(fr * 100)}% fill` };
  return { ...shell, band: score >= 70 ? 'act' : 'track', reason: null };
}

export const byPriority = (a, b) =>
  BAND_RANK[a.p.band] - BAND_RANK[b.p.band] || b.p.score - a.p.score;

export function bandLabel(p) {
  if (p.band === 'settled') return p.status;
  const word = BAND_WORD[p.band];
  if (p.reason) return `${word} · ${p.reason}`;
  return `${word} · ${p.daysLeft == null ? p.status : p.daysLeft < 0 ? `${Math.abs(p.daysLeft)}d over` : `${p.daysLeft}d left`}`;
}

/* ---------------------------------------------------------------- money --- */

export function inrCompact(v) {
  const n = Number(v) || 0;
  if (n >= 10_000_000) return '₹' + (n / 10_000_000).toFixed(2) + 'Cr';
  if (n >= 100_000) return '₹' + (n / 100_000).toFixed(2) + 'L';
  if (n >= 1_000) return '₹' + (n / 1_000).toFixed(1) + 'K';
  return '₹' + Math.round(n);
}

export const inrFull = (v, dp = 2) =>
  '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const qtyFmt = (n) => Number(n || 0).toLocaleString('en-IN');

/* -------------------------------------------------------------- mapping --- */

export function mapLine({ ean, articleCode, platformName }, resolutions = {}) {
  if (ean) {
    const key = String(ean);
    const hits = SKU_BY_EAN.get(key) ?? [];
    if (hits.length === 1) return { code: hits[0].code, via: 'ean' };
    if (hits.length > 1) {
      const decided = resolutions[`${key}|${platformName}`] ?? resolutions[key];
      if (decided && hits.some((h) => h.code === decided))
        return { code: decided, via: 'resolved-barcode' };
      return {
        code: null, unresolved: true, why: 'Ambiguous barcode',
        candidates: hits.map((h) => h.code), via: 'ean',
      };
    }
  }
  if (articleCode) {
    const row = FORMAT_CODE_MAP.find(
      (m) => m.format === platformName && m.articleCode === String(articleCode)
    );
    if (row?.code) return { code: row.code, via: 'article-code', note: row.note };
  }
  if (ean) {
    const row = FORMAT_CODE_MAP.find((m) => m.format === platformName && m.ean === String(ean));
    if (row?.code) return { code: row.code, via: 'code-map' };
  }
  return { code: null, unresolved: true, why: 'No match in master', candidates: [] };
}
