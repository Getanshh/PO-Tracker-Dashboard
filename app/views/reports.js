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
  verification: {
    label: 'Verification & corrections', hint: 'Check points read, flagged, and rounds with the buyer.',
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Verified', (r) => (r.po.verifiedDate ? M.fmtDateShort(r.po.verifiedDate) : '—')],
      ['Points read', (r) => `${M.W.checkpointsFor(r.formatName).filter((c) => r.po.verification?.[c.k]).length}/${M.W.checkpointsFor(r.formatName).length}`, 'num'],
      ['Flagged', (r) => M.flaggedChecks(r.po).map((c) => c.label).join(', ') || '—'],
      ['Rounds', (r) => M.correctionRounds(r.po), 'num'],
      ['Status', (r) => r.p.status],
    ],
  },
  pi: {
    label: 'Proforma invoice register', hint: 'Every PI raised, with its response time.',
    filter: (r) => r.po.piNo,
    cols: [
      ['PI number', (r) => r.po.piNo],
      ['PI date', (r) => M.fmtDateShort(r.po.piDate)],
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Raised in (min)', (r) => r.p.sla?.piMins ?? '—', 'num'],
      ['Amount', (r) => M.inrFull(r.po.piAmount ?? r.p.value), 'num'],
      ['Signatures', (r) => `${r.po.piSignatures ?? 0}/2`, 'num'],
    ],
  },
  pending: {
    label: 'Pending quantity', hint: 'PO quantity against what is actually ready.',
    filter: (r) => r.p.ready.pending > 0 && !M.TERMINAL_STATUSES.has(r.p.status),
    sort: (a, b) => b.p.ready.pending - a.p.ready.pending,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['PO qty', (r) => M.qtyFmt(r.p.ready.ordered), 'num'],
      ['Ready', (r) => M.qtyFmt(r.p.ready.ready), 'num'],
      ['Pending', (r) => M.qtyFmt(r.p.ready.pending), 'num'],
      ['Ready %', (r) => (r.p.ready.readyPct?.toFixed(1) ?? '—'), 'num'],
      ['Pending SKUs', (r) => r.p.ready.pendingLines.map((l) => l.code ?? l.rawDesc).filter(Boolean).join(' · ') || '—'],
    ],
  },
  advance: {
    label: 'Advance payment', hint: 'Parties outside Gujarat and Maharashtra.',
    filter: (r) => r.p.advanceRequired,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Location', (r) => r.locationName],
      ['PO value', (r) => M.inrFull(r.p.value), 'num'],
      ['Advance received', (r) => M.inrFull(r.po.advanceAmount ?? 0), 'num'],
      ['Received on', (r) => (r.po.advanceReceivedDate ? M.fmtDateShort(r.po.advanceReceivedDate) : '—')],
      ['UTR', (r) => r.po.advanceUtr ?? '—'],
      ['State', (r) => (r.p.advancePending ? 'Pending' : 'Received')],
    ],
  },
  freight: {
    label: 'Freight & vehicle', hint: 'Quotations collected, and what was finally agreed.',
    filter: (r) => M.freightQuotes(r.po).length || r.po.freight?.finalVendor,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Drop point', (r) => r.po.dcLocation],
      ['Quotes', (r) => M.freightQuotes(r.po).length, 'num'],
      ['Highest quote', (r) => {
        const q = M.freightQuotes(r.po);
        return q.length ? M.inrFull(Math.max(...q.map((x) => Number(x.rate) || 0)), 0) : '—';
      }, 'num'],
      ['Agreed', (r) => (r.po.freight?.finalRate != null ? M.inrFull(r.po.freight.finalRate, 0) : '—'), 'num'],
      ['Saved', (r) => (M.freightSaving(r.po) != null ? M.inrFull(M.freightSaving(r.po), 0) : '—'), 'num'],
      ['Vendor', (r) => r.po.freight?.finalVendor ?? '—'],
    ],
  },
  validity: {
    label: 'PO validity extensions', hint: 'Where the appointment outlived the PO.',
    filter: (r) => M.extensionCount(r.po) > 0 || r.p.apptPastValidity,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Original expiry', (r) => (r.po.validityHistory?.[0]?.from ? M.fmtDateShort(r.po.validityHistory[0].from) : M.fmtDateShort(r.po.poExpiry))],
      ['Current expiry', (r) => M.fmtDateShort(r.po.poExpiry)],
      ['Appointment', (r) => (r.po.appointmentDate ? M.fmtDateShort(r.po.appointmentDate) : '—')],
      ['Extensions', (r) => M.extensionCount(r.po), 'num'],
      ['Still clashing', (r) => (r.p.apptPastValidity ? 'Yes' : 'No')],
    ],
  },
  sla: {
    label: 'Response SLA', hint: 'Validate within 5 minutes, PI within 20.',
    filter: (r) => r.p.sla,
    sort: (a, b) => (b.p.sla.ackMins ?? 0) - (a.p.sla.ackMins ?? 0),
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Received', (r) => new Date(r.po.receivedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })],
      ['Via', (r) => r.po.receiptChannel ?? '—'],
      ['Validated (min)', (r) => r.p.sla.ackMins ?? '—', 'num'],
      ['PI (min)', (r) => r.p.sla.piMins ?? '—', 'num'],
      ['Verdict', (r) => (r.p.sla.breached ? 'Missed' : 'Met')],
    ],
  },
  sop: {
    label: 'Dispatch sheet compliance', hint: 'How much of the nineteen workings is ticked.',
    filter: (r) => !M.TERMINAL_STATUSES.has(r.p.status),
    sort: (a, b) => a.p.sop.pct - b.p.sop.pct,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Platform', (r) => r.platformName],
      ['Status', (r) => r.p.status],
      ['Done', (r) => `${r.p.sop.done}/${r.p.sop.total}`, 'num'],
      ['Complete %', (r) => r.p.sop.pct.toFixed(0), 'num'],
      ['Blocked by', (r) => (r.blockers ?? []).map((b) => b.why).join(' · ') || '—'],
    ],
  },
  dispatch: {
    label: 'Dispatch report', hint: 'What left the warehouse, and when.',
    filter: (r) => r.po.dispatchDate,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Dispatch date', (r) => M.fmtDateShort(r.po.dispatchDate)],
      ['Transporter', (r) => r.transporterName ?? '—'],
      ['Vehicle', (r) => r.po.vehicleNo ?? '—'],
      ['Driver', (r) => r.po.driverName ?? '—'],
      ['LR number', (r) => r.po.lrNo ?? '—'],
      ['LR date', (r) => (r.po.lrDate ? M.fmtDateShort(r.po.lrDate) : '—')],
      ['Packages', (r) => r.po.packages ?? '—', 'num'],
      ['E-way bill', (r) => r.po.ewayBillNo ?? '—'],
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
      ['PO qty', (r) => M.qtyFmt(r.p.recon.ordered), 'num'],
      ['Invoice qty', (r) => M.qtyFmt(r.p.recon.invoiced), 'num'],
      ['Received', (r) => M.qtyFmt(r.p.recon.received), 'num'],
      ['Accepted', (r) => M.qtyFmt(r.p.recon.accepted), 'num'],
      ['Rejected', (r) => M.qtyFmt(r.p.recon.rejected), 'num'],
      ['Remarks', (r) => r.po.grnRemarks ?? '—'],
      ['Acceptance %', (r) => (r.p.recon.acceptancePct?.toFixed(1) ?? '—'), 'num'],
    ],
  },
  recon: {
    label: 'Quantity reconciliation', hint: 'Ordered → dispatched → received → accepted.',
    filter: (r) => r.po.dispatchDate,
    cols: [
      ['PO number', (r) => r.po.poNumber],
      ['Ordered', (r) => M.qtyFmt(r.p.recon.ordered), 'num'],
      ['Ready', (r) => M.qtyFmt(r.p.recon.ready), 'num'],
      ['Invoiced', (r) => M.qtyFmt(r.p.recon.invoiced), 'num'],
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
