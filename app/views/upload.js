/** PO upload and the verification sheet shown before anything is committed. */

import * as M from '../lib/model.js';
import { SKU_BY_CODE, SKUS } from '../generated/seed.js';
import { esc, glyph } from '../lib/ui.js';
import { activeOf } from '../lib/org.js';

export function uploadView(org) {
  const platforms = activeOf(org, 'platforms');
  return `
  <section class="stack-lg" style="max-width:960px">
    <div class="drop" id="drop">
      <div class="drop-t">Upload a purchase order</div>
      <div class="drop-s">
        PDF or Excel from any platform. The system reads the document and fills in the PO
        header and line items; you verify before anything is saved.
      </div>
      <div class="chip-row" style="justify-content:center">
        <button class="btn" data-v="primary" id="pick">Choose file</button>
        <button class="btn" id="demo">Try the sample PO</button>
      </div>
      <input type="file" id="file" accept=".pdf,.xls,.xlsx,.json,.csv" hidden>
      <div id="drop-progress" hidden>
        <div class="prog-t" id="prog-t">Reading…</div>
        <div class="prog-s" id="prog-s"></div>
        <div class="progress"><i id="prog-bar" style="width:8%"></i></div>
      </div>
    </div>

    <div class="banner" data-band="act">
      <span>${glyph('act')}</span>
      <span><b>Document reading is not connected yet.</b> Upload runs the real mapping, validation and
      verification flow, but the read of the PDF itself is stubbed. Connecting a model replaces one
      function — <code>extract()</code> — and nothing else on this screen changes. A saved PO enters the
      flow at stage 1 with its receipt clock running, and stage 2 reads the nine check points.</span>
    </div>

    <div class="card">
      <div class="sec-row"><h2 class="sec">Or enter a PO manually</h2>
        <span class="sec-note">For phone orders and one-offs</span></div>
      <div class="form-grid">
        <div class="form-row"><label for="mo-po">PO number *</label>
          <input class="inp mono" id="mo-po" data-manual="poNumber"></div>
        <div class="form-row"><label for="mo-plt">Platform *</label>
          <select class="inp" id="mo-plt" data-manual="platformId">
            <option value="">— select —</option>
            ${platforms.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
          </select></div>
        <div class="form-row"><label for="mo-date">PO date *</label>
          <input class="inp" id="mo-date" type="date" data-manual="poDate" value="${M.toISO(new Date())}"></div>
        <div class="form-row"><label for="mo-exp">Expiry *</label>
          <input class="inp" id="mo-exp" type="date" data-manual="poExpiry"
            value="${M.addDays(M.toISO(new Date()), 14)}"></div>
        <div class="form-row"><label for="mo-chan">Received via</label>
          <select class="inp" id="mo-chan" data-manual="receiptChannel">
            ${M.W.RECEIPT_CHANNELS.map((c) => `<option value="${esc(c)}" ${c === 'Phone' ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select></div>
        <div class="form-row"><label for="mo-dc">DC / location</label>
          <input class="inp" id="mo-dc" data-manual="dcLocation"></div>
        <div class="form-row"><label for="mo-val">PO value (₹)</label>
          <input class="inp" id="mo-val" type="number" data-manual="poValueOverride"></div>
      </div>
      <div class="form-actions" style="margin-top:var(--s4)">
        <button class="btn" data-v="primary" id="manual-create">Create PO</button>
      </div>
    </div>
  </section>`;
}

/** Verification sheet — extracted values are marked until a human commits. */
export function reviewSheet(parsed, mapped, org, platform) {
  const blocked = mapped.filter((l) => l.unresolved).length;
  const total = mapped.reduce((s, l) => s + (l.unresolved ? 0 : M.lineValue(l, platform?.name)), 0);

  const rows = mapped.map((l) => {
    const sku = l.code ? SKU_BY_CODE.get(l.code) : null;
    return `<tr>
      <td class="mono sm">${esc(l.ean ?? l.articleCode ?? '—')}</td>
      <td>${l.unresolved
        ? `<span class="unresolved-tag">${esc(l.why ?? 'Unresolved')}</span>
           ${l.candidates?.length ? `<div class="td-sub">Candidates: ${l.candidates.map((c) =>
             `<b>${esc(c)}</b> ${esc(SKU_BY_CODE.get(c)?.desc ?? '')}`).join(' · ')}</div>` : ''}
           <select class="inp" style="margin-top:6px;max-width:340px" data-fix="${esc(l.id)}">
             <option value="">— leave unresolved —</option>
             ${(l.candidates?.length ? l.candidates.map((c) => SKU_BY_CODE.get(c)).filter(Boolean)
               : SKUS.filter((s) => s.status === 'Active'))
               .map((s) => `<option value="${esc(s.code)}">${esc(s.code)} — ${esc(s.desc)}</option>`).join('')}
           </select>`
        : `<span class="prov"><b>${esc(l.code)}</b> ${esc(sku?.desc ?? '')}</span>`}</td>
      <td class="num">${M.qtyFmt(l.poQty)}</td>
      <td class="num">${l.unresolved ? '—' : M.rateApplied(l, platform?.name).toFixed(2)}</td>
      <td class="num">${l.unresolved ? '—' : M.inrFull(M.lineValue(l, platform?.name))}</td>
    </tr>`;
  }).join('');

  return `
  <div class="drawer-head">
    <div><div class="drawer-title">Verify &amp; save</div>
      <div class="drawer-sub">${esc(parsed.sourceName)} · detected <b>${esc(platform?.name ?? parsed.format)}</b></div></div>
    <button class="btn" data-close-drawer>Discard</button>
  </div>
  <div class="drawer-body">
    ${blocked ? `<div class="banner"><span>${glyph('breach')}</span>
      <span><b>${blocked} line${blocked > 1 ? 's' : ''} could not be mapped.</b> Pick a SKU below, or save without
      them — they will keep the PO flagged and block invoicing until mapped.</span></div>` : ''}

    <div class="card"><div class="field-grid">
      <div><div class="field-k">PO number</div><div class="field-v mono"><span class="prov">${esc(parsed.po_number)}</span></div></div>
      <div><div class="field-k">Platform</div><div class="field-v"><span class="prov">${esc(platform?.name ?? parsed.format)}</span></div></div>
      <div><div class="field-k">Distributor</div><div class="field-v"><span class="prov">${esc(parsed.distributor ?? '—')}</span></div></div>
      <div><div class="field-k">Vendor code</div><div class="field-v mono"><span class="prov">${esc(parsed.vendor_code ?? '—')}</span></div></div>
      <div><div class="field-k">DC location</div><div class="field-v"><span class="prov">${esc(parsed.dc_location ?? '—')}</span></div></div>
      <div><div class="field-k">Region</div><div class="field-v"><span class="prov">${esc(parsed.region ?? '—')}</span></div></div>
      <div><div class="field-k">PO date</div><div class="field-v mono"><span class="prov">${esc(parsed.po_date)}</span></div></div>
      <div><div class="field-k">Expiry</div><div class="field-v mono"><span class="prov">${esc(parsed.po_expiry)}</span></div></div>
    </div>
    <p class="sec-note" style="margin-top:var(--s4)">
      Marked values were read from the document. The marking clears permanently once you save.
    </p></div>

    <div>
      <div class="sec-row"><h2 class="sec">Line items</h2>
        <span class="sec-note">${mapped.length} lines · <b>${M.inrFull(total)}</b></span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN / code</th><th>Mapped SKU</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Value</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
    </div>

    <div class="form-actions">
      <button class="btn" data-close-drawer>Discard</button>
      <button class="btn" data-v="primary" id="commit-po" data-autofocus>Save PO</button>
    </div>
  </div>`;
}
