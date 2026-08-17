/** PO listing and PO detail. Table on desktop, cards on mobile. */

import * as M from '../lib/model.js';
import { SKU_BY_CODE } from '../generated/seed.js';
import { esc, glyph } from '../lib/ui.js';
import { activeChips } from '../lib/filters.js';
import { byId, nameOf } from '../lib/org.js';

const payTone = {
  [M.PAYMENT_STATUS.RECEIVED]: 'clear',
  [M.PAYMENT_STATUS.OVERDUE]: 'breach',
  [M.PAYMENT_STATUS.DUE]: 'act',
  [M.PAYMENT_STATUS.PARTIAL]: 'act',
  [M.PAYMENT_STATUS.NOT_DUE]: 'muted',
};

export const statusTone = (s) =>
  s === M.STATUS.DELAYED || s === M.STATUS.CANCELLED ? 'breach'
  : s === M.STATUS.ON_HOLD ? 'act'
  : s === M.STATUS.CLOSED || s === M.STATUS.DELIVERED ? 'clear'
  : 'muted';

/* -------------------------------------------------------------- toolbar -- */

export function toolbar(f, org, count, total) {
  const chips = activeChips(f, org);
  return `
  <div class="toolbar">
    <div class="toolbar-main">
      <button class="btn" id="open-filters">
        Filters${chips.length ? ` <span class="btn-badge">${chips.length}</span>` : ''}
      </button>
      <select class="inp inp-sm" data-flt-inline="sort" aria-label="Sort">
        <option value="priority" ${(f.sort ?? 'priority') === 'priority' ? 'selected' : ''}>Priority</option>
        <option value="expiry" ${f.sort === 'expiry' ? 'selected' : ''}>Expiry date</option>
        <option value="poDate" ${f.sort === 'poDate' ? 'selected' : ''}>Newest first</option>
        <option value="valueDesc" ${f.sort === 'valueDesc' ? 'selected' : ''}>Value ↓</option>
        <option value="valueAsc" ${f.sort === 'valueAsc' ? 'selected' : ''}>Value ↑</option>
        <option value="poNumber" ${f.sort === 'poNumber' ? 'selected' : ''}>PO number</option>
        <option value="release" ${f.sort === 'release' ? 'selected' : ''}>Release order</option>
      </select>
      <button class="btn" id="export-csv">Export</button>
      <a class="btn" data-v="primary" href="#/upload">Add PO</a>
    </div>
    ${chips.length ? `
    <div class="chip-row active-filters">
      ${chips.map((c) => `<button class="fchip" data-drop-filter="${esc(c.key)}" data-on="true">
        ${esc(c.label)} <span class="x">×</span></button>`).join('')}
      <button class="btn btn-sm" data-v="quiet" id="filters-clear">Clear all</button>
    </div>` : ''}
    <div class="toolbar-count">${count} of ${total} POs</div>
  </div>`;
}

/* ----------------------------------------------------------------- list -- */

export function poListView(shown, f, org, total) {
  if (!shown.length) {
    return `${toolbar(f, org, 0, total)}
    <div class="empty">
      <div class="empty-t">No POs match these filters</div>
      <div class="empty-s">Try widening the date range or clearing a filter.</div>
      <button class="btn" id="filters-clear">Clear filters</button>
    </div>`;
  }

  const rowsHtml = shown.map((r) => {
    const { po, p } = r;
    const due = M.expectedPaymentDate(po);
    return `
    <tr class="po-tr" data-po="${esc(po.id)}" data-band="${p.band}" tabindex="0">
      <td>
        <div class="cell-po">
          <span class="rail rail-h" data-band="${p.band}" style="--consumed:${(p.consumed * 100).toFixed(0)}%"></span>
          <span>
            <span class="po-num">${esc(po.poNumber)}</span>
            <span class="po-sub">${esc(r.formatName)}</span>
          </span>
        </div>
      </td>
      <td>${esc(M.fmtDateShort(po.poDate))}<div class="td-sub">exp ${esc(M.fmtDateShort(po.poExpiry))}</div></td>
      <td>${esc(r.platformName)}<div class="td-sub">${esc(po.dcLocation)}</div></td>
      <td>${esc(r.distributorName)}</td>
      <td class="num">${esc(M.inrCompact(p.value))}</td>
      <td class="num">${esc(M.qtyFmt(M.poQty(po)))}
        ${p.ready.started && !p.ready.full
          ? `<div class="td-sub"><span class="neg">${M.qtyFmt(p.ready.pending)}</span> pending</div>` : ''}</td>
      <td><span class="tag" data-tone="${statusTone(p.status)}">${esc(p.status)}</span>
        ${p.apptPastValidity ? '<div class="td-sub"><span class="neg">appt past expiry</span></div>' : ''}</td>
      <td>${po.deliveryDate ? esc(M.fmtDateShort(po.deliveryDate)) : '<span class="dim">—</span>'}</td>
      <td><span class="tag" data-tone="${payTone[p.paymentStatus]}">${esc(p.paymentStatus)}</span>
        ${due ? `<div class="td-sub">due ${esc(M.fmtDateShort(due))}</div>` : ''}</td>
      <td class="row-actions">
        <button class="btn btn-sm" data-open-po="${esc(po.id)}">Open</button>
      </td>
    </tr>`;
  }).join('');

  const cardsHtml = shown.map((r) => {
    const { po, p } = r;
    return `
    <button class="po-card" data-open-po="${esc(po.id)}" data-band="${p.band}">
      <span class="rail" data-band="${p.band}" style="--consumed:${(p.consumed * 100).toFixed(0)}%"></span>
      <span class="po-card-body">
        <span class="po-card-top">
          <span class="po-num">${esc(po.poNumber)}</span>
          <span class="po-card-val" data-tier="${p.tier}">${esc(M.inrCompact(p.value))}</span>
        </span>
        <span class="po-sub">${esc(r.platformName)} · ${esc(po.dcLocation)}</span>
        <span class="po-card-tags">
          <span class="tag" data-tone="${statusTone(p.status)}">${esc(p.status)}</span>
          <span class="tag" data-tone="${payTone[p.paymentStatus]}">${esc(p.paymentStatus)}</span>
          <span class="chip" data-band="${p.band}">${glyph(p.band)}${esc(M.bandLabel(p))}</span>
          ${p.ready.started && !p.ready.full
            ? `<span class="tag" data-tone="act">${M.qtyFmt(p.ready.pending)} pending</span>` : ''}
        </span>
      </span>
    </button>`;
  }).join('');

  return `
  ${toolbar(f, org, shown.length, total)}
  <div class="tbl-wrap only-wide">
    <table class="po-table">
      <thead><tr>
        <th>PO number</th><th>PO date</th><th>Platform</th><th>Distributor</th>
        <th class="num">Value</th><th class="num">Qty</th><th>Status</th>
        <th>Delivery</th><th>Payment</th><th></th>
      </tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
  <div class="po-cards only-narrow">${cardsHtml}</div>`;
}

/* --------------------------------------------------------------- detail -- */

const fieldRow = (k, v, mono) =>
  `<div><div class="field-k">${esc(k)}</div><div class="field-v ${mono ? 'mono' : ''} ${v ? '' : 'none'}">${esc(v || '—')}</div></div>`;

const dt = (iso) => (iso
  ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  : '—');

/** The eleven stages as a rail. Conditional ones appear only once triggered. */
function stepper(po, p) {
  const relevant = M.W.STAGES.filter((st) => {
    if (!st.conditional) return true;
    if (st.key === 'correction') return M.correctionRounds(po) > 0;
    if (st.key === 'validity') return M.extensionCount(po) > 0 || p.apptPastValidity;
    return false;
  });
  return `<ol class="stepper">${relevant.map((st) => {
    const date = st.dateOf(po);
    const state = date ? 'done' : 'idle';
    return `<li class="step" data-state="${state}" title="${esc(st.detail)}">
      <span class="step-n">${st.n ?? '·'}</span>
      <span class="step-l">${esc(st.short)}</span>
      <span class="step-d">${date ? esc(M.fmtDateShort(String(date).slice(0, 10))) : '—'}</span>
    </li>`;
  }).join('')}</ol>`;
}

/** Stage 2 on the page: what was read, and what failed. */
function verificationPanel(po, r) {
  const req = M.W.checkpointsFor(r.formatName);
  const rounds = M.correctionRounds(po);
  const open = M.W.openCorrection(po);
  const read = req.filter((c) => po.verification?.[c.k]).length;

  return `
  <div class="card">
    <div class="sec-row"><h2 class="sec">Verification</h2>
      <span class="sec-note">${read} of ${req.length} check points read${
        r.formatName === 'General Trade' ? ' · GT set' : ''}</span></div>

    ${open ? `<div class="banner" style="margin-bottom:var(--s4)"><span>${glyph('breach')}</span>
      <span><b>With the buyer since ${esc(dt(open.sentAt))}.</b>
      ${esc(open.reason ?? '')}${open.fields?.length ? ` (${esc(open.fields.join(', '))})` : ''}</span></div>` : ''}

    <div class="checks">
      ${req.map((c) => {
        const v = po.verification?.[c.k];
        const tone = v === 'ok' ? 'clear' : v === 'flag' ? 'breach' : 'muted';
        return `<div class="check-row">
          <span class="check-l">${esc(c.label)}</span>
          <span class="tag" data-tone="${tone}">${v === 'ok' ? 'OK' : v === 'flag' ? 'Flagged' : 'Not read'}</span>
        </div>`;
      }).join('')}
    </div>

    <div class="chip-row" style="margin-top:var(--s4)">
      ${open
        ? `<button class="btn btn-sm" data-v="primary" data-step="correction-received" data-po="${esc(po.id)}">Record corrected PO</button>`
        : `<button class="btn btn-sm" data-step="verify" data-po="${esc(po.id)}">${po.verifiedDate ? 'Re-verify' : 'Verify'}</button>
           <button class="btn btn-sm" data-v="quiet" data-step="correction" data-po="${esc(po.id)}">Send for correction</button>`}
      ${rounds ? `<span class="tag" data-tone="muted">${rounds} correction round${rounds > 1 ? 's' : ''}</span>` : ''}
    </div>
  </div>`;
}

/** Stage 4: PO qty, ready qty, pending qty, and the pending SKU list. */
function readinessPanel(po, r) {
  const rd = r.p.ready;
  const direct = r.ctx?.distributor?.directInvoice;
  return `
  <div class="card">
    <div class="sec-row"><h2 class="sec">Readiness &amp; delivery challan</h2>
      <span class="sec-note">${rd.readyPct == null ? '' : rd.readyPct.toFixed(0) + '% ready'}</span></div>

    <div class="field-grid" style="margin-bottom:var(--s4)">
      ${fieldRow('Challan no.', direct && !po.challanNo ? 'Direct invoice' : po.challanNo, !direct)}
      ${fieldRow('Challan date', po.challanDate ? M.fmtDate(po.challanDate) : '')}
      ${fieldRow('Segregated by', nameOf(r.org, 'people', po.segregatedBy))}
      ${fieldRow('Verified by', nameOf(r.org, 'people', po.segregationVerifiedBy))}
    </div>

    <div class="recon">
      ${[['PO qty', rd.ordered], ['Ready', rd.ready], ['Pending', rd.pending]]
        .map(([k, v]) => `<div class="recon-i"><span class="recon-k">${k}</span><span class="recon-v">${M.qtyFmt(v)}</span></div>`).join('')}
    </div>

    <div class="meter" data-band="${rd.full ? 'track' : rd.started ? 'act' : 'breach'}" style="margin-top:var(--s4)">
      <div class="meter-top"><span class="dim">Ready against the PI</span>
        <span class="mv">${rd.readyPct == null ? '—' : rd.readyPct.toFixed(1) + '%'}</span></div>
      <div class="meter-track"><div class="meter-fill" style="width:${Math.max(rd.readyPct ?? 0, 1.5)}%"></div></div>
    </div>

    ${rd.pendingLines.length ? `
      <div class="mini-h" style="margin-top:var(--s5)">Pending SKU list</div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>SKU</th><th class="num">PO</th><th class="num">Ready</th><th class="num">Pending</th></tr></thead>
        <tbody>${rd.pendingLines.map((l) => `<tr>
          <td>${l.code ? `<b>${esc(l.code)}</b> ${esc(SKU_BY_CODE.get(l.code)?.desc ?? '')}` : esc(l.rawDesc ?? '—')}</td>
          <td class="num">${M.qtyFmt(l.poQty)}</td>
          <td class="num">${M.qtyFmt(l.readyQty)}</td>
          <td class="num"><span class="neg">${M.qtyFmt(l.pending)}</span></td>
        </tr>`).join('')}</tbody>
      </table></div>`
    : '<div class="mini-empty" style="margin-top:var(--s4)">Nothing pending — the full PO quantity is ready.</div>'}

    <div class="chip-row" style="margin-top:var(--s4)">
      <button class="btn btn-sm" data-step="challan" data-po="${esc(po.id)}">Record readiness</button>
    </div>
  </div>`;
}

/** Quotation → negotiation → confirmation, the sheet's three freight workings. */
function freightPanel(po, r) {
  const quotes = M.freightQuotes(po);
  const saving = M.freightSaving(po);
  return `
  <div class="card">
    <div class="sec-row"><h2 class="sec">Vehicle &amp; freight</h2>
      <span class="sec-note">${quotes.length} quotation${quotes.length === 1 ? '' : 's'}</span></div>
    ${M.freightFinalised(po) ? `
      <div class="field-grid">
        ${fieldRow('Vendor', po.freight.finalVendor)}
        ${fieldRow('Agreed rate', M.inrFull(po.freight.finalRate, 0))}
        ${fieldRow('Confirmed', dt(po.freight.confirmedAt))}
        ${fieldRow('Saved on quote', saving ? M.inrFull(saving, 0) : '—')}
      </div>`
    : `<div class="mini-empty">No vehicle finalised. The sheet collects quotations from approved
       vendors, negotiates, then confirms in the vendor group.</div>`}
    <div class="chip-row" style="margin-top:var(--s4)">
      <button class="btn btn-sm" data-step="freight" data-po="${esc(po.id)}">
        ${quotes.length ? 'Quotations' : 'Collect quotations'}</button>
    </div>
  </div>`;
}

/** The nineteen workings, ticked. */
function sopPanel(po, r) {
  const advance = r.p.advanceRequired;
  const prog = r.p.sop;
  const applicable = M.W.SOP.filter((x) => x.conditional !== 'advance' || advance);

  return `
  <div class="card">
    <div class="sec-row"><h2 class="sec">Dispatch working sheet</h2>
      <span class="sec-note">${prog.done} of ${prog.total} done</span></div>
    <div class="meter" data-band="${prog.pct === 100 ? 'track' : 'act'}" style="margin-bottom:var(--s4)">
      <div class="meter-track"><div class="meter-fill" style="width:${Math.max(prog.pct, 1.5)}%"></div></div>
    </div>
    <ul class="sop">
      ${applicable.map((item) => {
        const done = M.W.sopDone(po, item.id);
        return `<li class="sop-i" data-done="${done}">
          <button class="sop-tick" data-sop="${esc(item.id)}" data-po="${esc(po.id)}"
            aria-pressed="${done}" aria-label="${esc(item.label)}"></button>
          <span class="sop-b">
            <span class="sop-l">${esc(item.label)}</span>
            <span class="sop-w">${esc(item.work)}</span>
            ${item.checks.length ? `<span class="sop-c">${item.checks.map((c) => `<i>${esc(c)}</i>`).join('')}</span>` : ''}
            ${item.note ? `<span class="sop-n">${esc(item.note)}</span>` : ''}
          </span>
          ${item.sla ? `<span class="tag" data-tone="muted">${M.W.SLA[item.sla].minutes} min</span>` : ''}
        </li>`;
      }).join('')}
    </ul>
  </div>`;
}

export function poDetailView(r, org, activity) {
  const { po, p } = r;
  r.org = org;
  const recon = p.recon;
  const due = M.expectedPaymentDate(po);
  const step = M.nextStep(po);
  const blockers = r.blockers ?? [];
  const stepBlockers = step ? blockers.filter((b) => b.step === step) : [];
  const t = M.turnaround(po);
  const sla = p.sla;

  const lines = po.lines.map((l) => {
    const sku = l.code ? SKU_BY_CODE.get(l.code) : null;
    const rate = l.unresolved ? null : M.rateApplied(l, r.platformName);
    return `<tr>
      <td class="mono sm">${esc(l.ean ?? l.articleCode ?? '—')}</td>
      <td>${l.unresolved
        ? `<span class="unresolved-tag">${esc(l.why ?? 'Unresolved')}</span>
           <div class="td-sub">${esc(l.rawDesc ?? '')}</div>
           <button class="btn btn-sm" style="margin-top:6px" data-resolve="${esc(l.id)}">Resolve</button>`
        : `<b>${esc(l.code)}</b> ${esc(sku?.desc ?? '')}`}</td>
      <td class="num">${M.qtyFmt(l.poQty)}</td>
      <td class="num">${rate == null ? '—' : rate.toFixed(2)}</td>
      <td class="num">${l.readyQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.readyQty)}</td>
      <td class="num">${l.invoiceQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.invoiceQty)}</td>
      <td class="num">${l.dispatchedQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.dispatchedQty)}</td>
      <td class="num">${l.receivedQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.receivedQty)}</td>
      <td class="num">${l.acceptedQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.acceptedQty)}</td>
      <td class="sm">${esc(l.remarks ?? '')}</td>
      <td class="num">${l.unresolved ? '—' : M.inrFull(M.lineValue(l, r.platformName))}</td>
    </tr>`;
  }).join('');

  return `
  <div class="detail">
    <div class="detail-head">
      <div>
        <button class="btn btn-sm" data-v="quiet" id="back-to-pos">← Purchase orders</button>
        <div class="detail-sub">${esc(r.formatName)} · ${esc(r.platformName)} · ${esc(po.dcLocation)}</div>
        <div class="chip-row" style="margin-top:var(--s3)">
          <span class="chip" data-band="${p.band}">${glyph(p.band)}${esc(M.bandLabel(p))}</span>
          <span class="tag" data-tone="${statusTone(p.status)}">${esc(p.status)}</span>
          <span class="tag" data-tone="${payTone[p.paymentStatus]}">${esc(p.paymentStatus)}</span>
          ${p.advanceRequired ? `<span class="tag" data-tone="${p.advancePending ? 'breach' : 'clear'}">
            Advance ${p.advancePending ? 'pending' : 'received'}</span>` : ''}
        </div>
      </div>
      <div class="detail-actions">
        ${step ? `<button class="btn" data-v="primary" data-step="${step}" data-po="${esc(po.id)}"
          ${stepBlockers.length ? `disabled title="${esc(stepBlockers.map((b) => b.why).join(' · '))}"` : ''}
          >${esc(M.STEP_LABEL[step])}</button>` : ''}
        <button class="btn" data-step="edit" data-po="${esc(po.id)}">Edit</button>
        <select class="inp inp-sm" data-manual-status="${esc(po.id)}" aria-label="Override status">
          <option value="">Auto status</option>
          ${M.MANUAL_STATUSES.map((s) => `<option value="${esc(s)}" ${po.manualStatus === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
      </div>
    </div>

    ${stepper(po, p)}

    ${p.apptPastValidity ? `<div class="banner"><span>${glyph('breach')}</span>
      <span><b>The appointment outlives the PO.</b> Slot is ${esc(M.fmtDate(po.appointmentDate))},
      the PO expires ${esc(M.fmtDate(po.poExpiry))}. Request a validity extension and move both dates together.
      <button class="btn btn-sm" style="margin-left:8px" data-step="extension" data-po="${esc(po.id)}">Extend validity</button></span>
    </div>` : ''}

    ${blockers.length ? `<div class="banner" data-band="act"><span>${glyph('act')}</span>
      <span><b>Waiting on ${blockers.length} thing${blockers.length > 1 ? 's' : ''}.</b>
      ${blockers.map((b) => esc(b.why)).join(' · ')}.</span></div>` : ''}

    <div class="grid-2">
      <div class="card">
        <div class="sec-row"><h2 class="sec">PO information</h2>
          ${sla ? `<span class="sec-note">${[
            sla.ackMins != null ? `validated in ${sla.ackMins} min` : null,
            sla.piMins != null ? `PI in ${sla.piMins} min` : null,
          ].filter(Boolean).join(' · ') || 'awaiting validation'}</span>` : ''}</div>
        <div class="field-grid">
          ${fieldRow('PO number', po.poNumber, true)}
          ${fieldRow('Received', po.receivedAt ? dt(po.receivedAt) : M.fmtDate(po.poDate))}
          ${fieldRow('Received via', po.receiptChannel)}
          ${fieldRow('Expiry', M.fmtDate(po.poExpiry))}
          ${fieldRow('Format', r.formatName)}
          ${fieldRow('Platform', r.platformName)}
          ${fieldRow('Brand', r.brandName)}
          ${fieldRow('Location', r.locationName)}
          ${fieldRow('DC code', po.dcCode, true)}
          ${fieldRow('Distributor', r.distributorName)}
          ${fieldRow('Vendor code', po.vendorCode, true)}
          ${fieldRow('PO value', M.inrFull(p.value))}
          ${fieldRow('PO quantity', M.qtyFmt(M.poQty(po)) + ' pcs')}
          ${fieldRow('Assigned to', nameOf(org, 'people', po.assignedTo))}
          ${fieldRow('Salesperson', nameOf(org, 'people', po.salesperson))}
        </div>
        ${sla?.breached ? `<p class="hint">Missed the sheet's ${
          sla.acknowledge === 'breached' ? `${M.W.SLA.acknowledge.minutes}-minute validation` : `${M.W.SLA.pi.minutes}-minute PI`
        } target.</p>` : ''}
      </div>

      ${verificationPanel(po, r)}

      <div class="card">
        <div class="sec-row"><h2 class="sec">Proforma &amp; tax invoice</h2>
          <span class="sec-note">${t.poToInvoice != null ? `PO→invoice ${t.poToInvoice}d` : ''}</span></div>
        <div class="field-grid">
          ${fieldRow('PI number', po.piNo, true)}
          ${fieldRow('PI date', po.piDate ? M.fmtDate(po.piDate) : '')}
          ${fieldRow('PI amount', po.piAmount ? M.inrFull(po.piAmount) : '')}
          ${fieldRow('Signatures on PI', po.piSignatures ? `${po.piSignatures} of 2` : '')}
          ${fieldRow('Tax invoice no.', po.invoiceNo, true)}
          ${fieldRow('Tax invoice date', po.invoiceDate ? M.fmtDate(po.invoiceDate) : '')}
          ${fieldRow('Tax invoice amount', po.invoiceAmount ? M.inrFull(po.invoiceAmount) : '')}
          ${fieldRow('E-way bill', po.ewayBillNo, true)}
          ${fieldRow('E-way bill date', po.ewayBillDate ? M.fmtDate(po.ewayBillDate) : '')}
          ${p.advanceRequired ? fieldRow('Advance received', po.advanceAmount ? M.inrFull(po.advanceAmount) : '') : ''}
          ${p.advanceRequired ? fieldRow('Advance UTR', po.advanceUtr, true) : ''}
        </div>
        <div class="chip-row" style="margin-top:var(--s4)">
          ${!po.piNo ? `<button class="btn btn-sm" data-step="pi" data-po="${esc(po.id)}">Raise PI</button>` : ''}
          ${p.advancePending ? `<button class="btn btn-sm" data-v="primary" data-step="advance" data-po="${esc(po.id)}">Record advance</button>` : ''}
          ${po.piNo && !po.invoiceNo ? `<button class="btn btn-sm" data-step="invoice" data-po="${esc(po.id)}">Tax invoice</button>` : ''}
        </div>
      </div>

      ${readinessPanel(po, r)}

      ${freightPanel(po, r)}

      <div class="card">
        <div class="sec-row"><h2 class="sec">Dispatch &amp; appointment</h2>
          <span class="sec-note">${t.invoiceToDispatch != null ? `invoice→dispatch ${t.invoiceToDispatch}d` : ''}</span></div>
        <div class="field-grid">
          ${fieldRow('Transporter', nameOf(org, 'transporters', po.transporterId))}
          ${fieldRow('Logistics partner', nameOf(org, 'logistics', po.logisticsId))}
          ${fieldRow('Vehicle no.', po.vehicleNo, true)}
          ${fieldRow('Driver', po.driverName)}
          ${fieldRow('Driver mobile', po.driverMobile, true)}
          ${fieldRow('Driving licence', po.driverLicence, true)}
          ${fieldRow('QC inspection', po.qcInspectedAt ? dt(po.qcInspectedAt) : '')}
          ${fieldRow('Dispatch date', po.dispatchDate ? M.fmtDate(po.dispatchDate) : '')}
          ${fieldRow('LR number', po.lrNo, true)}
          ${fieldRow('LR date', po.lrDate ? M.fmtDate(po.lrDate) : '')}
          ${fieldRow('Packages', po.packages ? `${M.qtyFmt(po.packages)} boxes` : '')}
          ${fieldRow('Appointment', po.appointmentDate ? `${M.fmtDate(po.appointmentDate)}${po.appointmentTime ? ' · ' + po.appointmentTime : ''}` : '')}
          ${fieldRow('Appointment ref', po.appointmentRef, true)}
          ${fieldRow('Delivered', po.deliveryDate ? M.fmtDate(po.deliveryDate) : '')}
          ${fieldRow('Confirmed by', po.deliveryConfirmedBy)}
        </div>
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">GRN &amp; reconciliation</h2></div>
        ${po.grnDate ? `
        <div class="field-grid" style="margin-bottom:var(--s4)">
          ${fieldRow('GRN number', po.grnNo, true)}
          ${fieldRow('GRN date', M.fmtDate(po.grnDate))}
          ${fieldRow('Remarks', po.grnRemarks)}
        </div>
        <div class="recon">
          ${[['PO qty', recon.ordered], ['Invoice qty', recon.invoiced], ['Received', recon.received],
             ['Accepted', recon.accepted], ['Rejected', recon.rejected], ['Short', recon.short]]
            .map(([k, v]) => `<div class="recon-i"><span class="recon-k">${k}</span><span class="recon-v">${M.qtyFmt(v)}</span></div>`)
            .join('')}
        </div>
        <div class="meter" data-band="${recon.acceptancePct < 90 ? 'act' : 'track'}" style="margin-top:var(--s4)">
          <div class="meter-top"><span class="dim">Acceptance</span>
            <span class="mv">${recon.acceptancePct == null ? '—' : recon.acceptancePct.toFixed(1) + '%'}</span></div>
          <div class="meter-track"><div class="meter-fill" style="width:${Math.max(recon.acceptancePct ?? 0, 1.5)}%"></div>
            <span class="meter-tick" style="left:90%"></span></div>
        </div>`
        : `<div class="mini-empty">No GRN yet. ${recon.dispatched ? `${M.qtyFmt(recon.dispatched)} pcs dispatched.` : 'Nothing dispatched.'}</div>
           <button class="btn btn-sm" style="margin-top:var(--s3)" data-step="grn" data-po="${esc(po.id)}"
             ${po.deliveryDate ? '' : 'disabled title="The customer has not confirmed delivery"'}>Add GRN</button>`}
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">Payment</h2></div>
        <div class="field-grid">
          ${fieldRow('Payment terms', po.paymentTermDays ? `${po.paymentTermDays} days` : '')}
          ${fieldRow('Expected payment', due ? M.fmtDate(due) : '')}
          ${fieldRow('Payment advice', po.paymentAdviceDate ? M.fmtDate(po.paymentAdviceDate) : '')}
          ${fieldRow('Advice amount', po.paymentAdviceAmount ? M.inrFull(po.paymentAdviceAmount) : '')}
          ${fieldRow('Invoice amount', M.inrFull(M.invoiceAmount(po)))}
          ${fieldRow('Amount received', M.inrFull(po.amountReceived ?? 0))}
          ${fieldRow('Outstanding', M.inrFull(M.outstandingAmount(po)))}
          ${fieldRow('UTR', po.utrRef, true)}
          ${po.deductionAmount ? fieldRow('Deduction', M.inrFull(po.deductionAmount)) : ''}
          ${po.deductionReason ? fieldRow('Deduction reason', po.deductionReason) : ''}
        </div>
        ${M.outstandingAmount(po) > 0 && po.invoiceDate
          ? `<button class="btn btn-sm" style="margin-top:var(--s4)" data-step="payment" data-po="${esc(po.id)}">Record payment</button>` : ''}
      </div>

      ${sopPanel(po, r)}

      ${M.extensionCount(po) ? `
      <div class="card">
        <div class="sec-row"><h2 class="sec">Validity extensions</h2>
          <span class="sec-note">${M.extensionCount(po)} recorded</span></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>Was</th><th>Now</th><th>Appointment</th><th>Received</th><th>Note</th></tr></thead>
          <tbody>${po.validityHistory.map((v) => `<tr>
            <td>${esc(M.fmtDate(v.from))}</td>
            <td><b>${esc(M.fmtDate(v.to))}</b></td>
            <td>${v.apptTo ? esc(M.fmtDate(v.apptTo)) : '—'}</td>
            <td class="sm">${esc(dt(v.receivedAt))}</td>
            <td class="sm">${esc(v.note ?? '')}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>` : ''}

      ${M.correctionRounds(po) ? `
      <div class="card">
        <div class="sec-row"><h2 class="sec">Correction rounds</h2>
          <span class="sec-note">${M.correctionRounds(po)} sent back</span></div>
        <div class="tbl-wrap"><table>
          <thead><tr><th>Sent</th><th>What</th><th>Returned</th><th>Revised PO</th></tr></thead>
          <tbody>${po.corrections.map((c) => `<tr>
            <td class="sm">${esc(dt(c.sentAt))}</td>
            <td>${esc(c.reason ?? '')}${c.fields?.length ? `<div class="td-sub">${esc(c.fields.join(', '))}</div>` : ''}</td>
            <td class="sm">${c.receivedAt ? esc(dt(c.receivedAt)) : '<span class="neg">open</span>'}</td>
            <td class="mono sm">${esc(c.revisedPoNumber ?? '—')}</td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>` : ''}
    </div>

    <div class="card">
      <div class="sec-row"><h2 class="sec">Line items</h2>
        <span class="sec-note">${po.lines.length} lines · ${M.qtyFmt(M.poQty(po))} pcs · <b>${M.inrFull(p.value)}</b></span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN / code</th><th>SKU</th><th class="num">PO</th><th class="num">Rate</th>
          <th class="num">Ready</th><th class="num">Inv.</th><th class="num">Disp.</th>
          <th class="num">Recd</th><th class="num">Acc.</th><th>Remarks</th><th class="num">Value</th></tr></thead>
        <tbody>${lines}</tbody>
      </table></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="sec-row"><h2 class="sec">Stage history</h2></div>
        <ul class="timeline">${M.W.STAGES
          .filter((st) => !st.conditional || st.dateOf(po))
          .map((st) => {
            const date = st.dateOf(po);
            const done = Boolean(date);
            return `<li class="tl-item" data-state="${done ? 'done' : 'idle'}">
              <span class="tl-dot"></span>
              <span class="tl-body">
                <span class="tl-l">${st.n ? `${st.n}. ` : ''}${esc(st.label)}</span>
                <span class="tl-d">${done ? esc(M.fmtDate(String(date).slice(0, 10))) : esc(st.detail)}</span>
              </span>
            </li>`;
          }).join('')}</ul>
      </div>
      <div class="card">
        <div class="sec-row"><h2 class="sec">Remarks &amp; history</h2></div>
        <textarea class="inp" id="po-remarks" rows="2" placeholder="Anything the next person needs to know…">${esc(po.remarks ?? '')}</textarea>
        <div class="form-actions" style="margin-top:var(--s3)">
          <button class="btn btn-sm" data-save-remarks="${esc(po.id)}">Save remarks</button>
        </div>
        ${activity.length ? `<ol class="log" style="margin-top:var(--s4)">
          ${activity.slice(0, 12).map((a) => `<li>
            <span class="log-t">${esc(a.text)}</span>
            <span class="log-d">${new Date(a.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
          </li>`).join('')}
        </ol>` : '<div class="mini-empty" style="margin-top:var(--s4)">No updates recorded yet.</div>'}
      </div>
    </div>
  </div>`;
}
