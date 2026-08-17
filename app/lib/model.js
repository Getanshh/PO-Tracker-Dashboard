/**
 * Domain model — lifecycle, statuses, reconciliation, payments, priority.
 *
 * The stage order, the check points and the SLAs live in `workflow.js`, which
 * transcribes the two process documents. This file is what the app *derives*
 * from them: what state a PO is in, what is allowed to happen next, and what
 * is stopping it.
 *
 * Status is DERIVED from what has actually been recorded, never typed in. The
 * only manual statuses are the two that cannot be inferred from activity:
 * Cancelled and On Hold. Everything else follows the evidence, so the board
 * can never disagree with the paperwork.
 */

import { SKU_BY_CODE, SKU_BY_EAN, RATE_BY_KEY, FORMAT_CODE_MAP } from '../generated/seed.js';
import * as W from './workflow.js';

export { W };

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

/**
 * One status per documented stage, so the board reads back as the flow chart.
 * `Awaiting correction` is the PDF's NO branch; `PI raised` and `Ready` are
 * stages 3 and 4, which the app previously had no vocabulary for at all.
 */
export const STATUS = {
  PENDING: 'Pending',
  CORRECTION: 'Awaiting correction',
  VERIFIED: 'Verified',
  PI_RAISED: 'PI raised',
  READY: 'Ready',
  INVOICED: 'Invoiced',
  DISPATCHED: 'Dispatched',
  DELIVERED: 'Delivered',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
  ON_HOLD: 'On Hold',
  DELAYED: 'Delayed',
};

/** Display order — pipeline first, then the exceptions. */
export const STATUSES = [
  STATUS.PENDING, STATUS.CORRECTION, STATUS.VERIFIED, STATUS.PI_RAISED, STATUS.READY,
  STATUS.INVOICED, STATUS.DISPATCHED, STATUS.DELIVERED, STATUS.CLOSED,
  STATUS.DELAYED, STATUS.ON_HOLD, STATUS.CANCELLED,
];

/** Statuses a user sets by hand; everything else is derived from activity. */
export const MANUAL_STATUSES = [STATUS.CANCELLED, STATUS.ON_HOLD];
export const TERMINAL_STATUSES = new Set([STATUS.CLOSED, STATUS.CANCELLED]);

/** The lifecycle a PO walks, in order. Drives the timeline and the stepper. */
export const LIFECYCLE = W.STAGES;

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
  const late = (s) => (overdue ? STATUS.DELAYED : s);

  if (po.grnDate) return STATUS.DELIVERED;
  if (po.deliveryDate) return STATUS.DELIVERED;
  if (po.dispatchDate) return late(STATUS.DISPATCHED);
  if (po.invoiceNo || po.invoiceDate) return late(STATUS.INVOICED);
  if (po.challanNo || po.challanDate || readiness(po).ready > 0) return late(STATUS.READY);
  if (po.piNo || po.piDate) return late(STATUS.PI_RAISED);
  // The correction branch outranks Pending: the PO is with the buyer, not us.
  if (W.openCorrection(po)) return late(STATUS.CORRECTION);
  if (po.verifiedDate) return late(STATUS.VERIFIED);
  return late(STATUS.PENDING);
}

/** Which step comes next, or null when the PO is finished. Documented order. */
export function nextStep(po) {
  const st = deriveStatus(po);
  if (TERMINAL_STATUSES.has(st) || st === STATUS.ON_HOLD) return null;
  if (W.openCorrection(po)) return 'correction-received';
  if (!po.verifiedDate) return 'verify';
  if (!po.piNo) return 'pi';
  if (!po.challanNo && !po.challanDate) return 'challan';
  if (!po.invoiceNo) return 'invoice';
  if (!po.dispatchDate) return 'dispatch';
  if (!po.appointmentDate) return 'appointment';
  if (appointmentBeyondValidity(po)) return 'extension';
  if (!po.deliveryDate) return 'delivery';
  if (!po.grnDate) return 'grn';
  if (!po.paymentReceivedDate) return 'payment';
  return null;
}

export const STEP_LABEL = {
  verify: 'Verify PO',
  correction: 'Send for correction',
  'correction-received': 'Record corrected PO',
  pi: 'Raise proforma invoice',
  challan: 'Record readiness & challan',
  advance: 'Record advance payment',
  freight: 'Finalise the vehicle',
  invoice: 'Tax invoice & e-way bill',
  dispatch: 'Dispatch the material',
  appointment: 'Take the appointment',
  extension: 'Extend PO validity',
  delivery: 'Confirm delivery',
  grn: 'Record GRN',
  payment: 'Record payment',
};

/* -------------------------------------------------------- verification --- */

/** A check point that was read and failed is what sends a PO back. */
export const flaggedChecks = (po) =>
  W.CHECKPOINTS.filter((c) => po.verification?.[c.k] === W.CHECK_STATE.FLAG);

/** Every check point required for this format has been read. */
export function verificationComplete(po, formatName) {
  const req = W.checkpointsFor(formatName);
  return req.every((c) => po.verification?.[c.k]);
}

export const correctionRounds = (po) => po.corrections?.length ?? 0;

/* ------------------------------------------------------------ readiness -- */

/**
 * Stage 4 of the flow: PO quantity, ready quantity, pending quantity and the
 * pending SKU list. Ready quantity is what physically exists against the PI —
 * it is not the same as dispatched, and a part-ready PO still dispatches.
 */
export function readiness(po) {
  const lines = po.lines ?? [];
  const ordered = lines.reduce((s, l) => s + (l.poQty || 0), 0);
  const ready = lines.reduce((s, l) => s + (l.readyQty ?? 0), 0);
  const pendingLines = lines
    .filter((l) => (l.readyQty ?? 0) < (l.poQty || 0))
    .map((l) => ({
      id: l.id, code: l.code, rawDesc: l.rawDesc,
      poQty: l.poQty || 0, readyQty: l.readyQty ?? 0,
      pending: (l.poQty || 0) - (l.readyQty ?? 0),
    }));
  const pending = Math.max(0, ordered - ready);
  return {
    ordered, ready, pending, pendingLines,
    readyPct: ordered ? (ready / ordered) * 100 : null,
    full: ordered > 0 && pending === 0,
    started: ready > 0,
  };
}

/* ------------------------------------------------------- advance payment -- */

/**
 * "Advance Payment (Other States Parties excluding Gujarat & Maharashtra) is
 * essential for further process." Which states are exempt is a flag on the
 * location record, not a name test in here — a new exempt state is a tick box.
 */
export function advanceRequired(po, location) {
  if (po.advanceWaived) return false;
  if (!location) return false;
  return location.advanceExempt !== true;
}

export const advanceOutstanding = (po) =>
  Math.max(0, Math.round((poValue(po) - (po.advanceAmount ?? 0)) * 100) / 100);

export const advanceSettled = (po) => Boolean(po.advanceReceivedDate) && (po.advanceAmount ?? 0) > 0;

/* ---------------------------------------------------- validity vs appt --- */

/**
 * Stage 7's decision diamond: "Is the PO expiring before the new appointment
 * date?" If it is, the appointment cannot be honoured on the PO as it stands
 * and stage 8 — the validity extension — becomes mandatory.
 */
export const appointmentBeyondValidity = (po) =>
  Boolean(po.appointmentDate && po.poExpiry && po.appointmentDate > po.poExpiry);

export const extensionOpen = (po) => Boolean(W.openExtension(po));

export const extensionCount = (po) => po.validityHistory?.length ?? 0;

/* ------------------------------------------------------------ the SLAs --- */

const MIN = 60_000;

/**
 * The dispatch sheet's two clocks, measured from PO receipt. A PO with no
 * receipt timestamp has no SLA — legacy rows are not retro-failed.
 */
export function slaStatus(po) {
  const from = po.receivedAt ? new Date(po.receivedAt) : null;
  if (!from || Number.isNaN(from.getTime())) return null;

  const gap = (to) => (to ? Math.round((new Date(to) - from) / MIN) : null);
  const ackMins = gap(po.acknowledgedAt);
  const piMins = gap(po.piPreparedAt);

  const judge = (mins, limit, done) => {
    if (mins == null) return done ? 'met' : 'open';
    return mins <= limit ? 'met' : 'breached';
  };

  return {
    receivedAt: po.receivedAt,
    ackMins, piMins,
    acknowledge: judge(ackMins, W.SLA.acknowledge.minutes, false),
    pi: judge(piMins, W.SLA.pi.minutes, false),
    breached:
      (ackMins != null && ackMins > W.SLA.acknowledge.minutes) ||
      (piMins != null && piMins > W.SLA.pi.minutes),
  };
}

/* ------------------------------------------------------------- freight --- */

export const freightQuotes = (po) => po.freight?.quotes ?? [];
export const freightFinalised = (po) => Boolean(po.freight?.confirmedAt && po.freight?.finalVendor);
export const freightSaving = (po) => {
  const qs = freightQuotes(po);
  const final = po.freight?.finalRate;
  if (!qs.length || final == null) return null;
  const highest = Math.max(...qs.map((q) => Number(q.rate) || 0));
  return highest > final ? Math.round((highest - final) * 100) / 100 : 0;
};

/* ------------------------------------------------------------ blockers --- */

/**
 * What is stopping the next step, stated in the flow's own terms.
 *
 * The app refuses rather than guesses, and every refusal names the document
 * rule behind it. `ctx` carries what the model cannot see for itself: the org
 * records this PO points at.
 */
export function blockers(po, ctx = {}) {
  const { location = null, distributor = null, formatName = null } = ctx;
  const out = [];
  const add = (step, why) => out.push({ step, why });

  const unresolved = (po.lines ?? []).filter((l) => l.unresolved).length;
  if (unresolved) add('invoice', `${unresolved} line${unresolved > 1 ? 's' : ''} not mapped to an internal SKU`);

  if (W.openCorrection(po)) add('pi', 'PO is with the buyer for correction');
  if (!po.verifiedDate && !W.openCorrection(po)) add('pi', 'PO not verified against the check points');
  if (po.verifiedDate && !verificationComplete(po, formatName))
    add('pi', 'Not every required check point was read');

  if (!po.piNo) add('challan', 'No proforma invoice raised');

  if (advanceRequired(po, location) && !advanceSettled(po))
    add('invoice', `Advance payment pending — ${location?.name ?? 'this state'} is not exempt`);

  if (!po.challanNo && !po.challanDate && !distributor?.directInvoice)
    add('invoice', 'No delivery challan number from sales');

  if (!readiness(po).started) add('invoice', 'Nothing recorded as ready against the PI');

  if (!freightFinalised(po) && !po.dispatchDate) add('dispatch', 'Vehicle not finalised with a vendor');
  if (!po.invoiceNo) add('dispatch', 'No tax invoice');
  if (!po.ewayBillNo) add('dispatch', 'No e-way bill — it follows tax-invoice confirmation');

  if (appointmentBeyondValidity(po))
    add('delivery', 'Appointment falls after PO expiry — extend the validity first');

  if (!po.deliveryDate) add('grn', 'Customer has not confirmed delivery');

  return out;
}

/** Blockers filtered to one step, which is what a button needs to know. */
export const blockersFor = (po, step, ctx) => blockers(po, ctx).filter((b) => b.step === step);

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
  const ready = po.lines.reduce((s, l) => s + (l.readyQty ?? 0), 0);
  const invoiced = po.lines.reduce((s, l) => s + (l.invoiceQty ?? l.dispatchedQty ?? 0), 0);
  const dispatched = po.lines.reduce((s, l) => s + (l.dispatchedQty ?? 0), 0);
  const received = po.lines.reduce((s, l) => s + (l.receivedQty ?? 0), 0);
  const accepted = po.lines.reduce((s, l) => s + (l.acceptedQty ?? 0), 0);
  const rejected = Math.max(0, received - accepted);
  const short = Math.max(0, ordered - accepted);
  const pending = po.grnDate ? 0 : Math.max(0, ordered - dispatched);
  // Received against what was billed, not against what was ordered: a
  // part-supplied PO should not read as a rejection at the DC.
  const shortInTransit = Math.max(0, invoiced - received);
  return {
    ordered, ready, invoiced, dispatched, received, accepted, rejected, short, pending,
    shortInTransit,
    acceptancePct: ordered ? (accepted / ordered) * 100 : null,
    deliveredPct: invoiced ? (received / invoiced) * 100 : null,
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

  // An appointment the PO cannot survive is a dated failure, not a risk.
  if (appointmentBeyondValidity(po) && !serviced) base += 25;
  if (W.openCorrection(po)) base += 20;
  if (po.lines.some((l) => l.unresolved)) base += 20;
  if (po.dispatchDate && !po.grnDate) base += 10;
  if (po.dispatchDate && !po.appointmentDate && !serviced) base += 15;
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
  const ready = readiness(po);
  const sla = slaStatus(po);
  const advNeeded = advanceRequired(po, opts.location);

  const shell = {
    score, urgency, importance, daysLeft, value, fillRate: fr, status,
    paymentStatus: pay,
    ageing: paymentAgeingDays(po, today),
    consumed: consumedFraction(po, today),
    tier: valueTier(value),
    recon: reconcile(po),
    ready,
    sla,
    advanceRequired: advNeeded,
    advancePending: advNeeded && !advanceSettled(po),
    apptPastValidity: appointmentBeyondValidity(po),
    correctionOpen: Boolean(W.openCorrection(po)),
    extensionOpen: extensionOpen(po),
    sop: W.sopProgress(po, { advanceRequired: advNeeded }),
  };

  if (TERMINAL_STATUSES.has(status)) return { ...shell, band: 'settled', reason: null };
  if (status === STATUS.ON_HOLD) return { ...shell, band: 'act', reason: 'on hold' };
  if (daysLeft != null && daysLeft < 0 && !po.grnDate)
    return { ...shell, band: 'breach', reason: `${Math.abs(daysLeft)}d over, no GRN` };
  // Stage 7's diamond answered YES and stage 8 never ran.
  if (shell.apptPastValidity && !po.grnDate)
    return { ...shell, band: 'breach', reason: 'appointment past expiry' };
  if (po.lines.some((l) => l.unresolved)) return { ...shell, band: 'act', reason: 'unresolved line' };
  if (shell.correctionOpen) return { ...shell, band: 'act', reason: 'with buyer for correction' };
  if (pay === PAYMENT_STATUS.OVERDUE) return { ...shell, band: 'act', reason: 'payment overdue' };
  if (shell.advancePending && po.piNo && !po.dispatchDate)
    return { ...shell, band: 'act', reason: 'advance pending' };
  if (fr != null && fr < FILL_RATE_FLOOR)
    return { ...shell, band: 'act', reason: `${Math.round(fr * 100)}% fill` };
  if (sla?.breached && !po.dispatchDate) return { ...shell, band: 'act', reason: 'response SLA missed' };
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
