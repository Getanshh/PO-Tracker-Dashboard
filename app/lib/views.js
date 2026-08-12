/** View renderers. Each returns an HTML string for #view. */

import { SKU_BY_CODE, DUPLICATE_EANS, FORMAT_CODE_MAP, SKUS, RATE_CARD } from '../generated/seed.js';
import * as M from './model.js';
import { esc, glyph } from './ui.js';
import { getPos, getActivity, getResolutions } from './store.js';

const dec = (po) => ({ po, p: M.computePriority(po) });
export const decorated = () => getPos().map(dec).sort(M.byPriority);

const channelShort = (c) => (c === 'Quick Commerce' ? 'QC' : 'MT');

/* ------------------------------------------------------------ PO rows --- */

export function poRow({ po, p }) {
  const stageIdx = M.STAGES.indexOf(po.status);
  return `
  <button class="po-row" data-band="${p.band}" data-po="${esc(po.poNumber)}">
    <span class="rail" data-band="${p.band}" style="--consumed:${(p.consumed * 100).toFixed(0)}%"></span>
    <span class="po-id">
      <span class="po-num">${esc(po.poNumber)}</span>
      <span class="po-sub">${esc(po.format)} · ${esc(po.dcLocation)}</span>
    </span>
    <span class="po-cell" data-hide-sm>
      <span class="po-k">Channel</span>
      <span class="po-val dim">${channelShort(po.channel)}</span>
    </span>
    <span class="po-cell" data-hide-sm>
      <span class="po-k">Stage</span>
      <span class="po-val dim">${esc(po.status)}${stageIdx >= 0 ? ` · ${stageIdx + 1}/7` : ''}</span>
    </span>
    <span class="po-cell">
      <span class="po-k">Value</span>
      <span class="po-val po-money" data-tier="${p.tier}">${M.inrCompact(p.value)}</span>
    </span>
    <span class="po-right">
      <span class="chip" data-band="${p.band}">${glyph(p.band)}${esc(M.bandLabel(p))}</span>
    </span>
  </button>`;
}

/* ---------------------------------------------------------- dashboard --- */

function kpis(rows) {
  const open = rows.filter((r) => r.p.band !== 'settled');
  const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);

  const splitBy = (a, f) => ({
    qc: sum(a.filter((r) => r.po.channel === 'Quick Commerce'), f),
    mt: sum(a.filter((r) => r.po.channel === 'Modern Trade'), f),
  });

  const value = sum(rows, (r) => r.p.value);
  const vSplit = splitBy(rows, (r) => r.p.value);

  const withGrn = rows.filter((r) => r.p.fillRate != null);
  const frOf = (a) => {
    const poQty = sum(a, (r) => r.po.lines.reduce((s, l) => s + l.poQty, 0));
    const acc = sum(a, (r) => r.po.lines.reduce((s, l) => s + (l.acceptedQty ?? 0), 0));
    return poQty ? (acc / poQty) * 100 : null;
  };
  const fr = frOf(withGrn);
  const frQc = frOf(withGrn.filter((r) => r.po.channel === 'Quick Commerce'));
  const frMt = frOf(withGrn.filter((r) => r.po.channel === 'Modern Trade'));

  const breach = rows.filter((r) => r.p.band === 'breach');
  const pending = rows.filter((r) => r.po.invoiceDate && !r.po.paymentReceivedDate);
  const pendingValue = sum(pending, (r) => r.p.value);
  const avgAgeing = pending.length
    ? Math.round(sum(pending, (r) => r.p.ageing ?? 0) / pending.length)
    : 0;

  const tile = (label, v, split, alarm) => `
    <div class="kpi"${alarm ? ' data-alarm="true"' : ''}>
      <span class="kpi-l">${esc(label)}</span>
      <span class="kpi-v">${v}</span>
      ${split ? `<div class="kpi-split">${split}</div>` : ''}
    </div>`;

  return `
  <div class="kpis">
    ${tile('PO value', M.inrCompact(value).replace(/(Cr|L|K)$/, '<span class="u">$1</span>'),
      `<span>QC <b>${M.inrCompact(vSplit.qc)}</b></span><span>MT <b>${M.inrCompact(vSplit.mt)}</b></span>`)}
    ${tile('Fill rate', fr == null ? '—' : `${fr.toFixed(1)}<span class="u">%</span>`,
      fr == null ? '<span>No GRN recorded yet</span>'
        : `<span>QC <b>${frQc == null ? '—' : frQc.toFixed(1) + '%'}</b></span><span>MT <b>${frMt == null ? '—' : frMt.toFixed(1) + '%'}</b></span>`)}
    ${tile('Open POs', String(open.length),
      `<span>QC <b>${open.filter((r) => r.po.channel === 'Quick Commerce').length}</b></span><span>MT <b>${open.filter((r) => r.po.channel === 'Modern Trade').length}</b></span>`)}
    ${tile('Payment pending', M.inrCompact(pendingValue).replace(/(Cr|L|K)$/, '<span class="u">$1</span>'),
      `<span>${pending.length} invoices · avg <b>${avgAgeing}d</b></span>`)}
    ${tile('Expired, unserviced', String(breach.length),
      `<span><b>${M.inrCompact(sum(breach, (r) => r.p.value))}</b> at risk</span>`, breach.length > 0)}
  </div>`;
}

export function alertRows(rows) {
  const breach = rows.filter((r) => r.p.band === 'breach');
  const lowFill = rows.filter((r) => r.p.fillRate != null && r.p.fillRate < M.FILL_RATE_FLOOR);
  const ageing = rows.filter(
    (r) => r.po.invoiceDate && !r.po.paymentReceivedDate && (r.p.ageing ?? 0) > M.AGEING_LIMIT_DAYS
  );
  const unresolved = rows.filter((r) => r.po.lines.some((l) => l.unresolved));
  const sum = (a) => a.reduce((s, r) => s + r.p.value, 0);

  const items = [
    { key: 'breach', band: 'breach', t: 'Expired with no GRN',
      s: `Unserviced. ${M.inrCompact(sum(breach))} written off unless a debit note is contested.`, n: breach.length },
    { key: 'fill', band: 'act', t: 'Fill rate below 90%',
      s: 'Penalty exposure, mostly quick commerce.', n: lowFill.length },
    { key: 'ageing', band: 'act', t: `Payment ageing over ${M.AGEING_LIMIT_DAYS} days`,
      s: ageing.length ? `${M.inrCompact(sum(ageing))} across ${ageing.length} invoice${ageing.length > 1 ? 's' : ''}. Oldest ${Math.max(...ageing.map((r) => r.p.ageing))} days.` : 'Nothing overdue.', n: ageing.length },
    { key: 'unresolved', band: 'act', t: 'Unresolved SKU lines',
      s: `Cannot be invoiced until mapped. Blocks ${unresolved.length} PO${unresolved.length === 1 ? '' : 's'}.`, n: unresolved.length },
  ].filter((i) => i.n > 0);

  if (!items.length)
    return `<div class="empty"><div class="empty-t">Nothing needs attention</div>
      <div class="empty-s">No expired POs, no short supply, no overdue payments, no unmapped lines.</div></div>`;

  return `<div class="alerts">${items
    .map(
      (i) => `<button class="alert" data-band="${i.band}" data-alert="${i.key}">
        <span class="alert-ic">${glyph(i.band, `c-${i.band}`)}</span>
        <span><span class="alert-t">${esc(i.t)}</span><span class="alert-s">${esc(i.s)}</span></span>
        <span class="alert-n">${i.n}</span>
      </button>`
    )
    .join('')}</div>`;
}

/* Triage matrix — urgency × importance, area ∝ value. */
function matrix(rows) {
  const open = rows.filter((r) => r.p.band !== 'settled');
  const W = 640, H = 360, m = { t: 34, r: 36, b: 44, l: 52 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const X = (v) => m.l + (v / 100) * pw;
  const Y = (v) => m.t + ph - (v / 100) * ph;

  let grid = '', axes = '';
  for (let t = 0; t <= 100; t += 20) {
    grid += `<line class="grid-line" x1="${m.l}" y1="${Y(t)}" x2="${m.l + pw}" y2="${Y(t)}"/>`;
    grid += `<line class="grid-line" x1="${X(t)}" y1="${m.t}" x2="${X(t)}" y2="${m.t + ph}"/>`;
    axes += `<text class="ax-label" x="${m.l - 9}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`;
    axes += `<text class="ax-label" x="${X(t)}" y="${m.t + ph + 17}" text-anchor="middle">${t}</text>`;
  }
  axes += `<text class="ax-title" x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle">Urgency →</text>`;
  axes += `<text class="ax-title" transform="translate(13,${m.t + ph / 2}) rotate(-90)" text-anchor="middle">Importance →</text>`;

  const quad =
    `<line class="quad-line" x1="${X(65)}" y1="${m.t}" x2="${X(65)}" y2="${m.t + ph}"/>` +
    `<line class="quad-line" x1="${m.l}" y1="${Y(30)}" x2="${m.l + pw}" y2="${Y(30)}"/>` +
    `<text class="q-label" x="${m.l + pw - 5}" y="${m.t + 13}" text-anchor="end">Chase now</text>` +
    `<text class="q-label" x="${m.l + 5}" y="${m.t + 13}">Protect</text>` +
    `<text class="q-label" x="${m.l + pw - 5}" y="${m.t + ph - 7}" text-anchor="end">Clear fast</text>` +
    `<text class="q-label" x="${m.l + 5}" y="${m.t + ph - 7}">Routine</text>`;

  const HUE = { breach: 'var(--breach)', act: 'var(--act)', track: 'var(--clear)' };
  // Paint least-severe first so a breach is never hidden under an amber mark.
  // data-idx still points at the unsorted array the tooltip indexes into.
  const marks = open
    .map((r, i) => ({ r, i }))
    .sort((a, b) => M.BAND_RANK[b.r.p.band] - M.BAND_RANK[a.r.p.band])
    .map(({ r, i }) => {
      const cx = X(r.p.urgency), cy = Y(r.p.importance);
      const rad = Math.min(17, 5 + Math.sqrt(Math.max(r.p.value, 1) / 1000) * 1.5);
      const f = HUE[r.p.band];
      const a = `class="mk" fill="${f}" data-idx="${i}"`;
      // Area-matched glyphs, so a square and a circle of equal value look equal.
      if (r.p.band === 'breach') {
        const s = rad * 1.772;
        return `<rect ${a} x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" rx="${s * 0.14}"/>`;
      }
      if (r.p.band === 'act') {
        const side = rad * 2.694, h = side * 0.866;
        return `<polygon ${a} points="${cx},${cy - h * 0.62} ${cx + side / 2},${cy + h * 0.38} ${cx - side / 2},${cy + h * 0.38}"/>`;
      }
      return `<circle ${a} cx="${cx}" cy="${cy}" r="${rad}"/>`;
    })
    .join('');

  return `
  <div class="card">
    <div class="sec-row"><h2 class="sec">Triage — what to chase</h2>
      <span class="sec-note">${open.length} open · area ∝ value</span></div>
    <div class="matrix" id="matrix">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Open purchase orders by urgency and importance">
        <g>${grid}</g><g>${quad}</g><g id="mx-marks">${marks}</g><g>${axes}</g>
      </svg>
      <div class="tip" id="mx-tip" role="status"></div>
    </div>
    <div class="legend">
      <span class="legend-i">${glyph('breach', 'c-breach')}Breach</span>
      <span class="legend-i">${glyph('act', 'c-act')}Act now</span>
      <span class="legend-i">${glyph('track', 'c-track')}On track</span>
    </div>
  </div>`;
}

/** Flow metrics — how long the pipeline actually takes, from the brief §5. */
function turnaroundTiles(rows) {
  const t = rows.map((r) => M.turnaround(r.po));
  const poToInv = M.meanDays(t.map((x) => x.poToInvoice));
  const invToGrn = M.meanDays(t.map((x) => x.invoiceToGrn));
  const pending = rows.filter((r) => r.po.invoiceDate && !r.po.paymentReceivedDate);
  const ageing = M.meanDays(pending.map((r) => r.p.ageing));

  const invoiced = rows
    .filter((r) => r.po.invoiceDate)
    .reduce((s, r) => s + r.p.value, 0);
  const awaitingGrn = rows.filter((r) => r.po.invoiceDate && !r.po.grnDate).length;
  const deductions = rows.reduce((s, r) => s + (r.po.deductionAmount ?? 0), 0);

  const d = (v) => (v == null ? '—' : `${v}<span class="u">d</span>`);

  return `
  <div class="kpis">
    <div class="kpi"><span class="kpi-l">Avg PO → invoice</span><span class="kpi-v">${d(poToInv)}</span>
      <div class="kpi-split"><span>Across ${rows.filter((r) => r.po.invoiceDate).length} invoiced</span></div></div>
    <div class="kpi"><span class="kpi-l">Avg invoice → GRN</span><span class="kpi-v">${d(invToGrn)}</span>
      <div class="kpi-split"><span>Across ${rows.filter((r) => r.po.grnDate).length} receipted</span></div></div>
    <div class="kpi"><span class="kpi-l">Avg payment ageing</span><span class="kpi-v">${d(ageing)}</span>
      <div class="kpi-split"><span>${pending.length} unpaid invoices</span></div></div>
    <div class="kpi"><span class="kpi-l">Invoiced value</span><span class="kpi-v">${M.inrCompact(invoiced).replace(/(Cr|L|K)$/, '<span class="u">$1</span>')}</span>
      <div class="kpi-split"><span><b>${awaitingGrn}</b> awaiting GRN</span></div></div>
    <div class="kpi"><span class="kpi-l">Deductions</span><span class="kpi-v">${M.inrCompact(deductions).replace(/(Cr|L|K)$/, '<span class="u">$1</span>')}</span>
      <div class="kpi-split"><span>Debit notes raised</span></div></div>
  </div>`;
}

export function dashboardView() {
  const rows = decorated();
  const urgent = rows.filter((r) => r.p.band === 'breach' || r.p.band === 'act').slice(0, 6);
  return `
    ${kpis(rows)}
    <div>
      <div class="sec-row"><h2 class="sec">Flow</h2>
        <span class="sec-note">Turnaround across the pipeline</span></div>
      ${turnaroundTiles(rows)}
    </div>
    <div class="split">
      <div style="display:flex;flex-direction:column;gap:var(--s5)">
        ${matrix(rows)}
        <div>
          <div class="sec-row"><h2 class="sec">Needs action today</h2>
            <a class="btn btn-sm" href="#/pos">See all POs</a></div>
          ${urgent.length ? `<div class="po-list">${urgent.map(poRow).join('')}</div>`
            : `<div class="empty"><div class="empty-t">Nothing urgent</div>
               <div class="empty-s">No POs are in breach or need action today.</div></div>`}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:var(--s5)">
        <div><div class="sec-row"><h2 class="sec">Alerts</h2></div>${alertRows(rows)}</div>
      </div>
    </div>`;
}

/* --------------------------------------------------------------- POs --- */

export function poListView(filter = {}) {
  const rows = decorated();
  const counts = {
    all: rows.length,
    breach: rows.filter((r) => r.p.band === 'breach').length,
    act: rows.filter((r) => r.p.band === 'act').length,
    track: rows.filter((r) => r.p.band === 'track').length,
    settled: rows.filter((r) => r.p.band === 'settled').length,
    qc: rows.filter((r) => r.po.channel === 'Quick Commerce').length,
    mt: rows.filter((r) => r.po.channel === 'Modern Trade').length,
  };

  const shown = applyFilter(rows, filter);

  const chip = (key, val, label, n) =>
    `<button class="fchip" data-filter="${key}" data-value="${esc(val)}" data-on="${
      (filter[key] ?? '') === val
    }">${esc(label)}${n != null ? `<span class="c">${n}</span>` : ''}</button>`;

  const opt = (v, label, cur) =>
    `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(label)}</option>`;

  const formatsPresent = [...new Set(rows.map((r) => r.po.format))].sort();
  const active = ['band', 'channel', 'format', 'status', 'from', 'to', 'q'].filter((k) => filter[k]);

  return `
  <div style="display:flex;flex-direction:column;gap:var(--s4)">
    <div class="filterbar">
      ${chip('band', '', 'All', counts.all)}
      ${chip('band', 'breach', 'Breach', counts.breach)}
      ${chip('band', 'act', 'Act now', counts.act)}
      ${chip('band', 'track', 'On track', counts.track)}
      ${chip('band', 'settled', 'Settled', counts.settled)}
      <span class="fdiv"></span>
      ${chip('channel', 'Quick Commerce', 'Quick Commerce', counts.qc)}
      ${chip('channel', 'Modern Trade', 'Modern Trade', counts.mt)}
    </div>

    <div class="filterbar">
      <select class="inp inp-sm" data-select="format" aria-label="Format">
        ${opt('', 'All formats', filter.format ?? '')}
        ${formatsPresent.map((f) => opt(f, f, filter.format ?? '')).join('')}
      </select>
      <select class="inp inp-sm" data-select="status" aria-label="Stage">
        ${opt('', 'All stages', filter.status ?? '')}
        ${M.STAGES.map((s) => opt(s, s, filter.status ?? '')).join('')}
      </select>
      <label class="date-lbl">Expiry from
        <input class="inp inp-sm" type="date" data-select="from" value="${esc(filter.from ?? '')}">
      </label>
      <label class="date-lbl">to
        <input class="inp inp-sm" type="date" data-select="to" value="${esc(filter.to ?? '')}">
      </label>
      <select class="inp inp-sm" data-select="sort" aria-label="Sort">
        ${opt('', 'Priority (default)', filter.sort ?? '')}
        ${opt('expiry', 'Expiry date', filter.sort ?? '')}
        ${opt('value-desc', 'Value, high → low', filter.sort ?? '')}
        ${opt('value-asc', 'Value, low → high', filter.sort ?? '')}
        ${opt('po', 'PO number', filter.sort ?? '')}
      </select>
      <input class="search" id="po-search" type="search" placeholder="Search PO, DC, SKU…" value="${esc(filter.q ?? '')}">
      ${active.length ? `<button class="btn btn-sm" data-clear-filters>Clear ${active.length} filter${active.length > 1 ? 's' : ''}</button>` : ''}
      <span style="margin-left:auto;display:flex;gap:var(--s2);align-items:center">
        <span class="sec-note">${shown.length} of ${rows.length}</span>
        <button class="btn btn-sm" id="export-csv" ${shown.length ? '' : 'disabled'}>Export CSV</button>
      </span>
    </div>

    ${
      shown.length
        ? `<div class="po-list">${shown.map(poRow).join('')}</div>`
        : `<div class="empty"><div class="empty-t">No POs match</div>
           <div class="empty-s">Nothing here with these filters. ${counts.act} PO${counts.act === 1 ? '' : 's'} need action in total.</div>
           <button class="btn" data-clear-filters>Clear filters</button></div>`
    }
  </div>`;
}

/** Shared by the list and the CSV export, so what you export is what you see. */
export function applyFilter(rows, filter = {}) {
  let shown = rows;
  if (filter.band) shown = shown.filter((r) => r.p.band === filter.band);
  if (filter.channel) shown = shown.filter((r) => r.po.channel === filter.channel);
  if (filter.format) shown = shown.filter((r) => r.po.format === filter.format);
  if (filter.status) shown = shown.filter((r) => r.po.status === filter.status);
  if (filter.from) shown = shown.filter((r) => r.po.poExpiry >= filter.from);
  if (filter.to) shown = shown.filter((r) => r.po.poExpiry <= filter.to);
  if (filter.q) {
    const q = filter.q.toLowerCase();
    shown = shown.filter(
      (r) =>
        r.po.poNumber.toLowerCase().includes(q) ||
        r.po.format.toLowerCase().includes(q) ||
        r.po.dcLocation.toLowerCase().includes(q) ||
        r.po.region.toLowerCase().includes(q) ||
        r.po.lines.some((l) => (SKU_BY_CODE.get(l.code)?.desc ?? '').toLowerCase().includes(q))
    );
  }

  const sorters = {
    expiry: (a, b) => a.po.poExpiry.localeCompare(b.po.poExpiry),
    'value-desc': (a, b) => b.p.value - a.p.value,
    'value-asc': (a, b) => a.p.value - b.p.value,
    po: (a, b) => a.po.poNumber.localeCompare(b.po.poNumber),
  };
  return filter.sort && sorters[filter.sort] ? [...shown].sort(sorters[filter.sort]) : shown;
}

/* ------------------------------------------------------------ PO detail -- */

export function poDetail(poNumber) {
  const po = getPos().find((p) => p.poNumber === poNumber);
  if (!po) return '<div class="empty"><div class="empty-t">PO not found</div></div>';
  const p = M.computePriority(po);
  const stageIdx = M.STAGES.indexOf(po.status);
  const blocked = po.lines.some((l) => l.unresolved);
  const t = M.turnaround(po);

  const stageDate = (i) =>
    [po.poDate, po.poDate, po.appointmentDate, po.invoiceDate, po.invoiceDate, po.grnDate, po.paymentReceivedDate][i];

  // Stages 0 and 1 (Received, Confirmed) have no date of their own — they use
  // the PO date. Anything past that which the PO has moved beyond WITHOUT a
  // recorded date was skipped, and must not claim to be done.
  const steps = M.STAGES.map((s, i) => {
    const recorded = i <= 1 || stageDate(i) != null;
    let state = 'idle';
    if (i <= stageIdx) state = recorded ? 'done' : 'skipped';
    else if (i === stageIdx + 1) state = 'now';
    // A blown SLA takes amber; red is reserved for a PO actually in breach.
    if (s === 'Paid' && po.invoiceDate && !po.paymentReceivedDate && (p.ageing ?? 0) > M.AGEING_LIMIT_DAYS)
      state = 'over';
    if (s === 'Delivered / GRN' && p.band === 'breach') state = 'late';
    const d = stageDate(i);
    const label =
      s === 'Paid' && state === 'over' ? `${p.ageing}d ageing`
      : s === 'Delivered / GRN' && state === 'late' ? `${Math.abs(p.daysLeft)}d over`
      : d ? M.fmtDate(d)
      : state === 'skipped' ? 'Not recorded'
      : state === 'now' ? 'Next' : '—';
    return `<button class="step" data-state="${state}" data-stage="${i}" title="Record ${esc(s)}">
      <span class="step-bar"></span><span class="step-n">${esc(s)}</span><span class="step-d">${esc(label)}</span>
    </button>`;
  }).join('');

  const lines = po.lines
    .map((l) => {
      const sku = l.code ? SKU_BY_CODE.get(l.code) : null;
      const rate = l.unresolved ? null : M.rateApplied(l, po.format);
      return `<tr>
        <td class="mono" style="font-size:11.5px">${esc(l.ean ?? l.articleCode ?? '—')}</td>
        <td>${
          l.unresolved
            ? `<span class="unresolved-tag">${esc(l.why ?? 'Unresolved')}</span>
               <div style="font-size:11.5px;color:var(--ink-2);margin-top:4px">${esc(l.rawDesc ?? '')}${
                 l.candidates?.length
                   ? ` — likely <b>${esc(l.candidates[0])}</b> ${esc(SKU_BY_CODE.get(l.candidates[0])?.desc ?? '')}`
                   : ''
               }</div>
               <button class="btn btn-sm" style="margin-top:6px" data-resolve="${esc(l.id)}">Resolve line</button>`
            : `<b>${esc(l.code)}</b> ${esc(sku?.desc ?? '')}`
        }</td>
        <td class="num">${M.qtyFmt(l.poQty)}</td>
        <td class="num">${rate == null ? '—' : rate.toFixed(2)}</td>
        <td class="num">${
          l.acceptedQty == null
            ? '<span style="color:var(--ink-3)">—</span>'
            : M.qtyFmt(l.acceptedQty) + (M.shortQty(l) ? `<div style="color:var(--act-ink);font-size:11px">−${M.qtyFmt(M.shortQty(l))}</div>` : '')
        }</td>
        <td class="num">${l.unresolved ? '—' : M.inrFull(M.lineValue(l, po.format))}</td>
      </tr>`;
    })
    .join('');

  const fr = p.fillRate;
  const frBand = fr == null ? 'track' : fr < 0.9 ? (fr < 0.5 ? 'breach' : 'act') : 'track';

  const field = (k, v, mono) =>
    `<div><div class="field-k">${esc(k)}</div><div class="field-v ${mono ? 'mono' : ''} ${v ? '' : 'none'}">${esc(v || '—')}</div></div>`;

  return `
  <div class="drawer-head">
    <div>
      <div class="drawer-title">${esc(po.poNumber)}</div>
      <div class="drawer-sub">${esc(po.format)} · ${esc(po.dcLocation)} · ${esc(po.region)}</div>
      <div class="chip-row" style="margin-top:var(--s3)">
        <span class="chip" data-band="${p.band}">${glyph(p.band)}${esc(M.bandLabel(p))}</span>
        <span class="pill">${esc(po.channel)}</span>
        <span class="pill">${esc(po.status)}</span>
      </div>
    </div>
    <button class="btn" data-close-drawer aria-label="Close">Close</button>
  </div>

  <div class="drawer-body">
    ${
      blocked
        ? `<div class="banner"><span>${glyph('breach', 'c-breach')}</span>
           <span><b>Blocked.</b> ${po.lines.filter((l) => l.unresolved).length} line could not be mapped to an internal SKU, so this PO cannot be invoiced. Resolve it below.</span></div>`
        : ''
    }

    <div>
      <div class="sec-row"><h2 class="sec">Lifecycle</h2>
        <span class="sec-note">Click a stage to record it</span></div>
      <div class="card"><div class="stepper">${steps}</div></div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Line items</h2>
        <span class="sec-note">${po.lines.length} lines · ${M.qtyFmt(po.lines.reduce((s, l) => s + l.poQty, 0))} pcs · <b>${M.inrFull(p.value)}</b></span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN / code</th><th>Mapped SKU</th><th class="num">PO qty</th><th class="num">Rate</th><th class="num">Accepted</th><th class="num">Value</th></tr></thead>
        <tbody>${lines}</tbody>
      </table></div>
    </div>

    ${
      fr != null
        ? `<div class="card"><div class="meter" data-band="${frBand}">
             <div class="meter-top"><span style="color:var(--ink-2)">Fill rate</span><span class="mv">${(fr * 100).toFixed(1)}%</span></div>
             <div class="meter-track"><div class="meter-fill" style="width:${Math.max(fr * 100, 1.5)}%"></div><span class="meter-tick" style="left:90%"></span></div>
             <div style="font-size:11.5px;color:var(--ink-3);margin-top:2px">Tick marks the 90% penalty threshold.</div>
           </div></div>`
        : ''
    }

    <div>
      <div class="sec-row"><h2 class="sec">Details</h2>
        <span class="sec-note">${
          t.poToInvoice != null ? `PO → invoice <b>${t.poToInvoice}d</b>` : ''
        }${t.poToInvoice != null && t.invoiceToGrn != null ? ' · ' : ''}${
          t.invoiceToGrn != null ? `invoice → GRN <b>${t.invoiceToGrn}d</b>` : ''
        }</span></div>
      <div class="card"><div class="field-grid">
        ${field('PO date', M.fmtDate(po.poDate))}
        ${field('Expiry', M.fmtDate(po.poExpiry))}
        ${field('Appointment', po.appointmentDate ? M.fmtDate(po.appointmentDate) : '')}
        ${field('Vendor code', po.vendorCode, true)}
        ${field('Invoice no.', po.invoiceNo, true)}
        ${field('Invoice date', po.invoiceDate ? M.fmtDate(po.invoiceDate) : '')}
        ${field('E-way bill', po.ewayBillNo, true)}
        ${field('LR / docket', po.lrDocketNo, true)}
        ${field('Vehicle', po.vehicleNo, true)}
        ${field('GRN no.', po.grnNo, true)}
        ${field('GRN date', po.grnDate ? M.fmtDate(po.grnDate) : '')}
        ${field('UTR', po.utrRef, true)}
        ${po.deductionAmount ? field('Deduction', M.inrFull(po.deductionAmount)) : ''}
        ${po.deductionReason ? field('Deduction reason', po.deductionReason) : ''}
      </div></div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Remarks</h2>
        <span class="sec-note">Visible to everyone on the PO</span></div>
      <div class="card">
        <textarea class="inp" id="po-remarks" rows="2"
          placeholder="Anything the next person needs to know…">${esc(po.remarks ?? '')}</textarea>
        <div class="form-actions" style="margin-top:var(--s3)">
          <button class="btn btn-sm" data-save-remarks="${esc(po.poNumber)}">Save remarks</button>
        </div>
      </div>
    </div>

    ${activityLog(po.poNumber)}

    <div class="form-actions">
      <button class="btn" data-close-drawer>Close</button>
      ${stageIdx > 0
        ? `<button class="btn" data-stage="${stageIdx}" title="Correct the details of the current stage">Edit ${esc(po.status)}</button>`
        : ''}
      ${stageIdx < M.STAGES.length - 1
        ? `<button class="btn" data-v="primary" data-stage="${stageIdx + 1}" ${blocked && stageIdx + 1 >= 3 ? 'disabled title="Resolve the blocked line first"' : ''}>Record ${esc(M.STAGES[stageIdx + 1])}</button>`
        : ''}
    </div>
  </div>`;
}

function activityLog(poNumber) {
  const items = getActivity(poNumber);
  if (!items.length) return '';
  return `
  <div>
    <div class="sec-row"><h2 class="sec">Activity</h2>
      <span class="sec-note">${items.length} update${items.length > 1 ? 's' : ''}</span></div>
    <div class="card"><ol class="log">
      ${items
        .slice(0, 12)
        .map(
          (a) => `<li><span class="log-t">${esc(a.text)}</span>
            <span class="log-d">${new Date(a.at).toLocaleString('en-IN', {
              day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
            })}</span></li>`
        )
        .join('')}
    </ol></div>
  </div>`;
}

/* ---------------------------------------------------------- data health -- */

export function healthView() {
  const rows = decorated();
  const unresolvedLines = rows.flatMap((r) =>
    r.po.lines.filter((l) => l.unresolved).map((l) => ({ po: r.po, l }))
  );
  const reviewRows = FORMAT_CODE_MAP.filter((m) => m.note);

  const resolutions = getResolutions();
  const dupes = DUPLICATE_EANS.map((d) => {
    const cands = d.codes.map((c) => SKU_BY_CODE.get(c)).filter(Boolean);
    const decided = resolutions[d.ean];
    return `<tr>
      <td class="mono">${esc(d.ean)}</td>
      <td>${cands
        .map(
          (c) => `<div class="cand${decided === c.code ? ' is-picked' : ''}">
            <b>${esc(c.code)}</b> ${esc(c.desc)}${
              decided === c.code ? ' <span class="cand-tag">PO SKU</span>' : ''
            }</div>`
        )
        .join('')}</td>
      <td>${
        decided
          ? `<div class="chip-row">
               <span class="chip" data-band="track">${glyph('track')}Resolved → ${esc(decided)}</span>
               <button class="btn btn-sm" data-unresolve-ean="${esc(d.ean)}">Change</button>
             </div>`
          : `<div class="chip-row">
               ${cands
                 .map(
                   (c) => `<button class="btn btn-sm" data-pick-ean="${esc(d.ean)}" data-pick-code="${esc(c.code)}"
                     title="${esc(c.desc)}">Use ${esc(c.code)}</button>`
                 )
                 .join('')}
             </div>
             <div class="hint">${
               d.kind === 'legacy-duplicate'
                 ? 'Legacy <code>***</code> duplicate — pick the real record.'
                 : 'Shared barcode — pick the pack this EAN means on a PO.'
             }</div>`
      }</td>
    </tr>`;
  }).join('');

  const resolvedCount = DUPLICATE_EANS.filter((d) => resolutions[d.ean]).length;

  const noRate = SKUS.filter(
    (s) => s.status === 'Active' && !RATE_CARD.some((r) => r.code === s.code)
  );

  return `
  <div style="display:flex;flex-direction:column;gap:var(--s6)">
    <div class="kpis">
      <div class="kpi"><span class="kpi-l">SKUs in master</span><span class="kpi-v">${SKUS.length}</span></div>
      <div class="kpi" data-alarm="${DUPLICATE_EANS.length - resolvedCount > 0}"><span class="kpi-l">Duplicate barcodes</span><span class="kpi-v">${DUPLICATE_EANS.length - resolvedCount}</span><div class="kpi-split"><span><b>${resolvedCount}</b> of ${DUPLICATE_EANS.length} resolved</span></div></div>
      <div class="kpi"><span class="kpi-l">Unresolved lines</span><span class="kpi-v">${unresolvedLines.length}</span><div class="kpi-split"><span>blocking <b>${new Set(unresolvedLines.map((u) => u.po.poNumber)).size}</b> POs</span></div></div>
      <div class="kpi"><span class="kpi-l">Rate card rows</span><span class="kpi-v">${RATE_CARD.length}</span><div class="kpi-split"><span><b>${noRate.length}</b> SKUs on base rate</span></div></div>
    </div>

    ${
      unresolvedLines.length
        ? `<div>
            <div class="sec-row"><h2 class="sec">Unresolved lines</h2><span class="sec-note">Block invoicing until mapped</span></div>
            <div class="tbl-wrap"><table>
              <thead><tr><th>PO</th><th>On the PO</th><th>Why</th><th>Suggested</th><th></th></tr></thead>
              <tbody>${unresolvedLines
                .map(
                  ({ po, l }) => `<tr>
                  <td class="mono">${esc(po.poNumber)}</td>
                  <td>${esc(l.rawDesc ?? l.articleCode ?? l.ean ?? '—')}</td>
                  <td>${esc(l.why ?? '')}</td>
                  <td>${l.candidates?.length ? `<b>${esc(l.candidates[0])}</b> ${esc(SKU_BY_CODE.get(l.candidates[0])?.desc ?? '')}` : '<span style="color:var(--ink-3)">none</span>'}</td>
                  <td><button class="btn btn-sm" data-open-po="${esc(po.poNumber)}">Open PO</button></td>
                </tr>`
                )
                .join('')}</tbody>
            </table></div>
          </div>`
        : ''
    }

    <div>
      <div class="sec-row"><h2 class="sec">Duplicate barcodes</h2>
        <span class="sec-note">EAN → SKU is ambiguous for these</span></div>
      <p style="font-size:13px;color:var(--ink-2);max-width:76ch;margin-bottom:var(--s3)">
        Two root causes needing two different fixes. A ₹10 pack sharing a barcode with its 140/150 g
        sibling is a real packaging fact — pick which SKU that barcode means on a PO. A <code>***</code>
        record is a data error — pick the real one. <b>Once picked, that barcode stops blocking every
        future PO</b>, which is why it is fixed here rather than line by line.
      </p>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN</th><th>Candidates</th><th>Resolution</th></tr></thead>
        <tbody>${dupes}</tbody>
      </table></div>
    </div>

    ${
      reviewRows.length
        ? `<div>
            <div class="sec-row"><h2 class="sec">Mappings flagged for review</h2></div>
            <div class="tbl-wrap"><table>
              <thead><tr><th>Format</th><th>Article code</th><th>Maps to</th><th>Note</th></tr></thead>
              <tbody>${reviewRows
                .map(
                  (m) => `<tr>
                  <td>${esc(m.format)}</td>
                  <td class="mono">${esc(m.articleCode ?? '—')}</td>
                  <td>${m.code ? `<b>${esc(m.code)}</b> ${esc(SKU_BY_CODE.get(m.code)?.desc ?? '')}` : '<span style="color:var(--ink-3)">unmapped</span>'}</td>
                  <td>${esc(m.note)}</td>
                </tr>`
                )
                .join('')}</tbody>
            </table></div>
          </div>`
        : ''
    }
  </div>`;
}

/* -------------------------------------------------------------- masters -- */

/**
 * Read-only browsers over the three master tables. They are compiled from
 * data/*.csv at build time, so this view says where to edit rather than
 * pretending a browser-local edit is durable.
 */
export function mastersView(tab = 'sku', q = '') {
  const needle = q.trim().toLowerCase();
  const match = (...fields) => !needle || fields.some((f) => String(f ?? '').toLowerCase().includes(needle));

  const tabs = [
    ['sku', 'SKU master', SKUS.length],
    ['rate', 'Rate card', RATE_CARD.length],
    ['map', 'Format code map', FORMAT_CODE_MAP.length],
  ];

  let table = '';
  let count = 0;

  if (tab === 'sku') {
    const rows = SKUS.filter((s) => match(s.code, s.desc, s.ean, s.hsn));
    count = rows.length;
    table = `<table>
      <thead><tr><th>Code</th><th>Description</th><th>EAN</th><th class="num">MRP</th><th class="num">Case</th><th class="num">Base rate</th><th>HSN</th><th>Status</th></tr></thead>
      <tbody>${rows
        .slice(0, 400)
        .map(
          (s) => `<tr>
            <td class="mono"><b>${esc(s.code)}</b></td>
            <td>${esc(s.desc)}</td>
            <td class="mono" style="font-size:11.5px">${esc(s.ean)}</td>
            <td class="num">${s.mrp}</td>
            <td class="num">${s.caseSize}</td>
            <td class="num">${s.baseRate.toFixed(2)}</td>
            <td class="mono" style="font-size:11.5px">${esc(s.hsn)}</td>
            <td>${esc(s.status)}</td>
          </tr>`
        )
        .join('')}</tbody></table>`;
  } else if (tab === 'rate') {
    const rows = RATE_CARD.filter((r) => match(r.code, r.format, SKU_BY_CODE.get(r.code)?.desc));
    count = rows.length;
    table = `<table>
      <thead><tr><th>Code</th><th>Description</th><th>Format</th><th class="num">Rate</th><th class="num">Base rate</th><th class="num">Diff</th></tr></thead>
      <tbody>${rows
        .map((r) => {
          const sku = SKU_BY_CODE.get(r.code);
          const diff = sku ? r.rate - sku.baseRate : null;
          return `<tr>
            <td class="mono"><b>${esc(r.code)}</b></td>
            <td>${esc(sku?.desc ?? '—')}</td>
            <td>${esc(r.format)}</td>
            <td class="num">${r.rate.toFixed(2)}</td>
            <td class="num">${sku ? sku.baseRate.toFixed(2) : '—'}</td>
            <td class="num" style="color:${diff == null ? 'var(--ink-3)' : diff < 0 ? 'var(--act-ink)' : 'var(--ink-2)'}">${
              diff == null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(2)
            }</td>
          </tr>`;
        })
        .join('')}</tbody></table>`;
  } else {
    const rows = FORMAT_CODE_MAP.filter((m) => match(m.format, m.articleCode, m.ean, m.code, m.note));
    count = rows.length;
    table = `<table>
      <thead><tr><th>Format</th><th>Article code</th><th>EAN</th><th>Maps to</th><th>Note</th></tr></thead>
      <tbody>${rows
        .map(
          (m) => `<tr>
            <td>${esc(m.format)}</td>
            <td class="mono" style="font-size:11.5px">${esc(m.articleCode ?? '—')}</td>
            <td class="mono" style="font-size:11.5px">${esc(m.ean ?? '—')}</td>
            <td>${m.code ? `<b>${esc(m.code)}</b> ${esc(SKU_BY_CODE.get(m.code)?.desc ?? '')}` : '<span style="color:var(--ink-3)">unmapped</span>'}</td>
            <td>${m.note ? `<span class="chip" data-band="act">${glyph('act')}${esc(m.note)}</span>` : ''}</td>
          </tr>`
        )
        .join('')}</tbody></table>`;
  }

  return `
  <div style="display:flex;flex-direction:column;gap:var(--s4)">
    <div class="filterbar">
      ${tabs
        .map(
          ([k, label, n]) =>
            `<button class="fchip" data-master-tab="${k}" data-on="${tab === k}">${esc(label)}<span class="c">${n}</span></button>`
        )
        .join('')}
      <input class="search" id="master-search" type="search" placeholder="Search…" value="${esc(q)}">
      <span style="margin-left:auto" class="sec-note">${count} row${count === 1 ? '' : 's'}${
        tab === 'sku' && count > 400 ? ' · showing first 400' : ''
      }</span>
    </div>
    <div class="tbl-wrap">${table}</div>
    <p class="sec-note" style="max-width:76ch">
      Masters are compiled from <code>data/*.csv</code> at build time, so edits belong in those files —
      change the CSV, redeploy, and the app picks it up. Editing here would look durable and quietly
      disagree with the next deploy. Shared-barcode decisions <em>are</em> stored in the app, under Data health.
    </p>
  </div>`;
}

/* --------------------------------------------------------------- upload -- */

export function uploadView() {
  return `
  <div style="display:flex;flex-direction:column;gap:var(--s5);max-width:900px">
    <div class="drop" id="drop">
      <div class="drop-t">Upload a purchase order</div>
      <div class="drop-s">
        PDF or Excel from any of the eight formats — Zepto, Blinkit, BigBasket, Flipkart,
        Swiggy Instamart, DMart, Star Bazaar, Reliance. Lines map by EAN; Swiggy maps by item code.
      </div>
      <div class="chip-row" style="justify-content:center">
        <button class="btn" data-v="primary" id="pick">Choose file</button>
        <button class="btn" id="demo">Use the sample PO</button>
      </div>
      <input type="file" id="file" accept=".pdf,.xls,.xlsx,.json,.csv" hidden>
      <div id="drop-progress" style="margin-top:var(--s5);display:none">
        <div style="font-size:13px;font-weight:600" id="prog-t">Reading…</div>
        <div style="font-size:12px;color:var(--ink-2);margin:2px 0 var(--s3)" id="prog-s"></div>
        <div class="progress"><i id="prog-bar" style="width:8%"></i></div>
      </div>
    </div>

    <div class="banner" data-band="act">
      <span>${glyph('act', 'c-act')}</span>
      <span><b>Extraction is not connected yet.</b> Uploading a PDF or Excel file runs the mapping
      and review flow against the file's name and the seed masters, so the workflow is real — but the
      AI read of the document is stubbed. Wiring a model in replaces one function,
      <code>extract()</code>, and nothing else on this screen changes.</span>
    </div>
  </div>`;
}
