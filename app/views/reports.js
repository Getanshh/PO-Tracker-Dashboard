/** Reports — pick a report, filter it, view it, export it. */

import * as M from '../lib/model.js';
import * as C from '../lib/charts.js';
import { esc } from '../lib/ui.js';
import { activeChips } from '../lib/filters.js';
import { byId } from '../lib/org.js';

const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);

/**
 * Every report is a column spec over the same filtered rows, so filtering,
 * sorting and export behave identically to the PO list. Adding a report is a
 * row in this table, not a new screen.
 */
export const REPORTS = {
  po: {
    label: 'PO report', hint: 'Every PO with its current state.',
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['PO date', (r) => M.fmtDateShort(r.po.poDate)],
      ['Format', (r) => r.formatName],
      ['Platform', (r) => r.platformName],
      ['Status', (r) => r.p.status],
      ['Qty', (r) => M.qtyFmt(M.poQty(r.po)), 'num'],
      ['Value', (r) => M.inrFull(r.p.value), 'num'],
    ],
  },
  value: {
    label: 'PO value report', hint: 'Value by platform, highest first.',
    group: { by: (r) => r.platformName, metric: (rs) => sum(rs, (r) => r.p.value), fmt: M.inrFull },
  },
  dispatch: {
    label: 'Dispatch report', hint: 'What left the warehouse, and when.',
    filter: (r) => r.po.dispatchDate,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Dispatch date', (r) => M.fmtDateShort(r.po.dispatchDate)],
      ['Transporter', (r) => r.transporterName ?? '—'],
      ['Vehicle', (r) => r.po.vehicleNo ?? '—'],
      ['LR / docket', (r) => r.po.lrDocketNo ?? '—'],
      ['Dispatched qty', (r) => M.qtyFmt(r.p.recon.dispatched), 'num'],
    ],
  },
  delivery: {
    label: 'Delivery report', hint: 'Dispatch to delivery, and whether it landed in time.',
    filter: (r) => r.po.deliveryDate,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Dispatched', (r) => M.fmtDateShort(r.po.dispatchDate)],
      ['Delivered', (r) => M.fmtDateShort(r.po.deliveryDate)],
      ['Days', (r) => M.daysBetween(M.parseDate(r.po.dispatchDate), M.parseDate(r.po.deliveryDate)) ?? '—', 'num'],
      ['Within expiry', (r) => (r.po.deliveryDate <= r.po.poExpiry ? 'Yes' : 'No')],
    ],
  },
  grn: {
    label: 'GRN report', hint: 'Every receipt recorded.',
    filter: (r) => r.po.grnDate,
    cols: [
      ['GRN no.', (r) => r.po.grnNo ?? '—'],
      ['GRN date', (r) => M.fmtDateShort(r.po.grnDate)],
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Accepted', (r) => M.qtyFmt(r.p.recon.accepted), 'num'],
      ['Acceptance %', (r) => (r.p.recon.acceptancePct?.toFixed(1) ?? '—'), 'num'],
    ],
  },
  recon: {
    label: 'Quantity reconciliation', hint: 'Ordered → dispatched → received → accepted.',
    filter: (r) => r.po.dispatchDate,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Ordered', (r) => M.qtyFmt(r.p.recon.ordered), 'num'],
      ['Dispatched', (r) => M.qtyFmt(r.p.recon.dispatched), 'num'],
      ['Received', (r) => M.qtyFmt(r.p.recon.received), 'num'],
      ['Accepted', (r) => M.qtyFmt(r.p.recon.accepted), 'num'],
      ['Rejected', (r) => M.qtyFmt(r.p.recon.rejected), 'num'],
      ['Short', (r) => M.qtyFmt(r.p.recon.short), 'num'],
      ['Acceptance %', (r) => (r.p.recon.acceptancePct?.toFixed(1) ?? '—'), 'num'],
    ],
  },
  payment: {
    label: 'Payment report', hint: 'Invoice, terms, due date and what has landed.',
    filter: (r) => r.po.invoiceDate,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Invoice no.', (r) => r.po.invoiceNo ?? '—'],
      ['Invoice date', (r) => M.fmtDateShort(r.po.invoiceDate)],
      ['Terms', (r) => `${r.po.paymentTermDays}d`],
      ['Due', (r) => M.fmtDateShort(M.expectedPaymentDate(r.po))],
      ['Invoiced', (r) => M.inrFull(M.invoiceAmount(r.po)), 'num'],
      ['Received', (r) => M.inrFull(r.po.amountReceived ?? 0), 'num'],
      ['Outstanding', (r) => M.inrFull(M.outstandingAmount(r.po)), 'num'],
      ['Status', (r) => r.p.paymentStatus],
    ],
  },
  outstanding: {
    label: 'Outstanding payments', hint: 'Only what is still owed, oldest first.',
    filter: (r) => M.outstandingAmount(r.po) > 0 && r.po.invoiceDate,
    sort: (a, b) => String(a.po.invoiceDate).localeCompare(String(b.po.invoiceDate)),
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Invoice date', (r) => M.fmtDateShort(r.po.invoiceDate)],
      ['Due', (r) => M.fmtDateShort(M.expectedPaymentDate(r.po))],
      ['Ageing (d)', (r) => r.p.ageing ?? '—', 'num'],
      ['Outstanding', (r) => M.inrFull(M.outstandingAmount(r.po)), 'num'],
      ['Status', (r) => r.p.paymentStatus],
    ],
  },
  delayed: {
    label: 'Delayed POs', hint: 'Past expiry without a GRN, or flagged delayed.',
    filter: (r) => r.p.status === M.STATUS.DELAYED || r.p.band === 'breach',
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Expiry', (r) => M.fmtDateShort(r.po.poExpiry)],
      ['Days over', (r) => (r.p.daysLeft != null && r.p.daysLeft < 0 ? Math.abs(r.p.daysLeft) : 0), 'num'],
      ['Value at risk', (r) => M.inrFull(r.p.value), 'num'],
      ['Status', (r) => r.p.status],
    ],
  },
  platform: { label: 'Platform-wise', hint: 'POs and value by platform.',
    group: { by: (r) => r.platformName, metric: (rs) => sum(rs, (r) => r.p.value), fmt: M.inrFull } },
  brand: { label: 'Brand-wise', hint: 'POs and value by brand.',
    group: { by: (r) => r.brandName, metric: (rs) => sum(rs, (r) => r.p.value), fmt: M.inrFull } },
  distributor: { label: 'Distributor-wise', hint: 'POs and value by distributor.',
    group: { by: (r) => r.distributorName, metric: (rs) => sum(rs, (r) => r.p.value), fmt: M.inrFull } },
  location: { label: 'Location-wise', hint: 'POs and value by location.',
    group: { by: (r) => r.locationName, metric: (rs) => sum(rs, (r) => r.p.value), fmt: M.inrFull } },
  monthly: {
    label: 'Monthly PO report', hint: 'Volume and value by month.',
    group: {
      by: (r) => String(r.po.poDate).slice(0, 7),
      metric: (rs) => sum(rs, (r) => r.p.value),
      fmt: M.inrFull,
      sortKey: true,
    },
  },
};

export function reportsView(rows, f, org, key = 'po') {
  const def = REPORTS[key] ?? REPORTS.po;
  let data = def.filter ? rows.filter(def.filter) : rows;
  if (def.sort) data = [...data].sort(def.sort);

  const chips = activeChips(f, org);
  const picker = Object.entries(REPORTS)
    .map(([k, v]) => `<button class="fchip" data-report="${k}" data-on="${key === k}">${esc(v.label)}</button>`)
    .join('');

  let body;
  if (def.group) {
    const m = new Map();
    for (const r of data) {
      const g = def.group.by(r) ?? '—';
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(r);
    }
    let entries = [...m.entries()].map(([g, rs]) => ({
      label: g, count: rs.length, value: def.group.metric(rs),
      qty: sum(rs, (r) => M.poQty(r.po)),
    }));
    entries = def.group.sortKey
      ? entries.sort((a, b) => a.label.localeCompare(b.label))
      : entries.sort((a, b) => b.value - a.value);

    body = `
      <div class="card" style="margin-bottom:var(--s5)">
        ${C.barChart(entries.map((e) => ({ label: e.label, value: e.value })), { valueFmt: M.inrCompact })}
      </div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Group</th><th class="num">POs</th><th class="num">Quantity</th><th class="num">Value</th></tr></thead>
        <tbody>${entries.map((e) => `<tr>
          <td><b>${esc(e.label)}</b></td>
          <td class="num">${e.count}</td>
          <td class="num">${M.qtyFmt(e.qty)}</td>
          <td class="num">${esc(def.group.fmt(e.value))}</td>
        </tr>`).join('')}
        <tr class="tr-total"><td><b>Total</b></td>
          <td class="num"><b>${sum(entries, (e) => e.count)}</b></td>
          <td class="num"><b>${M.qtyFmt(sum(entries, (e) => e.qty))}</b></td>
          <td class="num"><b>${esc(def.group.fmt(sum(entries, (e) => e.value)))}</b></td></tr>
        </tbody>
      </table></div>`;
  } else {
    body = data.length
      ? `<div class="tbl-wrap"><table>
          <thead><tr>${def.cols.map((c) => `<th class="${c[2] === 'num' ? 'num' : ''}">${esc(c[0])}</th>`).join('')}</tr></thead>
          <tbody>${data.map((r) => `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0">
            ${def.cols.map((c) => `<td class="${c[2] === 'num' ? 'num' : ''}">${esc(String(c[1](r)))}</td>`).join('')}
          </tr>`).join('')}</tbody>
        </table></div>`
      : `<div class="empty"><div class="empty-t">Nothing in this report</div>
         <div class="empty-s">No records match the current filters.</div></div>`;
  }

  return `
  <section class="stack-lg">
    <div class="filterbar">${picker}</div>

    <div class="toolbar">
      <div class="toolbar-main">
        <div><h2 class="sec">${esc(def.label)}</h2><div class="sec-note">${esc(def.hint)}</div></div>
        <span style="margin-left:auto"></span>
        <button class="btn" id="open-filters">Filters${chips.length ? ` <span class="btn-badge">${chips.length}</span>` : ''}</button>
        <button class="btn" data-v="primary" id="export-report" data-report-key="${esc(key)}">Export</button>
      </div>
      ${chips.length ? `<div class="chip-row active-filters">
        ${chips.map((c) => `<button class="fchip" data-drop-filter="${esc(c.key)}" data-on="true">${esc(c.label)} <span class="x">×</span></button>`).join('')}
        <button class="btn btn-sm" data-v="quiet" id="filters-clear">Clear all</button>
      </div>` : ''}
      <div class="toolbar-count">${data.length} records</div>
    </div>

    ${body}
  </section>`;
}
