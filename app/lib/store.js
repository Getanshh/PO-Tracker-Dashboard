/**
 * Application state: org masters, POs, activity, barcode decisions.
 * Persisted to localStorage; seeded with a realistic board on first run.
 */

import { RATE_CARD, SKU_BY_CODE, SKUS } from '../generated/seed.js';
import { seedOrg, uid, byId, nameOf } from './org.js';
import * as M from './model.js';

const KEY = 'charliee-po-tracker-v2';

/* Deterministic PRNG so the seeded board is the same on every load. */
function rng(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);

/* ------------------------------------------------------------- seed POs -- */

/**
 * Scenario table. Each row exercises a distinct state so every KPI, alert,
 * chart and report has something real to show. Offsets are days from today.
 */
const SPECS = [
  // ---- breach: expired, never serviced ------------------------------------
  { n: 'ZEP-KKT-88214', plt: 'plt_zepto',     dc: 'Ahmedabad DC',      loc: 'loc_gj', start: -18, exp: -2,  reach: 'verified',    lines: 4 },
  { n: 'BLK-2026-3391', plt: 'plt_blinkit',   dc: 'Bhiwandi DC',       loc: 'loc_mh', start: -22, exp: -5,  reach: 'verified',    lines: 3 },
  { n: 'AMZ-IN-55120',  plt: 'plt_amazon',    dc: 'Hyderabad FC',      loc: 'loc_tg', start: -25, exp: -8,  reach: 'appointment', lines: 3 },

  // ---- act: running out of time -------------------------------------------
  { n: 'BLK-2026-4471', plt: 'plt_blinkit',   dc: 'Bhiwandi DC',       loc: 'loc_mh', start: -10, exp: 2,   reach: 'appointment', lines: 5, appt: 1 },
  { n: 'IRA42137188',   plt: 'plt_bigbasket', dc: 'Bengaluru - Hoskote', loc: 'loc_ka', start: -8, exp: 1,  reach: 'verified',    lines: 4 },
  { n: 'SCT-2026-2210', plt: 'plt_scootsy',   dc: 'Mumbai DC',         loc: 'loc_mh', start: -9,  exp: 2,   reach: 'invoice',     lines: 3, inv: -1 },

  // ---- blocked by an unresolved line --------------------------------------
  { n: 'SWG-IM-33417',  plt: 'plt_swiggy',    dc: 'Bommasandra DC',    loc: 'loc_ka', start: -6,  exp: 4,   reach: 'created',     lines: 2, unresolved: 'swiggy' },
  { n: 'FKT-2026-0819', plt: 'plt_flipkart',  dc: 'Malur DC',          loc: 'loc_ka', start: -8,  exp: 3,   reach: 'created',     lines: 2, unresolved: 'flipkart' },

  // ---- payment overdue -----------------------------------------------------
  { n: 'RIL-490018474', plt: 'plt_reliance',  dc: 'Nagpur DC',         loc: 'loc_mh', start: -78, exp: -48, reach: 'grn',  lines: 3, inv: -64, disp: -62, del: -60, grn: -58, fill: 1 },
  { n: 'GEM-2026-7741', plt: 'plt_gem',       dc: 'CSD Depot Delhi',   loc: 'loc_dl', start: -92, exp: -60, reach: 'grn',  lines: 4, inv: -74, disp: -72, del: -69, grn: -66, fill: 0.99 },

  // ---- short supplied ------------------------------------------------------
  { n: 'STR-HYP-40912', plt: 'plt_star',      dc: 'Pune DC',           loc: 'loc_mh', start: -16, exp: 6,   reach: 'grn',  lines: 4, inv: -8, disp: -6, del: -4, grn: -3, fill: 0.88 },
  { n: 'DM-PO-771990',  plt: 'plt_dmart',     dc: 'Kalyan DC',         loc: 'loc_mh', start: -20, exp: 4,   reach: 'grn',  lines: 3, inv: -10, disp: -8, del: -6, grn: -5, fill: 0.82 },

  // ---- in flight -----------------------------------------------------------
  { n: 'DM-PO-771204',  plt: 'plt_dmart',     dc: 'Kalyan DC',         loc: 'loc_mh', start: -15, exp: 10,  reach: 'invoice',     lines: 4, appt: -4, inv: -2 },
  { n: 'IRA42137301',   plt: 'plt_bigbasket', dc: 'Pune - Chakan',     loc: 'loc_mh', start: -5,  exp: 16,  reach: 'dispatch',    lines: 4, appt: -2, inv: -3, disp: -1 },
  { n: 'ZEP-KKT-89006', plt: 'plt_zepto',     dc: 'Hyderabad DC',      loc: 'loc_tg', start: -4,  exp: 12,  reach: 'appointment', lines: 5, appt: 3 },
  { n: 'TAJ-BQT-1180',  plt: 'plt_taj',       dc: 'Taj Santacruz',     loc: 'loc_mh', start: -6,  exp: 9,   reach: 'dispatch',    lines: 2, appt: -3, inv: -2, disp: -1 },
  { n: 'GT-W-2026-561', plt: 'plt_gt_west',   dc: 'Surat Distributor', loc: 'loc_gj', start: -7,  exp: 14,  reach: 'delivery',    lines: 3, appt: -5, inv: -4, disp: -3, del: -1 },

  // ---- fresh ---------------------------------------------------------------
  { n: 'IRA42137099',   plt: 'plt_bigbasket', dc: 'Ahmedabad - Moraiya', loc: 'loc_gj', start: -7, exp: 8,  reach: 'verified',    lines: 4 },
  { n: 'DM-PO-771488',  plt: 'plt_dmart',     dc: 'Surat DC',          loc: 'loc_gj', start: -3,  exp: 21,  reach: 'created',     lines: 3 },
  { n: 'STR-HYP-41077', plt: 'plt_star',      dc: 'Ahmedabad DC',      loc: 'loc_gj', start: -2,  exp: 18,  reach: 'verified',    lines: 3 },
  { n: 'BLK-2026-4620', plt: 'plt_blinkit',   dc: 'Gurugram DC',       loc: 'loc_hr', start: -1,  exp: 14,  reach: 'created',     lines: 6 },
  { n: 'ZEP-KKT-89240', plt: 'plt_zepto',     dc: 'Ahmedabad DC',      loc: 'loc_gj', start: 0,   exp: 15,  reach: 'created',     lines: 4 },
  { n: 'AMZ-IN-55611',  plt: 'plt_amazon',    dc: 'Bengaluru FC',      loc: 'loc_ka', start: 0,   exp: 20,  reach: 'created',     lines: 3 },

  // ---- closed / paid -------------------------------------------------------
  { n: 'DM-PO-770901',  plt: 'plt_dmart',     dc: 'Kalyan DC',         loc: 'loc_mh', start: -62, exp: -34, reach: 'paid', lines: 4, inv: -50, disp: -48, del: -46, grn: -44, pay: -6,  fill: 0.98 },
  { n: 'ZEP-KKT-87540', plt: 'plt_zepto',     dc: 'Ahmedabad DC',      loc: 'loc_gj', start: -55, exp: -32, reach: 'paid', lines: 3, inv: -46, disp: -45, del: -43, grn: -41, pay: -10, fill: 1 },
  { n: 'STR-HYP-40655', plt: 'plt_star',      dc: 'Pune DC',           loc: 'loc_mh', start: -70, exp: -40, reach: 'paid', lines: 3, inv: -58, disp: -56, del: -54, grn: -52, pay: -4,  fill: 0.94 },
  { n: 'BLK-2026-3050', plt: 'plt_blinkit',   dc: 'Bhiwandi DC',       loc: 'loc_mh', start: -48, exp: -28, reach: 'paid', lines: 4, inv: -40, disp: -39, del: -37, grn: -35, pay: -8,  fill: 0.97 },
  { n: 'GT-W-2026-402', plt: 'plt_gt_west',   dc: 'Rajkot Distributor', loc: 'loc_gj', start: -44, exp: -20, reach: 'paid', lines: 2, inv: -36, disp: -35, del: -33, grn: -31, pay: -3, fill: 1 },

  // ---- exceptions ----------------------------------------------------------
  { n: 'SWG-IM-33900',  plt: 'plt_swiggy',    dc: 'Bommasandra DC',    loc: 'loc_ka', start: -12, exp: 5,   reach: 'verified', lines: 3, manual: M.STATUS.ON_HOLD },
  { n: 'FKT-2026-0640', plt: 'plt_flipkart',  dc: 'Malur DC',          loc: 'loc_ka', start: -30, exp: -12, reach: 'created',  lines: 2, manual: M.STATUS.CANCELLED },
];

const codesFor = (platformName) =>
  RATE_CARD.filter((r) => r.format === platformName).map((r) => r.code);

function buildPo(spec, org, today) {
  const rand = rng(hash(spec.n));
  const day = (off) => M.toISO(new Date(today.getTime() + off * M.DAY));
  const platform = byId(org, 'platforms', spec.plt);
  const format = byId(org, 'formats', platform.formatId);
  const distributor = org.distributors[Math.floor(rand() * org.distributors.length)];

  // Prefer SKUs with a rate card row for this platform; fall back to master
  // (which exercises the base-rate path for thin formats like HoReCa/GeM).
  const pool = codesFor(platform.name);
  const fallback = SKUS.filter((s) => s.status === 'Active').map((s) => s.code);
  const lines = [];
  const used = new Set();
  for (let i = 0; i < spec.lines; i++) {
    const src = pool.length > i ? pool : fallback;
    let code;
    for (let t = 0; t < 40; t++) {
      code = src[Math.floor(rand() * src.length)];
      if (code && !used.has(code) && SKU_BY_CODE.has(code)) break;
    }
    if (!code || used.has(code)) continue;
    used.add(code);
    const sku = SKU_BY_CODE.get(code);
    const cases = 2 + Math.floor(rand() * 24);
    lines.push({
      id: `${spec.n}-${i}`,
      code, ean: sku.ean,
      poQty: cases * (sku.caseSize >= 100 ? 20 : sku.caseSize || 20),
      dispatchedQty: null, receivedQty: null, acceptedQty: null,
      rateOverride: null, unresolved: false,
    });
  }

  if (spec.unresolved === 'flipkart')
    lines.push({
      id: `${spec.n}-x`, code: null, ean: null, articleCode: 'SAMG84DYKBC2NRU5',
      rawDesc: 'Peanut Laddu', poQty: 240,
      dispatchedQty: null, receivedQty: null, acceptedQty: null, rateOverride: null,
      unresolved: true, why: 'No EAN on PO; article code not in map', candidates: ['101570'],
    });
  if (spec.unresolved === 'swiggy')
    lines.push({
      id: `${spec.n}-x`, code: null, ean: null, articleCode: '13341',
      rawDesc: 'Sev Puri 180 g', poQty: 180,
      dispatchedQty: null, receivedQty: null, acceptedQty: null, rateOverride: null,
      unresolved: true, why: 'Swiggy lists 180 g, master has 170 g — confirm pack size',
      candidates: ['101113'],
    });

  const reached = (k) => {
    const order = ['created', 'verified', 'appointment', 'invoice', 'dispatch', 'delivery', 'grn', 'paid'];
    return order.indexOf(spec.reach) >= order.indexOf(k);
  };

  const po = {
    id: uid('po'),
    poNumber: spec.n,
    formatId: format.id,
    platformId: platform.id,
    platformName: platform.name,
    brandId: org.brands[0].id,
    distributorId: distributor.id,
    vendorCode: distributor.vendorCode,
    dcCode: 'DC' + (10000 + Math.floor(rand() * 89999)),
    dcLocation: spec.dc,
    locationId: spec.loc,
    warehouseId: org.warehouses[Math.floor(rand() * org.warehouses.length)].id,
    salesperson: org.people.find((p) => p.role === 'Sales')?.id ?? null,
    assignedTo: org.people.filter((p) => p.role === 'Operations')[Math.floor(rand() * 2)]?.id ?? null,

    poDate: day(spec.start),
    poExpiry: day(spec.exp),
    verifiedDate: reached('verified') ? day(spec.start) : null,
    appointmentDate: spec.appt != null ? day(spec.appt) : reached('appointment') ? day(spec.start + 2) : null,
    appointmentTime: spec.appt != null || reached('appointment') ? ['07:30', '09:00', '11:00', '14:00'][Math.floor(rand() * 4)] : null,

    invoiceNo: reached('invoice') ? 'INV/26-27/' + (1200 + Math.floor(rand() * 800)) : null,
    invoiceDate: reached('invoice') ? day(spec.inv ?? spec.start + 3) : null,
    invoiceAmount: null,

    transporterId: reached('dispatch') ? org.transporters[Math.floor(rand() * org.transporters.length)].id : null,
    logisticsId: reached('dispatch') && rand() > 0.5 ? org.logistics[Math.floor(rand() * org.logistics.length)].id : null,
    vehicleNo: reached('dispatch') ? 'GJ01' + String.fromCharCode(65 + Math.floor(rand() * 26)) + 'A' + (1000 + Math.floor(rand() * 8999)) : null,
    driverMobile: reached('dispatch') ? '9' + String(700000000 + Math.floor(rand() * 99999999)) : null,
    dispatchDate: reached('dispatch') ? day(spec.disp ?? spec.start + 4) : null,
    ewayBillNo: reached('dispatch') ? String(3910000000 + Math.floor(rand() * 8999999)) : null,
    lrDocketNo: reached('dispatch') ? 'LR' + (600000 + Math.floor(rand() * 99999)) : null,

    deliveryDate: reached('delivery') ? day(spec.del ?? spec.start + 6) : null,

    grnNo: reached('grn') ? 'GRN' + (770000 + Math.floor(rand() * 9999)) : null,
    grnDate: reached('grn') ? day(spec.grn ?? spec.start + 8) : null,

    paymentTermId: null,
    paymentTermDays: platform.paymentTermDays ?? 30,
    paymentAdviceDate: reached('paid') ? day((spec.pay ?? -5) - 2) : null,
    paymentAdviceAmount: null,
    amountReceived: 0,
    paymentReceivedDate: reached('paid') ? day(spec.pay ?? -5) : null,
    utrRef: reached('paid') ? 'UTR' + (100000000000 + Math.floor(rand() * 8999999999)) : null,
    debitNoteNo: null,
    deductionAmount: null,
    deductionReason: null,

    manualStatus: spec.manual ?? null,
    priorityFlag: false,
    remarks: null,
    lines,
    createdAt: day(spec.start),
  };

  // Receipt quantities
  if (spec.fill != null) {
    for (const l of po.lines) {
      if (l.unresolved) continue;
      l.dispatchedQty = l.poQty;
      l.receivedQty = Math.round(l.poQty * Math.min(1, spec.fill + 0.02));
      l.acceptedQty = Math.round(l.poQty * spec.fill);
      if (l.acceptedQty < l.receivedQty) l.rejectionReason = 'Damaged in transit';
    }
  } else if (po.dispatchDate) {
    for (const l of po.lines) if (!l.unresolved) l.dispatchedQty = l.poQty;
  }

  po.invoiceAmount = po.invoiceNo ? M.poValue(po) : null;
  if (reached('paid')) {
    po.amountReceived = M.invoiceAmount(po);
    po.paymentAdviceAmount = po.amountReceived;
  }
  return po;
}

export function seedPos(org, today = new Date()) {
  return SPECS.map((s) => buildPo(s, org, today));
}

/* ------------------------------------------------------------------ store -- */

let state = null;
const listeners = new Set();

function fresh() {
  const org = seedOrg();
  return { org, pos: seedPos(org), activity: [], resolutions: {} };
}

export function load() {
  if (state) return state;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  state = saved?.org && saved?.pos ? saved : fresh();
  state.activity ??= [];
  state.resolutions ??= {};
  return state;
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota / private mode */ }
  listeners.forEach((fn) => fn(state));
}

export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export const getOrg = () => load().org;
export const getPos = () => load().pos;
export const getPo = (id) => load().pos.find((p) => p.id === id || p.poNumber === id);
export const getResolutions = () => load().resolutions;
export const getActivity = (poId) =>
  poId ? load().activity.filter((a) => a.poId === poId) : load().activity;

export function logActivity(poId, text) {
  load().activity.unshift({ poId, text, at: new Date().toISOString() });
  load().activity = load().activity.slice(0, 500);
}

export function updatePo(id, patch, note) {
  const po = getPo(id);
  if (!po) return null;
  Object.assign(po, patch);
  if (note) logActivity(po.id, note);
  persist();
  return po;
}

export function updateLine(poId, lineId, patch) {
  const line = getPo(poId)?.lines.find((l) => l.id === lineId);
  if (!line) return;
  Object.assign(line, patch);
  persist();
}

export function addPo(po) {
  po.id ??= uid('po');
  load().pos.unshift(po);
  logActivity(po.id, `PO created — ${po.lines.length} lines`);
  persist();
  return po;
}

export function resolveBarcode(ean, code, scope = 'all') {
  load().resolutions[scope === 'all' ? String(ean) : `${ean}|${scope}`] = code;
  logActivity(null, `Barcode ${ean} → ${code}`);
  persist();
}

export function clearBarcodeResolution(ean) {
  const r = load().resolutions;
  for (const k of Object.keys(r)) if (k === String(ean) || k.startsWith(ean + '|')) delete r[k];
  persist();
}

/* ------------------------------------------------------------ org CRUD --- */

export function upsertEntity(type, record) {
  const list = (load().org[type] ??= []);
  if (record.id) {
    const i = list.findIndex((r) => r.id === record.id);
    if (i >= 0) list[i] = { ...list[i], ...record };
  } else {
    list.push({ ...record, id: uid(type.slice(0, 3)), active: true });
  }
  persist();
}

/** Archive, never delete — historical POs must still resolve the record. */
export function setEntityActive(type, id, active) {
  const rec = (load().org[type] ?? []).find((r) => r.id === id);
  if (rec) { rec.active = active; persist(); }
}

export function deleteEntity(type, id) {
  const list = load().org[type] ?? [];
  const i = list.findIndex((r) => r.id === id);
  if (i >= 0) { list.splice(i, 1); persist(); }
}

/* ------------------------------------------------------------- lifecycle -- */

export function resetAll() { state = fresh(); persist(); }

export function clearPos() {
  state = { org: load().org, pos: [], activity: [], resolutions: load().resolutions };
  persist();
}

/** Convenience for views: PO decorated with its org names and priority. */
export function decorate(po, today = new Date()) {
  const org = getOrg();
  const platform = byId(org, 'platforms', po.platformId);
  const format = byId(org, 'formats', po.formatId);
  const weight = format?.name === 'Quick Commerce' ? 1.15 : 1;
  return {
    po,
    p: M.computePriority(po, { channelWeight: weight }, today),
    formatName: format?.name ?? '—',
    platformName: platform?.name ?? po.platformName ?? '—',
    brandName: nameOf(org, 'brands', po.brandId),
    distributorName: nameOf(org, 'distributors', po.distributorId),
    locationName: nameOf(org, 'locations', po.locationId),
  };
}

export const decorated = (today = new Date()) =>
  getPos().map((p) => decorate(p, today)).sort(M.byPriority);
