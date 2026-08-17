/**
 * One filter engine, used by every list and report.
 *
 * The spec is explicit that filtering must behave identically on POs, GRN,
 * Appointments, Deliveries and Reports — so there is exactly one definition of
 * a filter here, one date-preset table, and one drawer. A page chooses which
 * fields to expose; it never reimplements the behaviour.
 */

import * as M from './model.js';
import { activeOf, byId } from './org.js';
import { esc } from './ui.js';

/* ---------------------------------------------------------- date presets -- */

const iso = M.toISO;
const shift = (d, n) => new Date(d.getTime() + n * M.DAY);

function weekRange(base, offsetWeeks = 0) {
  const d = M.startOfDay(base);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  const monday = shift(d, -dow + offsetWeeks * 7);
  return { from: iso(monday), to: iso(shift(monday, 6)) };
}

function monthRange(base, offsetMonths = 0) {
  const d = new Date(base.getFullYear(), base.getMonth() + offsetMonths, 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: iso(d), to: iso(end) };
}

/** The quick options, in the order the spec lists them. */
export const DATE_PRESETS = {
  today:      { label: 'Today',      range: (t) => ({ from: iso(t), to: iso(t) }) },
  yesterday:  { label: 'Yesterday',  range: (t) => ({ from: iso(shift(t, -1)), to: iso(shift(t, -1)) }) },
  tomorrow:   { label: 'Tomorrow',   range: (t) => ({ from: iso(shift(t, 1)), to: iso(shift(t, 1)) }) },
  this_week:  { label: 'This week',  range: (t) => weekRange(t, 0) },
  last_week:  { label: 'Last week',  range: (t) => weekRange(t, -1) },
  this_month: { label: 'This month', range: (t) => monthRange(t, 0) },
  last_month: { label: 'Last month', range: (t) => monthRange(t, -1) },
  next_7:     { label: 'Next 7 days', range: (t) => ({ from: iso(t), to: iso(shift(t, 7)) }) },
  overdue:    { label: 'Overdue',    range: (t) => ({ from: null, to: iso(shift(t, -1)) }) },
};

/** Which date a range applies to. */
export const DATE_FIELDS = {
  poDate:          { label: 'PO date',           get: (po) => po.poDate },
  poExpiry:        { label: 'PO expiry',         get: (po) => po.poExpiry },
  verifiedDate:    { label: 'Verified date',     get: (po) => po.verifiedDate },
  piDate:          { label: 'PI date',           get: (po) => po.piDate },
  challanDate:     { label: 'Challan date',      get: (po) => po.challanDate },
  invoiceDate:     { label: 'Tax invoice date',  get: (po) => po.invoiceDate },
  dispatchDate:    { label: 'Dispatch date',     get: (po) => po.dispatchDate },
  lrDate:          { label: 'LR date',           get: (po) => po.lrDate },
  appointmentDate: { label: 'Appointment date',  get: (po) => po.appointmentDate },
  deliveryDate:    { label: 'Delivery date',     get: (po) => po.deliveryDate },
  grnDate:         { label: 'GRN date',          get: (po) => po.grnDate },
  adviceDate:      { label: 'Payment advice date', get: (po) => po.paymentAdviceDate },
  dueDate:         { label: 'Payment due date',  get: (po) => M.expectedPaymentDate(po) },
};

export const EMPTY = { dateField: 'poDate' };

export function resolveRange(f, today = new Date()) {
  if (f.datePreset && DATE_PRESETS[f.datePreset]) return DATE_PRESETS[f.datePreset].range(today);
  if (f.from || f.to) return { from: f.from || null, to: f.to || null };
  return null;
}

/* ------------------------------------------------------------- applying -- */

export function applyFilters(rows, f = {}, today = new Date()) {
  let out = rows;

  const range = resolveRange(f, today);
  if (range) {
    const get = (DATE_FIELDS[f.dateField ?? 'poDate'] ?? DATE_FIELDS.poDate).get;
    out = out.filter((r) => {
      const v = get(r.po);
      if (!v) return false;
      if (range.from && v < range.from) return false;
      if (range.to && v > range.to) return false;
      return true;
    });
  }

  if (f.band) out = out.filter((r) => r.p.band === f.band);
  if (f.status) out = out.filter((r) => r.p.status === f.status);
  if (f.formatId) out = out.filter((r) => r.po.formatId === f.formatId);
  if (f.platformId) out = out.filter((r) => r.po.platformId === f.platformId);
  if (f.brandId) out = out.filter((r) => r.po.brandId === f.brandId);
  if (f.distributorId) out = out.filter((r) => r.po.distributorId === f.distributorId);
  if (f.locationId) out = out.filter((r) => r.po.locationId === f.locationId);
  if (f.warehouseId) out = out.filter((r) => r.po.warehouseId === f.warehouseId);
  if (f.transporterId) out = out.filter((r) => r.po.transporterId === f.transporterId);
  if (f.logisticsId) out = out.filter((r) => r.po.logisticsId === f.logisticsId);
  if (f.assignedTo) out = out.filter((r) => r.po.assignedTo === f.assignedTo);
  if (f.salesperson) out = out.filter((r) => r.po.salesperson === f.salesperson);
  if (f.paymentStatus) out = out.filter((r) => r.p.paymentStatus === f.paymentStatus);

  if (f.grnStatus === 'done') out = out.filter((r) => r.po.grnDate);
  if (f.grnStatus === 'pending') out = out.filter((r) => !r.po.grnDate);
  if (f.deliveryStatus === 'done') out = out.filter((r) => r.po.deliveryDate);
  if (f.deliveryStatus === 'pending') out = out.filter((r) => !r.po.deliveryDate);

  /* ---- the stages the process documents added ---- */
  if (f.piStatus === 'done') out = out.filter((r) => r.po.piNo);
  if (f.piStatus === 'pending') out = out.filter((r) => !r.po.piNo);

  if (f.readiness === 'full') out = out.filter((r) => r.p.ready.full);
  if (f.readiness === 'part') out = out.filter((r) => r.p.ready.started && !r.p.ready.full);
  if (f.readiness === 'none') out = out.filter((r) => !r.p.ready.started);

  if (f.advanceStatus === 'pending') out = out.filter((r) => r.p.advancePending);
  if (f.advanceStatus === 'received') out = out.filter((r) => r.p.advanceRequired && !r.p.advancePending);
  if (f.advanceStatus === 'exempt') out = out.filter((r) => !r.p.advanceRequired);

  if (f.verification === 'flagged') out = out.filter((r) => M.flaggedChecks(r.po).length);
  if (f.verification === 'correction') out = out.filter((r) => r.p.correctionOpen);
  if (f.verification === 'clean') out = out.filter((r) => r.po.verifiedDate && !M.flaggedChecks(r.po).length);

  if (f.validity === 'clash') out = out.filter((r) => r.p.apptPastValidity);
  if (f.validity === 'extended') out = out.filter((r) => M.extensionCount(r.po) > 0);

  if (f.slaStatus === 'breached') out = out.filter((r) => r.p.sla?.breached);
  if (f.slaStatus === 'met') out = out.filter((r) => r.p.sla && !r.p.sla.breached);

  if (f.ewayStatus === 'missing') out = out.filter((r) => r.po.invoiceNo && !r.po.ewayBillNo);
  if (f.freightStatus === 'pending') out = out.filter((r) => !M.freightFinalised(r.po) && !r.po.dispatchDate);

  if (f.blocked === 'yes') out = out.filter((r) => (r.blockers ?? []).length > 0);

  if (f.minValue) out = out.filter((r) => r.p.value >= Number(f.minValue));
  if (f.maxValue) out = out.filter((r) => r.p.value <= Number(f.maxValue));
  if (f.minQty) out = out.filter((r) => M.poQty(r.po) >= Number(f.minQty));

  if (f.sku) out = out.filter((r) => r.po.lines.some((l) => l.code === f.sku));

  if (f.q) {
    const q = f.q.toLowerCase();
    out = out.filter((r) =>
      [r.po.poNumber, r.platformName, r.formatName, r.po.dcLocation, r.locationName,
       r.distributorName, r.po.piNo, r.po.challanNo, r.po.invoiceNo, r.po.ewayBillNo,
       r.po.grnNo, r.po.vehicleNo, r.po.lrNo, r.po.appointmentRef, r.po.driverName]
        .some((v) => String(v ?? '').toLowerCase().includes(q)) ||
      r.po.lines.some((l) => {
        const d = l.code ? (l.skuDesc ?? '') : (l.rawDesc ?? '');
        return String(l.code ?? '').includes(q) || d.toLowerCase().includes(q);
      })
    );
  }

  const sorters = {
    priority: M.byPriority,
    expiry: (a, b) => String(a.po.poExpiry).localeCompare(String(b.po.poExpiry)),
    poDate: (a, b) => String(b.po.poDate).localeCompare(String(a.po.poDate)),
    valueDesc: (a, b) => b.p.value - a.p.value,
    valueAsc: (a, b) => a.p.value - b.p.value,
    poNumber: (a, b) => a.po.poNumber.localeCompare(b.po.poNumber),
    // The dispatch sheet's loading order, then urgency inside each customer.
    release: (a, b) => a.releaseRank - b.releaseRank || M.byPriority(a, b),
  };
  return f.sort && sorters[f.sort] ? [...out].sort(sorters[f.sort]) : out;
}

/* ------------------------------------------------------- describing them -- */

const LABELS = {
  band: 'Band', status: 'Status', formatId: 'Format', platformId: 'Platform',
  brandId: 'Brand', distributorId: 'Distributor', locationId: 'Location',
  warehouseId: 'Warehouse', transporterId: 'Transporter', logisticsId: 'Logistics',
  assignedTo: 'Assigned', salesperson: 'Salesperson', paymentStatus: 'Payment',
  grnStatus: 'GRN', deliveryStatus: 'Delivery', minValue: 'Min value',
  maxValue: 'Max value', minQty: 'Min qty', sku: 'SKU', q: 'Search',
  piStatus: 'PI', readiness: 'Readiness', advanceStatus: 'Advance',
  verification: 'Verification', validity: 'Validity', slaStatus: 'Response SLA',
  ewayStatus: 'E-way bill', freightStatus: 'Vehicle', blocked: 'Blocked',
};

const REFS = {
  formatId: 'formats', platformId: 'platforms', brandId: 'brands',
  distributorId: 'distributors', locationId: 'locations', warehouseId: 'warehouses',
  transporterId: 'transporters', logisticsId: 'logistics',
  assignedTo: 'people', salesperson: 'people',
};

/** Chips describing what is currently on, each individually removable. */
export function activeChips(f, org) {
  const chips = [];
  const range = resolveRange(f);
  if (range) {
    const fieldLabel = (DATE_FIELDS[f.dateField ?? 'poDate'] ?? DATE_FIELDS.poDate).label;
    const text = f.datePreset
      ? DATE_PRESETS[f.datePreset].label
      : `${range.from ? M.fmtDateShort(range.from) : '…'} – ${range.to ? M.fmtDateShort(range.to) : '…'}`;
    chips.push({ key: 'date', label: `${fieldLabel}: ${text}` });
  }
  for (const [k, v] of Object.entries(f)) {
    if (!v || ['dateField', 'datePreset', 'from', 'to', 'sort'].includes(k)) continue;
    const ref = REFS[k];
    const shown = ref ? (byId(org, ref, v)?.name ?? v) : v;
    chips.push({ key: k, label: `${LABELS[k] ?? k}: ${shown}` });
  }
  return chips;
}

export const countActive = (f) => activeChips(f, { }).length;

export function clearKey(f, key) {
  const next = { ...f };
  if (key === 'date') { delete next.datePreset; delete next.from; delete next.to; }
  else delete next[key];
  return next;
}

/* ---------------------------------------------------------------- drawer -- */

const sel = (name, label, options, current, placeholder = 'Any') => `
  <div class="form-row">
    <label for="flt-${name}">${esc(label)}</label>
    <select class="inp" id="flt-${name}" data-flt="${name}">
      <option value="">${esc(placeholder)}</option>
      ${options
        .map((o) => `<option value="${esc(o.value)}" ${current === o.value ? 'selected' : ''}>${esc(o.label)}</option>`)
        .join('')}
    </select>
  </div>`;

const refOptions = (org, type) => activeOf(org, type).map((r) => ({ value: r.id, label: r.name }));

/** The full filter panel. Frequently used filters live on the page itself. */
export function filterDrawer(f, org, skuList = []) {
  const platformOpts = (f.formatId
    ? activeOf(org, 'platforms').filter((p) => p.formatId === f.formatId)
    : activeOf(org, 'platforms')
  ).map((p) => ({ value: p.id, label: p.name }));

  return `
  <div class="drawer-head">
    <div>
      <div class="drawer-title">Filters</div>
      <div class="drawer-sub">Combine as many as you need</div>
    </div>
    <button class="btn" data-close-drawer>Close</button>
  </div>
  <div class="drawer-body">

    <div>
      <div class="sec-row"><h2 class="sec">Date</h2></div>
      <div class="card">
        ${sel('dateField', 'Apply date to',
          Object.entries(DATE_FIELDS).map(([k, v]) => ({ value: k, label: v.label })),
          f.dateField ?? 'poDate', 'PO date')}
        <div class="chip-row" style="margin:var(--s3) 0">
          ${Object.entries(DATE_PRESETS)
            .map(([k, v]) => `<button class="fchip" data-preset="${k}" data-on="${f.datePreset === k}">${esc(v.label)}</button>`)
            .join('')}
        </div>
        <div class="form-grid">
          <div class="form-row"><label for="flt-from">From</label>
            <input class="inp" id="flt-from" type="date" data-flt="from" value="${esc(f.from ?? '')}"></div>
          <div class="form-row"><label for="flt-to">To</label>
            <input class="inp" id="flt-to" type="date" data-flt="to" value="${esc(f.to ?? '')}"></div>
        </div>
      </div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Business</h2></div>
      <div class="card"><div class="form-grid">
        ${sel('formatId', 'Format', refOptions(org, 'formats'), f.formatId, 'All formats')}
        ${sel('platformId', 'Platform / customer', platformOpts, f.platformId, 'All platforms')}
        ${sel('brandId', 'Brand', refOptions(org, 'brands'), f.brandId, 'All brands')}
        ${sel('distributorId', 'Distributor', refOptions(org, 'distributors'), f.distributorId)}
        ${sel('locationId', 'Location', refOptions(org, 'locations'), f.locationId)}
        ${sel('warehouseId', 'Warehouse', refOptions(org, 'warehouses'), f.warehouseId)}
      </div></div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Status</h2></div>
      <div class="card"><div class="form-grid">
        ${sel('status', 'PO status', M.STATUSES.map((s) => ({ value: s, label: s })), f.status)}
        ${sel('paymentStatus', 'Payment status',
          Object.values(M.PAYMENT_STATUS).map((s) => ({ value: s, label: s })), f.paymentStatus)}
        ${sel('grnStatus', 'GRN status',
          [{ value: 'done', label: 'GRN done' }, { value: 'pending', label: 'GRN pending' }], f.grnStatus)}
        ${sel('deliveryStatus', 'Delivery status',
          [{ value: 'done', label: 'Delivered' }, { value: 'pending', label: 'Not delivered' }], f.deliveryStatus)}
      </div></div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Process</h2>
        <span class="sec-note">The stages the flow document defines</span></div>
      <div class="card"><div class="form-grid">
        ${sel('verification', 'Verification',
          [{ value: 'clean', label: 'Verified, no flags' },
           { value: 'flagged', label: 'Has a flagged check point' },
           { value: 'correction', label: 'With buyer for correction' }], f.verification)}
        ${sel('piStatus', 'Proforma invoice',
          [{ value: 'done', label: 'PI raised' }, { value: 'pending', label: 'No PI yet' }], f.piStatus)}
        ${sel('readiness', 'Readiness',
          [{ value: 'full', label: 'Fully ready' }, { value: 'part', label: 'Part ready' },
           { value: 'none', label: 'Nothing ready' }], f.readiness)}
        ${sel('advanceStatus', 'Advance payment',
          [{ value: 'pending', label: 'Advance pending' }, { value: 'received', label: 'Advance received' },
           { value: 'exempt', label: 'Exempt state' }], f.advanceStatus)}
        ${sel('freightStatus', 'Vehicle',
          [{ value: 'pending', label: 'Not finalised' }], f.freightStatus)}
        ${sel('ewayStatus', 'E-way bill',
          [{ value: 'missing', label: 'Invoiced without one' }], f.ewayStatus)}
        ${sel('validity', 'PO validity',
          [{ value: 'clash', label: 'Appointment past expiry' },
           { value: 'extended', label: 'Has been extended' }], f.validity)}
        ${sel('slaStatus', 'Response SLA',
          [{ value: 'breached', label: 'Missed' }, { value: 'met', label: 'Met' }], f.slaStatus)}
        ${sel('blocked', 'Blocked', [{ value: 'yes', label: 'Something is blocking it' }], f.blocked)}
      </div></div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Logistics &amp; people</h2></div>
      <div class="card"><div class="form-grid">
        ${sel('transporterId', 'Transporter', refOptions(org, 'transporters'), f.transporterId)}
        ${sel('logisticsId', 'Logistics partner', refOptions(org, 'logistics'), f.logisticsId)}
        ${sel('assignedTo', 'Assigned person', refOptions(org, 'people'), f.assignedTo)}
        ${sel('salesperson', 'Salesperson', refOptions(org, 'people'), f.salesperson)}
      </div></div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Value, quantity &amp; SKU</h2></div>
      <div class="card"><div class="form-grid">
        <div class="form-row"><label for="flt-minValue">Min PO value (₹)</label>
          <input class="inp" id="flt-minValue" type="number" data-flt="minValue" value="${esc(f.minValue ?? '')}"></div>
        <div class="form-row"><label for="flt-maxValue">Max PO value (₹)</label>
          <input class="inp" id="flt-maxValue" type="number" data-flt="maxValue" value="${esc(f.maxValue ?? '')}"></div>
        <div class="form-row"><label for="flt-minQty">Min quantity</label>
          <input class="inp" id="flt-minQty" type="number" data-flt="minQty" value="${esc(f.minQty ?? '')}"></div>
        ${sel('sku', 'SKU', skuList.slice(0, 300).map((s) => ({ value: s.code, label: `${s.code} — ${s.desc}` })), f.sku)}
      </div></div>
    </div>

    <div class="form-actions">
      <button class="btn" data-v="quiet" id="filters-reset">Reset all</button>
      <button class="btn" data-v="primary" data-close-drawer data-autofocus>Show results</button>
    </div>
  </div>`;
}
