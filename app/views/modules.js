/** GRN, Appointments and Deliveries — the three execution work queues. */

import * as M from '../lib/model.js';
import { esc, glyph } from '../lib/ui.js';
import { statusTone } from './pos.js';

const empty = (t, s, action = '') =>
  `<div class="empty"><div class="empty-t">${esc(t)}</div><div class="empty-s">${esc(s)}</div>${action}</div>`;

/* ------------------------------------------------------------------ GRN -- */

export function grnView(rows, today = new Date()) {
  const todayISO = M.toISO(today);
  const awaiting = rows.filter((r) => r.po.dispatchDate && !r.po.grnDate);
  const done = rows.filter((r) => r.po.grnDate).sort((a, b) => String(b.po.grnDate).localeCompare(String(a.po.grnDate)));
  const shortfall = done.filter((r) => r.p.recon.acceptancePct != null && r.p.recon.acceptancePct < 90);

  const awaitingRows = awaiting.map((r) => {
    const days = M.daysBetween(M.parseDate(r.po.dispatchDate), today);
    return `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0">
      <td><span class="po-num">${esc(r.po.poNumber)}</span><div class="td-sub">${esc(r.platformName)}</div></td>
      <td>${esc(r.po.dcLocation)}</td>
      <td>${esc(M.fmtDateShort(r.po.dispatchDate))}<div class="td-sub">${days}d ago</div></td>
      <td>${r.po.deliveryDate ? esc(M.fmtDateShort(r.po.deliveryDate)) : '<span class="dim">not delivered</span>'}</td>
      <td class="num">${M.qtyFmt(r.p.recon.dispatched)}</td>
      <td><button class="btn btn-sm" data-v="primary" data-step="grn" data-po="${esc(r.po.id)}"
        ${r.po.deliveryDate ? '' : 'disabled title="Waiting on the customer\'s delivery confirmation"'}>Add GRN</button></td>
    </tr>`;
  }).join('');

  const doneRows = done.map((r) => {
    const rc = r.p.recon;
    const low = rc.acceptancePct != null && rc.acceptancePct < 90;
    return `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0">
      <td class="mono sm">${esc(r.po.grnNo ?? '—')}</td>
      <td><span class="po-num">${esc(r.po.poNumber)}</span><div class="td-sub">${esc(r.platformName)}</div></td>
      <td>${esc(M.fmtDateShort(r.po.grnDate))}</td>
      <td class="num">${M.qtyFmt(rc.ordered)}</td>
      <td class="num">${M.qtyFmt(rc.invoiced)}</td>
      <td class="num">${M.qtyFmt(rc.received)}</td>
      <td class="num">${M.qtyFmt(rc.accepted)}</td>
      <td class="num">${rc.rejected ? `<span class="neg">${M.qtyFmt(rc.rejected)}</span>` : '0'}</td>
      <td class="num">${rc.short ? `<span class="neg">${M.qtyFmt(rc.short)}</span>` : '0'}</td>
      <td class="sm">${esc(r.po.grnRemarks ?? r.po.lines.find((l) => l.remarks)?.remarks ?? '')}</td>
      <td class="num"><span class="tag" data-tone="${low ? 'act' : 'clear'}">${rc.acceptancePct.toFixed(1)}%</span></td>
    </tr>`;
  }).join('');

  return `
  <section class="stack-lg">
    <div class="kpis kpis-dense">
      <button class="kpi" data-kpi='{"grnStatus":"pending"}'><span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-clock"/></svg></span>Awaiting GRN</span><span class="kpi-v">${awaiting.length}</span></button>
      <button class="kpi" data-kpi='{"grnStatus":"done"}'><span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-check"/></svg></span>GRNs recorded</span><span class="kpi-v">${done.length}</span></button>
      <button class="kpi" ${shortfall.length ? 'data-alarm="true"' : ''} data-kpi='{"grnStatus":"done"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-alert"/></svg></span>Below 90% acceptance</span><span class="kpi-v">${shortfall.length}</span></button>
      <button class="kpi" data-kpi='{}'><span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-box"/></svg></span>Total short qty</span>
        <span class="kpi-v">${M.qtyFmt(done.reduce((s, r) => s + r.p.recon.short, 0))}</span></button>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Awaiting GRN</h2>
        <span class="sec-note">Dispatched, not yet receipted</span></div>
      ${awaiting.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>PO</th><th>DC</th><th>Dispatched</th><th>Delivered</th><th class="num">Qty</th><th></th></tr></thead>
        <tbody>${awaitingRows}</tbody></table></div>`
      : empty('Nothing awaiting GRN', 'Every dispatched PO has been receipted.')}
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Recorded GRNs</h2>
        <span class="sec-note">Quantity reconciliation</span></div>
      ${done.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>GRN no.</th><th>PO</th><th>Date</th><th class="num">PO qty</th><th class="num">Invoice qty</th>
          <th class="num">Received</th><th class="num">Accepted</th><th class="num">Rejected</th>
          <th class="num">Short</th><th>Remarks</th><th class="num">Acceptance</th></tr></thead>
        <tbody>${doneRows}</tbody></table></div>`
      : empty('No GRNs yet', 'They appear here once material is receipted.')}
    </div>
  </section>`;
}

/* --------------------------------------------------------- appointments -- */

export function appointmentsView(rows, today = new Date()) {
  const todayISO = M.toISO(today);
  const withAppt = rows.filter((r) => r.po.appointmentDate && !r.po.grnDate);

  const todays = withAppt.filter((r) => r.po.appointmentDate === todayISO);
  const upcoming = withAppt
    .filter((r) => r.po.appointmentDate > todayISO)
    .sort((a, b) => a.po.appointmentDate.localeCompare(b.po.appointmentDate));
  // Slot passed with nothing dispatched — the appointment was missed.
  const missed = withAppt.filter((r) => r.po.appointmentDate < todayISO && !r.po.dispatchDate);
  // Stage 7's decision diamond answered YES: the slot outlives the PO.
  const clash = rows.filter((r) => r.p.apptPastValidity && !M.TERMINAL_STATUSES.has(r.p.status));
  const extended = rows.filter((r) => M.extensionCount(r.po) > 0);
  // The flow takes the appointment after dispatch, so a dispatched load with no
  // slot is the real backlog — not merely a PO that is running out of days.
  const needsAppt = rows.filter(
    (r) => !r.po.appointmentDate && !M.TERMINAL_STATUSES.has(r.p.status) &&
      (r.po.dispatchDate || (r.p.daysLeft != null && r.p.daysLeft >= 0 && r.p.daysLeft <= 7))
  );

  const card = (r, tone) => `
    <button class="appt" data-open-po="${esc(r.po.id)}" data-tone="${tone}">
      <span class="appt-date">
        <span class="appt-d">${esc(M.parseDate(r.po.appointmentDate).toLocaleDateString('en-IN', { day: '2-digit' }))}</span>
        <span class="appt-m">${esc(M.parseDate(r.po.appointmentDate).toLocaleDateString('en-IN', { month: 'short' }))}</span>
      </span>
      <span class="appt-body">
        <span class="po-num">${esc(r.po.poNumber)}</span>
        <span class="po-sub">${esc(r.platformName)} · ${esc(r.po.dcLocation)}</span>
        <span class="appt-meta">${r.po.appointmentTime ? `Slot ${esc(r.po.appointmentTime)} · ` : ''}${M.qtyFmt(M.poQty(r.po))} pcs · ${esc(M.inrCompact(r.p.value))}</span>
      </span>
      <span class="tag" data-tone="${statusTone(r.p.status)}">${esc(r.p.status)}</span>
    </button>`;

  const list = (items, tone, emptyMsg) =>
    items.length ? `<div class="appt-list">${items.map((r) => card(r, tone)).join('')}</div>`
                 : `<div class="mini-empty">${esc(emptyMsg)}</div>`;

  return `
  <section class="stack-lg">
    <div class="kpis kpis-dense">
      <button class="kpi" data-kpi='{"dateField":"appointmentDate","datePreset":"today"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-cal"/></svg></span>Today</span><span class="kpi-v">${todays.length}</span></button>
      <button class="kpi" data-kpi='{"dateField":"appointmentDate","datePreset":"next_7"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-cal"/></svg></span>Next 7 days</span><span class="kpi-v">${upcoming.filter((r) => M.daysBetween(today, M.parseDate(r.po.appointmentDate)) <= 7).length}</span></button>
      <button class="kpi" ${missed.length ? 'data-alarm="true"' : ''} data-kpi='{"dateField":"appointmentDate","datePreset":"overdue"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-alert"/></svg></span>Missed</span><span class="kpi-v">${missed.length}</span></button>
      <button class="kpi" ${needsAppt.length ? 'data-tone="act"' : ''} data-kpi='{"status":"Dispatched"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-alert"/></svg></span>Needs a slot</span><span class="kpi-v">${needsAppt.length}</span>
        <span class="kpi-split"><span>dispatched or expiring</span></span></button>
      <button class="kpi" ${clash.length ? 'data-alarm="true"' : ''} data-kpi='{"validity":"clash"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-alert"/></svg></span>Slot past expiry</span><span class="kpi-v">${clash.length}</span>
        <span class="kpi-split"><span>needs a validity extension</span></span></button>
      <button class="kpi" data-kpi='{"validity":"extended"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-cal"/></svg></span>Validity extended</span><span class="kpi-v">${extended.length}</span></button>
    </div>

    ${clash.length ? `
    <div>
      <div class="sec-row"><h2 class="sec">Appointment falls after PO expiry</h2>
        <span class="sec-note">Stage 8 — extend the validity and move both dates together</span></div>
      <div class="appt-list">${clash.map((r) => `
        <div class="appt" data-tone="breach">
          <span class="appt-date"><span class="appt-d">!</span><span class="appt-m">clash</span></span>
          <span class="appt-body">
            <span class="po-num">${esc(r.po.poNumber)}</span>
            <span class="po-sub">${esc(r.platformName)} · ${esc(r.po.dcLocation)}</span>
            <span class="appt-meta">Slot ${esc(M.fmtDate(r.po.appointmentDate))} · PO expires ${esc(M.fmtDate(r.po.poExpiry))}</span>
          </span>
          <button class="btn btn-sm" data-v="danger" data-step="extension" data-po="${esc(r.po.id)}">Extend validity</button>
        </div>`).join('')}</div>
    </div>` : ''}

    <div class="grid-2">
      <div>
        <div class="sec-row"><h2 class="sec">Today</h2><span class="sec-note">${esc(M.fmtDate(todayISO))}</span></div>
        ${list(todays, 'act', 'No appointments today.')}
      </div>
      <div>
        <div class="sec-row"><h2 class="sec">Missed</h2><span class="sec-note">Slot passed, nothing dispatched</span></div>
        ${list(missed, 'breach', 'Nothing missed.')}
      </div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Upcoming</h2></div>
      ${list(upcoming, 'muted', 'No upcoming appointments.')}
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Needs a slot</h2>
        <span class="sec-note">Dispatched without one, or expiring within 7 days</span></div>
      ${needsAppt.length ? `<div class="appt-list">${needsAppt.map((r) => `
        <div class="appt" data-tone="act">
          <span class="appt-date"><span class="appt-d">!</span><span class="appt-m">${r.p.daysLeft}d</span></span>
          <span class="appt-body">
            <span class="po-num">${esc(r.po.poNumber)}</span>
            <span class="po-sub">${esc(r.platformName)} · ${esc(r.po.dcLocation)}</span>
            <span class="appt-meta">${r.po.dispatchDate
              ? `Dispatched ${esc(M.fmtDateShort(r.po.dispatchDate))} · ` : ''}Expires ${esc(M.fmtDate(r.po.poExpiry))}</span>
          </span>
          <button class="btn btn-sm" data-v="primary" data-step="appointment" data-po="${esc(r.po.id)}">Book</button>
        </div>`).join('')}</div>`
      : `<div class="mini-empty">Every PO expiring soon has a slot.</div>`}
    </div>
  </section>`;
}

/* ------------------------------------------------------------ deliveries -- */

export function deliveriesView(rows, today = new Date()) {
  const inTransit = rows.filter((r) => r.po.dispatchDate && !r.po.deliveryDate);
  const delivered = rows.filter((r) => r.po.deliveryDate)
    .sort((a, b) => String(b.po.deliveryDate).localeCompare(String(a.po.deliveryDate)));
  const toDispatch = rows.filter(
    (r) => r.po.invoiceNo && !r.po.dispatchDate && !M.TERMINAL_STATUSES.has(r.p.status)
  );
  const late = delivered.filter((r) => r.po.deliveryDate > r.po.poExpiry);

  const transitRows = inTransit.map((r) => {
    const days = M.daysBetween(M.parseDate(r.po.dispatchDate), today);
    return `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0">
      <td><span class="po-num">${esc(r.po.poNumber)}</span><div class="td-sub">${esc(r.platformName)}</div></td>
      <td>${esc(r.po.dcLocation)}</td>
      <td>${esc(M.fmtDateShort(r.po.dispatchDate))}<div class="td-sub">${days}d in transit</div></td>
      <td>${esc(r.transporterName ?? '—')}</td>
      <td class="mono sm">${esc(r.po.vehicleNo ?? '—')}</td>
      <td class="mono sm">${esc(r.po.lrNo ?? '—')}<div class="td-sub">${r.po.lrDate ? esc(M.fmtDateShort(r.po.lrDate)) : ''}</div></td>
      <td class="num">${r.po.packages ?? '—'}</td>
      <td class="sm">${esc(r.po.driverName ?? '—')}<div class="td-sub">${esc(r.po.driverMobile ?? '')}</div></td>
      <td><button class="btn btn-sm" data-v="primary" data-step="delivery" data-po="${esc(r.po.id)}">Mark delivered</button></td>
    </tr>`;
  }).join('');

  const deliveredRows = delivered.slice(0, 40).map((r) => {
    const onTime = r.po.deliveryDate <= r.po.poExpiry;
    return `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0">
      <td><span class="po-num">${esc(r.po.poNumber)}</span><div class="td-sub">${esc(r.platformName)}</div></td>
      <td>${esc(M.fmtDateShort(r.po.dispatchDate))}</td>
      <td>${esc(M.fmtDateShort(r.po.deliveryDate))}</td>
      <td class="num">${M.daysBetween(M.parseDate(r.po.dispatchDate), M.parseDate(r.po.deliveryDate)) ?? '—'}</td>
      <td><span class="tag" data-tone="${onTime ? 'clear' : 'breach'}">${onTime ? 'On time' : 'Late'}</span></td>
      <td>${r.po.grnDate ? `<span class="tag" data-tone="clear">GRN ${esc(M.fmtDateShort(r.po.grnDate))}</span>` : '<span class="dim">awaiting GRN</span>'}</td>
    </tr>`;
  }).join('');

  return `
  <section class="stack-lg">
    <div class="kpis kpis-dense">
      <button class="kpi" data-kpi='{"deliveryStatus":"pending"}'><span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-truck"/></svg></span>In transit</span><span class="kpi-v">${inTransit.length}</span></button>
      <button class="kpi" data-kpi='{"deliveryStatus":"done"}'><span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-check"/></svg></span>Delivered</span><span class="kpi-v">${delivered.length}</span></button>
      <button class="kpi" ${toDispatch.length ? 'data-tone="act"' : ''} data-kpi='{"status":"Ready"}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-box"/></svg></span>Invoiced, not dispatched</span><span class="kpi-v">${toDispatch.length}</span></button>
      <button class="kpi" ${late.length ? 'data-alarm="true"' : ''} data-kpi='{}'>
        <span class="kpi-l"><span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="#i-alert"/></svg></span>Delivered late</span><span class="kpi-v">${late.length}</span></button>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">In transit</h2>
        <span class="sec-note">Dispatched from our warehouse, not yet at the DC</span></div>
      ${inTransit.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>PO</th><th>Destination</th><th>Dispatched</th><th>Transporter</th><th>Vehicle</th>
          <th>LR</th><th class="num">Boxes</th><th>Driver</th><th></th></tr></thead>
        <tbody>${transitRows}</tbody></table></div>`
      : empty('Nothing in transit', 'Every dispatched consignment has been delivered.')}
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Delivered</h2>
        <span class="sec-note">Dispatch → delivery → GRN</span></div>
      ${delivered.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>PO</th><th>Dispatched</th><th>Delivered</th><th class="num">Days</th><th>Timing</th><th>GRN</th></tr></thead>
        <tbody>${deliveredRows}</tbody></table></div>`
      : empty('No deliveries yet', 'They appear here once material reaches the DC.')}
    </div>
  </section>`;
}
