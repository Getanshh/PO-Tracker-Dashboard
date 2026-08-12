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
      <input class="search" id="po-search" type="search" placeholder="Search PO, platform, DC, invoice, vehicle…"
        value="${esc(f.q ?? '')}" aria-label="Search">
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
      <td class="num">${esc(M.qtyFmt(M.poQty(po)))}</td>
      <td><span class="tag" data-tone="${statusTone(p.status)}">${esc(p.status)}</span></td>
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

export function poDetailView(r, org, activity) {
  const { po, p } = r;
  const recon = p.recon;
  const due = M.expectedPaymentDate(po);
  const step = M.nextStep(po);
  const blocked = po.lines.some((l) => l.unresolved);
  const t = M.turnaround(po);

  const timeline = M.LIFECYCLE.map((s) => {
    const date = s.dateOf(po);
    const done = Boolean(date);
    return `<li class="tl-item" data-state="${done ? 'done' : 'idle'}">
      <span class="tl-dot"></span>
      <span class="tl-body">
        <span class="tl-l">${esc(s.label)}</span>
        <span class="tl-d">${done ? esc(M.fmtDate(date)) : 'Not recorded'}</span>
      </span>
    </li>`;
  }).join('');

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
      <td class="num">${l.dispatchedQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.dispatchedQty)}</td>
      <td class="num">${l.receivedQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.receivedQty)}</td>
      <td class="num">${l.acceptedQty == null ? '<span class="dim">—</span>' : M.qtyFmt(l.acceptedQty)}</td>
      <td class="num">${l.unresolved ? '—' : M.inrFull(M.lineValue(l, r.platformName))}</td>
    </tr>`;
  }).join('');

  return `
  <div class="detail">
    <div class="detail-head">
      <div>
        <button class="btn btn-sm" data-v="quiet" id="back-to-pos">← Purchase orders</button>
        <h1 class="detail-title">${esc(po.poNumber)}</h1>
        <div class="detail-sub">${esc(r.formatName)} · ${esc(r.platformName)} · ${esc(po.dcLocation)}</div>
        <div class="chip-row" style="margin-top:var(--s3)">
          <span class="chip" data-band="${p.band}">${glyph(p.band)}${esc(M.bandLabel(p))}</span>
          <span class="tag" data-tone="${statusTone(p.status)}">${esc(p.status)}</span>
          <span class="tag" data-tone="${payTone[p.paymentStatus]}">${esc(p.paymentStatus)}</span>
        </div>
      </div>
      <div class="detail-actions">
        ${step ? `<button class="btn" data-v="primary" data-step="${step}" data-po="${esc(po.id)}"
          ${blocked && ['invoice', 'dispatch', 'delivery', 'grn'].includes(step) ? 'disabled title="Resolve the blocked line first"' : ''}
          >${esc(M.STEP_LABEL[step])}</button>` : ''}
        <button class="btn" data-step="edit" data-po="${esc(po.id)}">Edit</button>
        <select class="inp inp-sm" data-manual-status="${esc(po.id)}" aria-label="Override status">
          <option value="">Auto status</option>
          ${M.MANUAL_STATUSES.map((s) => `<option value="${esc(s)}" ${po.manualStatus === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
      </div>
    </div>

    ${blocked ? `<div class="banner"><span>${glyph('breach')}</span>
      <span><b>Blocked.</b> ${po.lines.filter((l) => l.unresolved).length} line could not be mapped to an internal SKU,
      so this PO cannot be invoiced.</span></div>` : ''}

    <div class="grid-2">
      <div class="card">
        <div class="sec-row"><h2 class="sec">PO information</h2></div>
        <div class="field-grid">
          ${fieldRow('PO number', po.poNumber, true)}
          ${fieldRow('PO date', M.fmtDate(po.poDate))}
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
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">Execution</h2>
          <span class="sec-note">${t.poToInvoice != null ? `PO→invoice ${t.poToInvoice}d` : ''}</span></div>
        <div class="field-grid">
          ${fieldRow('Appointment', po.appointmentDate ? `${M.fmtDate(po.appointmentDate)}${po.appointmentTime ? ' · ' + po.appointmentTime : ''}` : '')}
          ${fieldRow('Invoice no.', po.invoiceNo, true)}
          ${fieldRow('Invoice date', po.invoiceDate ? M.fmtDate(po.invoiceDate) : '')}
          ${fieldRow('Invoice amount', po.invoiceAmount ? M.inrFull(po.invoiceAmount) : '')}
          ${fieldRow('Transporter', nameOf(org, 'transporters', po.transporterId))}
          ${fieldRow('Logistics partner', nameOf(org, 'logistics', po.logisticsId))}
          ${fieldRow('Vehicle no.', po.vehicleNo, true)}
          ${fieldRow('Driver mobile', po.driverMobile, true)}
          ${fieldRow('E-way bill', po.ewayBillNo, true)}
          ${fieldRow('LR / docket', po.lrDocketNo, true)}
          ${fieldRow('Dispatch date', po.dispatchDate ? M.fmtDate(po.dispatchDate) : '')}
          ${fieldRow('Delivery date', po.deliveryDate ? M.fmtDate(po.deliveryDate) : '')}
        </div>
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">GRN &amp; reconciliation</h2></div>
        ${po.grnDate ? `
        <div class="field-grid" style="margin-bottom:var(--s4)">
          ${fieldRow('GRN number', po.grnNo, true)}
          ${fieldRow('GRN date', M.fmtDate(po.grnDate))}
        </div>
        <div class="recon">
          ${[['Ordered', recon.ordered], ['Dispatched', recon.dispatched], ['Received', recon.received],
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
           <button class="btn btn-sm" style="margin-top:var(--s3)" data-step="grn" data-po="${esc(po.id)}">Add GRN</button>`}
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
    </div>

    <div class="card">
      <div class="sec-row"><h2 class="sec">Line items</h2>
        <span class="sec-note">${po.lines.length} lines · ${M.qtyFmt(M.poQty(po))} pcs · <b>${M.inrFull(p.value)}</b></span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN / code</th><th>SKU</th><th class="num">PO</th><th class="num">Rate</th>
          <th class="num">Disp.</th><th class="num">Recd</th><th class="num">Acc.</th><th class="num">Value</th></tr></thead>
        <tbody>${lines}</tbody>
      </table></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="sec-row"><h2 class="sec">Activity timeline</h2></div>
        <ul class="timeline">${timeline}</ul>
      </div>
      <div class="card">
        <div class="sec-row"><h2 class="sec">Remarks &amp; history</h2></div>
        <textarea class="inp" id="po-remarks" rows="2" placeholder="Anything the next person needs to know…">${esc(po.remarks ?? '')}</textarea>
        <div class="form-actions" style="margin-top:var(--s3)">
          <button class="btn btn-sm" data-save-remarks="${esc(po.id)}">Save remarks</button>
        </div>
        ${activity.length ? `<ol class="log" style="margin-top:var(--s4)">
          ${activity.slice(0, 10).map((a) => `<li>
            <span class="log-t">${esc(a.text)}</span>
            <span class="log-d">${new Date(a.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
          </li>`).join('')}
        </ol>` : '<div class="mini-empty" style="margin-top:var(--s4)">No updates recorded yet.</div>'}
      </div>
    </div>
  </div>`;
}
