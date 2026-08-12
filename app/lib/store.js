/**
 * App state: seed POs, localStorage persistence, mutations.
 *
 * Seed POs are dated relative to *today*, so the board always shows a live
 * spread of countdowns rather than a snapshot that rots. The generator is
 * deterministic (seeded PRNG), so the same POs appear on every load.
 */

import { RATE_CARD, SKU_BY_CODE } from '../generated/seed.js';
import { CHANNEL_BY_FORMAT, toISO, DAY, parseDate, daysBetween } from './model.js';

const KEY = 'charliee-po-tracker-v1';

/* Deterministic PRNG (mulberry32) — stable seed data across reloads. */
function rng(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const codesFor = (format) => RATE_CARD.filter((r) => r.format === format).map((r) => r.code);

/**
 * Each entry is a scenario, not a random row — the set is chosen to exercise
 * every band, every alert type and every lifecycle stage at least once.
 * start/expiry are day-offsets from today.
 */
const SPECS = [
  // ---- breach: expired, never serviced -------------------------------------
  { po: 'ZEP-KKT-88214',  format: 'Zepto',   dc: 'Ahmedabad DC',            region: 'Gujarat',     start: -16, expiry: -2,  stage: 'Confirmed',  nLines: 4 },
  { po: 'BLK-2026-3391',  format: 'Blinkit', dc: 'Bhiwandi DC',             region: 'Maharashtra', start: -20, expiry: -5,  stage: 'Confirmed',  nLines: 3 },

  // ---- act: running out of time --------------------------------------------
  { po: 'BLK-2026-4471',  format: 'Blinkit', dc: 'Bhiwandi DC',             region: 'Maharashtra', start: -10, expiry: 2,   stage: 'Appointment booked', nLines: 5, appt: 1 },
  { po: 'IRA42137188',    format: 'BigBasket', dc: 'Bengaluru DC - Hoskote', region: 'Karnataka',  start: -8,  expiry: 1,   stage: 'Confirmed',  nLines: 4 },

  // ---- act: blocked by an unresolved line ----------------------------------
  { po: 'SWG-IM-33417',   format: 'Swiggy Instamart', dc: 'Bommasandra DC', region: 'Karnataka',   start: -6,  expiry: 4,   stage: 'Received',   nLines: 2, unresolved: 'swiggy' },
  { po: 'FKT-2026-0819',  format: 'Flipkart', dc: 'Malur DC',               region: 'Karnataka',   start: -8,  expiry: 3,   stage: 'Received',   nLines: 2, unresolved: 'flipkart' },

  // ---- act: payment ageing past 45 days ------------------------------------
  { po: 'RIL-490018474',  format: 'Reliance', dc: 'Nagpur DC',              region: 'Maharashtra', start: -68, expiry: -38, stage: 'Delivered / GRN', nLines: 3, invoiceAt: -59, grnAt: -55, fill: 1 },

  // ---- act: short-supplied, fill rate under 90% ----------------------------
  { po: 'STR-HYP-40912',  format: 'Star Bazaar', dc: 'Pune DC',             region: 'Maharashtra', start: -14, expiry: 6,   stage: 'Delivered / GRN', nLines: 4, invoiceAt: -6, grnAt: -3, fill: 0.88 },

  // ---- track: healthy, various stages --------------------------------------
  { po: 'DM-PO-771204',   format: 'DMart',   dc: 'Kalyan DC',               region: 'Maharashtra', start: -15, expiry: 10,  stage: 'Invoiced',   nLines: 4, invoiceAt: -2, appt: -4 },
  // Deliberately NOT IRA42137152 — that is the sample PO's number, and the
  // ingestion demo must be able to commit it as a genuinely new PO.
  { po: 'IRA42137099',    format: 'BigBasket', dc: 'Ahmedabad DC - Moraiya', region: 'Gujarat',    start: -7,  expiry: 8,   stage: 'Confirmed',  nLines: 4 },
  { po: 'ZEP-KKT-89006',  format: 'Zepto',   dc: 'Hyderabad DC',            region: 'Telangana',   start: -4,  expiry: 12,  stage: 'Appointment booked', nLines: 5, appt: 3 },
  { po: 'DM-PO-771488',   format: 'DMart',   dc: 'Surat DC',                region: 'Gujarat',     start: -3,  expiry: 21,  stage: 'Received',   nLines: 3 },
  { po: 'STR-HYP-41077',  format: 'Star Bazaar', dc: 'Ahmedabad DC',        region: 'Gujarat',     start: -2,  expiry: 18,  stage: 'Confirmed',  nLines: 3 },
  { po: 'BLK-2026-4620',  format: 'Blinkit', dc: 'Gurugram DC',             region: 'Haryana',     start: -1,  expiry: 14,  stage: 'Received',   nLines: 6 },
  { po: 'IRA42137301',    format: 'BigBasket', dc: 'Pune DC - Chakan',      region: 'Maharashtra', start: -5,  expiry: 16,  stage: 'Dispatched', nLines: 4, invoiceAt: -3, appt: -2 },

  // ---- settled: paid, out of triage ----------------------------------------
  { po: 'DM-PO-770901',   format: 'DMart',   dc: 'Kalyan DC',               region: 'Maharashtra', start: -55, expiry: -30, stage: 'Paid', nLines: 4, invoiceAt: -44, grnAt: -40, paidAt: -8,  fill: 0.98 },
  { po: 'ZEP-KKT-87540',  format: 'Zepto',   dc: 'Ahmedabad DC',            region: 'Gujarat',     start: -48, expiry: -28, stage: 'Paid', nLines: 3, invoiceAt: -40, grnAt: -36, paidAt: -12, fill: 1 },
  { po: 'STR-HYP-40655',  format: 'Star Bazaar', dc: 'Pune DC',             region: 'Maharashtra', start: -60, expiry: -35, stage: 'Paid', nLines: 3, invoiceAt: -50, grnAt: -46, paidAt: -15, fill: 0.94 },
];

function buildPo(spec, today) {
  const rand = rng(
    [...spec.po].reduce((a, c) => a + c.charCodeAt(0), 0)
  );
  const dayOf = (off) => toISO(new Date(today.getTime() + off * DAY));

  const pool = codesFor(spec.format);
  // Formats with a thin rate card (Flipkart, Swiggy, Reliance) fall back to
  // base_rate — that path is real and worth exercising, so top up from master.
  const extras = [...SKU_BY_CODE.keys()];
  const lines = [];
  const used = new Set();

  for (let i = 0; i < spec.nLines; i++) {
    let code;
    for (let tries = 0; tries < 40; tries++) {
      const src = pool.length > i ? pool : extras;
      code = src[Math.floor(rand() * src.length)];
      if (code && !used.has(code) && SKU_BY_CODE.has(code)) break;
    }
    if (!code || used.has(code)) continue;
    used.add(code);

    const sku = SKU_BY_CODE.get(code);
    const cases = 2 + Math.floor(rand() * 24);
    const poQty = cases * (sku.caseSize >= 100 ? 20 : sku.caseSize || 20);

    lines.push({
      id: `${spec.po}-${i}`,
      code,
      ean: sku.ean,
      poQty,
      receivedQty: null,
      acceptedQty: null,
      rateOverride: null,
      unresolved: false,
    });
  }

  // Blocked lines: the model refuses to guess, and the PO cannot invoice.
  if (spec.unresolved === 'flipkart') {
    lines.push({
      id: `${spec.po}-x`,
      code: null,
      ean: null,
      articleCode: 'SAMG84DYKBC2NRU5',
      rawDesc: 'Peanut Laddu',
      poQty: 240,
      receivedQty: null,
      acceptedQty: null,
      rateOverride: null,
      unresolved: true,
      why: 'No EAN on PO; article code not in map',
      candidates: ['101570'],
    });
  }
  if (spec.unresolved === 'swiggy') {
    lines.push({
      id: `${spec.po}-x`,
      code: null,
      ean: null,
      articleCode: '13341',
      rawDesc: 'Sev Puri 180 g',
      poQty: 180,
      receivedQty: null,
      acceptedQty: null,
      rateOverride: null,
      unresolved: true,
      why: 'Swiggy lists 180 g, master has 170 g — confirm pack size',
      candidates: ['101113'],
    });
  }

  const po = {
    poNumber: spec.po,
    format: spec.format,
    channel: CHANNEL_BY_FORMAT[spec.format],
    distributor: 'Logus Sales Corporation',
    vendorCode: '731629',
    dcLocation: spec.dc,
    region: spec.region,
    poDate: dayOf(spec.start),
    poExpiry: dayOf(spec.expiry),
    appointmentDate: spec.appt != null ? dayOf(spec.appt) : null,
    invoiceNo: spec.invoiceAt != null ? 'INV/26-27/' + (1200 + Math.floor(rand() * 800)) : null,
    invoiceDate: spec.invoiceAt != null ? dayOf(spec.invoiceAt) : null,
    ewayBillNo: spec.invoiceAt != null ? String(3910000000 + Math.floor(rand() * 8999999)) : null,
    transporter: spec.invoiceAt != null ? 'VRL Logistics' : null,
    lrDocketNo: spec.invoiceAt != null ? 'LR' + (600000 + Math.floor(rand() * 99999)) : null,
    vehicleNo: spec.invoiceAt != null ? 'GJ01' + String.fromCharCode(65 + Math.floor(rand() * 26)) + 'A' + (1000 + Math.floor(rand() * 8999)) : null,
    grnNo: spec.grnAt != null ? 'GRN' + (770000 + Math.floor(rand() * 9999)) : null,
    grnDate: spec.grnAt != null ? dayOf(spec.grnAt) : null,
    paymentReceivedDate: spec.paidAt != null ? dayOf(spec.paidAt) : null,
    utrRef: spec.paidAt != null ? 'UTR' + (100000000000 + Math.floor(rand() * 8999999999)) : null,
    deductionAmount: null,
    deductionReason: null,
    status: spec.stage,
    remarks: null,
    lines,
    createdAt: dayOf(spec.start),
  };

  // Receipt quantities, when a GRN exists.
  if (spec.fill != null) {
    for (const l of po.lines) {
      if (l.unresolved) continue;
      l.receivedQty = l.poQty;
      l.acceptedQty = Math.round(l.poQty * spec.fill);
      if (l.acceptedQty < l.poQty) l.rejectionReason = 'Short supply at DC';
    }
  }
  return po;
}

export function seedPos(today = new Date()) {
  return SPECS.map((s) => buildPo(s, today));
}

/* ------------------------------------------------------------------ store -- */

let state = null;
const listeners = new Set();

export function load() {
  if (state) return state;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    saved = null;
  }
  state = saved?.pos ? saved : { pos: seedPos(), activity: [], resolutions: {} };
  state.activity ??= [];
  state.resolutions ??= {};   // shared-barcode decisions, {ean|format: code}
  return state;
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota — the app still works, it just will not remember. */
  }
  listeners.forEach((fn) => fn(state));
}

export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const getPos = () => load().pos;
export const getPo = (n) => load().pos.find((p) => p.poNumber === n);

export function logActivity(poNumber, text) {
  load().activity.unshift({ poNumber, text, at: new Date().toISOString() });
  load().activity = load().activity.slice(0, 200);
}

export function updatePo(poNumber, patch, note) {
  const po = getPo(poNumber);
  if (!po) return;
  Object.assign(po, patch);
  if (note) logActivity(poNumber, note);
  persist();
}

export function updateLine(poNumber, lineId, patch) {
  const line = getPo(poNumber)?.lines.find((l) => l.id === lineId);
  if (!line) return;
  Object.assign(line, patch);
  persist();
}

export function addPo(po) {
  load().pos.unshift(po);
  logActivity(po.poNumber, `PO created — ${po.lines.length} lines`);
  persist();
}

export function resetAll() {
  state = { pos: seedPos(), activity: [], resolutions: {} };
  persist();
}

/** Clear the demo POs but keep masters — the "we're going live" button. */
export function clearPos() {
  state = { pos: [], activity: [], resolutions: load().resolutions };
  persist();
}

export const getActivity = (poNumber) =>
  poNumber ? load().activity.filter((a) => a.poNumber === poNumber) : load().activity;

/* --------------------------------------------------- barcode resolutions -- */

export const getResolutions = () => load().resolutions;

/**
 * Record which SKU a shared barcode means. Scope 'all' applies everywhere;
 * a format scopes it to that marketplace, since the same barcode can legitimately
 * mean the ₹10 pack at one format and the 150 g pack at another.
 */
export function resolveBarcode(ean, code, scope = 'all') {
  const key = scope === 'all' ? String(ean) : `${ean}|${scope}`;
  load().resolutions[key] = code;
  logActivity(null, `Barcode ${ean} → ${code}${scope === 'all' ? '' : ' (' + scope + ')'}`);
  persist();
}

export function clearBarcodeResolution(ean) {
  const r = load().resolutions;
  for (const k of Object.keys(r)) if (k === String(ean) || k.startsWith(ean + '|')) delete r[k];
  persist();
}
