/** Charliee PO Console — routing, filters, step forms, ingestion, export. */

import { SKU_BY_CODE, SKUS } from './generated/seed.js';
import * as M from './lib/model.js';
import * as S from './lib/store.js';
import * as F from './lib/filters.js';
import { ENTITIES, byId, nameOf, activeOf, approvedTransporters } from './lib/org.js';
import { $, $$, esc, glyph, toast, openDrawer, closeDrawer, drawerOpen } from './lib/ui.js';

import { dashboardView } from './views/dashboard.js';
import { poListView, poDetailView } from './views/pos.js';
import { grnView, appointmentsView, deliveriesView } from './views/modules.js';
import { dispatchView } from './views/dispatch.js';
import { mastersView, entityForm, healthView, catalogueView } from './views/admin.js';
import { reportsView, REPORTS } from './views/reports.js';
import { uploadView, reviewSheet } from './views/upload.js';

/* ----------------------------------------------------------------- state -- */

let filter = { ...F.EMPTY, sort: 'priority' };
let masterTab = 'formats';
let masterQ = '';
let catTab = 'sku';
let catQ = '';
let reportKey = 'po';
let pendingPo = null;
let skipScroll = false;   // set when a re-render must not jump the page

const today = () => new Date();

/** Rows decorated with org names, used by every view. */
function rows() {
  const org = S.getOrg();
  return S.decorated().map((r) => ({
    ...r,
    transporterName: nameOf(org, 'transporters', r.po.transporterId),
    logisticsName: nameOf(org, 'logistics', r.po.logisticsId),
  }));
}

const filtered = () => F.applyFilters(rows(), filter, today());

/* ---------------------------------------------------------------- routes -- */

const ROUTES = {
  '/dashboard':   { title: 'Dashboard', sub: 'Live overview — every tile opens its list' },
  '/pos':         { title: 'Purchase orders', sub: 'Search, filter, sort, export' },
  '/dispatch':    { title: 'Dispatch desk', sub: 'The nineteen workings, as live queues' },
  '/grn':         { title: 'GRN', sub: 'Receipts and quantity reconciliation' },
  '/appointments':{ title: 'Appointments', sub: 'Dock slots — today, upcoming, missed' },
  '/deliveries':  { title: 'Deliveries', sub: 'Dispatch → delivery → GRN' },
  '/masters':     { title: 'Brands & platforms', sub: 'Add or archive without a deploy' },
  '/catalogue':   { title: 'Catalogue', sub: 'SKU master, rate card, code map' },
  '/health':      { title: 'Data health', sub: 'Every issue is a record with a fix' },
  '/reports':     { title: 'Reports & analytics', sub: 'Filter, view, export' },
  '/upload':      { title: 'Add PO', sub: 'Upload a document or enter one manually' },
};

function currentRoute() {
  const h = location.hash.replace(/^#/, '') || '/dashboard';
  if (h.startsWith('/po/')) return { key: '/po/', id: h.slice(4) };
  return { key: ROUTES[h] ? h : '/dashboard' };
}

function render() {
  const r = currentRoute();
  const org = S.getOrg();
  const view = $('#view');

  if (r.key === '/po/') {
    const row = rows().find((x) => x.po.id === r.id || x.po.poNumber === r.id);
    if (!row) { location.hash = '#/pos'; return; }
    $('#page-title').textContent = row.po.poNumber;
    $('#page-sub').textContent = `${row.formatName} · ${row.platformName}`;
    view.innerHTML = poDetailView(row, org, S.getActivity(row.po.id));
  } else {
    const def = ROUTES[r.key];
    $('#page-title').textContent = def.title;
    $('#page-sub').textContent = def.sub;
    const all = rows();

    switch (r.key) {
      case '/dashboard':    view.innerHTML = dashboardView(all, org, today()); break;
      case '/pos':          view.innerHTML = poListView(filtered(), filter, org, all.length); break;
      case '/dispatch':     view.innerHTML = dispatchView(all, org, today()); break;
      case '/grn':          view.innerHTML = grnView(all, today()); break;
      case '/appointments': view.innerHTML = appointmentsView(all, today()); break;
      case '/deliveries':   view.innerHTML = deliveriesView(all, today()); break;
      case '/masters':      view.innerHTML = mastersView(org, S.getPos(), masterTab, masterQ); break;
      case '/catalogue':    view.innerHTML = catalogueView(catTab, catQ); break;
      case '/health':       view.innerHTML = healthView(all, S.getResolutions()); break;
      case '/reports':      view.innerHTML = reportsView(filtered(), filter, org, reportKey); break;
      case '/upload':       view.innerHTML = uploadView(org); break;
    }
  }

  $$('.nav a').forEach((a) => {
    const href = a.getAttribute('href');
    const active = href === '#' + r.key || (r.key === '/po/' && href === '#/pos');
    active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  navCounts();
  const gs = $('#global-search');
  if (gs && gs.value !== (filter.q ?? '')) gs.value = filter.q ?? '';
  if (r.key === '/upload') wireUpload();
  if (!skipScroll) window.scrollTo({ top: 0 });
  skipScroll = false;
}

function navCounts() {
  const all = rows();
  const set = (id, n, tone) => {
    const el = $(id);
    if (!el) return;
    el.textContent = String(n);
    el.hidden = n === 0;
    if (tone) el.setAttribute('data-band', tone);
  };
  set('#n-pos', all.filter((r) => r.p.band === 'breach' || r.p.band === 'act').length,
    all.some((r) => r.p.band === 'breach') ? 'breach' : 'act');
  set('#n-grn', all.filter((r) => r.po.dispatchDate && !r.po.grnDate).length);
  // The desk's own backlog: everything verified but not yet out of the gate.
  set('#n-dispatch',
    all.filter((r) => !M.TERMINAL_STATUSES.has(r.p.status) && !r.po.dispatchDate &&
      (r.po.verifiedDate || r.p.correctionOpen || !r.po.piNo)).length,
    all.some((r) => r.p.sla?.breached && !r.po.piNo) ? 'breach' : 'act');
  set('#n-appt', all.filter((r) => r.po.appointmentDate === M.toISO(today()) && !r.po.grnDate).length);
  set('#n-del', all.filter((r) => r.po.dispatchDate && !r.po.deliveryDate).length);
  set('#n-health', all.filter((r) => r.po.lines.some((l) => l.unresolved)).length);
}

/* ----------------------------------------------------------- step forms -- */

/**
 * One form per stage of the documented flow. Fields carry the document's own
 * names — "Tax invoice", "LR number", "Number of packages" — so what is on the
 * screen matches what is on the paper.
 */
const STEP_FIELDS = {
  verify: [{ k: 'verifiedBy', label: 'Verified by', ref: 'people' }],

  correction: [
    { k: '_reason', label: 'What the buyer must correct', required: true, area: true },
  ],

  'correction-received': [
    { k: '_revised', label: 'Revised PO number (if reissued)', mono: true },
    { k: 'poDate', label: 'PO date', type: 'date' },
    { k: 'poExpiry', label: 'PO validity / expiry', type: 'date' },
  ],

  pi: [
    { k: 'piNo', label: 'Proforma invoice number', required: true, mono: true },
    { k: 'piDate', label: 'PI date', type: 'date', required: true },
    { k: 'piAmount', label: 'PI amount (₹)', type: 'number' },
  ],

  advance: [
    { k: 'advanceAmount', label: 'Advance received (₹)', type: 'number', required: true },
    { k: 'advanceReceivedDate', label: 'Received on', type: 'date', required: true },
    { k: 'advanceUtr', label: 'UTR reference', mono: true },
  ],

  challan: [
    { k: 'challanNo', label: 'Delivery challan number', mono: true },
    { k: 'challanDate', label: 'Challan / readiness date', type: 'date', required: true },
    { k: 'segregatedBy', label: 'Segregated by', ref: 'people' },
    { k: 'segregationVerifiedBy', label: 'Verified against PI by', ref: 'people' },
  ],

  invoice: [
    { k: 'invoiceNo', label: 'Tax invoice number', required: true, mono: true },
    { k: 'invoiceDate', label: 'Tax invoice date', type: 'date', required: true },
    { k: 'invoiceAmount', label: 'Tax invoice amount (₹)', type: 'number' },
    { k: 'ewayBillNo', label: 'E-way bill number', mono: true },
    { k: 'ewayBillDate', label: 'E-way bill date', type: 'date' },
    { k: 'piSignatures', label: 'Signatures on the PI', type: 'number' },
    { k: 'paymentTermDays', label: 'Payment terms (days)', type: 'number' },
  ],

  dispatch: [
    { k: 'transporterId', label: 'Transporter', ref: 'transporters' },
    { k: 'logisticsId', label: 'Logistics partner', ref: 'logistics' },
    { k: 'vehicleNo', label: 'Vehicle number', mono: true },
    { k: 'driverName', label: 'Driver name' },
    { k: 'driverMobile', label: 'Driver mobile', mono: true },
    { k: 'driverLicence', label: 'Driving licence', mono: true },
    { k: 'qcBy', label: 'Vehicle inspected by (QC)', ref: 'people' },
    { k: 'dispatchDate', label: 'Material dispatch date', type: 'date', required: true },
    { k: 'lrNo', label: 'LR number', mono: true },
    { k: 'lrDate', label: 'LR date', type: 'date' },
    { k: 'packages', label: 'Number of packages', type: 'number' },
  ],

  appointment: [
    { k: 'appointmentDate', label: 'Appointment date', type: 'date', required: true },
    { k: 'appointmentTime', label: 'Time slot', type: 'time' },
    { k: 'appointmentRef', label: 'Appointment reference', mono: true },
  ],

  extension: [
    { k: '_newExpiry', label: 'New PO validity date', type: 'date', required: true },
    { k: '_newAppointment', label: 'New appointment date', type: 'date' },
    { k: '_note', label: 'Note', area: true },
  ],

  delivery: [
    { k: 'deliveryDate', label: 'Delivered on', type: 'date', required: true },
    { k: 'deliveryConfirmedBy', label: 'Confirmed by (customer)' },
    { k: 'deliveryConfirmationRef', label: 'Confirmation reference' },
  ],

  grn: [
    { k: 'grnNo', label: 'GRN number', required: true, mono: true },
    { k: 'grnDate', label: 'GRN date', type: 'date', required: true },
    { k: 'grnRemarks', label: 'Remarks', area: true },
  ],

  payment: [
    { k: 'paymentAdviceDate', label: 'Payment advice date', type: 'date' },
    { k: 'paymentAdviceAmount', label: 'Advice amount (₹)', type: 'number' },
    { k: 'amountReceived', label: 'Amount received (₹)', type: 'number', required: true },
    { k: 'paymentReceivedDate', label: 'Payment received on', type: 'date', required: true },
    { k: 'utrRef', label: 'UTR reference', mono: true },
    { k: 'debitNoteNo', label: 'Debit note number', mono: true },
    { k: 'deductionAmount', label: 'Deduction (₹)', type: 'number' },
    { k: 'deductionReason', label: 'Deduction reason' },
  ],

  edit: [
    { k: 'poExpiry', label: 'PO expiry', type: 'date' },
    { k: 'receiptChannel', label: 'Received via', options: M.W.RECEIPT_CHANNELS },
    { k: 'dcLocation', label: 'DC / location' },
    { k: 'dcCode', label: 'DC code', mono: true },
    { k: 'distributorId', label: 'Distributor', ref: 'distributors' },
    { k: 'locationId', label: 'Location', ref: 'locations' },
    { k: 'warehouseId', label: 'Dispatch warehouse', ref: 'warehouses' },
    { k: 'assignedTo', label: 'Assigned to', ref: 'people' },
    { k: 'salesperson', label: 'Salesperson', ref: 'people' },
    { k: 'paymentTermDays', label: 'Payment terms (days)', type: 'number' },
  ],
};

const STEP_TITLE = { ...M.STEP_LABEL, edit: 'Edit PO details', freight: 'Vehicle & freight' };

/** A per-line quantity column, used by readiness, invoicing, dispatch and GRN. */
function qtyTable(po, cols, { title, note }) {
  const lines = po.lines.filter((l) => !l.unresolved);
  if (!lines.length) return '';
  return `
    <div>
      <div class="sec-row"><h2 class="sec">${esc(title)}</h2>
        ${note ? `<span class="sec-note">${esc(note)}</span>` : ''}</div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>SKU</th>${cols.map((c) => `<th class="num">${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${lines.map((l) => `<tr>
          <td><b>${esc(l.code)}</b> ${esc(SKU_BY_CODE.get(l.code)?.desc ?? '')}</td>
          ${cols.map((c) => c.input
            ? `<td><input class="inp num-inp" type="number" min="0" data-line="${esc(c.key)}"
                 data-id="${esc(l.id)}" value="${c.value(l)}"></td>`
            : `<td class="num">${M.qtyFmt(c.value(l))}</td>`).join('')}
        </tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

/** The nine check points, as a tri-state each. This is stage 2, on screen. */
function checkpointSheet(po, formatName) {
  const req = M.W.checkpointsFor(formatName);
  const skipped = M.W.CHECKPOINTS.filter((c) => !req.includes(c));
  const read = req.filter((c) => po.verification?.[c.k]).length;

  return `
    <div>
      <div class="sec-row"><h2 class="sec">Check points</h2>
        <span class="sec-note" id="check-count" data-total="${req.length}">${read} of ${req.length} read${
          skipped.length ? ` · ${skipped.length} not required for ${esc(formatName)}` : ''}</span></div>
      <div class="card">
        <div class="chip-row" style="margin-bottom:var(--s3)">
          <button type="button" class="btn btn-sm" data-check-all="ok">Mark all OK</button>
          <button type="button" class="btn btn-sm" data-v="quiet" data-check-all="">Clear</button>
        </div>
        <div class="checks">
          ${req.map((c) => {
            const v = po.verification?.[c.k] ?? '';
            return `<div class="check-row">
              <span class="check-l">${esc(c.label)}</span>
              <span class="seg" role="group" aria-label="${esc(c.label)}">
                <button type="button" class="seg-b" data-check="${esc(c.k)}" data-val="ok"
                  aria-pressed="${v === 'ok'}">OK</button>
                <button type="button" class="seg-b" data-check="${esc(c.k)}" data-val="flag"
                  aria-pressed="${v === 'flag'}">Flag</button>
              </span>
            </div>`;
          }).join('')}
        </div>
        <p class="hint" style="max-width:60ch">
          Most POs are correct: mark all OK, then flag the one line that is not. A flagged check
          point sends the PO back to the buyer instead of letting it move on.
        </p>
      </div>
    </div>`;
}

/**
 * Keep the "n of 9 read" note honest as the buttons are clicked. Without it,
 * a bulk action gives no feedback at all — the reader has to count the sheet.
 */
function refreshCheckCount() {
  const note = $('#check-count');
  if (!note) return;
  const total = Number(note.dataset.total) || 0;
  const keys = new Set($$('.drawer [data-check][aria-pressed="true"]').map((b) => b.dataset.check));
  note.textContent = note.textContent.replace(/^\d+ of \d+ read/, `${keys.size} of ${total} read`);
}

/** Quotations, the negotiated rate, and which vendor won. */
function freightSheet(po, org) {
  const quotes = M.freightQuotes(po);
  const vt = (id) => nameOf(org, 'vehicleTypes', id);
  return `
  <div class="drawer-head">
    <div><div class="drawer-title">Vehicle &amp; freight</div>
      <div class="drawer-sub">${esc(po.poNumber)} · quotations, negotiation, confirmation</div></div>
    <button class="btn" data-close-drawer>Close</button>
  </div>
  <div class="drawer-body">
    ${quotes.length ? `
    <div>
      <div class="sec-row"><h2 class="sec">Quotations</h2>
        <span class="sec-note">${quotes.length} collected from approved vendors</span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Vendor</th><th>Route</th><th>Vehicle</th><th class="num">Weight</th>
          <th class="num">CBM</th><th class="num">Rate</th><th></th></tr></thead>
        <tbody>${quotes.map((q) => `<tr ${po.freight.finalVendor === q.vendor ? 'class="tr-total"' : ''}>
          <td><b>${esc(q.vendor)}</b>${po.freight.finalVendor === q.vendor ? ' <span class="tag" data-tone="clear">Finalised</span>' : ''}</td>
          <td class="sm">${esc(q.pickup ?? '—')} → ${esc(q.drop ?? '—')}<div class="td-sub">${esc(q.timing ?? '')}</div></td>
          <td class="sm">${esc(vt(q.vehicleType))}<div class="td-sub">${q.capacityKg ? M.qtyFmt(q.capacityKg) + ' kg cap' : ''}</div></td>
          <td class="num">${q.weightKg ? M.qtyFmt(q.weightKg) : '—'}</td>
          <td class="num">${q.cbm ?? '—'}</td>
          <td class="num">${M.inrFull(q.rate, 0)}</td>
          <td class="row-actions">
            <button class="btn btn-sm" data-v="primary" data-finalise-quote="${esc(q.id)}" data-po="${esc(po.id)}">Finalise</button>
            <button class="btn btn-sm" data-v="quiet" data-drop-quote="${esc(q.id)}" data-po="${esc(po.id)}">Remove</button>
          </td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>` : `<div class="mini-empty">No quotations yet. The sheet wants at least one before a vehicle is finalised.</div>`}

    <div>
      <div class="sec-row"><h2 class="sec">Add a quotation</h2>
        <span class="sec-note">Every field the sheet asks the vendor for</span></div>
      <div class="card"><div class="form-grid">
        ${M.W.QUOTE_FIELDS.map((f) => {
          if (f.k === 'vendor') {
            return `<div class="form-row"><label for="q-vendor">Vendor *</label>
              <select class="inp" id="q-vendor" data-q="vendor">
                ${approvedTransporters(org).map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
              </select></div>`;
          }
          if (f.k === 'vehicleType') {
            return `<div class="form-row"><label for="q-vehicleType">Vehicle category</label>
              <select class="inp" id="q-vehicleType" data-q="vehicleType">
                <option value="">— any —</option>
                ${activeOf(org, 'vehicleTypes').map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
              </select></div>`;
          }
          const preset = f.k === 'drop' ? po.dcLocation
            : f.k === 'pickup' ? nameOf(org, 'warehouses', po.warehouseId) : '';
          return `<div class="form-row"><label for="q-${f.k}">${esc(f.label)}${f.required ? ' *' : ''}</label>
            <input class="inp" id="q-${f.k}" data-q="${f.k}" type="${f.type ?? 'text'}"
              value="${esc(preset === '—' ? '' : preset)}"></div>`;
        }).join('')}
      </div>
      <div class="form-actions" style="margin-top:var(--s4)">
        <button class="btn" data-v="primary" data-add-quote="${esc(po.id)}">Add quotation</button>
      </div></div>
    </div>

    ${M.freightFinalised(po) ? `
    <div class="card">
      <div class="sec-row"><h2 class="sec">Finalised</h2></div>
      <div class="field-grid">
        <div><div class="field-k">Vendor</div><div class="field-v">${esc(po.freight.finalVendor)}</div></div>
        <div><div class="field-k">Agreed rate</div><div class="field-v">${esc(M.inrFull(po.freight.finalRate, 0))}</div></div>
        <div><div class="field-k">Saved on quote</div><div class="field-v">${esc(M.inrFull(M.freightSaving(po) ?? 0, 0))}</div></div>
      </div>
    </div>` : ''}
  </div>`;
}

function stepForm(poId, step) {
  const po = S.getPo(poId);
  const org = S.getOrg();
  const row = rows().find((r) => r.po.id === poId);
  if (step === 'freight') return freightSheet(po, org);

  const fields = STEP_FIELDS[step] ?? [];
  const t = M.toISO(today());

  const input = (f) => {
    if (f.ref) {
      return `<select class="inp" id="sf-${f.k}" data-field="${f.k}">
        <option value="">— none —</option>
        ${activeOf(org, f.ref).map((o) => `<option value="${esc(o.id)}" ${po[f.k] === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
      </select>`;
    }
    if (f.options) {
      return `<select class="inp" id="sf-${f.k}" data-field="${f.k}">
        ${f.options.map((o) => `<option value="${esc(o)}" ${po[f.k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
      </select>`;
    }
    if (f.area) {
      return `<textarea class="inp" id="sf-${f.k}" data-field="${f.k}" rows="2">${esc(f.k.startsWith('_') ? '' : (po[f.k] ?? ''))}</textarea>`;
    }
    const stored = f.k.startsWith('_') ? '' : po[f.k];
    const val = f.type === 'date' ? (stored ?? t) : (stored ?? '');
    return `<input class="inp ${f.mono ? 'mono' : ''}" id="sf-${f.k}" data-field="${f.k}"
      type="${f.type ?? 'text'}" value="${esc(val)}">`;
  };

  /* ---- the per-stage extras ---- */
  let extra = '';
  let banner = '';

  if (step === 'verify') {
    extra = checkpointSheet(po, row?.formatName);
    if (row?.formatName === 'General Trade')
      banner = `<div class="banner" data-band="act"><span>${glyph('act')}</span>
        <span><b>General Trade.</b> The sheet sends GT straight to the proforma invoice after verification —
        only the four commercial check points are required.</span></div>`;
  }

  if (step === 'correction') {
    const req = M.W.checkpointsFor(row?.formatName);
    extra = `
      <div>
        <div class="sec-row"><h2 class="sec">What is wrong</h2>
          <span class="sec-note">Tick every check point that failed</span></div>
        <div class="card"><div class="checks">
          ${req.map((c) => `<label class="check-row check-pick">
            <span class="check-l">${esc(c.label)}</span>
            <input type="checkbox" data-cfield="${esc(c.k)}"
              ${po.verification?.[c.k] === 'flag' ? 'checked' : ''}>
          </label>`).join('')}
        </div></div>
      </div>`;
    banner = `<div class="banner" data-band="act"><span>${glyph('act')}</span>
      <span><b>The PO goes back to the buyer.</b> It stops counting as ours to progress until the
      corrected document returns, and the verification is cleared — it described a PO that is being replaced.</span></div>`;
  }

  if (step === 'correction-received') {
    const open = M.W.openCorrection(po);
    banner = `<div class="banner"><span>${glyph('track')}</span>
      <span><b>Sent ${esc(M.fmtDate(String(open?.sentAt ?? '').slice(0, 10)))}.</b>
      ${esc(open?.reason ?? 'Awaiting the corrected PO.')} Re-verify once it is recorded.</span></div>`;
  }

  if (step === 'challan') {
    const direct = row?.ctx?.distributor?.directInvoice;
    if (direct)
      banner = `<div class="banner" data-band="act"><span>${glyph('act')}</span>
        <span><b>${esc(row.distributorName)} bills direct.</b> No delivery challan is raised —
        record the readiness and leave the challan number blank.</span></div>`;
    extra = qtyTable(po, [
      { label: 'PO qty', value: (l) => l.poQty },
      { label: 'Ready', key: 'readyQty', input: true, value: (l) => l.readyQty ?? l.poQty },
    ], { title: 'Ready & pending quantity', note: 'Pending is whatever the PO asked for and is not ready' });
  }

  if (step === 'invoice') {
    extra = qtyTable(po, [
      { label: 'PO qty', value: (l) => l.poQty },
      { label: 'Ready', value: (l) => l.readyQty ?? 0 },
      { label: 'Invoiced', key: 'invoiceQty', input: true, value: (l) => l.invoiceQty ?? l.readyQty ?? l.poQty },
    ], { title: 'Invoice quantity', note: 'Bills what is ready, not what was ordered' });
    banner = `<div class="banner"><span>${glyph('track')}</span>
      <span><b>The e-way bill follows the tax invoice.</b> The sheet generates it only after the customer
      confirms the invoice — record it here once it exists.</span></div>`;
  }

  if (step === 'dispatch')
    extra = qtyTable(po, [
      { label: 'Invoiced', value: (l) => l.invoiceQty ?? l.poQty },
      { label: 'Dispatched', key: 'dispatchedQty', input: true, value: (l) => l.dispatchedQty ?? l.invoiceQty ?? l.poQty },
    ], { title: 'Dispatched quantity', note: 'Defaults to the invoiced quantity' });

  if (step === 'appointment' && po.poExpiry)
    banner = `<div class="banner" data-band="act"><span>${glyph('act')}</span>
      <span><b>Check the PO is valid on the appointment date.</b> The PO expires
      <b>${esc(M.fmtDate(po.poExpiry))}</b>. A slot after that needs the validity extended first.</span></div>`;

  if (step === 'extension') {
    banner = `<div class="banner" data-band="${M.appointmentBeyondValidity(po) ? 'breach' : 'act'}"><span>${glyph('act')}</span>
      <span><b>Two dates move together.</b> Request the extension from the buyer, then record the new
      validity and the new appointment date in one go — the flow treats them as one update.</span></div>`;
    extra = M.extensionCount(po) ? `
      <div>
        <div class="sec-row"><h2 class="sec">Earlier extensions</h2></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>From</th><th>To</th><th>Appointment</th><th>Note</th></tr></thead>
          <tbody>${po.validityHistory.map((v) => `<tr>
            <td>${esc(M.fmtDate(v.from))}</td><td>${esc(M.fmtDate(v.to))}</td>
            <td>${v.apptTo ? esc(M.fmtDate(v.apptTo)) : '—'}</td>
            <td class="sm">${esc(v.note ?? '')}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>` : '';
  }

  if (step === 'delivery')
    banner = `<div class="banner"><span>${glyph('track')}</span>
      <span><b>Confirmation comes from the customer.</b> The sheet takes it on email against PO quantity,
      invoice quantity, received quantity and remarks — the GRN then reconciles those numbers.</span></div>`;

  if (step === 'grn')
    extra = qtyTable(po, [
      { label: 'PO qty', value: (l) => l.poQty },
      { label: 'Invoice qty', value: (l) => l.invoiceQty ?? l.dispatchedQty ?? l.poQty },
      { label: 'Received', key: 'receivedQty', input: true, value: (l) => l.receivedQty ?? l.dispatchedQty ?? l.poQty },
      { label: 'Accepted', key: 'acceptedQty', input: true, value: (l) => l.acceptedQty ?? l.dispatchedQty ?? l.poQty },
    ], { title: 'PO → invoice → received → accepted', note: 'Rejected is received minus accepted' });

  if (step === 'advance')
    banner = `<div class="banner" data-band="act"><span>${glyph('act')}</span>
      <span><b>${esc(row?.locationName ?? 'This state')} is not exempt.</b> The sheet requires the advance
      before the order proceeds — Gujarat and Maharashtra parties are the only exceptions.</span></div>`;

  const blocked = row ? M.blockersFor(po, step, row.ctx) : [];

  return `
  <div class="drawer-head">
    <div><div class="drawer-title">${esc(STEP_TITLE[step] ?? step)}</div>
      <div class="drawer-sub">${esc(po.poNumber)} · ${esc(nameOf(org, 'platforms', po.platformId))}</div></div>
    <button class="btn" data-close-drawer>Cancel</button>
  </div>
  <div class="drawer-body">
    ${banner}
    ${blocked.length ? `<div class="banner"><span>${glyph('breach')}</span>
      <span><b>Still outstanding.</b> ${blocked.map((b) => esc(b.why)).join(' · ')}.</span></div>` : ''}
    ${fields.length
      ? `<div class="card"><div class="form-grid">
          ${fields.map((f) => `<div class="form-row" ${f.area ? 'style="grid-column:1/-1"' : ''}>
            <label for="sf-${f.k}">${esc(f.label)}${f.required ? ' *' : ''}</label>${input(f)}
          </div>`).join('')}
        </div></div>`
      : ''}
    ${extra}
    <div class="form-actions">
      <button class="btn" data-close-drawer>Cancel</button>
      <button class="btn" data-v="primary" data-save-step="${esc(step)}" data-po="${esc(poId)}" data-autofocus>
        ${step === 'correction' ? 'Send to buyer' : 'Save'}
      </button>
    </div>
  </div>`;
}

function saveStep(poId, step) {
  const po = S.getPo(poId);
  const fields = STEP_FIELDS[step] ?? [];
  const patch = {};
  const local = {};

  for (const f of fields) {
    const el = $(`[data-field="${f.k}"]`);
    if (!el) continue;
    const v = String(el.value ?? '').trim();
    if (f.required && !v) { toast(`${f.label} is required`); el.focus(); return; }
    const parsed = v === '' ? null : f.type === 'number' ? Number(v) : v;
    if (f.k.startsWith('_')) local[f.k] = parsed;
    else patch[f.k] = parsed;
  }

  // Per-line quantity columns, whichever the stage exposed.
  for (const el of $$('[data-line]')) {
    const line = po.lines.find((l) => l.id === el.dataset.id);
    if (line) line[el.dataset.line] = Number(el.value || 0);
  }

  /* ---- stage 2: the check points and the correction loop ---- */
  if (step === 'verify') {
    const marks = {};
    for (const b of $$('[data-check][aria-pressed="true"]')) marks[b.dataset.check] = b.dataset.val;
    const required = M.W.checkpointsFor(rows().find((r) => r.po.id === poId)?.formatName);
    const missing = required.filter((c) => !marks[c.k]);
    if (missing.length) return toast(`${missing.length} check point${missing.length > 1 ? 's' : ''} not read`);
    patch.verification = marks;
    const flagged = required.filter((c) => marks[c.k] === M.W.CHECK_STATE.FLAG);
    if (flagged.length) {
      S.updatePo(poId, patch, `Verification flagged ${flagged.length} check point${flagged.length > 1 ? 's' : ''}`);
      closeDrawer();
      openDrawer(stepForm(poId, 'correction'));
      return toast(`${flagged.length} check point${flagged.length > 1 ? 's' : ''} flagged — send it back`);
    }
    patch.verifiedDate = M.toISO(today());
    // The acknowledgement clock is stamped once. Re-verifying after a
    // correction must not rewrite it, or the SLA measures the wrong gap.
    if (!po.acknowledgedAt) patch.acknowledgedAt = new Date().toISOString();
  }

  if (step === 'correction') {
    const picked = $$('[data-cfield]:checked').map((el) => el.dataset.cfield);
    const labels = picked.map((k) => M.W.CHECKPOINTS.find((c) => c.k === k)?.label ?? k);
    S.updatePo(poId, patch);
    S.sendForCorrection(poId, { reason: local._reason, fields: labels });
    closeDrawer(); render();
    return toast(`${po.poNumber} sent back to the buyer`);
  }

  if (step === 'correction-received') {
    S.receiveCorrection(poId, { revisedPoNumber: local._revised, po: patch });
    closeDrawer(); render();
    openDrawer(stepForm(poId, 'verify'));
    return toast('Corrected PO recorded — verify it again');
  }

  if (step === 'extension') {
    if (local._newExpiry <= po.poExpiry) return toast('The new validity must be later than the current one');
    S.extendValidity(poId, {
      newExpiry: local._newExpiry, newAppointment: local._newAppointment, note: local._note,
    });
    closeDrawer(); render();
    return toast(`Validity extended to ${M.fmtDate(local._newExpiry)}`);
  }

  /* ---- defaults the documents imply ---- */
  if (step === 'pi') {
    if (patch.piAmount == null) patch.piAmount = M.poValue(po);
    if (!po.piPreparedAt) patch.piPreparedAt = new Date().toISOString();
  }
  if (step === 'invoice' && patch.invoiceAmount == null) patch.invoiceAmount = M.poValue(po);
  // The QC stamp records an inspection that happened, so it follows the
  // inspector being named — it is not a side effect of saving the form.
  if (step === 'dispatch' && patch.qcBy && !po.qcInspectedAt)
    patch.qcInspectedAt = new Date().toISOString();
  if (step === 'grn')
    for (const l of po.lines) {
      if (l.acceptedQty != null && l.receivedQty != null && l.acceptedQty < l.receivedQty && !l.remarks)
        l.remarks = 'Rejected at DC';
    }

  S.updatePo(poId, patch, `${STEP_TITLE[step] ?? step} recorded`);
  const after = S.getPo(poId);
  closeDrawer();
  render();

  if (step === 'grn') {
    const rc = M.reconcile(after);
    toast(`GRN saved · acceptance ${rc.acceptancePct?.toFixed(1) ?? '—'}%`);
  } else if (step === 'appointment' && M.appointmentBeyondValidity(after)) {
    toast('Appointment is after PO expiry — extend the validity');
    openDrawer(stepForm(poId, 'extension'));
  } else {
    toast(`${after.poNumber} → ${M.deriveStatus(after)}`);
  }
}

/* ----------------------------------------------------------------- export -- */

function download(name, rowsOut) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;   // spreadsheet formula injection
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const csv = rowsOut.map((r) => r.map(cell).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Export exactly what is on screen — same filters, same order. */
function exportPos() {
  const data = filtered();
  if (!data.length) return toast('Nothing to export');
  const cols = [
    ['PO number', (r) => r.po.poNumber], ['Format', (r) => r.formatName],
    ['Platform', (r) => r.platformName], ['Brand', (r) => r.brandName],
    ['Distributor', (r) => r.distributorName], ['Vendor code', (r) => r.po.vendorCode],
    ['DC', (r) => r.po.dcLocation], ['DC code', (r) => r.po.dcCode],
    ['Location', (r) => r.locationName],
    ['PO date', (r) => r.po.poDate], ['Expiry', (r) => r.po.poExpiry],
    ['Days left', (r) => r.p.daysLeft], ['Status', (r) => r.p.status],
    ['Priority band', (r) => M.BAND_WORD[r.p.band]],
    ['Lines', (r) => r.po.lines.length], ['PO qty', (r) => M.poQty(r.po)],
    ['Dispatched', (r) => r.p.recon.dispatched], ['Received', (r) => r.p.recon.received],
    ['Accepted', (r) => r.p.recon.accepted], ['Rejected', (r) => r.p.recon.rejected],
    ['Short', (r) => r.p.recon.short],
    ['Acceptance %', (r) => r.p.recon.acceptancePct?.toFixed(1) ?? ''],
    ['PO value', (r) => r.p.value.toFixed(2)],
    ['Received at', (r) => r.po.receivedAt ?? ''], ['Received via', (r) => r.po.receiptChannel ?? ''],
    ['Validated in (min)', (r) => r.p.sla?.ackMins ?? ''],
    ['Verified date', (r) => r.po.verifiedDate ?? ''],
    ['Check points flagged', (r) => M.flaggedChecks(r.po).map((c) => c.label).join('; ')],
    ['Correction rounds', (r) => M.correctionRounds(r.po)],
    ['PI no', (r) => r.po.piNo ?? ''], ['PI date', (r) => r.po.piDate ?? ''],
    ['PI raised in (min)', (r) => r.p.sla?.piMins ?? ''],
    ['Advance required', (r) => (r.p.advanceRequired ? 'Yes' : 'No')],
    ['Advance received', (r) => (r.po.advanceAmount ?? 0).toFixed(2)],
    ['Challan no', (r) => r.po.challanNo ?? ''], ['Challan date', (r) => r.po.challanDate ?? ''],
    ['Ready qty', (r) => r.p.ready.ready], ['Pending qty', (r) => r.p.ready.pending],
    ['Pending SKUs', (r) => r.p.ready.pendingLines.map((l) => l.code ?? l.rawDesc).filter(Boolean).join('; ')],
    ['Appointment', (r) => r.po.appointmentDate ?? ''],
    ['Appointment ref', (r) => r.po.appointmentRef ?? ''],
    ['Appointment past expiry', (r) => (r.p.apptPastValidity ? 'Yes' : 'No')],
    ['Validity extensions', (r) => M.extensionCount(r.po)],
    ['Invoice no', (r) => r.po.invoiceNo ?? ''], ['Invoice date', (r) => r.po.invoiceDate ?? ''],
    ['Invoice amount', (r) => (r.po.invoiceAmount ?? '') && r.po.invoiceAmount.toFixed(2)],
    ['E-way bill', (r) => r.po.ewayBillNo ?? ''],
    ['Transporter', (r) => r.transporterName], ['Logistics', (r) => r.logisticsName],
    ['Freight vendor', (r) => r.po.freight?.finalVendor ?? ''],
    ['Freight rate', (r) => r.po.freight?.finalRate ?? ''],
    ['Vehicle', (r) => r.po.vehicleNo ?? ''], ['Driver', (r) => r.po.driverName ?? ''],
    ['Driver mobile', (r) => r.po.driverMobile ?? ''],
    ['Dispatch date', (r) => r.po.dispatchDate ?? ''],
    ['LR no', (r) => r.po.lrNo ?? ''], ['LR date', (r) => r.po.lrDate ?? ''],
    ['Packages', (r) => r.po.packages ?? ''],
    ['Delivery date', (r) => r.po.deliveryDate ?? ''],
    ['GRN no', (r) => r.po.grnNo ?? ''], ['GRN date', (r) => r.po.grnDate ?? ''],
    ['Invoice qty', (r) => r.p.recon.invoiced], ['GRN remarks', (r) => r.po.grnRemarks ?? ''],
    ['Sheet complete %', (r) => r.p.sop.pct.toFixed(0)],
    ['Blocked by', (r) => (r.blockers ?? []).map((b) => b.why).join('; ')],
    ['Payment terms', (r) => r.po.paymentTermDays ?? ''],
    ['Payment due', (r) => M.expectedPaymentDate(r.po) ?? ''],
    ['Amount received', (r) => (r.po.amountReceived ?? 0).toFixed(2)],
    ['Outstanding', (r) => M.outstandingAmount(r.po).toFixed(2)],
    ['Payment status', (r) => r.p.paymentStatus], ['UTR', (r) => r.po.utrRef ?? ''],
    ['Remarks', (r) => r.po.remarks ?? ''],
  ];
  download(`po-export-${M.toISO(today())}.csv`,
    [cols.map((c) => c[0]), ...data.map((r) => cols.map((c) => c[1](r)))]);
  toast(`Exported ${data.length} POs`);
}

function exportReport(key) {
  const def = REPORTS[key] ?? REPORTS.po;
  let data = filtered();
  if (def.filter) data = data.filter(def.filter);
  if (!data.length) return toast('Nothing to export');

  if (def.group) {
    const m = new Map();
    for (const r of data) {
      const g = def.group.by(r) ?? '—';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(r);
    }
    const out = [['Group', 'POs', 'Quantity', 'Value']];
    for (const [g, rs] of m)
      out.push([g, rs.length, rs.reduce((s, r) => s + M.poQty(r.po), 0), def.group.metric(rs).toFixed(2)]);
    download(`${key}-report-${M.toISO(today())}.csv`, out);
  } else {
    download(`${key}-report-${M.toISO(today())}.csv`,
      [def.cols.map((c) => c[0]), ...data.map((r) => def.cols.map((c) => c[1](r)))]);
  }
  toast(`Exported ${data.length} records`);
}

/* -------------------------------------------------------------- ingestion -- */

/**
 * Stand-in for the document read. Everything downstream — mapping, validation,
 * the verification sheet, the save — is real. Connecting a model replaces this
 * one function with a call returning the same shape.
 */
async function extract(file) {
  if (file && /\.json$/i.test(file.name)) {
    return { ...JSON.parse(await file.text()), sourceName: file.name };
  }
  const res = await fetch('./data/sample_parsed_po.json');
  const parsed = await res.json();
  const org = S.getOrg();
  const guessed = activeOf(org, 'platforms').find((p) =>
    (file?.name ?? '').toLowerCase().includes(p.name.toLowerCase().split(' ')[0])
  );
  return { ...parsed, format: guessed?.name ?? parsed.format, sourceName: file?.name ?? 'sample_parsed_po.json' };
}

function openReview(parsed) {
  const org = S.getOrg();
  const platform = activeOf(org, 'platforms').find((p) => p.name === parsed.format) ?? null;
  const mapped = (parsed.line_items ?? []).map((li, i) => {
    const r = M.mapLine(
      { ean: li.ean, articleCode: li.format_article_code, platformName: platform?.name ?? parsed.format },
      S.getResolutions()
    );
    return {
      id: `new-${i}`, code: r.code,
      ean: li.ean ? String(li.ean) : null,
      articleCode: li.format_article_code ?? null,
      rawDesc: li.description ?? null,
      poQty: Number(li.po_qty ?? li.quantity ?? 0),
      rateOverride: li.rate != null ? Number(li.rate) : null,
      dispatchedQty: null, receivedQty: null, acceptedQty: null,
      unresolved: Boolean(r.unresolved), why: r.why, candidates: r.candidates ?? [],
    };
  });
  pendingPo = { parsed, mapped, platform };
  openDrawer(reviewSheet(parsed, mapped, org, platform));
}

function commitPo() {
  if (!pendingPo) return;
  const { parsed, mapped, platform } = pendingPo;
  for (const l of mapped) {
    const sel = $(`[data-fix="${l.id}"]`);
    if (sel?.value) {
      l.code = sel.value;
      l.ean ??= SKU_BY_CODE.get(sel.value)?.ean ?? null;
      l.unresolved = false; l.why = null;
    }
  }
  if (S.getPos().some((p) => p.poNumber === parsed.po_number)) return toast(`${parsed.po_number} already exists`);

  const org = S.getOrg();
  const dist = org.distributors.find((d) => d.name === parsed.distributor) ?? org.distributors[0];
  const loc = org.locations.find((l) => l.name === parsed.region) ?? null;

  const po = S.addPo({
    poNumber: parsed.po_number,
    formatId: platform?.formatId ?? org.formats[0].id,
    platformId: platform?.id ?? org.platforms[0].id,
    platformName: platform?.name ?? parsed.format,
    brandId: org.brands[0].id,
    distributorId: dist?.id ?? null,
    vendorCode: parsed.vendor_code ?? dist?.vendorCode ?? null,
    dcCode: null, dcLocation: parsed.dc_location ?? '—',
    locationId: loc?.id ?? null, warehouseId: org.warehouses[0]?.id ?? null,
    assignedTo: null, salesperson: null,
    poDate: parsed.po_date, poExpiry: parsed.po_expiry,
    // The response clock starts when the document lands, which is now.
    receivedAt: new Date().toISOString(), receiptChannel: 'Email', acknowledgedAt: null,
    verification: {}, verifiedBy: null, verifiedDate: null, corrections: [],
    piNo: null, piDate: null, piAmount: null, piPreparedAt: null, piSignatures: 0,
    advanceWaived: false, advanceAmount: null, advanceReceivedDate: null, advanceUtr: null,
    challanNo: null, challanDate: null,
    freight: { quotes: [], finalVendor: null, finalTransporterId: null, finalRate: null, confirmedAt: null },
    segregatedBy: null, segregationVerifiedBy: null,
    invoiceNo: null, invoiceDate: null, invoiceAmount: null,
    ewayBillNo: null, ewayBillDate: null,
    qcBy: null, qcInspectedAt: null, qcVehiclePhoto: false,
    transporterId: null, logisticsId: null, vehicleNo: null,
    driverName: null, driverMobile: null, driverLicence: null,
    dispatchDate: null, lrNo: null, lrDate: null, packages: null,
    appointmentDate: null, appointmentTime: null, appointmentRef: null,
    validityHistory: [],
    deliveryDate: null, deliveryConfirmedBy: null, deliveryConfirmationRef: null,
    grnNo: null, grnDate: null, grnRemarks: null,
    paymentTermDays: platform?.paymentTermDays ?? 30,
    paymentAdviceDate: null, paymentAdviceAmount: null,
    amountReceived: 0, paymentReceivedDate: null, utrRef: null,
    debitNoteNo: null, deductionAmount: null, deductionReason: null,
    manualStatus: null, remarks: null, sop: {}, lines: mapped, createdAt: M.toISO(today()),
  });

  pendingPo = null;
  closeDrawer();
  location.hash = '#/po/' + po.id;
  toast(`${po.poNumber} saved · ${mapped.length} lines`);
}

function wireUpload() {
  const drop = $('#drop');
  if (!drop) return;
  const input = $('#file');

  const run = async (file) => {
    const box = $('#drop-progress');
    box.hidden = false;
    $('#prog-t').textContent = `Reading ${file?.name ?? 'sample_parsed_po.json'}`;
    $('#prog-s').textContent = 'Detecting platform · matching lines by EAN';
    let w = 8;
    const tick = setInterval(() => { w = Math.min(92, w + 12); $('#prog-bar').style.width = w + '%'; }, 90);
    try {
      const parsed = await extract(file);
      clearInterval(tick);
      $('#prog-bar').style.width = '100%';
      setTimeout(() => { box.hidden = true; $('#prog-bar').style.width = '8%'; openReview(parsed); }, 240);
    } catch {
      clearInterval(tick); box.hidden = true;
      toast("Couldn't read that file — try the sample PO");
    }
  };

  $('#pick')?.addEventListener('click', () => input.click());
  $('#demo')?.addEventListener('click', () => run(null));
  input?.addEventListener('change', () => input.files[0] && run(input.files[0]));
  ['dragenter', 'dragover'].forEach((e) =>
    drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.setAttribute('data-over', 'true'); }));
  ['dragleave', 'drop'].forEach((e) =>
    drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.removeAttribute('data-over'); }));
  drop.addEventListener('drop', (ev) => { const f = ev.dataTransfer?.files?.[0]; if (f) run(f); });

  $('#manual-create')?.addEventListener('click', () => {
    const get = (k) => $(`[data-manual="${k}"]`)?.value?.trim() ?? '';
    const poNumber = get('poNumber'), platformId = get('platformId');
    if (!poNumber) return toast('PO number is required');
    if (!platformId) return toast('Pick a platform');
    if (S.getPos().some((p) => p.poNumber === poNumber)) return toast('That PO number already exists');
    const org = S.getOrg();
    const platform = byId(org, 'platforms', platformId);
    const po = S.addPo({
      poNumber, formatId: platform.formatId, platformId, platformName: platform.name,
      brandId: org.brands[0].id, distributorId: org.distributors[0].id,
      vendorCode: org.distributors[0].vendorCode, dcCode: null,
      dcLocation: get('dcLocation') || '—', locationId: null,
      warehouseId: org.warehouses[0]?.id ?? null, assignedTo: null, salesperson: null,
      poDate: get('poDate'), poExpiry: get('poExpiry'),
      poValueOverride: get('poValueOverride') ? Number(get('poValueOverride')) : null,
      receivedAt: new Date().toISOString(), receiptChannel: get('receiptChannel') || 'Phone',
      acknowledgedAt: null,
      verification: {}, verifiedBy: null, verifiedDate: null, corrections: [],
      piNo: null, piDate: null, piAmount: null, piPreparedAt: null, piSignatures: 0,
      advanceWaived: false, advanceAmount: null, advanceReceivedDate: null, advanceUtr: null,
      challanNo: null, challanDate: null,
      freight: { quotes: [], finalVendor: null, finalTransporterId: null, finalRate: null, confirmedAt: null },
      segregatedBy: null, segregationVerifiedBy: null,
      invoiceNo: null, invoiceDate: null, invoiceAmount: null,
      ewayBillNo: null, ewayBillDate: null,
      qcBy: null, qcInspectedAt: null, qcVehiclePhoto: false,
      transporterId: null, logisticsId: null, vehicleNo: null,
      driverName: null, driverMobile: null, driverLicence: null,
      dispatchDate: null, lrNo: null, lrDate: null, packages: null,
      appointmentDate: null, appointmentTime: null, appointmentRef: null,
      validityHistory: [],
      deliveryDate: null, deliveryConfirmedBy: null, deliveryConfirmationRef: null,
      grnNo: null, grnDate: null, grnRemarks: null,
      paymentTermDays: platform.paymentTermDays ?? 30,
      paymentAdviceDate: null, paymentAdviceAmount: null, amountReceived: 0,
      paymentReceivedDate: null, utrRef: null, debitNoteNo: null,
      deductionAmount: null, deductionReason: null, manualStatus: null,
      remarks: null, sop: {}, lines: [], createdAt: M.toISO(today()),
    });
    location.hash = '#/po/' + po.id;
    toast(`${poNumber} created`);
  });
}

/* ----------------------------------------------------------------- events -- */

document.addEventListener('click', (e) => {
  const t = e.target;
  const hit = (sel) => t.closest?.(sel);

  const theme = hit('[data-theme-set]');
  if (theme) return applyTheme(theme.dataset.themeSet);

  if (hit('[data-close-drawer]') || t.id === 'scrim') return closeDrawer();
  if (t.id === 'nav-toggle') return document.body.classList.toggle('nav-open');

  // KPI / chart / alert → filtered list
  const kpi = hit('[data-kpi]');
  if (kpi) {
    filter = { ...F.EMPTY, sort: 'priority', ...JSON.parse(kpi.dataset.kpi || '{}') };
    location.hash = '#/pos';
    return;
  }
  const cf = hit('[data-chart-filter]');
  if (cf) {
    filter = { ...F.EMPTY, sort: 'priority', ...JSON.parse(cf.dataset.chartFilter || '{}') };
    location.hash = '#/pos';
    return;
  }

  const openPo = hit('[data-open-po]') || hit('.po-tr') || hit('.po-card');
  if (openPo) {
    const id = openPo.dataset.openPo || openPo.dataset.po;
    if (id) { location.hash = '#/po/' + id; return; }
  }
  if (t.id === 'back-to-pos') { location.hash = '#/pos'; return; }

  // Filters
  if (t.id === 'open-filters') return openDrawer(F.filterDrawer(filter, S.getOrg(), SKUS));
  if (t.id === 'filters-clear') { filter = { ...F.EMPTY, sort: filter.sort }; closeDrawer(); return render(); }
  if (t.id === 'filters-reset') { filter = { ...F.EMPTY, sort: filter.sort }; return refreshFilters(); }
  const drop = hit('[data-drop-filter]');
  if (drop) { filter = F.clearKey(filter, drop.dataset.dropFilter); return render(); }
  const preset = hit('[data-preset]');
  if (preset) {
    filter = { ...filter, datePreset: filter.datePreset === preset.dataset.preset ? undefined : preset.dataset.preset, from: undefined, to: undefined };
    return refreshFilters();
  }

  // Set every check point at once, then correct the exceptions by hand.
  const all = hit('[data-check-all]');
  if (all) {
    const want = all.dataset.checkAll;
    for (const b of $$('.drawer [data-check]'))
      b.setAttribute('aria-pressed', String(Boolean(want) && b.dataset.val === want));
    refreshCheckCount();
    return;
  }

  // The verification sheet's tri-state buttons
  const chk = hit('[data-check]');
  if (chk) {
    for (const b of $$(`[data-check="${chk.dataset.check}"]`))
      b.setAttribute('aria-pressed', String(b === chk && b.getAttribute('aria-pressed') !== 'true'));
    refreshCheckCount();
    return;
  }

  // Freight quotations
  const addQ = hit('[data-add-quote]');
  if (addQ) {
    const get = (k) => $(`[data-q="${k}"]`)?.value?.trim() ?? '';
    const transporterId = get('vendor');
    const rate = get('rate');
    if (!transporterId) return toast('Pick a vendor');
    if (!rate) return toast('A quotation needs a rate');
    const quote = { transporterId, vendor: nameOf(S.getOrg(), 'transporters', transporterId), rate: Number(rate) };
    for (const f of M.W.QUOTE_FIELDS) {
      if (f.k === 'vendor' || f.k === 'rate') continue;
      const v = get(f.k);
      quote[f.k] = v === '' ? null : f.type === 'number' ? Number(v) : v;
    }
    S.addQuote(addQ.dataset.addQuote, quote);
    openDrawer(stepForm(addQ.dataset.addQuote, 'freight'));
    return toast(`Quotation from ${quote.vendor} added`);
  }
  const finQ = hit('[data-finalise-quote]');
  if (finQ) {
    S.finaliseVehicle(finQ.dataset.po, { quoteId: finQ.dataset.finaliseQuote });
    closeDrawer(); render();
    return toast('Vehicle finalised');
  }
  const dropQ = hit('[data-drop-quote]');
  if (dropQ) {
    S.removeQuote(dropQ.dataset.po, dropQ.dataset.dropQuote);
    openDrawer(stepForm(dropQ.dataset.po, 'freight'));
    return;
  }

  // A working on the dispatch sheet
  const sop = hit('[data-sop]');
  if (sop) {
    const on = sop.getAttribute('aria-pressed') === 'true';
    S.setSopStep(sop.dataset.po, sop.dataset.sop, !on, S.getPo(sop.dataset.po)?.assignedTo ?? null);
    skipScroll = true; render();
    return;
  }

  // Steps
  const step = hit('[data-step]');
  if (step && !step.disabled) return openDrawer(stepForm(step.dataset.po, step.dataset.step));
  const save = hit('[data-save-step]');
  if (save) return saveStep(save.dataset.po, save.dataset.saveStep);

  // Resolve a blocked line
  const res = hit('[data-resolve]');
  if (res) {
    const poId = currentRoute().id;
    const po = S.getPo(poId);
    const line = po.lines.find((l) => l.id === res.dataset.resolve);
    const suggested = line.candidates?.[0];
    return openDrawer(`
      <div class="drawer-head"><div><div class="drawer-title">Map line</div>
        <div class="drawer-sub">${esc(po.poNumber)} · ${esc(line.rawDesc ?? line.articleCode ?? '')}</div></div>
        <button class="btn" data-close-drawer>Cancel</button></div>
      <div class="drawer-body">
        <div class="banner" data-band="act"><span>${glyph('act')}</span>
          <span><b>${esc(line.why ?? 'Unresolved')}.</b> A wrong mapping silently corrupts the fill rate,
          the rate card and the invoice, so the system stopped rather than guess.</span></div>
        <div class="form-row"><label for="rp">Map to internal SKU</label>
          <select class="inp" id="rp" data-autofocus>
            ${SKUS.filter((s) => s.status === 'Active').map((s) =>
              `<option value="${esc(s.code)}" ${s.code === suggested ? 'selected' : ''}>${esc(s.code)} — ${esc(s.desc)}</option>`).join('')}
          </select></div>
        <div class="form-actions"><button class="btn" data-close-drawer>Cancel</button>
          <button class="btn" data-v="primary" data-save-map="${esc(line.id)}" data-po="${esc(po.id)}">Map line</button></div>
      </div>`);
  }
  const saveMap = hit('[data-save-map]');
  if (saveMap) {
    const code = $('#rp').value;
    S.updateLine(saveMap.dataset.po, saveMap.dataset.saveMap, {
      code, ean: SKU_BY_CODE.get(code)?.ean ?? null, unresolved: false, why: null,
    });
    S.logActivity(saveMap.dataset.po, `Line mapped → ${code}`);
    closeDrawer(); render();
    return toast(`Mapped to ${code}`);
  }

  // Remarks
  const rem = hit('[data-save-remarks]');
  if (rem) {
    S.updatePo(rem.dataset.saveRemarks, { remarks: $('#po-remarks').value.trim() || null }, 'Remarks updated');
    return toast('Remarks saved');
  }

  // Barcode decisions
  const pick = hit('[data-pick-ean]');
  if (pick) { S.resolveBarcode(pick.dataset.pickEan, pick.dataset.pickCode); render(); return toast(`${pick.dataset.pickEan} → ${pick.dataset.pickCode}`); }
  const unpick = hit('[data-unresolve-ean]');
  if (unpick) { S.clearBarcodeResolution(unpick.dataset.unresolveEan); render(); return toast('Cleared'); }

  // Masters CRUD
  const mt = hit('[data-master-tab]');
  if (mt) { masterTab = mt.dataset.masterTab; masterQ = ''; return render(); }
  const ct = hit('[data-cat-tab]');
  if (ct) { catTab = ct.dataset.catTab; catQ = ''; return render(); }
  const ne = hit('[data-new-entity]');
  if (ne) return openDrawer(entityForm(S.getOrg(), ne.dataset.newEntity));
  const ee = hit('[data-edit-entity]');
  if (ee) return openDrawer(entityForm(S.getOrg(), ee.dataset.editEntity, byId(S.getOrg(), ee.dataset.editEntity, ee.dataset.id)));
  const se = hit('[data-save-entity]');
  if (se) {
    const type = se.dataset.saveEntity;
    const rec = se.dataset.id ? { id: se.dataset.id } : {};
    for (const f of ENTITIES[type].fields) {
      const el = $(`[data-ef="${f.k}"]`);
      const v = String(el?.value ?? '').trim();
      if (f.required && !v) { toast(`${f.label} is required`); el?.focus(); return; }
      rec[f.k] = f.type === 'number' ? (v ? Number(v) : null)
        : f.type === 'bool' ? v === 'yes'
        : v || null;
    }
    S.upsertEntity(type, rec);
    closeDrawer(); render();
    return toast(`${ENTITIES[type].label} saved`);
  }
  const ar = hit('[data-archive-entity]');
  if (ar) { S.setEntityActive(ar.dataset.archiveEntity, ar.dataset.id, false); render(); return toast('Archived'); }
  const rs = hit('[data-restore-entity]');
  if (rs) { S.setEntityActive(rs.dataset.restoreEntity, rs.dataset.id, true); render(); return toast('Restored'); }
  const de = hit('[data-delete-entity]');
  if (de) {
    if (!confirm('Delete this record? It is not used by any PO.')) return;
    S.deleteEntity(de.dataset.deleteEntity, de.dataset.id); render();
    return toast('Deleted');
  }

  // Reports
  const rep = hit('[data-report]');
  if (rep) { reportKey = rep.dataset.report; return render(); }
  if (t.id === 'export-report') return exportReport(t.dataset.reportKey ?? reportKey);
  if (t.id === 'export-csv') return exportPos();
  if (t.id === 'commit-po') return commitPo();

  if (t.id === 'reset-data') { S.resetAll(); filter = { ...F.EMPTY, sort: 'priority' }; render(); return toast('Demo data reset'); }
  if (t.id === 'clear-data') {
    if (!confirm('Remove all demo POs and start with an empty board?\n\nMasters and barcode decisions are kept.')) return;
    S.clearPos(); filter = { ...F.EMPTY, sort: 'priority' }; location.hash = '#/pos'; render();
    return toast('Board cleared');
  }
});

/**
 * Re-render the list behind the drawer AND the drawer itself (its dropdowns
 * depend on each other — picking a format narrows the platform list). Scroll
 * position is preserved, or changing a filter near the bottom throws the panel
 * back to the top.
 */
function refreshFilters() {
  const body = $('#drawer .drawer-body');
  const top = body?.scrollTop ?? 0;
  render();
  openDrawer(F.filterDrawer(filter, S.getOrg(), SKUS));
  const next = $('#drawer .drawer-body');
  if (next) next.scrollTop = top;
}

document.addEventListener('change', (e) => {
  const el = e.target;
  const flt = el.closest?.('[data-flt]');
  if (flt) {
    const k = flt.dataset.flt;
    filter = { ...filter, [k]: el.value || undefined };
    if (k === 'from' || k === 'to') filter.datePreset = undefined;
    if (k === 'formatId') filter.platformId = undefined;   // stale child selection
    return refreshFilters();
  }
  const inline = el.closest?.('[data-flt-inline]');
  if (inline) { filter = { ...filter, [inline.dataset.fltInline]: el.value || undefined }; return render(); }

  const ms = el.closest?.('[data-manual-status]');
  if (ms) {
    S.updatePo(ms.dataset.manualStatus, { manualStatus: el.value || null },
      el.value ? `Status set to ${el.value}` : 'Status returned to automatic');
    render();
    return toast(el.value ? `Marked ${el.value}` : 'Status is automatic again');
  }
});

/* Re-render replaces the input, so the caret must be restored. */
function liveSearch(el, apply) {
  const pos = el.selectionStart, id = '#' + el.id;
  apply(el.value); skipScroll = true; render();
  const next = $(id); next?.focus(); next?.setSelectionRange(pos, pos);
}
document.addEventListener('input', (e) => {
  // The top-bar search is a shortcut into the PO list's own search.
  if (e.target.id === 'global-search') {
    const v = e.target.value;
    filter = { ...filter, q: v || undefined };
    if (currentRoute().key !== '/pos') { location.hash = '#/pos'; return; }
    render();
    const el = $('#global-search');
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  if (e.target.id === 'po-search') return liveSearch(e.target, (v) => { filter = { ...filter, q: v || undefined }; });
  if (e.target.id === 'master-search') return liveSearch(e.target, (v) => { masterQ = v; });
  if (e.target.id === 'cat-search') return liveSearch(e.target, (v) => { catQ = v; });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawerOpen()) closeDrawer();
  if (e.key === 'Enter' && (e.target.classList?.contains('po-tr') || e.target.classList?.contains('hbar'))) e.target.click();
});

window.addEventListener('hashchange', () => { closeDrawer(); document.body.classList.remove('nav-open'); render(); });
S.subscribe(navCounts);

/* ------------------------------------------------------------------ theme -- */

const THEME_KEY = 'dock-theme';
function applyTheme(mode) {
  if (mode === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', mode);
  $$('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === mode)));
  try { localStorage.setItem(THEME_KEY, mode); } catch {}
}
let saved = 'system';
try { saved = localStorage.getItem(THEME_KEY) || 'system'; } catch {}
applyTheme(saved === 'light' || saved === 'dark' ? saved : 'system');

S.load();
render();
