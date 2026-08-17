/** Dashboard — KPIs, charts and alerts. Every number is a link into a filter. */

import * as M from '../lib/model.js';
import * as C from '../lib/charts.js';
import { esc, glyph } from '../lib/ui.js';
import { DATE_PRESETS } from '../lib/filters.js';
import { activeOf, byId } from '../lib/org.js';

const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);
const money = (v) => M.inrCompact(v).replace(/(Cr|L|K)$/, '<span class="u">$1</span>');

/**
 * Every tile carries the filter it stands for, so clicking 25 Pending POs
 * lands on the PO list already filtered to those 25. No tile is decorative.
 */
const ico = (id) =>
  `<span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round"><use href="#i-${id}"/></svg></span>`;

function tile({ label, value, sub, filter, alarm, tone, icon = 'doc' }) {
  return `<button class="kpi" ${alarm ? 'data-alarm="true"' : ''} ${tone ? `data-tone="${tone}"` : ''}
    data-kpi='${esc(JSON.stringify(filter ?? {}))}'>
    <span class="kpi-l">${ico(icon)}${esc(label)}</span>
    <span class="kpi-v">${value}</span>
    ${sub ? `<span class="kpi-split">${sub}</span>` : ''}
  </button>`;
}

export function dashboardView(rows, org, today = new Date()) {
  const open = rows.filter((r) => !M.TERMINAL_STATUSES.has(r.p.status));
  const by = (s) => rows.filter((r) => r.p.status === s);

  const todayISO = M.toISO(today);
  const week = DATE_PRESETS.this_week.range(today);
  const todaysPos = rows.filter((r) => r.po.poDate === todayISO);
  const weekPos = rows.filter((r) => r.po.poDate >= week.from && r.po.poDate <= week.to);

  const totalValue = sum(rows, (r) => r.p.value);
  const totalQty = sum(rows, (r) => M.poQty(r.po));
  const grns = rows.filter((r) => r.po.grnDate);
  const upcomingAppts = rows.filter(
    (r) => r.po.appointmentDate && r.po.appointmentDate >= todayISO && !r.po.grnDate
  );
  const pendingPay = rows.filter((r) => r.po.invoiceDate && M.outstandingAmount(r.po) > 0);
  const outstanding = sum(pendingPay, (r) => M.outstandingAmount(r.po));
  const overdue = rows.filter((r) => r.p.paymentStatus === M.PAYMENT_STATUS.OVERDUE);

  /* ---- the stages the process documents added ---- */
  const partReady = open.filter((r) => r.p.ready.pending > 0);
  const pendingQty = sum(partReady, (r) => r.p.ready.pending);
  const advancePending = open.filter((r) => r.p.advancePending);
  const withSla = rows.filter((r) => r.p.sla);
  const slaMissed = withSla.filter((r) => r.p.sla.breached);
  const apptClash = open.filter((r) => r.p.apptPastValidity);
  const noEway = open.filter((r) => r.po.invoiceNo && !r.po.ewayBillNo);
  const correction = open.filter((r) => r.p.correctionOpen);

  /* ---- KPI grid ---- */
  const kpis = [
    tile({ icon: 'box', label: 'Total POs', value: rows.length, filter: {},
      sub: `<span>${M.inrCompact(totalValue)} · ${M.qtyFmt(totalQty)} pcs</span>` }),
    tile({ icon: 'clock', label: 'Pending', value: by(M.STATUS.PENDING).length, filter: { status: M.STATUS.PENDING } }),
    tile({ icon: 'alert', label: 'Awaiting correction', value: by(M.STATUS.CORRECTION).length,
      filter: { status: M.STATUS.CORRECTION }, alarm: by(M.STATUS.CORRECTION).length > 0 }),
    tile({ icon: 'check', label: 'Verified', value: by(M.STATUS.VERIFIED).length, filter: { status: M.STATUS.VERIFIED } }),
    tile({ icon: 'doc', label: 'PI raised', value: by(M.STATUS.PI_RAISED).length, filter: { status: M.STATUS.PI_RAISED } }),
    tile({ icon: 'box', label: 'Ready', value: by(M.STATUS.READY).length, filter: { status: M.STATUS.READY } }),
    tile({ icon: 'doc', label: 'Invoiced', value: by(M.STATUS.INVOICED).length, filter: { status: M.STATUS.INVOICED } }),
    tile({ icon: 'truck', label: 'Dispatched', value: by(M.STATUS.DISPATCHED).length, filter: { status: M.STATUS.DISPATCHED } }),
    tile({ icon: 'check', label: 'Delivered', value: by(M.STATUS.DELIVERED).length, filter: { status: M.STATUS.DELIVERED } }),
    tile({ icon: 'alert', label: 'Delayed', value: by(M.STATUS.DELAYED).length, filter: { status: M.STATUS.DELAYED },
      alarm: by(M.STATUS.DELAYED).length > 0 }),
    tile({ icon: 'alert', label: 'On hold', value: by(M.STATUS.ON_HOLD).length, filter: { status: M.STATUS.ON_HOLD } }),
    tile({ icon: 'alert', label: 'Cancelled', value: by(M.STATUS.CANCELLED).length, filter: { status: M.STATUS.CANCELLED } }),
    tile({ icon: 'check', label: 'Closed', value: by(M.STATUS.CLOSED).length, filter: { status: M.STATUS.CLOSED } }),
    tile({ icon: 'cal', label: "Today's POs", value: todaysPos.length, filter: { dateField: 'poDate', datePreset: 'today' } }),
    tile({ icon: 'cal', label: "This week's POs", value: weekPos.length, filter: { dateField: 'poDate', datePreset: 'this_week' } }),
    tile({ icon: 'rupee', label: 'Total PO value', value: money(totalValue), filter: {},
      sub: `<span>QC <b>${M.inrCompact(sum(rows.filter((r) => r.formatName === 'Quick Commerce'), (r) => r.p.value))}</b></span>` }),
    tile({ icon: 'check', label: 'GRNs recorded', value: grns.length, filter: { grnStatus: 'done' },
      sub: `<span>${rows.length - grns.length} pending</span>` }),
    tile({ icon: 'cal', label: 'Upcoming appointments', value: upcomingAppts.length,
      filter: { dateField: 'appointmentDate', datePreset: 'next_7' } }),
    tile({ icon: 'box', label: 'Pending quantity', value: M.qtyFmt(pendingQty), filter: { readiness: 'part' },
      sub: `across <b>${partReady.length}</b> POs` }),
    tile({ icon: 'rupee', label: 'Advance pending', value: advancePending.length, filter: { advanceStatus: 'pending' },
      alarm: advancePending.length > 0, sub: `${M.inrCompact(sum(advancePending, (r) => r.p.value))} held` }),
    tile({ icon: 'clock', label: 'Response SLA missed', value: slaMissed.length, filter: { slaStatus: 'breached' },
      alarm: slaMissed.length > 0, sub: `of ${withSla.length} timed` }),
    tile({ icon: 'alert', label: 'Slot past PO expiry', value: apptClash.length, filter: { validity: 'clash' },
      alarm: apptClash.length > 0 }),
    tile({ icon: 'rupee', label: 'Pending payments', value: pendingPay.length, filter: { paymentStatus: M.PAYMENT_STATUS.DUE } }),
    tile({ icon: 'rupee', label: 'Outstanding amount', value: money(outstanding),
      filter: { paymentStatus: M.PAYMENT_STATUS.OVERDUE }, alarm: overdue.length > 0,
      sub: `<span><b>${overdue.length}</b> overdue</span>` }),
  ].join('');

  /* ---- charts ---- */
  const countBy = (keyFn, labelFn, filterFn) => {
    const m = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      if (k == null) continue;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()]
      .map(([k, v]) => ({ label: labelFn(k), value: v, filter: filterFn(k) }))
      .sort((a, b) => b.value - a.value);
  };

  const byFormat = countBy((r) => r.po.formatId, (k) => byId(org, 'formats', k)?.name ?? '—', (k) => ({ formatId: k }));
  const byPlatform = countBy((r) => r.po.platformId, (k) => byId(org, 'platforms', k)?.name ?? '—', (k) => ({ platformId: k })).slice(0, 8);
  const byStatus = M.STATUSES.map((s) => ({ label: s, value: by(s).length, filter: { status: s } })).filter((i) => i.value);

  // Value by month, last 6 months
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const inMonth = rows.filter((r) => String(r.po.poDate).startsWith(key));
    months.push({
      label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      short: d.toLocaleDateString('en-IN', { month: 'short' }),
      value: sum(inMonth, (r) => r.p.value),
    });
  }

  const payTone = { [M.PAYMENT_STATUS.RECEIVED]: 'clear', [M.PAYMENT_STATUS.OVERDUE]: 'breach',
    [M.PAYMENT_STATUS.DUE]: 'act', [M.PAYMENT_STATUS.PARTIAL]: 'act', [M.PAYMENT_STATUS.NOT_DUE]: 'muted' };
  const paySegments = Object.values(M.PAYMENT_STATUS).map((s) => ({
    label: s, tone: payTone[s], value: rows.filter((r) => r.p.paymentStatus === s).length,
    filter: { paymentStatus: s },
  })).filter((s) => s.value);

  const delivered = rows.filter((r) => r.po.deliveryDate).length;
  const onTimeDel = rows.filter((r) => r.po.deliveryDate && r.po.deliveryDate <= r.po.poExpiry).length;
  const grnSegments = [
    { label: 'GRN recorded', tone: 'clear', value: grns.length, filter: { grnStatus: 'done' } },
    { label: 'Awaiting GRN', tone: 'act', value: rows.filter((r) => r.po.dispatchDate && !r.po.grnDate).length,
      filter: { grnStatus: 'pending' } },
    { label: 'Not dispatched', tone: 'muted', value: rows.filter((r) => !r.po.dispatchDate).length },
  ].filter((s) => s.value);

  const overallFill = (() => {
    const g = rows.filter((r) => r.po.grnDate);
    const ordered = sum(g, (r) => M.poQty(r.po));
    const accepted = sum(g, (r) => M.reconcile(r.po).accepted);
    return ordered ? (accepted / ordered) * 100 : null;
  })();

  /* ---- alerts ---- */
  const alerts = [
    { key: 'breach', band: 'breach', t: 'Expired with no GRN',
      s: `Unserviced — ${M.inrCompact(sum(rows.filter((r) => r.p.band === 'breach'), (r) => r.p.value))} at risk.`,
      n: rows.filter((r) => r.p.band === 'breach').length, filter: { band: 'breach' } },
    { key: 'overdue', band: 'breach', t: 'Payments overdue',
      s: `${M.inrCompact(sum(overdue, (r) => M.outstandingAmount(r.po)))} past its due date.`,
      n: overdue.length, filter: { paymentStatus: M.PAYMENT_STATUS.OVERDUE } },
    { key: 'fill', band: 'act', t: 'Fill rate below 90%',
      s: 'Penalty exposure, mostly quick commerce.',
      n: rows.filter((r) => r.p.fillRate != null && r.p.fillRate < M.FILL_RATE_FLOOR).length,
      filter: { band: 'act' } },
    { key: 'unresolved', band: 'act', t: 'Unresolved SKU lines',
      s: 'Cannot be invoiced until mapped.',
      n: rows.filter((r) => r.po.lines.some((l) => l.unresolved)).length, filter: { band: 'act' } },
    { key: 'clash', band: 'breach', t: 'Appointment falls after PO expiry',
      s: 'Stage 8 — extend the validity and move both dates together.',
      n: apptClash.length, filter: { validity: 'clash' } },
    { key: 'correction', band: 'act', t: 'With the buyer for correction',
      s: 'A check point failed; the PO cannot move until it is reissued.',
      n: correction.length, filter: { verification: 'correction' } },
    { key: 'advance', band: 'act', t: 'Advance payment pending',
      s: `${M.inrCompact(sum(advancePending, (r) => r.p.value))} outside Gujarat and Maharashtra.`,
      n: advancePending.length, filter: { advanceStatus: 'pending' } },
    { key: 'eway', band: 'act', t: 'Invoiced without an e-way bill',
      s: 'The material cannot legally move.',
      n: noEway.length, filter: { ewayStatus: 'missing' } },
    { key: 'sla', band: 'act', t: 'Response SLA missed',
      s: 'Validate within 5 minutes, PI within 20.',
      n: slaMissed.length, filter: { slaStatus: 'breached' } },
    { key: 'appt', band: 'act', t: 'Dispatched with no appointment',
      s: 'The load is out and has nowhere to unload.',
      n: rows.filter((r) => r.po.dispatchDate && !r.po.appointmentDate && !r.po.grnDate).length,
      filter: { status: M.STATUS.DISPATCHED } },
  ].filter((a) => a.n > 0);

  return `
  <section class="stack-lg">
    <div>
      <div class="sec-row"><h2 class="sec">Overview</h2>
        <span class="sec-note">Every tile opens the matching list</span></div>
      <div class="kpis kpis-dense">${kpis}</div>
    </div>

    ${alerts.length ? `
    <div>
      <div class="sec-row"><h2 class="sec">Needs attention</h2></div>
      <div class="alerts">${alerts.map((a) => `
        <button class="alert" data-band="${a.band}" data-kpi='${esc(JSON.stringify(a.filter))}'>
          <span class="alert-ic">${glyph(a.band)}</span>
          <span><span class="alert-t">${esc(a.t)}</span><span class="alert-s">${esc(a.s)}</span></span>
          <span class="alert-n">${a.n}</span>
        </button>`).join('')}</div>
    </div>` : ''}

    <div class="grid-2">
      <div class="card">
        <div class="sec-row"><h2 class="sec">PO value by month</h2>
          <span class="sec-note">Last 6 months</span></div>
        ${C.areaChart(months, { valueFmt: M.inrCompact })}
        ${C.chartTable(months, { valueFmt: M.inrCompact, head: ['Month', 'PO value'] })}
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">Performance</h2></div>
        <div class="dials">
          ${C.ratioDial(overallFill, { label: 'Fill rate', tone: overallFill != null && overallFill < 90 ? 'act' : 'clear',
            sub: `${grns.length} GRNs` })}
          ${C.ratioDial(delivered ? (onTimeDel / delivered) * 100 : null, { label: 'On-time delivery',
            tone: 'accent', sub: `${onTimeDel} of ${delivered}` })}
        </div>
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">POs by format</h2></div>
        ${C.barChart(byFormat)}
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">POs by platform</h2>
          <span class="sec-note">Top 8</span></div>
        ${C.barChart(byPlatform)}
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">POs by status</h2></div>
        ${C.barChart(byStatus)}
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">Where the open POs sit</h2>
          <span class="sec-note">The eleven stages of the flow</span></div>
        ${C.barChart(M.W.MAIN_STAGES.map((st, i, arr) => {
          const next = arr[i + 1];
          const reached = open.filter((r) => st.dateOf(r.po));
          const held = reached.filter((r) => !next || !next.dateOf(r.po));
          return { label: `${st.n ?? '·'}. ${st.short}`, value: held.length };
        }).filter((x) => x.value))}
      </div>

      <div class="card">
        <div class="sec-row"><h2 class="sec">Payment &amp; GRN status</h2></div>
        <div class="stack-sm">
          <div><div class="mini-h">Payment</div>${C.stackBar(paySegments)}</div>
          <div><div class="mini-h">GRN</div>${C.stackBar(grnSegments)}</div>
        </div>
      </div>
    </div>
  </section>`;
}
