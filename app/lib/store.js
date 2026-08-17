/**
 * Application state: org masters, POs, activity, barcode decisions.
 * Persisted to localStorage; seeded with a realistic board on first run.
 */

import { RATE_CARD, SKU_BY_CODE, SKUS } from '../generated/seed.js';
import { seedOrg, uid, byId, nameOf, releaseRank } from './org.js';
import * as M from './model.js';

// v3 adds the proforma invoice, readiness, freight, validity history and the
// dispatch check list. Older boards load and are normalised rather than lost.
const KEY = 'charliee-po-tracker-v3';
const LEGACY_KEYS = ['charliee-po-tracker-v2'];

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
  { n: 'BLK-2026-3391', plt: 'plt_blinkit',   dc: 'Bhiwandi DC',       loc: 'loc_mh', start: -22, exp: -5,  reach: 'pi',          lines: 3 },
  { n: 'AMZ-IN-55120',  plt: 'plt_amazon',    dc: 'Hyderabad FC',      loc: 'loc_tg', start: -25, exp: -8,  reach: 'challan',     lines: 3 },

  // ---- act: running out of time -------------------------------------------
  { n: 'BLK-2026-4471', plt: 'plt_blinkit',   dc: 'Bhiwandi DC',       loc: 'loc_mh', start: -10, exp: 2,   reach: 'challan',     lines: 5, ready: 0.7 },
  { n: 'IRA42137188',   plt: 'plt_bigbasket', dc: 'Bengaluru - Hoskote', loc: 'loc_ka', start: -8, exp: 1,  reach: 'pi',          lines: 4 },
  { n: 'SCT-2026-2210', plt: 'plt_scootsy',   dc: 'Mumbai DC',         loc: 'loc_mh', start: -9,  exp: 2,   reach: 'invoice',     lines: 3, inv: -1 },

  // ---- with the buyer for correction (the PDF's NO branch) ----------------
  { n: 'DM-PO-772140',  plt: 'plt_dmart',     dc: 'Kalyan DC',         loc: 'loc_mh', start: -4,  exp: 11,  reach: 'created',     lines: 3,
    correction: { flags: ['rate', 'mrp'], reason: 'Rate is ₹2.10 below the agreed card and the MRP is last season\'s' } },
  { n: 'STR-HYP-41180', plt: 'plt_star',      dc: 'Pune DC',           loc: 'loc_mh', start: -9,  exp: 6,   reach: 'verified',    lines: 4,
    correction: { flags: ['packSize'], reason: 'PO lists a 180 g pack; the SKU ships 170 g', received: -1, rounds: 2 } },

  // ---- awaiting the advance (outside Gujarat & Maharashtra) ---------------
  { n: 'ZEP-KKT-89330', plt: 'plt_zepto',     dc: 'Gurugram DC',       loc: 'loc_hr', start: -5,  exp: 9,   reach: 'pi',          lines: 4 },
  { n: 'GEM-2026-7980', plt: 'plt_gem',       dc: 'CSD Depot Delhi',   loc: 'loc_dl', start: -6,  exp: 12,  reach: 'challan',     lines: 3, ready: 1, advance: 0.5 },

  // ---- blocked by an unresolved line --------------------------------------
  { n: 'SWG-IM-33417',  plt: 'plt_swiggy',    dc: 'Bommasandra DC',    loc: 'loc_ka', start: -6,  exp: 4,   reach: 'created',     lines: 2, unresolved: 'swiggy' },
  { n: 'FKT-2026-0819', plt: 'plt_flipkart',  dc: 'Malur DC',          loc: 'loc_ka', start: -8,  exp: 3,   reach: 'created',     lines: 2, unresolved: 'flipkart' },

  // ---- appointment lands past expiry — stage 8 is mandatory ---------------
  { n: 'WMT-BP-660214', plt: 'plt_walmart',   dc: 'Zirakpur DC',       loc: 'loc_hr', start: -12, exp: 3,   reach: 'appointment', lines: 4, appt: 6, advance: 1 },
  // ---- and one where the extension came through --------------------------
  { n: 'RIL-490019221', plt: 'plt_reliance',  dc: 'Bhiwandi DC',       loc: 'loc_mh', start: -14, exp: 9,   reach: 'appointment', lines: 3, appt: 5,
    extended: { was: -1, rounds: 1 } },

  // ---- payment overdue -----------------------------------------------------
  { n: 'RIL-490018474', plt: 'plt_reliance',  dc: 'Nagpur DC',         loc: 'loc_mh', start: -78, exp: -48, reach: 'grn',  lines: 3, inv: -64, disp: -62, del: -60, grn: -58, fill: 1 },
  { n: 'GEM-2026-7741', plt: 'plt_gem',       dc: 'CSD Depot Delhi',   loc: 'loc_dl', start: -92, exp: -60, reach: 'grn',  lines: 4, inv: -74, disp: -72, del: -69, grn: -66, fill: 0.99, advance: 1 },

  // ---- short supplied ------------------------------------------------------
  { n: 'STR-HYP-40912', plt: 'plt_star',      dc: 'Pune DC',           loc: 'loc_mh', start: -16, exp: 6,   reach: 'grn',  lines: 4, inv: -8, disp: -6, del: -4, grn: -3, fill: 0.88 },
  { n: 'DM-PO-771990',  plt: 'plt_dmart',     dc: 'Kalyan DC',         loc: 'loc_mh', start: -20, exp: 4,   reach: 'grn',  lines: 3, inv: -10, disp: -8, del: -6, grn: -5, fill: 0.82, ready: 0.85 },

  // ---- in flight -----------------------------------------------------------
  { n: 'DM-PO-771204',  plt: 'plt_dmart',     dc: 'Kalyan DC',         loc: 'loc_mh', start: -15, exp: 10,  reach: 'invoice',     lines: 4, inv: -2 },
  { n: 'IRA42137301',   plt: 'plt_bigbasket', dc: 'Pune - Chakan',     loc: 'loc_mh', start: -5,  exp: 16,  reach: 'appointment', lines: 4, inv: -3, disp: -1, appt: 2 },
  { n: 'ZEP-KKT-89006', plt: 'plt_zepto',     dc: 'Hyderabad DC',      loc: 'loc_tg', start: -4,  exp: 12,  reach: 'challan',     lines: 5, ready: 1, advance: 1 },
  { n: 'TAJ-BQT-1180',  plt: 'plt_taj',       dc: 'Taj Santacruz',     loc: 'loc_mh', start: -6,  exp: 9,   reach: 'dispatch',    lines: 2, inv: -2, disp: -1 },
  { n: 'GT-W-2026-561', plt: 'plt_gt_west',   dc: 'Surat Distributor', loc: 'loc_gj', start: -7,  exp: 14,  reach: 'delivery',    lines: 3, inv: -4, disp: -3, del: -1, appt: -2 },

  // ---- fresh ---------------------------------------------------------------
  { n: 'IRA42137099',   plt: 'plt_bigbasket', dc: 'Ahmedabad - Moraiya', loc: 'loc_gj', start: -7, exp: 8,  reach: 'verified',    lines: 4 },
  { n: 'DM-PO-771488',  plt: 'plt_dmart',     dc: 'Surat DC',          loc: 'loc_gj', start: -3,  exp: 21,  reach: 'created',     lines: 3 },
  { n: 'STR-HYP-41077', plt: 'plt_star',      dc: 'Ahmedabad DC',      loc: 'loc_gj', start: -2,  exp: 18,  reach: 'verified',    lines: 3 },
  { n: 'BLK-2026-4620', plt: 'plt_blinkit',   dc: 'Gurugram DC',       loc: 'loc_hr', start: -1,  exp: 14,  reach: 'created',     lines: 6, slaMiss: true },
  { n: 'ZEP-KKT-89240', plt: 'plt_zepto',     dc: 'Ahmedabad DC',      loc: 'loc_gj', start: 0,   exp: 15,  reach: 'created',     lines: 4 },
  { n: 'AMZ-IN-55611',  plt: 'plt_amazon',    dc: 'Bengaluru FC',      loc: 'loc_ka', start: 0,   exp: 20,  reach: 'created',     lines: 3 },
  { n: 'WMT-BP-660890', plt: 'plt_walmart',   dc: 'Bhiwandi DC',       loc: 'loc_mh', start: 0,   exp: 17,  reach: 'verified',    lines: 5 },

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
  const at = (off, hour, min = 0) => {
    const d = new Date(today.getTime() + off * M.DAY);
    d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };
  const platform = byId(org, 'platforms', spec.plt);
  const format = byId(org, 'formats', platform.formatId);
  const location = byId(org, 'locations', spec.loc);
  const distributor = org.distributors[Math.floor(rand() * org.distributors.length)];
  const pick = (list) => list[Math.floor(rand() * list.length)];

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
      readyQty: null, invoiceQty: null,
      dispatchedQty: null, receivedQty: null, acceptedQty: null,
      rateOverride: null, unresolved: false, remarks: null,
    });
  }

  const blankLine = (extra) => ({
    id: `${spec.n}-x`, code: null, ean: null,
    readyQty: null, invoiceQty: null,
    dispatchedQty: null, receivedQty: null, acceptedQty: null,
    rateOverride: null, remarks: null, unresolved: true, ...extra,
  });
  if (spec.unresolved === 'flipkart')
    lines.push(blankLine({
      articleCode: 'SAMG84DYKBC2NRU5', rawDesc: 'Peanut Laddu', poQty: 240,
      why: 'No EAN on PO; article code not in map', candidates: ['101570'],
    }));
  if (spec.unresolved === 'swiggy')
    lines.push(blankLine({
      articleCode: '13341', rawDesc: 'Sev Puri 180 g', poQty: 180,
      why: 'Swiggy lists 180 g, master has 170 g — confirm pack size', candidates: ['101113'],
    }));

  const ORDER = ['created', 'verified', 'pi', 'challan', 'invoice', 'dispatch', 'appointment', 'delivery', 'grn', 'paid'];
  const reached = (k) => ORDER.indexOf(spec.reach) >= ORDER.indexOf(k);

  /* ---- receipt and the two response clocks ---- */
  const receivedAt = at(spec.start, 9, 20);
  const ackDelay = spec.slaMiss ? 41 : 2 + Math.floor(rand() * 3);
  const piDelay = spec.slaMiss ? 95 : 11 + Math.floor(rand() * 8);

  /* ---- verification, and the correction loop when a check point failed ---- */
  const required = M.W.checkpointsFor(format?.name);
  const flags = spec.correction?.flags ?? [];
  const verification = reached('verified') || spec.correction
    ? Object.fromEntries(required.map((c) => [
        c.k, flags.includes(c.k) ? M.W.CHECK_STATE.FLAG : M.W.CHECK_STATE.OK,
      ]))
    : {};

  const corrections = [];
  if (spec.correction) {
    const rounds = spec.correction.rounds ?? 1;
    for (let i = 0; i < rounds; i++) {
      const last = i === rounds - 1;
      corrections.push({
        id: `${spec.n}-c${i}`,
        sentAt: at(spec.start + i * 2, 12),
        reason: spec.correction.reason,
        fields: spec.correction.flags,
        receivedAt: last && spec.correction.received == null ? null : at(spec.start + i * 2 + 1, 10),
        revisedPoNumber: null,
      });
    }
  }

  /* ---- readiness against the PI ---- */
  const readyFrac = spec.ready ?? (reached('invoice') ? 1 : null);
  if (readyFrac != null)
    for (const l of lines) {
      if (l.unresolved) continue;
      l.readyQty = Math.round(l.poQty * readyFrac);
    }

  /* ---- freight: quotations, negotiation, the finalised vendor ---- */
  const approved = org.transporters.filter((t) => t.approved !== false);
  const vType = pick(org.vehicleTypes);
  const baseFreight = 6_500 + Math.floor(rand() * 9_000);
  const quotes = reached('challan')
    ? approved.slice(0, 3).map((t, i) => ({
        id: `${spec.n}-q${i}`,
        vendor: t.name, transporterId: t.id,
        pickup: byId(org, 'warehouses', null)?.name ?? 'Ahmedabad Plant',
        drop: spec.dc, vehicleType: vType.id, timing: ['06:00', '10:00', '14:00'][i % 3],
        capacityKg: vType.capacityKg, weightKg: 900 + Math.floor(rand() * 4200),
        cbm: Math.round((8 + rand() * 22) * 10) / 10,
        rate: baseFreight + i * (400 + Math.floor(rand() * 900)),
      }))
    : [];
  const finalQuote = quotes.length ? quotes[0] : null;
  const freight = {
    quotes,
    finalVendor: reached('invoice') && finalQuote ? finalQuote.vendor : null,
    finalTransporterId: reached('invoice') && finalQuote ? finalQuote.transporterId : null,
    finalRate: reached('invoice') && finalQuote ? Math.round(finalQuote.rate * 0.94) : null,
    confirmedAt: reached('invoice') ? at((spec.inv ?? spec.start + 3) - 1, 16) : null,
  };

  /* ---- validity extensions (stage 8) ---- */
  const validityHistory = [];
  if (spec.extended) {
    validityHistory.push({
      id: `${spec.n}-v0`,
      from: day(spec.extended.was), to: day(spec.exp),
      requestedAt: at(spec.extended.was - 2, 11),
      receivedAt: at(spec.extended.was - 1, 15),
      apptFrom: null, apptTo: spec.appt != null ? day(spec.appt) : null,
      note: 'Buyer extended on request',
    });
  }

  const dispatchTransporter = reached('dispatch')
    ? (freight.finalTransporterId ?? pick(org.transporters).id)
    : null;
  const dispatchDay = spec.disp ?? spec.start + 4;
  const packages = Math.max(1, Math.round(lines.reduce((n, l) => n + (l.poQty || 0), 0) / 120));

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
    warehouseId: pick(org.warehouses).id,
    salesperson: pick(org.people.filter((p) => p.role === 'Sales'))?.id ?? null,
    assignedTo: pick(org.people.filter((p) => p.role === 'Dispatch'))?.id ?? null,

    /* 1 — PO received */
    poDate: day(spec.start),
    poExpiry: day(spec.exp),
    receivedAt,
    receiptChannel: rand() > 0.65 ? 'WhatsApp' : 'Email',
    acknowledgedAt: at(spec.start, 9, 20 + ackDelay),

    /* 2 — verification and corrections */
    verification,
    verifiedBy: reached('verified') ? pick(org.people.filter((p) => p.role === 'Dispatch'))?.id ?? null : null,
    verifiedDate: reached('verified') ? day(spec.start) : null,
    corrections,

    /* 3 — proforma invoice */
    piNo: reached('pi') ? 'PI/26-27/' + (400 + Math.floor(rand() * 500)) : null,
    piDate: reached('pi') ? day(spec.start) : null,
    piAmount: null,
    piPreparedAt: reached('pi') ? at(spec.start, 9, 20 + piDelay) : null,
    piSignatures: reached('invoice') ? 2 : reached('challan') ? 1 : 0,

    /* advance payment — filled in below, once the PO value is known */
    advanceWaived: false,
    advanceAmount: null,
    advanceReceivedDate: null,
    advanceUtr: null,

    /* 4 — delivery challan / readiness */
    challanNo: reached('challan') && !distributor.directInvoice
      ? 'DC/26-27/' + (900 + Math.floor(rand() * 600)) : null,
    challanDate: reached('challan') ? day(spec.start + 1) : null,

    /* freight */
    freight,
    segregatedBy: reached('challan') ? pick(org.people.filter((p) => p.role === 'Dispatch'))?.id ?? null : null,
    segregationVerifiedBy: reached('challan') ? pick(org.people.filter((p) => p.role === 'Sales'))?.id ?? null : null,

    /* 5 — tax invoice + e-way bill */
    invoiceNo: reached('invoice') ? 'INV/26-27/' + (1200 + Math.floor(rand() * 800)) : null,
    invoiceDate: reached('invoice') ? day(spec.inv ?? spec.start + 3) : null,
    invoiceAmount: null,
    ewayBillNo: reached('invoice') ? String(3910000000 + Math.floor(rand() * 8999999)) : null,
    ewayBillDate: reached('invoice') ? day(spec.inv ?? spec.start + 3) : null,

    /* QC vehicle inspection */
    qcBy: reached('invoice') ? org.people.find((p) => p.role === 'QC')?.id ?? null : null,
    qcInspectedAt: reached('invoice') ? at(dispatchDay, 7, 45) : null,
    qcVehiclePhoto: reached('invoice'),

    /* 6 — material dispatch */
    transporterId: dispatchTransporter,
    logisticsId: reached('dispatch') && rand() > 0.5 ? pick(org.logistics).id : null,
    vehicleNo: reached('dispatch') ? 'GJ01' + String.fromCharCode(65 + Math.floor(rand() * 26)) + 'A' + (1000 + Math.floor(rand() * 8999)) : null,
    driverName: reached('dispatch') ? ['Ramesh Bhai', 'Suresh Yadav', 'Imran Shaikh', 'Dilip Chauhan'][Math.floor(rand() * 4)] : null,
    driverMobile: reached('dispatch') ? '9' + String(700000000 + Math.floor(rand() * 99999999)) : null,
    driverLicence: reached('dispatch') ? 'GJ' + (10 + Math.floor(rand() * 30)) + String(20150000000 + Math.floor(rand() * 8999999)) : null,
    dispatchDate: reached('dispatch') ? day(dispatchDay) : null,
    lrNo: reached('dispatch') ? 'LR' + (600000 + Math.floor(rand() * 99999)) : null,
    lrDate: reached('dispatch') ? day(dispatchDay) : null,
    packages: reached('dispatch') ? packages : null,

    /* 7 — appointment */
    appointmentDate: spec.appt != null ? day(spec.appt) : reached('appointment') ? day(dispatchDay + 2) : null,
    appointmentTime: spec.appt != null || reached('appointment') ? ['07:30', '09:00', '11:00', '14:00'][Math.floor(rand() * 4)] : null,
    appointmentRef: reached('appointment') ? 'APT' + (50000 + Math.floor(rand() * 40000)) : null,

    /* 8 — validity extensions */
    validityHistory,

    /* delivery confirmation */
    deliveryDate: reached('delivery') ? day(spec.del ?? spec.start + 6) : null,
    deliveryConfirmedBy: reached('delivery') ? 'DC store manager' : null,
    deliveryConfirmationRef: reached('delivery') ? 'Email ' + day(spec.del ?? spec.start + 6) : null,

    /* 9 — GRN */
    grnNo: reached('grn') ? 'GRN' + (770000 + Math.floor(rand() * 9999)) : null,
    grnDate: reached('grn') ? day(spec.grn ?? spec.start + 8) : null,
    grnRemarks: null,

    /* 10-11 — payment advice, close */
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
    sop: {},
    lines,
    createdAt: day(spec.start),
  };

  // Advance payment, where the state is not exempt.
  if (M.advanceRequired(po, location)) {
    const frac = spec.advance ?? (reached('invoice') ? 1 : 0);
    if (frac > 0) {
      po.advanceAmount = Math.round(M.poValue(po) * frac);
      po.advanceReceivedDate = day(spec.start + 1);
      po.advanceUtr = 'UTR' + (200000000000 + Math.floor(rand() * 8999999999));
    }
  }

  // Quantities: invoiced follows readiness, dispatched follows the invoice.
  if (spec.fill != null) {
    for (const l of po.lines) {
      if (l.unresolved) continue;
      l.invoiceQty = l.readyQty ?? l.poQty;
      l.dispatchedQty = l.invoiceQty;
      l.receivedQty = Math.round(l.dispatchedQty * Math.min(1, spec.fill + 0.02));
      l.acceptedQty = Math.round(l.poQty * spec.fill);
      if (l.acceptedQty > l.receivedQty) l.acceptedQty = l.receivedQty;
      if (l.acceptedQty < l.receivedQty) l.remarks = 'Damaged in transit';
    }
    po.grnRemarks = 'Reconciled at the DC against the tax invoice.';
  } else if (po.dispatchDate) {
    for (const l of po.lines) {
      if (l.unresolved) continue;
      l.invoiceQty = l.readyQty ?? l.poQty;
      l.dispatchedQty = l.invoiceQty;
    }
  }

  po.piAmount = po.piNo ? M.poValue(po) : null;
  po.invoiceAmount = po.invoiceNo ? M.poValue(po) : null;
  if (reached('paid')) {
    po.amountReceived = M.invoiceAmount(po);
    po.paymentAdviceAmount = po.amountReceived;
  }

  // Tick the sheet up to whichever stage this PO has actually reached.
  const stageReached = { received: 'created', pi: 'pi', challan: 'challan',
    invoice: 'invoice', dispatch: 'dispatch', delivery: 'delivery' };
  for (const item of M.W.SOP) {
    const gate = stageReached[item.stage];
    if (!gate || !reached(gate)) continue;
    if (item.conditional === 'advance' && !M.advanceRequired(po, location)) continue;
    if (item.id === 'scan_sales' && distributor.directInvoice) continue;
    po.sop[item.id] = { done: true, at: at(spec.start + 1, 10), by: po.assignedTo };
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

/**
 * Fill in everything a PO gained when the process documents were transcribed.
 * A board saved before then is missing the PI, readiness, freight, validity
 * history and the check list — the app must open it, not reject it.
 */
function normalisePo(po) {
  po.verification ??= {};
  po.corrections ??= [];
  po.validityHistory ??= [];
  po.freight ??= { quotes: [], finalVendor: null, finalTransporterId: null, finalRate: null, confirmedAt: null };
  po.freight.quotes ??= [];
  po.sop ??= {};
  po.lines ??= [];
  for (const l of po.lines) {
    l.readyQty ??= null;
    l.invoiceQty ??= null;
    l.remarks ??= l.rejectionReason ?? null;
  }
  // v2 called this lrDocketNo and had no LR date or package count.
  if (po.lrNo == null && po.lrDocketNo != null) po.lrNo = po.lrDocketNo;
  for (const k of ['receivedAt', 'receiptChannel', 'acknowledgedAt', 'verifiedBy',
    'piNo', 'piDate', 'piAmount', 'piPreparedAt', 'challanNo', 'challanDate',
    'advanceAmount', 'advanceReceivedDate', 'advanceUtr', 'ewayBillDate',
    'driverName', 'driverLicence', 'lrDate', 'packages', 'appointmentRef',
    'segregatedBy', 'segregationVerifiedBy', 'qcBy', 'qcInspectedAt',
    'deliveryConfirmedBy', 'deliveryConfirmationRef', 'grnRemarks'])
    po[k] ??= null;
  po.piSignatures ??= 0;
  po.advanceWaived ??= false;
  po.qcVehiclePhoto ??= false;
  return po;
}

/** New masters must exist on an old board too, or the pickers come up empty. */
function normaliseOrg(org) {
  org.vehicleTypes ??= seedOrg().vehicleTypes;
  return org;
}

export function load() {
  if (state) return state;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved) for (const k of LEGACY_KEYS) {
      const old = JSON.parse(localStorage.getItem(k) || 'null');
      if (old?.org && old?.pos) { saved = old; break; }
    }
  } catch { saved = null; }

  state = saved?.org && saved?.pos ? saved : fresh();
  state.activity ??= [];
  state.resolutions ??= {};
  normaliseOrg(state.org);
  state.pos.forEach(normalisePo);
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
  normalisePo(po);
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

/* --------------------------------------------------- process mutations --- */

/**
 * Send a PO back to the buyer. The PDF's NO branch is a loop, not a dead end,
 * so this opens a correction round that stays open until the corrected PO
 * arrives — the PO reads as *with the buyer*, not as ours to progress.
 */
export function sendForCorrection(poId, { reason, fields = [] }) {
  const po = getPo(poId);
  if (!po) return null;
  po.corrections.push({
    id: uid('cor'), sentAt: new Date().toISOString(), reason: reason || null,
    fields, receivedAt: null, revisedPoNumber: null,
  });
  // The read is void until the buyer answers — it described a document that
  // is being replaced.
  po.verifiedDate = null;
  logActivity(po.id, `Sent to buyer for correction — ${fields.length ? fields.join(', ') : 'see remarks'}`);
  persist();
  return po;
}

export function receiveCorrection(poId, patch = {}) {
  const po = getPo(poId);
  const open = po && po.corrections.find((c) => !c.receivedAt);
  if (!open) return null;
  open.receivedAt = new Date().toISOString();
  open.revisedPoNumber = patch.revisedPoNumber || null;
  Object.assign(po, patch.po ?? {});
  logActivity(po.id, `Corrected PO received${open.revisedPoNumber ? ` — ${open.revisedPoNumber}` : ''}`);
  persist();
  return po;
}

/**
 * Stage 8. Both dates move together — the document is explicit that a validity
 * extension and a new appointment date are one update, not two.
 */
export function extendValidity(poId, { newExpiry, newAppointment, note, requestedAt }) {
  const po = getPo(poId);
  if (!po || !newExpiry) return null;
  po.validityHistory.push({
    id: uid('val'),
    from: po.poExpiry, to: newExpiry,
    requestedAt: requestedAt ?? new Date().toISOString(),
    receivedAt: new Date().toISOString(),
    apptFrom: po.appointmentDate, apptTo: newAppointment ?? po.appointmentDate,
    note: note || null,
  });
  po.poExpiry = newExpiry;
  if (newAppointment) po.appointmentDate = newAppointment;
  logActivity(po.id, `Validity extended to ${newExpiry}${newAppointment ? `, appointment ${newAppointment}` : ''}`);
  persist();
  return po;
}

export function addQuote(poId, quote) {
  const po = getPo(poId);
  if (!po) return null;
  po.freight.quotes.push({ id: uid('q'), ...quote });
  logActivity(po.id, `Quotation from ${quote.vendor} — ₹${quote.rate}`);
  persist();
  return po;
}

export function removeQuote(poId, quoteId) {
  const po = getPo(poId);
  if (!po) return;
  po.freight.quotes = po.freight.quotes.filter((q) => q.id !== quoteId);
  persist();
}

export function finaliseVehicle(poId, { quoteId, finalRate }) {
  const po = getPo(poId);
  const q = po?.freight.quotes.find((x) => x.id === quoteId);
  if (!q) return null;
  po.freight.finalVendor = q.vendor;
  po.freight.finalTransporterId = q.transporterId ?? null;
  po.freight.finalRate = finalRate != null ? Number(finalRate) : Number(q.rate);
  po.freight.confirmedAt = new Date().toISOString();
  if (q.transporterId) po.transporterId = q.transporterId;
  logActivity(po.id, `Vehicle finalised — ${q.vendor} at ₹${po.freight.finalRate}`);
  persist();
  return po;
}

/** One working on the dispatch sheet, ticked or un-ticked. */
export function setSopStep(poId, id, done, by = null) {
  const po = getPo(poId);
  if (!po) return;
  po.sop[id] = done ? { done: true, at: new Date().toISOString(), by } : { done: false, at: null, by: null };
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
  const location = byId(org, 'locations', po.locationId);
  const distributor = byId(org, 'distributors', po.distributorId);
  const weight = format?.name === 'Quick Commerce' ? 1.15 : 1;
  const ctx = { location, distributor, formatName: format?.name ?? null };
  return {
    po,
    p: M.computePriority(po, { channelWeight: weight, location }, today),
    ctx,
    blockers: M.blockers(po, ctx),
    formatName: format?.name ?? '—',
    platformName: platform?.name ?? po.platformName ?? '—',
    brandName: nameOf(org, 'brands', po.brandId),
    distributorName: nameOf(org, 'distributors', po.distributorId),
    locationName: nameOf(org, 'locations', po.locationId),
    releaseRank: releaseRank(org, po.platformId),
  };
}

export const decorated = (today = new Date()) =>
  getPos().map((p) => decorate(p, today)).sort(M.byPriority);
