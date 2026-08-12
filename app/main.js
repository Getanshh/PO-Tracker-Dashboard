/** Charliee PO Console — routing, interaction, stage recording, ingestion. */

import { SKU_BY_CODE, SKUS } from './generated/seed.js';
import * as M from './lib/model.js';
import * as V from './lib/views.js';
import * as S from './lib/store.js';
import { $, $$, esc, glyph, toast, openDrawer, closeDrawer, drawerOpen } from './lib/ui.js';

const ROUTES = {
  '/dashboard': { title: 'Dashboard', sub: 'Money, exceptions, and what to chase', render: V.dashboardView },
  '/pos': { title: 'Purchase orders', sub: 'Sorted by priority — the first row is the next thing to do', render: () => V.poListView(filter) },
  '/upload': { title: 'Upload PO', sub: 'Read, map, review, commit', render: V.uploadView },
  '/health': { title: 'Data health', sub: 'Every issue is a record with a fix, not a score', render: V.healthView },
  '/masters': { title: 'Masters', sub: 'SKU master, rate card, format code map', render: () => V.mastersView(masterTab, masterQ) },
};

let filter = {};
let masterTab = 'sku';
let masterQ = '';

/* ---------------------------------------------------------------- route -- */

const route = () => {
  const h = location.hash.replace(/^#/, '') || '/dashboard';
  return ROUTES[h] ? h : '/dashboard';
};

function render() {
  const r = route();
  const def = ROUTES[r];
  $('#view').innerHTML = def.render();
  $('#page-title').textContent = def.title;
  $('#page-sub').textContent = def.sub;
  $$('.nav a').forEach((a) => {
    if (a.getAttribute('href') === '#' + r) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  renderNavCounts();
  if (r === '/dashboard') wireMatrix();
  if (r === '/upload') wireUpload();
}

function renderNavCounts() {
  const rows = V.decorated();
  const breach = rows.filter((r) => r.p.band === 'breach').length;
  const act = rows.filter((r) => r.p.band === 'act').length;
  const el = $('#nav-pos-count');
  if (el) {
    el.textContent = String(breach + act);
    el.setAttribute('data-band', breach > 0 ? 'breach' : 'act');
  }
  const h = $('#nav-health-count');
  if (h) h.textContent = String(rows.filter((r) => r.po.lines.some((l) => l.unresolved)).length);
}

/* ------------------------------------------------------- stage recording -- */

const STAGE_FIELDS = {
  'Appointment booked': [{ k: 'appointmentDate', label: 'Appointment date', type: 'date', required: true }],
  Invoiced: [
    { k: 'invoiceNo', label: 'Tax invoice no.', type: 'text', required: true, mono: true },
    { k: 'invoiceDate', label: 'Invoice date', type: 'date', required: true },
  ],
  Dispatched: [
    { k: 'ewayBillNo', label: 'E-way bill no.', type: 'text', mono: true },
    { k: 'transporter', label: 'Transporter', type: 'text' },
    { k: 'lrDocketNo', label: 'LR / docket no.', type: 'text', mono: true },
    { k: 'vehicleNo', label: 'Vehicle no.', type: 'text', mono: true },
  ],
  'Delivered / GRN': [
    { k: 'grnNo', label: 'GRN no.', type: 'text', required: true, mono: true },
    { k: 'grnDate', label: 'GRN date', type: 'date', required: true },
  ],
  Paid: [
    { k: 'paymentReceivedDate', label: 'Payment received', type: 'date', required: true },
    { k: 'utrRef', label: 'UTR reference', type: 'text', mono: true },
    { k: 'debitNoteNo', label: 'Debit note no.', type: 'text', mono: true },
    { k: 'deductionAmount', label: 'Deduction (₹)', type: 'number' },
    { k: 'deductionReason', label: 'Deduction reason', type: 'text' },
  ],
};

function stageForm(poNumber, stageIdx) {
  const po = S.getPo(poNumber);
  const stage = M.STAGES[stageIdx];
  const fields = STAGE_FIELDS[stage] ?? [];
  const today = M.toISO(new Date());

  // Recording a GRN means capturing what was actually accepted, line by line —
  // that is what produces the fill rate.
  const grnLines =
    stage === 'Delivered / GRN'
      ? `<div>
          <div class="sec-row"><h2 class="sec">Received &amp; accepted</h2>
            <span class="sec-note">Accepted drives the fill rate</span></div>
          <div class="tbl-wrap"><table>
            <thead><tr><th>SKU</th><th class="num">PO qty</th><th class="num" style="width:110px">Received</th><th class="num" style="width:110px">Accepted</th></tr></thead>
            <tbody>${po.lines
              .filter((l) => !l.unresolved)
              .map(
                (l) => `<tr>
                  <td><b>${esc(l.code)}</b> ${esc(SKU_BY_CODE.get(l.code)?.desc ?? '')}</td>
                  <td class="num">${M.qtyFmt(l.poQty)}</td>
                  <td><input class="inp num-inp" type="number" min="0" data-grn-recv="${esc(l.id)}" value="${l.receivedQty ?? l.poQty}"></td>
                  <td><input class="inp num-inp" type="number" min="0" data-grn-acc="${esc(l.id)}" value="${l.acceptedQty ?? l.poQty}"></td>
                </tr>`
              )
              .join('')}</tbody>
          </table></div>
        </div>`
      : '';

  return `
  <div class="drawer-head">
    <div>
      <div class="drawer-title">${esc(stage)}</div>
      <div class="drawer-sub">${esc(po.poNumber)} · ${esc(po.format)} · ${esc(po.dcLocation)}</div>
    </div>
    <button class="btn" data-close-drawer aria-label="Close">Cancel</button>
  </div>
  <div class="drawer-body">
    ${
      fields.length
        ? `<div class="card"><div class="form-grid">
            ${fields
              .map(
                (f) => `<div class="form-row">
                  <label for="f-${f.k}">${esc(f.label)}${f.required ? ' *' : ''}</label>
                  <input class="inp ${f.mono ? 'mono' : ''}" id="f-${f.k}" data-field="${f.k}"
                    type="${f.type}" ${f.type === 'date' ? `value="${po[f.k] ?? today}"` : `value="${esc(po[f.k] ?? '')}"`}>
                </div>`
              )
              .join('')}
          </div></div>`
        : `<div class="card" style="font-size:13.5px;color:var(--ink-2)">
             Mark this PO as <b>${esc(stage)}</b>. No extra details are needed at this stage.
           </div>`
    }
    ${grnLines}
    <div class="form-actions">
      <button class="btn" data-close-drawer>Cancel</button>
      <button class="btn" data-v="primary" data-save-stage="${stageIdx}" data-po="${esc(poNumber)}" data-autofocus>Save</button>
    </div>
  </div>`;
}

function saveStage(poNumber, stageIdx) {
  const po = S.getPo(poNumber);
  const stage = M.STAGES[stageIdx];
  const fields = STAGE_FIELDS[stage] ?? [];
  const patch = { status: stage };

  for (const f of fields) {
    const el = $(`[data-field="${f.k}"]`);
    if (!el) continue;
    const v = el.value.trim();
    if (f.required && !v) {
      toast(`${f.label} is required`);
      el.focus();
      return;
    }
    patch[f.k] = v === '' ? null : f.type === 'number' ? Number(v) : v;
  }

  if (stage === 'Delivered / GRN') {
    for (const l of po.lines) {
      const recv = $(`[data-grn-recv="${l.id}"]`);
      const acc = $(`[data-grn-acc="${l.id}"]`);
      if (recv) l.receivedQty = Number(recv.value || 0);
      if (acc) l.acceptedQty = Number(acc.value || 0);
      if (l.acceptedQty < l.poQty && !l.rejectionReason) l.rejectionReason = 'Short supply';
    }
  }

  S.updatePo(poNumber, patch, `Stage → ${stage}`);
  const p = M.computePriority(S.getPo(poNumber));
  closeDrawer();
  render();
  toast(
    stage === 'Delivered / GRN' && p.fillRate != null
      ? `GRN recorded · fill rate ${(p.fillRate * 100).toFixed(1)}%`
      : `${poNumber} → ${stage}`
  );
}

/* ------------------------------------------------------------ resolve --- */

function resolveForm(poNumber, lineId) {
  const po = S.getPo(poNumber);
  const line = po.lines.find((l) => l.id === lineId);
  const suggested = line.candidates?.[0];
  const options = SKUS.filter((s) => s.status === 'Active')
    .map(
      (s) =>
        `<option value="${esc(s.code)}" ${s.code === suggested ? 'selected' : ''}>${esc(s.code)} — ${esc(s.desc)}</option>`
    )
    .join('');

  return `
  <div class="drawer-head">
    <div><div class="drawer-title">Resolve line</div>
      <div class="drawer-sub">${esc(po.poNumber)} · ${esc(po.format)}</div></div>
    <button class="btn" data-close-drawer>Cancel</button>
  </div>
  <div class="drawer-body">
    <div class="banner" data-band="act"><span>${glyph('act', 'c-act')}</span>
      <span><b>${esc(line.why ?? 'Unresolved')}.</b> The extractor stopped rather than guess — a wrong
      mapping here silently corrupts the fill rate, the rate card and the invoice.</span></div>

    <div class="card"><div class="field-grid">
      <div><div class="field-k">On the PO</div><div class="field-v">${esc(line.rawDesc ?? '—')}</div></div>
      <div><div class="field-k">Article code</div><div class="field-v mono">${esc(line.articleCode ?? '—')}</div></div>
      <div><div class="field-k">EAN</div><div class="field-v mono">${esc(line.ean ?? 'none printed')}</div></div>
      <div><div class="field-k">PO qty</div><div class="field-v">${M.qtyFmt(line.poQty)}</div></div>
    </div></div>

    <div class="form-row">
      <label for="resolve-pick">Map to internal SKU</label>
      <select class="inp" id="resolve-pick" data-autofocus>${options}</select>
    </div>

    <div class="form-actions">
      <button class="btn" data-close-drawer>Cancel</button>
      <button class="btn" data-v="primary" data-save-resolve="${esc(lineId)}" data-po="${esc(poNumber)}">Map line</button>
    </div>
  </div>`;
}

/* ---------------------------------------------------------------- export -- */

/** Export exactly what is on screen — same filter, same order. */
function exportCsv() {
  const rows = V.applyFilter(V.decorated(), filter);
  if (!rows.length) return toast('Nothing to export');

  const cols = [
    ['PO number', (r) => r.po.poNumber],
    ['Format', (r) => r.po.format],
    ['Channel', (r) => r.po.channel],
    ['DC location', (r) => r.po.dcLocation],
    ['Region', (r) => r.po.region],
    ['PO date', (r) => r.po.poDate],
    ['Expiry', (r) => r.po.poExpiry],
    ['Days left', (r) => r.p.daysLeft],
    ['Stage', (r) => r.po.status],
    ['Band', (r) => M.BAND_WORD[r.p.band]],
    ['Reason', (r) => r.p.reason ?? ''],
    ['Priority', (r) => r.p.score.toFixed(1)],
    ['Lines', (r) => r.po.lines.length],
    ['PO qty', (r) => r.po.lines.reduce((s, l) => s + l.poQty, 0)],
    ['Accepted qty', (r) => r.po.lines.reduce((s, l) => s + (l.acceptedQty ?? 0), 0)],
    ['Fill rate %', (r) => (r.p.fillRate == null ? '' : (r.p.fillRate * 100).toFixed(1))],
    ['PO value', (r) => r.p.value.toFixed(2)],
    ['Appointment', (r) => r.po.appointmentDate ?? ''],
    ['Invoice no', (r) => r.po.invoiceNo ?? ''],
    ['Invoice date', (r) => r.po.invoiceDate ?? ''],
    ['E-way bill', (r) => r.po.ewayBillNo ?? ''],
    ['LR docket', (r) => r.po.lrDocketNo ?? ''],
    ['Vehicle', (r) => r.po.vehicleNo ?? ''],
    ['GRN no', (r) => r.po.grnNo ?? ''],
    ['GRN date', (r) => r.po.grnDate ?? ''],
    ['PO→Invoice days', (r) => M.turnaround(r.po).poToInvoice ?? ''],
    ['Invoice→GRN days', (r) => M.turnaround(r.po).invoiceToGrn ?? ''],
    ['Payment ageing', (r) => r.p.ageing ?? ''],
    ['Payment received', (r) => r.po.paymentReceivedDate ?? ''],
    ['UTR', (r) => r.po.utrRef ?? ''],
    ['Debit note', (r) => r.po.debitNoteNo ?? ''],
    ['Deduction', (r) => r.po.deductionAmount ?? ''],
    ['Deduction reason', (r) => r.po.deductionReason ?? ''],
    ['Remarks', (r) => r.po.remarks ?? ''],
  ];

  // Quote every field: descriptions carry commas, and a leading =/+/-/@ is a
  // spreadsheet formula-injection risk when the file is opened in Excel.
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };

  const csv = [
    cols.map((c) => cell(c[0])).join(','),
    ...rows.map((r) => cols.map((c) => cell(c[1](r))).join(',')),
  ].join('\r\n');

  // BOM so Excel reads the ₹ sign and UTF-8 descriptions correctly.
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `charliee-po-${M.toISO(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported ${rows.length} PO${rows.length === 1 ? '' : 's'}`);
}

/* ------------------------------------------------------------- ingestion -- */

/**
 * Stand-in for the AI read of the document.
 *
 * Everything downstream of this — mapping, validation, the review sheet, the
 * commit — is real. Connecting a model means replacing this one function with
 * a call that returns the same shape; nothing else changes.
 */
async function extract(file) {
  if (file && /\.json$/i.test(file.name)) {
    const parsed = JSON.parse(await file.text());
    return { ...parsed, sourceName: file.name };
  }
  const res = await fetch('./data/sample_parsed_po.json');
  const parsed = await res.json();
  const guessed = M.FORMATS.find((f) =>
    (file?.name ?? '').toLowerCase().includes(f.toLowerCase().split(' ')[0])
  );
  return { ...parsed, format: guessed ?? parsed.format, sourceName: file?.name ?? 'sample_parsed_po.json' };
}

function reviewSheet(parsed) {
  const format = parsed.format;
  const mapped = (parsed.line_items ?? []).map((li, i) => {
    const r = M.mapLine(
      { ean: li.ean, articleCode: li.format_article_code, format },
      S.getResolutions()
    );
    return {
      id: `new-${i}`,
      code: r.code,
      ean: li.ean ? String(li.ean) : null,
      articleCode: li.format_article_code ?? null,
      rawDesc: li.description ?? null,
      poQty: Number(li.po_qty ?? li.quantity ?? 0),
      rateOverride: li.rate != null ? Number(li.rate) : null,
      receivedQty: null,
      acceptedQty: null,
      unresolved: Boolean(r.unresolved),
      why: r.why,
      candidates: r.candidates ?? [],
    };
  });

  const blocked = mapped.filter((l) => l.unresolved).length;
  const total = mapped.reduce(
    (s, l) => s + (l.unresolved ? 0 : M.lineValue(l, format)),
    0
  );

  const rows = mapped
    .map((l) => {
      const sku = l.code ? SKU_BY_CODE.get(l.code) : null;
      return `<tr>
      <td class="mono" style="font-size:11.5px">${esc(l.ean ?? l.articleCode ?? '—')}</td>
      <td>${
        l.unresolved
          ? `<span class="unresolved-tag">${esc(l.why ?? 'Unresolved')}</span>
             ${l.candidates?.length
               ? `<div style="font-size:11.5px;color:var(--ink-2);margin-top:4px">Candidates: ${l.candidates
                   .map((c) => `<b>${esc(c)}</b> ${esc(SKU_BY_CODE.get(c)?.desc ?? '')}`)
                   .join(' · ')}</div>`
               : ''}
             <select class="inp" style="margin-top:6px;max-width:320px" data-fix="${esc(l.id)}">
               <option value="">— leave unresolved —</option>
               ${(l.candidates?.length ? l.candidates.map((c) => SKU_BY_CODE.get(c)).filter(Boolean) : SKUS.filter((s) => s.status === 'Active'))
                 .map((s) => `<option value="${esc(s.code)}">${esc(s.code)} — ${esc(s.desc)}</option>`)
                 .join('')}
             </select>`
          : `<span class="prov"><b>${esc(l.code)}</b> ${esc(sku?.desc ?? '')}</span>`
      }</td>
      <td class="num">${M.qtyFmt(l.poQty)}</td>
      <td class="num">${l.unresolved ? '—' : M.rateApplied(l, format).toFixed(2)}</td>
      <td class="num">${l.unresolved ? '—' : M.inrFull(M.lineValue(l, format))}</td>
    </tr>`;
    })
    .join('');

  window.__pendingPo = { parsed, mapped };

  return `
  <div class="drawer-head">
    <div><div class="drawer-title">Review &amp; commit</div>
      <div class="drawer-sub">${esc(parsed.sourceName)} · detected <b>${esc(format)}</b></div></div>
    <button class="btn" data-close-drawer>Discard</button>
  </div>
  <div class="drawer-body">
    ${blocked
      ? `<div class="banner"><span>${glyph('breach', 'c-breach')}</span>
         <span><b>${blocked} line${blocked > 1 ? 's' : ''} unresolved.</b> Pick a SKU below, or commit
         without them — they will keep the PO flagged and block invoicing until mapped.</span></div>`
      : ''}

    <div class="card"><div class="field-grid">
      <div><div class="field-k">PO number</div><div class="field-v mono"><span class="prov">${esc(parsed.po_number)}</span></div></div>
      <div><div class="field-k">Format</div><div class="field-v"><span class="prov">${esc(format)}</span></div></div>
      <div><div class="field-k">DC location</div><div class="field-v"><span class="prov">${esc(parsed.dc_location ?? '—')}</span></div></div>
      <div><div class="field-k">Region</div><div class="field-v"><span class="prov">${esc(parsed.region ?? '—')}</span></div></div>
      <div><div class="field-k">PO date</div><div class="field-v mono"><span class="prov">${esc(parsed.po_date)}</span></div></div>
      <div><div class="field-k">Expiry</div><div class="field-v mono"><span class="prov">${esc(parsed.po_expiry)}</span></div></div>
    </div>
    <p style="font-size:12px;color:var(--ink-3);margin-top:var(--s4)">
      Dashed indigo marks values the extractor supplied. The marking clears permanently on commit.
    </p></div>

    <div>
      <div class="sec-row"><h2 class="sec">Mapped lines</h2>
        <span class="sec-note">${mapped.length} lines · <b>${M.inrFull(total)}</b></span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN / code</th><th>Mapped SKU</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Value</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>

    <div class="form-actions">
      <button class="btn" data-close-drawer>Discard</button>
      <button class="btn" data-v="primary" id="commit-po" data-autofocus>Commit ${mapped.length} lines</button>
    </div>
  </div>`;
}

function commitPo() {
  const pending = window.__pendingPo;
  if (!pending) return;
  const { parsed, mapped } = pending;

  // Apply any resolutions picked in the sheet.
  for (const l of mapped) {
    const sel = $(`[data-fix="${l.id}"]`);
    if (sel && sel.value) {
      l.code = sel.value;
      l.ean = l.ean ?? SKU_BY_CODE.get(sel.value)?.ean ?? null;
      l.unresolved = false;
      l.why = null;
    }
  }

  if (S.getPo(parsed.po_number)) {
    toast(`${parsed.po_number} already exists`);
    return;
  }

  const format = parsed.format;
  S.addPo({
    poNumber: parsed.po_number,
    format,
    channel: M.CHANNEL_BY_FORMAT[format] ?? 'Quick Commerce',
    distributor: parsed.distributor ?? 'Logus Sales Corporation',
    vendorCode: parsed.vendor_code ?? null,
    dcLocation: parsed.dc_location ?? '—',
    region: parsed.region ?? '—',
    poDate: parsed.po_date,
    poExpiry: parsed.po_expiry,
    appointmentDate: null,
    invoiceNo: null, invoiceDate: null, ewayBillNo: null, transporter: null,
    lrDocketNo: null, vehicleNo: null, grnNo: null, grnDate: null,
    paymentReceivedDate: null, utrRef: null, deductionAmount: null, deductionReason: null,
    status: 'Received',
    remarks: null,
    lines: mapped,
    createdAt: M.toISO(new Date()),
  });

  window.__pendingPo = null;
  closeDrawer();
  location.hash = '#/pos';
  render();
  toast(`${parsed.po_number} committed · ${mapped.length} lines`);
}

function wireUpload() {
  const drop = $('#drop');
  const input = $('#file');
  if (!drop) return;

  const run = async (file) => {
    const box = $('#drop-progress');
    box.style.display = 'block';
    $('#prog-t').textContent = `Reading ${file?.name ?? 'sample_parsed_po.json'}`;
    $('#prog-s').textContent = 'Detecting format · matching lines by EAN';
    let w = 8;
    const tick = setInterval(() => {
      w = Math.min(92, w + 11);
      $('#prog-bar').style.width = w + '%';
    }, 90);

    try {
      const parsed = await extract(file);
      clearInterval(tick);
      $('#prog-bar').style.width = '100%';
      setTimeout(() => {
        box.style.display = 'none';
        $('#prog-bar').style.width = '8%';
        openDrawer(reviewSheet(parsed));
      }, 260);
    } catch (err) {
      clearInterval(tick);
      box.style.display = 'none';
      toast("Couldn't read that file — try the sample PO");
    }
  };

  $('#pick')?.addEventListener('click', () => input.click());
  $('#demo')?.addEventListener('click', () => run(null));
  input?.addEventListener('change', () => input.files[0] && run(input.files[0]));

  ['dragenter', 'dragover'].forEach((e) =>
    drop.addEventListener(e, (ev) => {
      ev.preventDefault();
      drop.setAttribute('data-over', 'true');
    })
  );
  ['dragleave', 'drop'].forEach((e) =>
    drop.addEventListener(e, (ev) => {
      ev.preventDefault();
      drop.removeAttribute('data-over');
    })
  );
  drop.addEventListener('drop', (ev) => {
    const f = ev.dataTransfer?.files?.[0];
    if (f) run(f);
  });
}

/* --------------------------------------------------------------- matrix -- */

function wireMatrix() {
  const wrap = $('#matrix');
  if (!wrap) return;
  const tip = $('#mx-tip');
  const open = V.decorated().filter((r) => r.p.band !== 'settled');

  $$('#mx-marks .mk', wrap).forEach((mk) => {
    const r = open[Number(mk.dataset.idx)];
    if (!r) return;
    mk.addEventListener('mousemove', (e) => {
      tip.innerHTML = `
        <div class="tip-t">${esc(r.po.poNumber)}</div>
        <div class="tip-s">${esc(r.po.format)} · ${esc(r.po.dcLocation)}</div>
        <div class="tip-r"><span>Value</span><b>${M.inrFull(r.p.value)}</b></div>
        <div class="tip-r"><span>Expires</span><b>${r.p.daysLeft < 0 ? Math.abs(r.p.daysLeft) + 'd over' : r.p.daysLeft + 'd left'}</b></div>
        <div class="tip-r"><span>Priority</span><b>${r.p.score.toFixed(0)}</b></div>`;
      const box = wrap.getBoundingClientRect();
      let x = e.clientX - box.left + 14;
      const y = e.clientY - box.top + 14;
      if (x + 196 > box.width) x = box.width - 196;
      tip.style.left = Math.max(0, x) + 'px';
      tip.style.top = y + 'px';
      tip.setAttribute('data-on', 'true');
    });
    mk.addEventListener('mouseleave', () => tip.removeAttribute('data-on'));
    mk.addEventListener('click', () => openDrawer(V.poDetail(r.po.poNumber)));
  });
}

/* ---------------------------------------------------------------- theme -- */

const THEME_KEY = 'dock-theme';
function applyTheme(mode) {
  if (mode === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', mode);
  $$('[data-theme-set]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.themeSet === mode))
  );
  try { localStorage.setItem(THEME_KEY, mode); } catch {}
}

/* --------------------------------------------------------------- events -- */

document.addEventListener('click', (e) => {
  const t = e.target;

  const themeBtn = t.closest?.('[data-theme-set]');
  if (themeBtn) return applyTheme(themeBtn.dataset.themeSet);

  if (t.closest?.('[data-close-drawer]') || t.id === 'scrim') return closeDrawer();

  const row = t.closest?.('.po-row');
  if (row) return openDrawer(V.poDetail(row.dataset.po));

  const openPo = t.closest?.('[data-open-po]');
  if (openPo) return openDrawer(V.poDetail(openPo.dataset.openPo));

  const alert = t.closest?.('[data-alert]');
  if (alert) {
    const map = { breach: { band: 'breach' }, fill: { band: 'act' }, ageing: { band: 'act' }, unresolved: { band: 'act' } };
    filter = map[alert.dataset.alert] ?? {};
    location.hash = '#/pos';
    return;
  }

  const stage = t.closest?.('[data-stage]');
  if (stage && !stage.disabled) {
    const poNumber = stage.dataset.po ?? $('.drawer-title')?.textContent?.trim();
    const idx = Number(stage.dataset.stage);
    const po = S.getPo(poNumber);
    if (!po) return;
    if (idx >= 3 && po.lines.some((l) => l.unresolved)) return toast('Resolve the blocked line first');
    return openDrawer(stageForm(poNumber, idx));
  }

  const save = t.closest?.('[data-save-stage]');
  if (save) return saveStage(save.dataset.po, Number(save.dataset.saveStage));

  const resolve = t.closest?.('[data-resolve]');
  if (resolve) {
    const poNumber = $('.drawer-title')?.textContent?.trim();
    return openDrawer(resolveForm(poNumber, resolve.dataset.resolve));
  }

  const saveResolve = t.closest?.('[data-save-resolve]');
  if (saveResolve) {
    const code = $('#resolve-pick').value;
    const poNumber = saveResolve.dataset.po;
    S.updateLine(poNumber, saveResolve.dataset.saveResolve, {
      code,
      ean: SKU_BY_CODE.get(code)?.ean ?? null,
      unresolved: false,
      why: null,
    });
    S.logActivity(poNumber, `Line mapped → ${code}`);
    closeDrawer();
    render();
    return toast(`Mapped to ${code} — ${SKU_BY_CODE.get(code)?.desc ?? ''}`);
  }

  if (t.id === 'commit-po') return commitPo();

  const f = t.closest?.('[data-filter]');
  if (f) {
    const key = f.dataset.filter;
    const val = f.dataset.value;
    filter = val === '' ? { ...filter, [key]: undefined } : { ...filter, [key]: filter[key] === val ? undefined : val };
    return render();
  }

  if (t.closest?.('[data-clear-filters]')) {
    filter = {};
    return render();
  }

  if (t.id === 'export-csv') return exportCsv();

  const remarks = t.closest?.('[data-save-remarks]');
  if (remarks) {
    const val = $('#po-remarks').value.trim();
    S.updatePo(remarks.dataset.saveRemarks, { remarks: val || null }, 'Remarks updated');
    return toast('Remarks saved');
  }

  // --- Data health: shared-barcode decisions ---
  const pick = t.closest?.('[data-pick-ean]');
  if (pick) {
    S.resolveBarcode(pick.dataset.pickEan, pick.dataset.pickCode);
    render();
    return toast(`${pick.dataset.pickEan} → ${pick.dataset.pickCode}`);
  }
  const unpick = t.closest?.('[data-unresolve-ean]');
  if (unpick) {
    S.clearBarcodeResolution(unpick.dataset.unresolveEan);
    render();
    return toast('Resolution cleared');
  }

  // --- Masters tabs ---
  const mt = t.closest?.('[data-master-tab]');
  if (mt) {
    masterTab = mt.dataset.masterTab;
    masterQ = '';
    return render();
  }

  if (t.id === 'reset-data') {
    S.resetAll();
    filter = {};
    render();
    return toast('Demo data reset');
  }

  if (t.id === 'clear-data') {
    if (!confirm('Remove all demo POs and start with an empty board?\n\nMasters and barcode decisions are kept.')) return;
    S.clearPos();
    filter = {};
    location.hash = '#/pos';
    render();
    return toast('Board cleared — upload a real PO to begin');
  }
});

/* Selects and date inputs on the PO list, and the masters search. */
document.addEventListener('change', (e) => {
  const sel = e.target.closest?.('[data-select]');
  if (sel) {
    const key = sel.dataset.select;
    filter = { ...filter, [key]: sel.value || undefined };
    return render();
  }
});

/* Re-rendering replaces the input, so caret position has to be restored or
   typing jumps to the end after every keystroke. */
function liveSearch(el, apply) {
  const pos = el.selectionStart;
  const id = '#' + el.id;
  apply(el.value);
  render();
  const next = $(id);
  next?.focus();
  next?.setSelectionRange(pos, pos);
}

document.addEventListener('input', (e) => {
  if (e.target.id === 'po-search')
    return liveSearch(e.target, (v) => { filter = { ...filter, q: v || undefined }; });
  if (e.target.id === 'master-search')
    return liveSearch(e.target, (v) => { masterQ = v; });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawerOpen()) closeDrawer();
});

window.addEventListener('hashchange', () => {
  closeDrawer();
  render();
});

S.subscribe(renderNavCounts);

/* ----------------------------------------------------------------- boot -- */

let savedTheme = 'system';
try { savedTheme = localStorage.getItem(THEME_KEY) || 'system'; } catch {}
applyTheme(savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'system');

S.load();
render();
